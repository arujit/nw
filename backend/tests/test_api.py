import os
from datetime import date

from app import db_io


def _valid_payload():
    return {
        "label": "End of day",
        "categories": [
            {"name": "Savings", "accounts": [
                {"name": "HDFC", "balance": 250000, "currency": "INR", "type": "asset"},
                {"name": "Marcus", "balance": 5000, "currency": "USD", "type": "asset"},
            ]},
            {"name": "Loans", "accounts": [
                {"name": "Home", "balance": 2200000, "currency": "INR", "type": "liability"},
            ]},
        ],
    }


def test_create_user_and_list(client):
    resp = client.post("/api/users", json={"username": "alice"})
    assert resp.status_code == 201
    assert resp.get_json() == {"username": "alice"}

    resp = client.get("/api/users")
    assert resp.get_json() == ["alice"]


def test_create_user_invalid(client):
    resp = client.post("/api/users", json={"username": "Alice!"})
    assert resp.status_code == 400
    assert "username" in resp.get_json()["fields"]


def test_create_duplicate_user(client):
    client.post("/api/users", json={"username": "alice"})
    resp = client.post("/api/users", json={"username": "alice"})
    assert resp.status_code == 400


def test_post_snapshot_creates_file(client, fixed_fx, db_dir):
    client.post("/api/users", json={"username": "alice"})
    resp = client.post("/api/users/alice/snapshots", json=_valid_payload())
    assert resp.status_code == 201
    entry = resp.get_json()
    assert entry["entry_id"]
    assert entry["fx"]["usd_to_inr"] == 83.72
    # 250000 + 5000*83.72 = 668600 assets ; net worth = 668600 - 2200000
    assert entry["summary"]["net_worth_inr"] == -1531400.00

    today = date.today().isoformat()
    path = os.path.join(str(db_dir), "alice", f"{today}.json")
    assert os.path.isfile(path)


def test_get_snapshot_by_date(client, fixed_fx):
    client.post("/api/users", json={"username": "alice"})
    client.post("/api/users/alice/snapshots", json=_valid_payload())
    today = date.today().isoformat()
    resp = client.get(f"/api/users/alice/snapshots/{today}")
    assert resp.status_code == 200
    assert resp.get_json()["date"] == today


def test_get_snapshot_missing_404(client):
    client.post("/api/users", json={"username": "alice"})
    resp = client.get("/api/users/alice/snapshots/2020-01-01")
    assert resp.status_code == 404


def test_put_snapshot_preserves_cached_fx(client, fixed_fx):
    client.post("/api/users", json={"username": "alice"})
    created = client.post("/api/users/alice/snapshots", json=_valid_payload()).get_json()
    today = date.today().isoformat()
    entry_id = created["entry_id"]
    original_rate = created["fx"]["usd_to_inr"]

    new_payload = {"label": "edited", "categories": [
        {"name": "Savings", "accounts": [
            {"name": "HDFC", "balance": 300000, "currency": "INR", "type": "asset"}]}]}
    resp = client.put(f"/api/users/alice/snapshots/{today}/{entry_id}", json=new_payload)
    assert resp.status_code == 200
    updated = resp.get_json()
    # FX rate unchanged (never re-fetched on edit)
    assert updated["fx"]["usd_to_inr"] == original_rate
    assert updated["summary"]["net_worth_inr"] == 300000.00
    assert updated["label"] == "edited"


def test_delete_last_entry_removes_file(client, fixed_fx, db_dir):
    client.post("/api/users", json={"username": "alice"})
    created = client.post("/api/users/alice/snapshots", json=_valid_payload()).get_json()
    today = date.today().isoformat()

    resp = client.delete(f"/api/users/alice/snapshots/{today}/{created['entry_id']}")
    assert resp.status_code == 204

    path = os.path.join(str(db_dir), "alice", f"{today}.json")
    assert not os.path.isfile(path)
    assert client.get(f"/api/users/alice/snapshots/{today}").status_code == 404


def test_delete_one_of_many_keeps_file(client, fixed_fx):
    client.post("/api/users", json={"username": "alice"})
    e1 = client.post("/api/users/alice/snapshots", json=_valid_payload()).get_json()
    client.post("/api/users/alice/snapshots", json=_valid_payload())
    today = date.today().isoformat()

    client.delete(f"/api/users/alice/snapshots/{today}/{e1['entry_id']}")
    remaining = client.get(f"/api/users/alice/snapshots/{today}").get_json()
    assert len(remaining["entries"]) == 1


def test_non_canonical_date_returns_400(client, fixed_fx):
    client.post("/api/users", json={"username": "alice"})
    for bad_date in ("20260809", "2026-W32-1"):
        payload = dict(_valid_payload(), date=bad_date)
        resp = client.post("/api/users/alice/snapshots", json=payload)
        assert resp.status_code == 400, bad_date
        assert "date" in resp.get_json()["fields"]


