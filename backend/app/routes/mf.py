"""Mutual-fund CAS import endpoint.

Accepts an uploaded (password-protected) eCAS PDF, parses it via
``mf_service``, dumps the sanitized portfolio locally, and creates a net-worth
snapshot. The PDF password is used only for this request and is never stored,
logged, or echoed back.
"""

import json
import os
from datetime import date

from flask import Blueprint, jsonify, request

from .. import db_io, fx_service, mf_service, snapshot_service, validators
from ..db_io import _DATE_RE, _ensure_within_root
from ..errors import error_response, validation_error
from .guards import validate_path_and_query

bp = Blueprint("mf", __name__)
bp.before_request(validate_path_and_query)

_DEFAULT_CATEGORY = "Mutual Funds"


def _account_from_holding(holding: dict) -> dict:
    return {
        "name": (holding["scheme_name"] or "Mutual Fund")[:100],
        "balance": holding["value"],
        "currency": "INR",
        "type": "asset",
        "holding": {
            "amfi_code": holding["amfi_code"],
            "isin": holding["isin"],
            "folio": holding["folio"],
            "units": holding["units"],
            "nav": holding["nav"],
            "nav_date": holding["nav_date"],
            "cost": holding["cost"],
            "scheme_type": holding["scheme_type"],
        },
    }


def _build_categories(holdings: list[dict], category_name: str, group_by: str) -> list[dict]:
    if group_by == "type":
        groups: dict[str, list[dict]] = {}
        order: list[str] = []
        for h in holdings:
            name = f"{category_name} - {h['scheme_type'] or 'OTHER'}"
            if name not in groups:
                groups[name] = []
                order.append(name)
            groups[name].append(_account_from_holding(h))
        return [{"name": name, "accounts": groups[name]} for name in order]
    return [{"name": category_name, "accounts": [_account_from_holding(h) for h in holdings]}]


def _dump_portfolio(user: str, dump_date: str, parsed: dict) -> str:
    """Atomically write the sanitized portfolio under ``<user>/mf-cas/``."""
    mf_dir = os.path.join(db_io.user_dir(user), "mf-cas")
    os.makedirs(mf_dir, exist_ok=True)
    path = _ensure_within_root(os.path.join(mf_dir, f"{dump_date}.json"))
    tmp_path = path + ".tmp"
    with open(tmp_path, "w", encoding="utf-8") as fh:
        json.dump(parsed, fh, indent=2, ensure_ascii=False)
    os.replace(tmp_path, path)
    return path


@bp.post("/users/<user>/mf/import-cas")
def import_cas(user: str):
    if not db_io.user_exists(user):
        return error_response("User not found", 404)

    upload = request.files.get("file")
    password = request.form.get("password")
    if upload is None or not upload.filename:
        return error_response("Missing PDF file", 400)
    if not password:
        return error_response("Missing password", 400)

    pdf_bytes = upload.read()
    if not pdf_bytes:
        return error_response("Empty PDF file", 400)

    try:
        parsed = mf_service.parse_cas(pdf_bytes, password)
    except mf_service.CasParseError:
        # Do not log details; the message must not echo the password/bytes.
        return error_response("Unable to parse CAS PDF (check the password and file)", 422)

    holdings = parsed["holdings"]
    if not holdings:
        return error_response("No holdings found in CAS", 422)

    category_name = request.form.get("category_name") or _DEFAULT_CATEGORY
    group_by = request.form.get("group_by") or "none"
    label = request.form.get("label", "")

    date_arg = request.form.get("date")
    if date_arg:
        fields = validators.validate_date(date_arg)
        if fields:
            return validation_error(fields)

    stmt_to = (parsed.get("statement_period") or {}).get("to")
    snapshot_date = date_arg or (stmt_to if stmt_to and _DATE_RE.match(str(stmt_to)) else None)
    if not snapshot_date:
        snapshot_date = date.today().isoformat()

    dump_date = stmt_to if stmt_to and _DATE_RE.match(str(stmt_to)) else snapshot_date

    categories = _build_categories(holdings, category_name, group_by)

    fields = validators.validate_snapshot({"categories": categories, "date": snapshot_date})
    if fields:
        return validation_error(fields)

    dump_path = _dump_portfolio(user, dump_date, parsed)

    try:
        entry = snapshot_service.create_snapshot_entry(user, snapshot_date, label, categories)
    except fx_service.FxUnavailable:
        return error_response("FX rate unavailable and no cached rate found", 503)

    total_value_inr = round(sum(h["value"] for h in holdings), 2)

    return (
        jsonify(
            {
                "entry": entry,
                "imported": {
                    "schemes": len(holdings),
                    "total_value_inr": total_value_inr,
                    "statement_period": parsed.get("statement_period"),
                },
                "dump_path": dump_path,
            }
        ),
        201,
    )
