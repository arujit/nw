"""Snapshot creation helper (extracted from the snapshots route).

Centralizes the FX-fetch + ``compute_summary`` + atomic-write flow so both the
snapshot API and the MF CAS import reuse an identical code path (same FX
handling, same entry shape). ``fx_service.FxUnavailable`` propagates to the
caller, which maps it to HTTP 503.
"""

from typing import Any

from . import analytics, db_io, fx_service
from .ids import new_entry_id
from .util import now_iso


def create_snapshot_entry(
    user: str, date: str, label: Any, categories: list[dict[str, Any]]
) -> dict[str, Any]:
    """Create and persist a snapshot entry for ``user`` on ``date``.

    Fetches the USD->INR rate (raising ``fx_service.FxUnavailable`` when no rate
    can be resolved), computes the summary against that rate, appends the entry
    to the date file, and writes it atomically. Returns the created entry.
    """
    fx = fx_service.get_rate(date, user=user)
    summary = analytics.compute_summary(categories, fx["usd_to_inr"])

    entry = {
        "entry_id": new_entry_id(),
        "timestamp": now_iso(),
        "label": label,
        "fx": fx,
        "categories": categories,
        "summary": summary,
    }

    date_file = db_io.read_date_file(user, date)
    if date_file is None:
        date_file = {"user": user, "date": date, "entries": []}
    date_file["entries"].append(entry)
    db_io.write_date_file(user, date, date_file)

    return entry
