from datetime import date, timedelta

from app import validators


def test_valid_username():
    assert validators.validate_username("alice_1-2") == {}


def test_invalid_username_chars():
    assert "username" in validators.validate_username("Alice!")


def test_invalid_username_length():
    assert "username" in validators.validate_username("")
    assert "username" in validators.validate_username("x" * 41)


def test_date_future_rejected():
    future = (date.today() + timedelta(days=2)).isoformat()
    assert "date" in validators.validate_date(future)


def test_date_tomorrow_allowed_tolerance():
    # +1 day is tolerated for UTC-server / positive-offset-user clock skew.
    tomorrow = (date.today() + timedelta(days=1)).isoformat()
    assert validators.validate_date(tomorrow) == {}


def test_date_bad_format_rejected():
    assert "date" in validators.validate_date("2026/01/01")


def test_date_non_canonical_iso_rejected():
    # 3.11 fromisoformat accepts these, but list_dates can't surface them.
    assert "date" in validators.validate_date("20260809")
    assert "date" in validators.validate_date("2026-W32-1")


def test_date_today_ok():
    assert validators.validate_date(date.today().isoformat()) == {}


def test_snapshot_requires_non_empty_categories():
    assert "categories" in validators.validate_snapshot({"categories": []})
    assert "categories" in validators.validate_snapshot({})


def test_snapshot_negative_balance():
    payload = {"categories": [{"name": "C", "accounts": [
        {"name": "a", "balance": -5, "currency": "INR", "type": "asset"}]}]}
    fields = validators.validate_snapshot(payload)
    assert fields["categories[0].accounts[0].balance"] == "must be a non-negative number"


def test_snapshot_non_numeric_balance():
    payload = {"categories": [{"name": "C", "accounts": [
        {"name": "a", "balance": "abc", "currency": "INR", "type": "asset"}]}]}
    fields = validators.validate_snapshot(payload)
    assert "categories[0].accounts[0].balance" in fields


def test_snapshot_bool_balance_rejected():
    payload = {"categories": [{"name": "C", "accounts": [
        {"name": "a", "balance": True, "currency": "INR", "type": "asset"}]}]}
    fields = validators.validate_snapshot(payload)
    assert "categories[0].accounts[0].balance" in fields


def test_snapshot_bad_currency_and_type():
    payload = {"categories": [{"name": "C", "accounts": [
        {"name": "a", "balance": 10, "currency": "EUR", "type": "cash"}]}]}
    fields = validators.validate_snapshot(payload)
    assert "categories[0].accounts[0].currency" in fields
    assert "categories[0].accounts[0].type" in fields


def test_snapshot_valid():
    payload = {"categories": [{"name": "Savings", "accounts": [
        {"name": "HDFC", "balance": 250000, "currency": "INR", "type": "asset"}]}]}
    assert validators.validate_snapshot(payload) == {}
