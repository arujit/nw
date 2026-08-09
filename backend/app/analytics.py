"""Pure analytics functions over entry dicts (spec §8).

None of these functions perform I/O or FX fetches. All conversions use the FX
rate cached inside each entry, so historical values are fully reproducible.
"""

from datetime import date, datetime, timedelta
from typing import Any, Optional


def _require_positive_rate(rate: object) -> float:
    if isinstance(rate, bool) or not isinstance(rate, (int, float)) or rate <= 0:
        raise ValueError("FX rate must be a positive number")
    return float(rate)


def to_base(currency: str, base: str, rate: float) -> float:
    """Conversion factor to move a balance into the base currency (spec §8)."""
    if currency == base:
        return 1.0
    if currency == "USD" and base == "INR":
        return _require_positive_rate(rate)
    if currency == "INR" and base == "USD":
        return 1.0 / _require_positive_rate(rate)
    raise ValueError(f"unsupported conversion {currency}->{base}")


def net_worth(entry: dict[str, Any], base: str = "INR") -> float:
    """Net worth of a single entry in the requested base currency."""
    rate = entry["fx"]["usd_to_inr"]
    total = 0.0
    for category in entry["categories"]:
        for account in category["accounts"]:
            value = account["balance"] * to_base(account["currency"], base, rate)
            if account["type"] == "asset":
                total += value
            else:
                total -= value
    return total


def compute_summary(categories: list[dict[str, Any]], rate: float) -> dict[str, float]:
    """Compute the stored ``summary`` block for an entry (spec §4 rollup).

    Totals are always in INR (as stored on disk); USD net worth derives from it.
    """
    rate = _require_positive_rate(rate)
    assets = 0.0
    liabilities = 0.0
    for category in categories:
        for account in category["accounts"]:
            inr_value = account["balance"] * (
                rate if account["currency"] == "USD" else 1.0
            )
            if account["type"] == "asset":
                assets += inr_value
            else:
                liabilities += inr_value
    net_inr = assets - liabilities
    net_usd = net_inr / rate
    return {
        "total_assets_inr": round(assets, 2),
        "total_liabilities_inr": round(liabilities, 2),
        "net_worth_inr": round(net_inr, 2),
        "net_worth_usd": round(net_usd, 2),
    }


def _entry_ts(entry: dict[str, Any]) -> datetime:
    """Parse an entry timestamp for offset-correct ordering."""
    return datetime.fromisoformat(entry["timestamp"])


def end_of_day_entry(date_file: dict[str, Any]) -> dict[str, Any]:
    """Return the last entry of a day's file, chosen by latest timestamp."""
    return max(date_file["entries"], key=_entry_ts)


def net_worth_series(
    date_files: list[dict[str, Any]], base: str = "INR"
) -> list[dict[str, Any]]:
    """Time series of end-of-day net worth, ascending by date (spec §8)."""
    series = []
    for date_file in date_files:
        if not date_file.get("entries"):
            continue
        eod = end_of_day_entry(date_file)
        series.append(
            {
                "date": date_file["date"],
                "net_worth": round(net_worth(eod, base), 2),
                "fx_cached": bool(eod["fx"]["fx_cached"]),
            }
        )
    series.sort(key=lambda p: p["date"])
    return series


def allocation_breakdown(entry: dict[str, Any], base: str = "INR") -> dict[str, Any]:
    """Allocation by category and by account for a single entry (spec §6/§8).

    Category percentages use asset totals only; liabilities are excluded from
    the percentage (``pct: null``) but reported as an absolute total.
    """
    rate = entry["fx"]["usd_to_inr"]
    total_assets = 0.0
    total_liabilities = 0.0
    cat_rows: list[dict[str, Any]] = []
    by_account: list[dict[str, Any]] = []

    for category in entry["categories"]:
        cat_assets = 0.0
        cat_value = 0.0
        for account in category["accounts"]:
            base_value = account["balance"] * to_base(account["currency"], base, rate)
            if account["type"] == "asset":
                total_assets += base_value
                cat_assets += base_value
                cat_value += base_value
                signed = base_value
            else:
                total_liabilities += base_value
                cat_value -= base_value
                signed = -base_value
            by_account.append(
                {
                    "category": category["name"],
                    "name": account["name"],
                    "value": round(signed, 2),
                    "currency_original": account["currency"],
                    "type": account["type"],
                }
            )
        cat_rows.append(
            {"name": category["name"], "assets": cat_assets, "value": round(cat_value, 2)}
        )

    by_category = []
    for row in cat_rows:
        if total_assets > 0 and row["assets"] > 0:
            pct = round(row["assets"] / total_assets * 100, 1)
        else:
            pct = None
        by_category.append({"name": row["name"], "value": row["value"], "pct": pct})

    return {
        "net_worth": round(total_assets - total_liabilities, 2),
        "total_assets": round(total_assets, 2),
        "total_liabilities": round(total_liabilities, 2),
        "by_category": by_category,
        "by_account": by_account,
    }


def _eod_points(
    date_files: list[dict[str, Any]], base: str
) -> list[tuple[date, float]]:
    points = []
    for date_file in date_files:
        if not date_file.get("entries"):
            continue
        eod = end_of_day_entry(date_file)
        points.append((date.fromisoformat(date_file["date"]), net_worth(eod, base)))
    points.sort(key=lambda p: p[0])
    return points


def _prior_in_window(
    points: list[tuple[date, float]],
    current_date: date,
    min_days: int,
    max_days: int,
) -> Optional[tuple[date, float]]:
    lo = current_date - timedelta(days=max_days)
    hi = current_date - timedelta(days=min_days)
    candidates = [p for p in points if lo <= p[0] <= hi]
    if not candidates:
        return None
    # "latest date in the window" (nearest available prior date).
    return max(candidates, key=lambda p: p[0])


def _delta(current: float, prior: float) -> dict[str, Optional[float]]:
    value = current - prior
    pct = round(value / prior * 100, 2) if prior != 0 else None
    return {"value": round(value, 2), "pct": pct}


def growth_metrics(
    date_files: list[dict[str, Any]], base: str = "INR"
) -> dict[str, Any]:
    """MoM / YoY / all-time growth metrics (spec §8)."""
    points = _eod_points(date_files, base)
    result: dict[str, Any] = {
        "current": None,
        "mom": None,
        "yoy": None,
        "all_time": None,
    }
    if not points:
        return result

    current_date, current_nw = points[-1]
    result["current"] = round(current_nw, 2)

    mom_prior = _prior_in_window(points, current_date, 28, 31)
    if mom_prior is not None:
        result["mom"] = _delta(current_nw, mom_prior[1])

    yoy_prior = _prior_in_window(points, current_date, 364, 366)
    if yoy_prior is not None:
        result["yoy"] = _delta(current_nw, yoy_prior[1])

    earliest_date, earliest_nw = points[0]
    all_time = _delta(current_nw, earliest_nw)
    all_time["from_date"] = earliest_date.isoformat()
    result["all_time"] = all_time

    return result
