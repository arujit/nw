"""Snapshot CRUD endpoints (spec §6)."""

from datetime import date

from flask import Blueprint, jsonify, request

from .. import analytics, db_io, fx_service, validators
from ..errors import error_response, validation_error
from ..ids import new_entry_id
from ..util import now_iso
from .guards import validate_path_and_query

bp = Blueprint("snapshots", __name__)
bp.before_request(validate_path_and_query)


@bp.get("/users/<user>/snapshots")
def list_snapshots(user: str):
    if not db_io.user_exists(user):
        return error_response("User not found", 404)
    from_date = request.args.get("from")
    to_date = request.args.get("to")
    return jsonify(db_io.list_dates(user, from_date=from_date, to_date=to_date))


@bp.get("/users/<user>/snapshots/<date>")
def get_snapshot(user: str, date: str):
    obj = db_io.read_date_file(user, date)
    if obj is None:
        return error_response("Snapshot not found", 404)
    return jsonify(obj)


@bp.post("/users/<user>/snapshots")
def create_snapshot(user: str):
    if not db_io.user_exists(user):
        return error_response("User not found", 404)

    payload = request.get_json(silent=True) or {}
    fields = validators.validate_snapshot(payload)
    if fields:
        return validation_error(fields)

    snapshot_date = payload.get("date") or date.today().isoformat()

    try:
        fx = fx_service.get_rate(snapshot_date, user=user)
    except fx_service.FxUnavailable:
        return error_response("FX rate unavailable and no cached rate found", 503)

    categories = payload["categories"]
    summary = analytics.compute_summary(categories, fx["usd_to_inr"])

    entry = {
        "entry_id": new_entry_id(),
        "timestamp": now_iso(),
        "label": payload.get("label", ""),
        "fx": fx,
        "categories": categories,
        "summary": summary,
    }

    date_file = db_io.read_date_file(user, snapshot_date)
    if date_file is None:
        date_file = {"user": user, "date": snapshot_date, "entries": []}
    date_file["entries"].append(entry)
    db_io.write_date_file(user, snapshot_date, date_file)

    return jsonify(entry), 201


@bp.put("/users/<user>/snapshots/<date>/<entry_id>")
def update_snapshot(user: str, date: str, entry_id: str):
    date_file = db_io.read_date_file(user, date)
    if date_file is None:
        return error_response("Snapshot not found", 404)

    payload = request.get_json(silent=True) or {}
    fields = validators.validate_snapshot(payload, require_date=False)
    if fields:
        return validation_error(fields)

    target = None
    for entry in date_file["entries"]:
        if entry["entry_id"] == entry_id:
            target = entry
            break
    if target is None:
        return error_response("Entry not found", 404)

    # Reproducibility: recompute using the entry's existing cached FX rate;
    # never re-fetch on edit (spec §6).
    categories = payload["categories"]
    target["categories"] = categories
    if "label" in payload:
        target["label"] = payload.get("label", "")
    target["summary"] = analytics.compute_summary(categories, target["fx"]["usd_to_inr"])

    db_io.write_date_file(user, date, date_file)
    return jsonify(target)


@bp.delete("/users/<user>/snapshots/<date>/<entry_id>")
def delete_snapshot(user: str, date: str, entry_id: str):
    date_file = db_io.read_date_file(user, date)
    if date_file is None:
        return error_response("Snapshot not found", 404)

    entries = date_file["entries"]
    remaining = [e for e in entries if e["entry_id"] != entry_id]
    if len(remaining) == len(entries):
        return error_response("Entry not found", 404)

    if remaining:
        date_file["entries"] = remaining
        db_io.write_date_file(user, date, date_file)
    else:
        db_io.delete_date_file(user, date)

    return "", 204
