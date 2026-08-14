import io
import json

import pytest

from app import db_io, mf_service
from casparser.exceptions import IncorrectPasswordError


def _fake_cas():
    """A sanitized-shape CAS parse result (mirrors casparser model_dump JSON).

    Numeric fields are strings (as pydantic emits in JSON mode) to exercise
    ``mf_service`` coercion. Includes investor PII to prove it is dropped.
    """
    return {
        "statement_period": {"from": "2023-01-01", "to": "2023-12-31"},
        "cas_type": "DETAILED",
        "file_type": "CAMS",
        "folios": [
            {
                "folio": "1234567 / 89",
                "amc": "X AMC",
                "PAN": "ABCDE1234F",
                "schemes": [
                    {
                        "scheme": "Foo Equity Fund - Direct Growth",
                        "rta_code": "R1",
                        "rta": "CAMS",
                        "type": "EQUITY",
                        "isin": "INF001",
                        "amfi": "120503",
                        "open": "0",
                        "close": "100.5",
                        "close_calculated": "100.5",
                        "valuation": {
                            "date": "2023-12-31",
                            "nav": "45.67",
                            "cost": "4000",
                            "value": "4589.84",
                        },
                        "transactions": [],
                    },
                    {
                        "scheme": "Bar Debt Fund - Direct Growth",
                        "rta_code": "R2",
                        "rta": "KFIN",
                        "type": "DEBT",
                        "isin": "INF002",
                        "amfi": "999999",
                        "open": "0",
                        "close": "50",
                        "close_calculated": "50",
                        "valuation": {
                            "date": "2023-12-31",
                            "nav": "20",
                            "cost": "900",
                            "value": "1000",
                        },
                        "transactions": [],
                    },
                ],
            }
        ],
        "investor_info": {
            "name": "John Doe",
            "email": "john@example.com",
            "address": "123 Example Street",
            "mobile": "9998887776",
        },
        "parse_warnings": [],
    }


@pytest.fixture
def mock_cas(monkeypatch):
    monkeypatch.setattr(
        mf_service.casparser, "read_cas_pdf", lambda *a, **k: _fake_cas()
    )


def _post(client, user="alice", password="secret", **form):
    data = {
        "file": (io.BytesIO(b"%PDF-1.4 fake"), "statement.pdf"),
        "password": password,
        **form,
    }
    return client.post(
        f"/api/users/{user}/mf/import-cas",
        data=data,
        content_type="multipart/form-data",
    )


def test_holdings_map_to_accounts_with_holding_object(client, db_dir, fixed_fx, mock_cas):
    db_io.create_user("alice")
    resp = _post(client)
    assert resp.status_code == 201
    body = resp.get_json()

    categories = body["entry"]["categories"]
    assert len(categories) == 1
    assert categories[0]["name"] == "Mutual Funds"
    accounts = categories[0]["accounts"]
    assert len(accounts) == 2

    foo = accounts[0]
    assert foo["name"] == "Foo Equity Fund - Direct Growth"
    assert foo["balance"] == pytest.approx(4589.84)
    assert foo["currency"] == "INR"
    assert foo["type"] == "asset"
    h = foo["holding"]
    assert h["amfi_code"] == "120503"
    assert h["isin"] == "INF001"
    assert h["units"] == pytest.approx(100.5)
    assert h["nav"] == pytest.approx(45.67)
    assert h["nav_date"] == "2023-12-31"
    assert h["cost"] == pytest.approx(4000)
    assert h["scheme_type"] == "EQUITY"

    assert body["imported"]["schemes"] == 2
    assert body["imported"]["total_value_inr"] == pytest.approx(5589.84)
    assert body["imported"]["statement_period"] == {
        "from": "2023-01-01",
        "to": "2023-12-31",
    }


def test_dump_and_response_are_sanitized_and_folio_masked(client, db_dir, fixed_fx, mock_cas):
    db_io.create_user("alice")
    resp = _post(client)
    assert resp.status_code == 201
    body = resp.get_json()

    # Folio masked to last 4 in the API response.
    holding = body["entry"]["categories"][0]["accounts"][0]["holding"]
    assert holding["folio"] == "****6789"

    # No PII anywhere in the serialized response.
    raw_resp = json.dumps(body)
    for secret in ("ABCDE1234F", "john@example.com", "John Doe", "9998887776", "secret"):
        assert secret not in raw_resp

    # The persisted dump file is sanitized and folio-masked.
    dump_path = body["dump_path"]
    assert dump_path.endswith("/mf-cas/2023-12-31.json")
    with open(dump_path, "r", encoding="utf-8") as fh:
        dump_text = fh.read()
    dump = json.loads(dump_text)
    assert "investor_info" not in dump
    for secret in ("ABCDE1234F", "john@example.com", "John Doe", "9998887776", "1234567"):
        assert secret not in dump_text
    assert dump["holdings"][0]["folio"] == "****6789"


def test_bad_password_returns_422(client, db_dir, fixed_fx, monkeypatch):
    db_io.create_user("alice")

    def _raise(*a, **k):
        raise IncorrectPasswordError("wrong password")

    monkeypatch.setattr(mf_service.casparser, "read_cas_pdf", _raise)
    resp = _post(client, password="wrong")
    assert resp.status_code == 422
    # Error message must not echo the supplied password.
    assert "wrong" not in resp.get_json()["error"]


def test_snapshot_entry_created_with_summary(client, db_dir, fixed_fx, mock_cas):
    db_io.create_user("alice")
    resp = _post(client)
    assert resp.status_code == 201
    entry = resp.get_json()["entry"]

    summary = entry["summary"]
    assert summary["net_worth_inr"] == pytest.approx(5589.84)
    assert summary["total_assets_inr"] == pytest.approx(5589.84)
    assert summary["total_liabilities_inr"] == pytest.approx(0.0)
    assert summary["net_worth_usd"] == pytest.approx(round(5589.84 / 83.72, 2))

    # Persisted under the statement's `to` date and retrievable.
    get = client.get("/api/users/alice/snapshots/2023-12-31")
    assert get.status_code == 200
    stored = get.get_json()
    assert stored["entries"][0]["entry_id"] == entry["entry_id"]


def test_group_by_type_splits_categories(client, db_dir, fixed_fx, mock_cas):
    db_io.create_user("alice")
    resp = _post(client, group_by="type")
    assert resp.status_code == 201
    categories = resp.get_json()["entry"]["categories"]
    names = {c["name"] for c in categories}
    assert names == {"Mutual Funds - EQUITY", "Mutual Funds - DEBT"}


def test_missing_file_returns_400(client, db_dir, fixed_fx):
    db_io.create_user("alice")
    resp = client.post(
        "/api/users/alice/mf/import-cas",
        data={"password": "secret"},
        content_type="multipart/form-data",
    )
    assert resp.status_code == 400


def test_missing_password_returns_400(client, db_dir, fixed_fx):
    db_io.create_user("alice")
    resp = client.post(
        "/api/users/alice/mf/import-cas",
        data={"file": (io.BytesIO(b"%PDF-1.4 fake"), "statement.pdf")},
        content_type="multipart/form-data",
    )
    assert resp.status_code == 400
