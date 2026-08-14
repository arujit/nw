"""Tests for asset-class tagging, grouped trends, and XIRR."""

import math
from datetime import date

import pytest

from app import analytics, asset_class, validators
from tests.helpers import account, category, make_entry


# --- asset_class defaulting -------------------------------------------------


def test_default_asset_class_by_name():
    assert asset_class.default_asset_class("Bank Savings Account") == "cash"
    assert asset_class.default_asset_class("Equities") == "equity"
    assert asset_class.default_asset_class("Combined Indian MF in Grow") == "equity"
    assert asset_class.default_asset_class("RSUs with Foreign Equities") == "equity"
    assert asset_class.default_asset_class("Debt Income") == "debt"
    assert asset_class.default_asset_class("Real Estate") == "real_estate"
    assert asset_class.default_asset_class("Credit Card") == "liability"
    assert asset_class.default_asset_class("Crypto Wallet") == "crypto"
    assert asset_class.default_asset_class("Gold ETF") == "commodities"


def test_default_asset_class_fallback_all_liability():
    accts = [account("x", 100, "INR", "liability")]
    assert asset_class.default_asset_class("Mystery", accts) == "liability"
    assert asset_class.default_asset_class("Mystery") == "equity"


def test_resolve_prefers_explicit_valid_tag():
    cat = {"name": "Bank Savings", "asset_class": "crypto", "accounts": []}
    assert asset_class.resolve_asset_class(cat) == "crypto"
    bad = {"name": "Bank Savings", "asset_class": "nonsense", "accounts": []}
    assert asset_class.resolve_asset_class(bad) == "cash"


# --- validators -------------------------------------------------------------


def _payload(category_extra=None, account_extra=None):
    acc = {"name": "a", "balance": 100, "currency": "INR", "type": "asset"}
    if account_extra:
        acc.update(account_extra)
    cat = {"name": "C", "accounts": [acc]}
    if category_extra:
        cat.update(category_extra)
    return {"categories": [cat]}


def test_validator_accepts_valid_asset_class_and_contribution():
    assert validators.validate_snapshot(
        _payload({"asset_class": "equity"}, {"contribution": -500.0})
    ) == {}


def test_validator_rejects_bad_asset_class():
    fields = validators.validate_snapshot(_payload({"asset_class": "bogus"}))
    assert "categories[0].asset_class" in fields


def test_validator_rejects_non_numeric_contribution():
    fields = validators.validate_snapshot(_payload(account_extra={"contribution": "x"}))
    assert "categories[0].accounts[0].contribution" in fields
    fields = validators.validate_snapshot(
        _payload(account_extra={"contribution": True})
    )
    assert "categories[0].accounts[0].contribution" in fields


# --- allocation by asset class ----------------------------------------------


def test_allocation_by_asset_class_merges_categories():
    cats = [
        category("Bank Savings", [account("SBI", 250000, "INR", "asset")]),
        category("Equities", [account("MF", 500000, "INR", "asset")]),
        category("RSUs", [account("RSU", 250000, "INR", "asset")]),
        category("Credit Card", [account("HDFC CC", 20000, "INR", "liability")]),
    ]
    entry = make_entry("e", "2026-08-09T18:00:00+05:30", cats)
    breakdown = analytics.allocation_breakdown(entry, "INR")
    by_class = {c["asset_class"]: c for c in breakdown["by_asset_class"]}
    # Equities + RSUs both map to equity -> merged.
    assert by_class["equity"]["value"] == pytest.approx(750000.00)
    assert by_class["equity"]["pct"] == pytest.approx(75.0)
    assert by_class["cash"]["pct"] == pytest.approx(25.0)
    assert by_class["liability"]["pct"] is None
    assert by_class["liability"]["value"] == pytest.approx(-20000.00)


# --- grouped series ---------------------------------------------------------


def _df(d, entries):
    return {"user": "alice", "date": d, "entries": entries}


def test_net_worth_series_grouped_backfills_missing_keys():
    files = [
        _df("2026-08-09", [make_entry("a", "2026-08-09T18:00:00+05:30", [
            category("Bank", [account("SBI", 100, "INR", "asset")]),
        ])]),
        _df("2026-08-10", [make_entry("b", "2026-08-10T18:00:00+05:30", [
            category("Bank", [account("SBI", 120, "INR", "asset")]),
            category("Equities", [account("MF", 300, "INR", "asset")]),
        ])]),
    ]
    grouped = analytics.net_worth_series_grouped(files, "INR", "asset_class")
    assert grouped["keys"] == ["cash", "equity"]
    first, second = grouped["series"]
    assert first["cash"] == pytest.approx(100.0)
    assert first["equity"] == pytest.approx(0.0)  # backfilled
    assert second["equity"] == pytest.approx(300.0)


