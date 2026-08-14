"""Pure analytics functions over entry dicts (spec §8).

None of these functions perform I/O or FX fetches. All conversions use the FX
rate cached inside each entry, so historical values are fully reproducible.
"""

from datetime import date, datetime, timedelta
from typing import Any, Optional

from .asset_class import resolve_asset_class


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
    # Asset-class rollup: preserve first-seen order for stable slice ordering.
    class_rows: dict[str, dict[str, float]] = {}
    class_order: list[str] = []

    for category in entry["categories"]:
        asset_class = resolve_asset_class(category)
        if asset_class not in class_rows:
            class_rows[asset_class] = {"assets": 0.0, "value": 0.0}
            class_order.append(asset_class)
        cat_assets = 0.0
        cat_value = 0.0
        for account in category["accounts"]:
            base_value = account["balance"] * to_base(account["currency"], base, rate)
            if account["type"] == "asset":
                total_assets += base_value
                cat_assets += base_value
                cat_value += base_value
                class_rows[asset_class]["assets"] += base_value
                class_rows[asset_class]["value"] += base_value
                signed = base_value
            else:
                total_liabilities += base_value
                cat_value -= base_value
                class_rows[asset_class]["value"] -= base_value
                signed = -base_value
            by_account.append(
                {
                    "category": category["name"],
                    "asset_class": asset_class,
                    "name": account["name"],
                    "value": round(signed, 2),
                    "currency_original": account["currency"],
                    "type": account["type"],
                }
            )
        cat_rows.append(
            {"name": category["name"], "assets": cat_assets, "value": round(cat_value, 2)}
        )

    def _pct(assets: float) -> Optional[float]:
        if total_assets > 0 and assets > 0:
            return round(assets / total_assets * 100, 1)
        return None

    by_category = [
        {"name": row["name"], "value": row["value"], "pct": _pct(row["assets"])}
        for row in cat_rows
    ]

    by_asset_class = [
        {
            "asset_class": key,
            "value": round(class_rows[key]["value"], 2),
            "pct": _pct(class_rows[key]["assets"]),
        }
        for key in class_order
    ]

    return {
        "net_worth": round(total_assets - total_liabilities, 2),
        "total_assets": round(total_assets, 2),
        "total_liabilities": round(total_liabilities, 2),
        "by_category": by_category,
        "by_asset_class": by_asset_class,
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


# --- Grouped series (per asset-class / per category trends) -----------------


def _group_key(category: dict[str, Any], group_by: str) -> str:
    if group_by == "asset_class":
        return resolve_asset_class(category)
    return category["name"]


def _entry_group_values(
    entry: dict[str, Any], base: str, group_by: str
) -> dict[str, float]:
    """Signed net value (assets - liabilities) per group for one entry."""
    rate = entry["fx"]["usd_to_inr"]
    out: dict[str, float] = {}
    for category in entry["categories"]:
        key = _group_key(category, group_by)
        acc = out.get(key, 0.0)
        for account in category["accounts"]:
            value = account["balance"] * to_base(account["currency"], base, rate)
            acc += value if account["type"] == "asset" else -value
        out[key] = acc
    return out


def _entry_group_contributions(
    entry: dict[str, Any], base: str, group_by: str
) -> dict[str, float]:
    """Net external contribution (base currency) per group for one entry."""
    rate = entry["fx"]["usd_to_inr"]
    out: dict[str, float] = {}
    for category in entry["categories"]:
        key = _group_key(category, group_by)
        acc = out.get(key, 0.0)
        for account in category["accounts"]:
            contribution = account.get("contribution") or 0.0
            acc += contribution * to_base(account["currency"], base, rate)
        out[key] = acc
    return out


def net_worth_series_grouped(
    date_files: list[dict[str, Any]], base: str = "INR", group_by: str = "asset_class"
) -> dict[str, Any]:
    """Per-group end-of-day net-worth time series (spec §8, grouped trends).

    Returns ``{"keys": [...], "series": [{date, fx_cached, <key>: value, ...}]}``.
    Every row carries a value for each key seen across the range (0.0 when a
    group is absent that day) so the frontend renders stable, aligned lines.
    """
    rows: list[dict[str, Any]] = []
    keys: list[str] = []
    seen: set[str] = set()
    for date_file in date_files:
        if not date_file.get("entries"):
            continue
        eod = end_of_day_entry(date_file)
        values = _entry_group_values(eod, base, group_by)
        for key in values:
            if key not in seen:
                seen.add(key)
                keys.append(key)
        row: dict[str, Any] = {
            "date": date_file["date"],
            "fx_cached": bool(eod["fx"]["fx_cached"]),
        }
        for key, value in values.items():
            row[key] = round(value, 2)
        rows.append(row)

    rows.sort(key=lambda r: r["date"])
    keys.sort()
    for row in rows:
        for key in keys:
            row.setdefault(key, 0.0)
    return {"keys": keys, "series": rows}


# --- XIRR (money-weighted annualized return) --------------------------------


def _xnpv(rate: float, flows: list[tuple[date, float]]) -> float:
    """Net present value of dated cash flows at an annual ``rate``."""
    t0 = flows[0][0]
    total = 0.0
    for when, amount in flows:
        years = (when - t0).days / 365.0
        total += amount / (1.0 + rate) ** years
    return total


def xirr(
    flows: list[tuple[date, float]],
    *,
    low: float = -0.9999,
    high: float = 10.0,
    tol: float = 1e-7,
    max_iter: int = 200,
) -> Optional[float]:
    """Money-weighted annualized return for dated cash flows.

    ``flows`` are ``(date, amount)`` pairs with deposits negative and the
    terminal value positive. Solved by bisection. Returns the annual rate, or
    ``None`` when unsolvable (fewer than two flows, no sign change among
    amounts, or no root bracketed within ``[low, high]``).
    """
    flows = sorted(flows, key=lambda f: f[0])
    if len(flows) < 2:
        return None
    has_pos = any(amount > 0 for _, amount in flows)
    has_neg = any(amount < 0 for _, amount in flows)
    if not (has_pos and has_neg):
        return None

    f_low = _xnpv(low, flows)
    f_high = _xnpv(high, flows)
    if f_low == 0.0:
        return round(low, 6)
    if f_high == 0.0:
        return round(high, 6)
    if (f_low > 0) == (f_high > 0):
        return None  # root not bracketed in the search range

    lo, hi, f_lo = low, high, f_low
    for _ in range(max_iter):
        mid = (lo + hi) / 2.0
        f_mid = _xnpv(mid, flows)
        if abs(f_mid) < tol or (hi - lo) / 2.0 < tol:
            return round(mid, 6)
        if (f_mid > 0) == (f_lo > 0):
            lo, f_lo = mid, f_mid
        else:
            hi = mid
    return round((lo + hi) / 2.0, 6)


def _scope_xirr(
    dated_entries: list[tuple[date, dict[str, Any]]],
    value_fn,
    contrib_fn,
) -> Optional[float]:
    """XIRR for one scope: initial value out, contributions out, final value in."""
    if len(dated_entries) < 2:
        return None
    d0, e0 = dated_entries[0]
    v0 = value_fn(e0)
    if v0 <= 0:
        return None
    flows: list[tuple[date, float]] = [(d0, -v0)]
    for when, entry in dated_entries[1:-1]:
        contribution = contrib_fn(entry)
        if contribution:
            flows.append((when, -contribution))
    dn, en = dated_entries[-1]
    # Terminal value in, net of any same-day contribution (not a gain).
    flows.append((dn, value_fn(en) - contrib_fn(en)))
    return xirr(flows)


def xirr_metrics(date_files: list[dict[str, Any]], base: str = "INR") -> dict[str, Any]:
    """Overall + per-asset-class + per-category XIRR (spec: money-weighted return)."""
    dated: list[tuple[date, dict[str, Any]]] = []
    for date_file in date_files:
        if not date_file.get("entries"):
            continue
        dated.append(
            (date.fromisoformat(date_file["date"]), end_of_day_entry(date_file))
        )
    dated.sort(key=lambda p: p[0])

    result: dict[str, Any] = {
        "overall": None,
        "from_date": None,
        "by_asset_class": [],
        "by_category": [],
    }
    if len(dated) < 2:
        return result

    from_date = dated[0][0].isoformat()
    result["from_date"] = from_date
    result["overall"] = _scope_xirr(
        dated,
        value_fn=lambda e: net_worth(e, base),
        contrib_fn=lambda e: sum(
            _entry_group_contributions(e, base, "asset_class").values()
        ),
    )

    for group_by, out_key in (("asset_class", "by_asset_class"), ("category", "by_category")):
        keys: list[str] = []
        seen: set[str] = set()
        for _, entry in dated:
            for key in _entry_group_values(entry, base, group_by):
                if key not in seen:
                    seen.add(key)
                    keys.append(key)
        rows = []
        for key in sorted(keys):
            rate = _scope_xirr(
                dated,
                value_fn=lambda e, k=key, gb=group_by: _entry_group_values(e, base, gb).get(k, 0.0),
                contrib_fn=lambda e, k=key, gb=group_by: _entry_group_contributions(e, base, gb).get(k, 0.0),
            )
            rows.append({"key": key, "xirr": rate, "from_date": from_date})
        result[out_key] = rows

    return result


def attribution_metrics(
    date_files: list[dict[str, Any]], base: str = "INR"
) -> dict[str, Any]:
    """Split all-time net-worth change into deposits vs market gain.

    ``net_change = end - start`` decomposes into ``contributions`` (net external
    flows recorded after the first snapshot) plus ``market_gain`` (the residual
    attributable to market movement). ``market_gain_pct`` expresses the gain
    against the capital actually at work (start value + contributions).
    """
    dated: list[tuple[date, dict[str, Any]]] = []
    for date_file in date_files:
        if not date_file.get("entries"):
            continue
        dated.append(
            (date.fromisoformat(date_file["date"]), end_of_day_entry(date_file))
        )
    dated.sort(key=lambda p: p[0])

    result: dict[str, Any] = {
        "from_date": None,
        "start_net_worth": None,
        "end_net_worth": None,
        "net_change": None,
        "contributions": None,
        "market_gain": None,
        "market_gain_pct": None,
    }
    if len(dated) < 2:
        return result

    start_nw = net_worth(dated[0][1], base)
    end_nw = net_worth(dated[-1][1], base)
    contributions = 0.0
    for _, entry in dated[1:]:
        contributions += sum(
            _entry_group_contributions(entry, base, "asset_class").values()
        )

    net_change = end_nw - start_nw
    market_gain = net_change - contributions
    invested = start_nw + contributions

    result.update(
        {
            "from_date": dated[0][0].isoformat(),
            "start_net_worth": round(start_nw, 2),
            "end_net_worth": round(end_nw, 2),
            "net_change": round(net_change, 2),
            "contributions": round(contributions, 2),
            "market_gain": round(market_gain, 2),
            "market_gain_pct": round(market_gain / invested * 100, 2)
            if invested > 0
            else None,
        }
    )
    return result
