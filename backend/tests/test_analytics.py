import pytest

from app import analytics
from tests.helpers import account, category, make_entry


def test_zero_rate_raises_not_zero_division():
    cats = [category("C", [account("a", 100, "USD", "asset")])]
    with pytest.raises(ValueError):
        analytics.compute_summary(cats, 0)
    with pytest.raises(ValueError):
        analytics.to_base("USD", "INR", 0)
    with pytest.raises(ValueError):
        analytics.to_base("INR", "USD", None)


def _df(date, entries):
    return {"user": "alice", "date": date, "entries": entries}


def _asset(balance):
    return [category("C", [account("a", balance, "INR", "asset")])]


def test_end_of_day_selection():
    entries = [
        make_entry("m", "2026-08-09T09:00:00+05:30", _asset(100)),
        make_entry("n", "2026-08-09T12:00:00+05:30", _asset(200)),
        make_entry("e", "2026-08-09T18:00:00+05:30", _asset(300)),
    ]
    date_file = _df("2026-08-09", entries)
    eod = analytics.end_of_day_entry(date_file)
    assert eod["entry_id"] == "e"

    series = analytics.net_worth_series([date_file], "INR")
    assert series[0]["net_worth"] == pytest.approx(300.00)


def test_mom_nearest_date_window():
    # current 2026-08-09; prior candidate within 28-31 days is 2026-07-10.
    files = [
        _df("2026-07-10", [make_entry("a", "2026-07-10T18:00:00+05:30", _asset(500))]),
        _df("2026-06-01", [make_entry("b", "2026-06-01T18:00:00+05:30", _asset(400))]),
        _df("2026-08-09", [make_entry("c", "2026-08-09T18:00:00+05:30", _asset(650))]),
    ]
    metrics = analytics.growth_metrics(files, "INR")
    assert metrics["current"] == pytest.approx(650.00)
    # MoM uses 2026-07-10 (in the 28-31d window), not 2026-06-01.
    assert metrics["mom"]["value"] == pytest.approx(150.00)
    assert metrics["mom"]["pct"] == pytest.approx(30.0)


def test_mom_null_when_no_prior_data():
    files = [_df("2026-08-09", [make_entry("c", "2026-08-09T18:00:00+05:30", _asset(650))])]
    metrics = analytics.growth_metrics(files, "INR")
    assert metrics["mom"] is None
    assert metrics["yoy"] is None
    assert metrics["current"] == pytest.approx(650.00)


def test_allocation_breakdown_pct_and_liabilities():
    cats = [
        category("Savings", [account("HDFC", 250000, "INR", "asset")]),
        category("Equity", [account("Z", 750000, "INR", "asset")]),
        category("Loans", [account("Home", 200000, "INR", "liability")]),
    ]
    entry = make_entry("e", "2026-08-09T18:00:00+05:30", cats)
    breakdown = analytics.allocation_breakdown(entry, "INR")
    assert breakdown["total_assets"] == pytest.approx(1000000.00)
    assert breakdown["total_liabilities"] == pytest.approx(200000.00)
    assert breakdown["net_worth"] == pytest.approx(800000.00)

    by_cat = {c["name"]: c for c in breakdown["by_category"]}
    assert by_cat["Savings"]["pct"] == pytest.approx(25.0)
    assert by_cat["Equity"]["pct"] == pytest.approx(75.0)
    assert by_cat["Loans"]["pct"] is None
    assert by_cat["Loans"]["value"] == pytest.approx(-200000.00)