def test_invalid_balance_returns_400(client, fixed_fx):
    client.post("/api/users", json={"username": "alice"})
    payload = {"categories": [{"name": "C", "accounts": [
        {"name": "a", "balance": "abc", "currency": "INR", "type": "asset"}]}]}
    resp = client.post("/api/users/alice/snapshots", json=payload)
    assert resp.status_code == 400
    assert resp.get_json()["error"] == "Validation failed"
    assert "categories[0].accounts[0].balance" in resp.get_json()["fields"]


def test_snapshot_offline_first_entry_503(client, monkeypatch):
    from app import fx_service

    client.post("/api/users", json={"username": "alice"})
    monkeypatch.setattr(fx_service.requests, "get",
                        lambda *a, **k: (_ for _ in ()).throw(RuntimeError("down")))
    resp = client.post("/api/users/alice/snapshots", json=_valid_payload())
    assert resp.status_code == 503
    assert resp.get_json()["error"] == "FX rate unavailable and no cached rate found"


def test_analytics_trend_growth_allocation(client, fixed_fx):
    client.post("/api/users", json={"username": "alice"})
    client.post("/api/users/alice/snapshots", json=_valid_payload())
    today = date.today().isoformat()

    trend = client.get("/api/users/alice/analytics/trend").get_json()
    assert trend["currency"] == "INR"
    assert trend["series"][0]["date"] == today

    alloc = client.get("/api/users/alice/analytics/allocation").get_json()
    assert alloc["date"] == today
    assert alloc["total_liabilities"] == 2200000.00

    growth = client.get("/api/users/alice/analytics/growth").get_json()
    assert growth["current"] is not None
    assert growth["mom"] is None


def test_analytics_bad_currency_400(client):
    client.post("/api/users", json={"username": "alice"})
    resp = client.get("/api/users/alice/analytics/trend?currency=EUR")
    assert resp.status_code == 400


def test_fx_rate_endpoint(client, monkeypatch):
    from app import fx_service
    from tests.helpers import FakeResponse

    monkeypatch.setattr(fx_service.requests, "get",
                        lambda *a, **k: FakeResponse({"rates": {"INR": 83.72}}))
    resp = client.get("/api/fx/rate")
    assert resp.status_code == 200
    body = resp.get_json()
    assert body["usd_to_inr"] == 83.72
    assert body["source"] == "frankfurter"


def test_fx_rate_endpoint_503(client, monkeypatch):
    from app import fx_service

    monkeypatch.setattr(fx_service.requests, "get",
                        lambda *a, **k: (_ for _ in ()).throw(RuntimeError("down")))
    resp = client.get("/api/fx/rate")
    assert resp.status_code == 503


# --- Path traversal guards (security) ---


def test_traversal_user_snapshots_list_400(client):
    resp = client.get("/api/users/../snapshots")
    assert resp.status_code == 400


def test_traversal_user_post_snapshot_400(client, fixed_fx):
    resp = client.post("/api/users/../snapshots", json=_valid_payload())
    assert resp.status_code == 400


def test_traversal_user_get_snapshot_400(client):
    resp = client.get("/api/users/../snapshots/2026-08-09")
    assert resp.status_code == 400


def test_traversal_date_path_get_400(client):
    client.post("/api/users", json={"username": "alice"})
    # ".." is a single path segment; must be rejected as an invalid date.
    resp = client.get("/api/users/alice/snapshots/..")
    assert resp.status_code == 400


def test_traversal_date_put_delete_400(client, fixed_fx):
    client.post("/api/users", json={"username": "alice"})
    put = client.put("/api/users/alice/snapshots/../x", json=_valid_payload())
    assert put.status_code in (400, 404)
    delete = client.delete("/api/users/../snapshots/2026-08-09/x")
    assert delete.status_code == 400


def test_traversal_analytics_date_query_400(client):
    client.post("/api/users", json={"username": "alice"})
    resp = client.get("/api/users/alice/analytics/allocation?date=../../../etc/passwd")
    assert resp.status_code == 400


def test_traversal_analytics_user_400(client):
    resp = client.get("/api/users/../analytics/trend")
    assert resp.status_code == 400


def test_traversal_does_not_write_outside_root(client, fixed_fx, db_dir, tmp_path):
    # An escaping user must not create any file above the DB root.
    before = set(os.listdir(str(tmp_path)))
    resp = client.post("/api/users/../evil/snapshots", json=_valid_payload())
    # Rejected by validation (400) or unmatched route (404); either way safe.
    assert resp.status_code in (400, 404)
    after = set(os.listdir(str(tmp_path)))
    assert before == after
