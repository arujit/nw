"""Analytics endpoints (spec §6/§8)."""

from flask import Blueprint, jsonify, request

from .. import analytics, db_io
from ..errors import error_response
from .guards import validate_path_and_query

bp = Blueprint("analytics", __name__)
bp.before_request(validate_path_and_query)

_CURRENCIES = ("INR", "USD")


def _resolve_currency():
    currency = request.args.get("currency", "INR")
    if currency not in _CURRENCIES:
        return None, error_response("Validation failed", 400,
                                    fields={"currency": "must be one of INR, USD"})
    return currency, None


@bp.get("/users/<user>/analytics/trend")
def trend(user: str):
    if not db_io.user_exists(user):
        return error_response("User not found", 404)
    currency, err = _resolve_currency()
    if err:
        return err

    from_date = request.args.get("from")
    to_date = request.args.get("to")
    group_by = request.args.get("group_by")
    if group_by is not None and group_by not in ("asset_class", "category"):
        return error_response("Validation failed", 400,
                              fields={"group_by": "must be one of asset_class, category"})

    dates = db_io.list_dates(user, from_date=from_date, to_date=to_date)
    date_files = [db_io.read_date_file(user, d) for d in dates]
    date_files = [df for df in date_files if df is not None]

    if group_by:
        grouped = analytics.net_worth_series_grouped(
            date_files, base=currency, group_by=group_by
        )
        return jsonify({"currency": currency, "group_by": group_by, **grouped})

    series = analytics.net_worth_series(date_files, base=currency)
    return jsonify({"currency": currency, "series": series})


@bp.get("/users/<user>/analytics/allocation")
def allocation(user: str):
    if not db_io.user_exists(user):
        return error_response("User not found", 404)
    currency, err = _resolve_currency()
    if err:
        return err

    req_date = request.args.get("date")
    if req_date is None:
        dates = db_io.list_dates(user)  # newest first
        if not dates:
            return error_response("No snapshot data", 404)
        req_date = dates[0]

    date_file = db_io.read_date_file(user, req_date)
    if date_file is None or not date_file.get("entries"):
        return error_response("Snapshot not found", 404)

    eod = analytics.end_of_day_entry(date_file)
    breakdown = analytics.allocation_breakdown(eod, base=currency)
    return jsonify({"currency": currency, "date": req_date, **breakdown})


@bp.get("/users/<user>/analytics/growth")
def growth(user: str):
    if not db_io.user_exists(user):
        return error_response("User not found", 404)
    currency, err = _resolve_currency()
    if err:
        return err

    date_files = db_io.read_all_date_files(user)
    metrics = analytics.growth_metrics(date_files, base=currency)
    return jsonify({"currency": currency, **metrics})


@bp.get("/users/<user>/analytics/xirr")
def xirr(user: str):
    if not db_io.user_exists(user):
        return error_response("User not found", 404)
    currency, err = _resolve_currency()
    if err:
        return err

    date_files = db_io.read_all_date_files(user)
    metrics = analytics.xirr_metrics(date_files, base=currency)
    return jsonify({"currency": currency, **metrics})


@bp.get("/users/<user>/analytics/attribution")
def attribution(user: str):
    if not db_io.user_exists(user):
        return error_response("User not found", 404)
    currency, err = _resolve_currency()
    if err:
        return err

    date_files = db_io.read_all_date_files(user)
    metrics = analytics.attribution_metrics(date_files, base=currency)
    return jsonify({"currency": currency, **metrics})
