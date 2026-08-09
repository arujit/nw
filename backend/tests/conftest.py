import pytest

from app import create_app
from app import fx_service


@pytest.fixture
def db_dir(tmp_path, monkeypatch):
    """Point the DB root at a temp directory for each test."""
    root = tmp_path / "db"
    root.mkdir()
    monkeypatch.setenv("NW_DB_PATH", str(root))
    return root


@pytest.fixture(autouse=True)
def _block_network(monkeypatch):
    """Guarantee no real FX network call escapes a test.

    Individual FX tests override this by re-patching ``fx_service.requests.get``
    or ``fx_service.get_rate``.
    """

    def _boom(*args, **kwargs):  # pragma: no cover - safety net
        raise RuntimeError("network access is not allowed in tests")

    monkeypatch.setattr(fx_service.requests, "get", _boom)


@pytest.fixture
def app(db_dir):
    return create_app()


@pytest.fixture
def client(app):
    return app.test_client()


@pytest.fixture
def fixed_fx(monkeypatch):
    """Make ``fx_service.get_rate`` return a deterministic frankfurter rate."""

    def _fake(target_date, user=None):
        return {
            "usd_to_inr": 83.72,
            "source": "frankfurter",
            "fx_cached": False,
            "fetched_at": "2026-08-09T09:14:57+05:30",
        }

    # Patch the reference used inside the snapshots route module too.
    monkeypatch.setattr(fx_service, "get_rate", _fake)
    from app.routes import snapshots as snapshots_route

    monkeypatch.setattr(snapshots_route.fx_service, "get_rate", _fake)
    return _fake