# --- XIRR -------------------------------------------------------------------


def test_xirr_one_year_double():
    # -100 today, +200 in exactly 365 days -> 100% annual return.
    flows = [(date(2025, 1, 1), -100.0), (date(2026, 1, 1), 200.0)]
    assert analytics.xirr(flows) == pytest.approx(1.0, abs=1e-4)


def test_xirr_flat_is_zero():
    flows = [(date(2025, 1, 1), -100.0), (date(2026, 1, 1), 100.0)]
    assert analytics.xirr(flows) == pytest.approx(0.0, abs=1e-4)


def test_xirr_none_without_sign_change():
    flows = [(date(2025, 1, 1), -100.0), (date(2026, 1, 1), -50.0)]
    assert analytics.xirr(flows) is None
    assert analytics.xirr([(date(2025, 1, 1), -100.0)]) is None


def test_xirr_metrics_flat_growth_matches_cagr():
    # No contributions: net worth grows 100 -> 200 over a year => ~100% overall.
    files = [
        _df("2025-01-01", [make_entry("a", "2025-01-01T18:00:00+05:30", [
            category("Equities", [account("MF", 100, "INR", "asset")]),
        ])]),
        _df("2026-01-01", [make_entry("b", "2026-01-01T18:00:00+05:30", [
            category("Equities", [account("MF", 200, "INR", "asset")]),
        ])]),
    ]
    metrics = analytics.xirr_metrics(files, "INR")
    assert metrics["overall"] == pytest.approx(1.0, abs=1e-3)
    eq = {r["key"]: r for r in metrics["by_asset_class"]}["equity"]
    assert eq["xirr"] == pytest.approx(1.0, abs=1e-3)
    assert metrics["from_date"] == "2025-01-01"


def test_xirr_metrics_contribution_excluded_from_return():
    # Start 100, deposit 100 mid-period, end 200 => no market gain => ~0%.
    files = [
        _df("2025-01-01", [make_entry("a", "2025-01-01T18:00:00+05:30", [
            category("Equities", [account("MF", 100, "INR", "asset")]),
        ])]),
        _df("2025-07-01", [make_entry("b", "2025-07-01T18:00:00+05:30", [
            category("Equities", [account("MF", 200, "INR", "asset", )]),
        ])]),
    ]
    # Add a contribution on the second snapshot.
    files[1]["entries"][0]["categories"][0]["accounts"][0]["contribution"] = 100.0
    metrics = analytics.xirr_metrics(files, "INR")
    assert metrics["overall"] == pytest.approx(0.0, abs=1e-2)


def test_xirr_metrics_single_snapshot_returns_none():
    files = [_df("2026-08-14", [make_entry("a", "2026-08-14T18:00:00+05:30", [
        category("Equities", [account("MF", 100, "INR", "asset")]),
    ])])]
    metrics = analytics.xirr_metrics(files, "INR")
    assert metrics["overall"] is None
    assert metrics["by_asset_class"] == []


# --- attribution ------------------------------------------------------------


def test_attribution_splits_contributions_from_market_gain():
    files = [
        _df("2025-01-01", [make_entry("a", "2025-01-01T18:00:00+05:30", [
            category("Equities", [account("MF", 1000, "INR", "asset")]),
        ])]),
        _df("2025-07-01", [make_entry("b", "2025-07-01T18:00:00+05:30", [
            category("Equities", [account("MF", 1500, "INR", "asset")]),
        ])]),
    ]
    # Deposited 300 on the second snapshot; the other 200 of the +500 is market.
    files[1]["entries"][0]["categories"][0]["accounts"][0]["contribution"] = 300.0
    m = analytics.attribution_metrics(files, "INR")
    assert m["net_change"] == pytest.approx(500.0)
    assert m["contributions"] == pytest.approx(300.0)
    assert m["market_gain"] == pytest.approx(200.0)
    # invested = start 1000 + contributions 300 = 1300; 200/1300 ~ 15.38%
    assert m["market_gain_pct"] == pytest.approx(15.38, abs=0.02)


def test_attribution_single_snapshot_is_null():
    files = [_df("2026-08-14", [make_entry("a", "2026-08-14T18:00:00+05:30", [
        category("Equities", [account("MF", 100, "INR", "asset")]),
    ])])]
    m = analytics.attribution_metrics(files, "INR")
    assert m["net_change"] is None
    assert m["market_gain"] is None
