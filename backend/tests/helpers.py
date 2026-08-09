"""Shared test helpers."""


class FakeResponse:
    def __init__(self, json_data, status_code=200):
        self._json = json_data
        self.status_code = status_code

    def raise_for_status(self):
        if self.status_code >= 400:
            raise RuntimeError(f"HTTP {self.status_code}")

    def json(self):
        return self._json


def make_entry(entry_id, timestamp, categories, usd_to_inr=83.72, fx_cached=False):
    from app import analytics

    return {
        "entry_id": entry_id,
        "timestamp": timestamp,
        "label": "",
        "fx": {
            "usd_to_inr": usd_to_inr,
            "fetched_at": timestamp,
            "source": "cached" if fx_cached else "frankfurter",
            "fx_cached": fx_cached,
        },
        "categories": categories,
        "summary": analytics.compute_summary(categories, usd_to_inr),
    }


def account(name, balance, currency, acc_type):
    return {"name": name, "balance": balance, "currency": currency, "type": acc_type}


def category(name, accounts):
    return {"name": name, "accounts": accounts}
