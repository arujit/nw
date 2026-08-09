import pytest

from app import analytics, db_io, fx_service
from tests.helpers import FakeResponse, account, category, make_entry


def _single(balance, currency, acc_type):
    return [category("C", [account("a", balance, currency, acc_type)])]


def test_usd_account_converts_to_inr_correctly():
    entry = make_entry("id", "2026-08-09T09:00:00+05:30",
                       _single(100, "USD", "asset"), usd_to_inr=83.72)
    assert analytics.net_worth(entry, "INR") == pytest.approx(8372.00)


def test_inr_account_no_conversion():
    entry = make_entry("id", "2026-08-09T09:00:00+05:30",
                       _single(50000, "INR", "asset"), usd_to_inr=83.72)
    assert analytics.net_worth(entry, "INR") == pytest.approx(50000.00)


def test_liability_subtracts_from_net_worth():
    cats = [category("C", [
        account("asset", 100, "INR", "asset"),
        account("debt", 30, "INR", "liability"),
    ])]
    entry = make_entry("id", "2026-08-09T09:00:00+05:30", cats, usd_to_inr=83.72)
    assert analytics.net_worth(entry, "INR") == pytest.approx(70.00)


def test_net_worth_usd_conversion():
    summary = analytics.compute_summary(_single(83720, "INR", "asset"), 83.72)
    # net_worth_inr / usd_to_inr, rounded to 2 decimals
    assert summary["net_worth_inr"] == pytest.approx(83720.00)
    assert summary["net_worth_usd"] == pytest.approx(1000.00)


def test_fx_cached_fallback_uses_last_known_rate(db_dir, monkeypatch):
    # Seed a verified (non-cached) prior entry with a known rate.
    db_io.create_user("alice")
    entry = make_entry("e1", "2026-08-01T09:00:00+05:30",
                       _single(1000, "INR", "asset"), usd_to_inr=80.0, fx_cached=False)
    db_io.write_date_file("alice", "2026-08-01",
                          {"user": "alice", "date": "2026-08-01", "entries": [entry]})

    # Both providers fail -> should fall back to cached rate.
    monkeypatch.setattr(fx_service.requests, "get",
                        lambda *a, **k: (_ for _ in ()).throw(RuntimeError("down")))

    result = fx_service.get_rate("2026-08-01", user="alice")
    assert result["usd_to_inr"] == 80.0
    assert result["source"] == "cached"
    assert result["fx_cached"] is True


def test_fx_offline_first_entry_raises_503(db_dir, monkeypatch):
    monkeypatch.setattr(fx_service.requests, "get",
                        lambda *a, **k: (_ for _ in ()).throw(RuntimeError("down")))
    with pytest.raises(fx_service.FxUnavailable):
        fx_service.get_rate("2026-08-01", user="nobody")


def test_frankfurter_latest_used_for_today(db_dir, monkeypatch):
    from datetime import date

    today = date.today().isoformat()

    def fake_get(url, params=None, timeout=None):
        assert "latest" in url
        return FakeResponse({"amount": 1, "base": "USD", "date": today,
                             "rates": {"INR": 83.72}})

    monkeypatch.setattr(fx_service.requests, "get", fake_get)
    result = fx_service.get_rate(today)
    assert result["usd_to_inr"] == 83.72
    assert result["source"] == "frankfurter"
    assert result["fx_cached"] is False


def test_opener_fallback_for_today(db_dir, monkeypatch):
    from datetime import date

    today = date.today().isoformat()

    def fake_get(url, params=None, timeout=None):
        if "open.er-api" in url or "/v6/latest/" in url:
            return FakeResponse({"base_code": "USD", "rates": {"INR": 84.10}})
        raise RuntimeError("frankfurter down")

    monkeypatch.setattr(fx_service.requests, "get", fake_get)
    result = fx_service.get_rate(today)
    assert result["usd_to_inr"] == 84.10
    assert result["source"] == "open.er-api"
