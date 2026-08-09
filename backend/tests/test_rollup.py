import pytest

from app import analytics, validators
from tests.helpers import account, category, make_entry


def test_multi_currency_category_rollup():
    cats = [category("Savings", [
        account("HDFC", 250000, "INR", "asset"),
        account("Marcus", 5000, "USD", "asset"),
    ])]
    summary = analytics.compute_summary(cats, 83.72)
    # 250000 + 5000*83.72 = 250000 + 418600 = 668600
    assert summary["total_assets_inr"] == pytest.approx(668600.00)
    assert summary["net_worth_inr"] == pytest.approx(668600.00)


def test_multiple_categories_sum():
    cats = [
        category("Savings", [account("s", 100, "INR", "asset")]),
        category("Equity", [account("e", 10, "USD", "asset")]),
        category("Loans", [account("l", 50, "INR", "liability")]),
    ]
    summary = analytics.compute_summary(cats, 80.0)
    # assets: 100 + 800 = 900 ; liabilities: 50 ; net: 850
    assert summary["total_assets_inr"] == pytest.approx(900.00)
    assert summary["total_liabilities_inr"] == pytest.approx(50.00)
    assert summary["net_worth_inr"] == pytest.approx(850.00)


def test_empty_category_excluded():
    # A category with zero accounts is rejected at validation time.
    payload = {"categories": [{"name": "Empty", "accounts": []}]}
    fields = validators.validate_snapshot(payload)
    assert "categories[0].accounts" in fields


def test_all_liabilities():
    cats = [category("Loans", [account("home", 2200000, "INR", "liability")])]
    summary = analytics.compute_summary(cats, 83.72)
    assert summary["total_assets_inr"] == 0.0
    assert summary["net_worth_inr"] == pytest.approx(-2200000.00)
