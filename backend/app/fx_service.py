"""FX rate resolution (spec §5).

Provider chain:
  today's rate:    Frankfurter latest -> open.er-api latest -> last cached rate
  historical rate: Frankfurter historical -> last cached rate
                   (open.er-api free tier has no historical endpoint)

The last-cached lookup scans all users' date files newest-first for the most
recent entry with ``fx.fx_cached == false``. If no verified rate exists and the
network is unavailable, ``FxUnavailable`` is raised (mapped to HTTP 503).

All HTTP calls go through ``requests`` so they can be mocked in tests.
"""

import os
from datetime import date, datetime
from typing import Any, Optional

import requests

from . import db_io
from .util import now_iso

_TIMEOUT = 8


class FxUnavailable(Exception):
    """Raised when no FX rate can be resolved and no cached rate exists."""


def _frankfurter_base() -> str:
    return os.environ.get("FX_PRIMARY_URL", "https://api.frankfurter.dev").rstrip("/")


def _opener_base() -> str:
    return os.environ.get("FX_FALLBACK_URL", "https://open.er-api.com").rstrip("/")


def _validate_rate(rate: object) -> float:
    """Ensure a fetched/cached rate is a finite positive number."""
    if isinstance(rate, bool) or not isinstance(rate, (int, float)) or rate <= 0:
        raise ValueError("FX rate must be a positive number")
    return float(rate)


def _frankfurter_latest() -> float:
    resp = requests.get(
        f"{_frankfurter_base()}/latest",
        params={"from": "USD", "to": "INR"},
        timeout=_TIMEOUT,
    )
    resp.raise_for_status()
    return _validate_rate(resp.json()["rates"]["INR"])


def _frankfurter_historical(target_date: str) -> float:
    resp = requests.get(
        f"{_frankfurter_base()}/{target_date}",
        params={"from": "USD", "to": "INR"},
        timeout=_TIMEOUT,
    )
    resp.raise_for_status()
    return _validate_rate(resp.json()["rates"]["INR"])


def _opener_latest() -> float:
    resp = requests.get(f"{_opener_base()}/v6/latest/USD", timeout=_TIMEOUT)
    resp.raise_for_status()
    return _validate_rate(resp.json()["rates"]["INR"])


def _parse_ts(value: str) -> datetime:
    return datetime.fromisoformat(value)


def _last_cached_rate() -> Optional[float]:
    """Most recent verified (``fx_cached == false``) rate across all users."""
    best_ts: Optional[datetime] = None
    best_rate: Optional[float] = None
    for user in db_io.list_users():
        for date_file in db_io.read_all_date_files(user):
            for entry in date_file.get("entries", []):
                fx = entry.get("fx", {})
                if fx.get("fx_cached"):
                    continue
                rate = fx.get("usd_to_inr")
                if isinstance(rate, bool) or not isinstance(rate, (int, float)) or rate <= 0:
                    continue
                try:
                    ts = _parse_ts(entry.get("timestamp", ""))
                except (ValueError, TypeError):
                    continue
                if best_ts is None or ts > best_ts:
                    best_ts = ts
                    best_rate = float(rate)
    return best_rate


def _cached_result() -> dict[str, Any]:
    rate = _last_cached_rate()
    if rate is None:
        raise FxUnavailable("FX rate unavailable and no cached rate found")
    return {
        "usd_to_inr": rate,
        "source": "cached",
        "fx_cached": True,
        "fetched_at": now_iso(),
    }


def get_rate(target_date: str, user: Optional[str] = None) -> dict[str, Any]:
    """Resolve the USD->INR rate for ``target_date`` (spec §5).

    ``user`` is accepted for call-site clarity; the cached-rate lookup is global
    across all users since an FX rate is not user-specific.
    """
    today = date.today().isoformat()

    if target_date == today:
        try:
            rate = _frankfurter_latest()
            return {
                "usd_to_inr": rate,
                "source": "frankfurter",
                "fx_cached": False,
                "fetched_at": now_iso(),
            }
        except Exception:
            pass
        try:
            rate = _opener_latest()
            return {
                "usd_to_inr": rate,
                "source": "open.er-api",
                "fx_cached": False,
                "fetched_at": now_iso(),
            }
        except Exception:
            pass
        return _cached_result()

    # Backdated snapshot: Frankfurter historical, then cached.
    try:
        rate = _frankfurter_historical(target_date)
        return {
            "usd_to_inr": rate,
            "source": "frankfurter",
            "fx_cached": False,
            "fetched_at": now_iso(),
        }
    except Exception:
        return _cached_result()
