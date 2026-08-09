"""FX convenience endpoint (spec §6)."""

from datetime import date

from flask import Blueprint, jsonify

from .. import fx_service
from ..errors import error_response

bp = Blueprint("fx", __name__)


@bp.get("/fx/rate")
def get_rate():
    try:
        result = fx_service.get_rate(date.today().isoformat())
    except fx_service.FxUnavailable:
        return error_response("FX rate unavailable and no cached rate found", 503)
    return jsonify(
        {
            "usd_to_inr": result["usd_to_inr"],
            "source": result["source"],
            "fetched_at": result["fetched_at"],
        }
    )
