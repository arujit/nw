"""Input validation (spec §10).

Each validator returns a ``dict`` mapping a field path to an error message.
An empty dict means the input is valid. Routes translate a non-empty result
into a structured 400 response::

    {"error": "Validation failed", "fields": {"account.balance": "..."}}
"""

import math
import re
from datetime import date, timedelta

from .db_io import _DATE_RE

USERNAME_RE = re.compile(r"^[a-z0-9_-]+$")
CURRENCIES = ("INR", "USD")
ACCOUNT_TYPES = ("asset", "liability")


def validate_username(username: object) -> dict[str, str]:
    fields: dict[str, str] = {}
    if (
        not isinstance(username, str)
        or not USERNAME_RE.match(username)
        or not (1 <= len(username) <= 40)
    ):
        fields["username"] = "must match ^[a-z0-9_-]+$ and be 1-40 characters"
    return fields


def validate_date(date_str: object) -> dict[str, str]:
    fields: dict[str, str] = {}
    if not isinstance(date_str, str):
        fields["date"] = "must be a valid ISO date (YYYY-MM-DD)"
        return fields
    # Enforce the canonical YYYY-MM-DD form. ``date.fromisoformat`` on 3.11+
    # also accepts basic (``20260809``) and week-date (``2026-W32-1``) forms,
    # but those don't match the ``<date>.json`` naming that ``list_dates``
    # surfaces, so such snapshots would be silently invisible.
    if not _DATE_RE.match(date_str):
        fields["date"] = "must be a valid ISO date (YYYY-MM-DD)"
        return fields
    try:
        parsed = date.fromisoformat(date_str)
    except ValueError:
        fields["date"] = "must be a valid ISO date (YYYY-MM-DD)"
        return fields
    # Allow +1 day tolerance: the server clock may be UTC (Docker) while the
    # user is in a positive-offset timezone (e.g. IST) near midnight.
    if parsed > date.today() + timedelta(days=1):
        fields["date"] = "must not be in the future"
    return fields


def _validate_account(account: object, prefix: str) -> dict[str, str]:
    fields: dict[str, str] = {}
    if not isinstance(account, dict):
        fields[prefix] = "must be an object"
        return fields

    name = account.get("name")
    if not isinstance(name, str) or not (1 <= len(name) <= 100):
        fields[f"{prefix}.name"] = "must be a non-empty string <= 100 characters"

    balance = account.get("balance")
    if (
        isinstance(balance, bool)
        or not isinstance(balance, (int, float))
        or not math.isfinite(balance)
        or balance < 0
    ):
        fields[f"{prefix}.balance"] = "must be a non-negative number"

    currency = account.get("currency")
    if currency not in CURRENCIES:
        fields[f"{prefix}.currency"] = "must be one of INR, USD"

    acc_type = account.get("type")
    if acc_type not in ACCOUNT_TYPES:
        fields[f"{prefix}.type"] = "must be one of asset, liability"

    if "holding" in account:
        fields.update(_validate_holding(account.get("holding"), f"{prefix}.holding"))

    return fields


def _is_number(value: object) -> bool:
    return (
        not isinstance(value, bool)
        and isinstance(value, (int, float))
        and math.isfinite(value)
    )


def _validate_holding(holding: object, prefix: str) -> dict[str, str]:
    """Validate an optional per-scheme MF holding block (spec §4 extension)."""
    fields: dict[str, str] = {}
    if not isinstance(holding, dict):
        fields[prefix] = "must be an object"
        return fields

    amfi_code = holding.get("amfi_code")
    if not isinstance(amfi_code, str):
        fields[f"{prefix}.amfi_code"] = "must be a string"

    isin = holding.get("isin")
    if isin is not None and not isinstance(isin, str):
        fields[f"{prefix}.isin"] = "must be a string"

    folio = holding.get("folio")
    if folio is not None and not isinstance(folio, str):
        fields[f"{prefix}.folio"] = "must be a string"

    units = holding.get("units")
    if not _is_number(units) or units < 0:
        fields[f"{prefix}.units"] = "must be a non-negative number"

    nav = holding.get("nav")
    if not _is_number(nav) or nav < 0:
        fields[f"{prefix}.nav"] = "must be a non-negative number"

    nav_date = holding.get("nav_date")
    if nav_date is not None and not isinstance(nav_date, str):
        fields[f"{prefix}.nav_date"] = "must be a string"

    cost = holding.get("cost")
    if cost is not None and not _is_number(cost):
        fields[f"{prefix}.cost"] = "must be a number"

    scheme_type = holding.get("scheme_type")
    if scheme_type is not None and not isinstance(scheme_type, str):
        fields[f"{prefix}.scheme_type"] = "must be a string"

    return fields


def validate_snapshot(payload: object, require_date: bool = True) -> dict[str, str]:
    """Validate a snapshot creation/update payload (spec §6, §10).

    ``require_date`` is ignored for presence (date is always optional and
    defaults to today on POST); it is retained for call-site clarity. The date,
    when supplied, must still be valid.
    """
    fields: dict[str, str] = {}
    if not isinstance(payload, dict):
        return {"payload": "must be a JSON object"}

    date_str = payload.get("date")
    if date_str is not None:
        fields.update(validate_date(date_str))

    categories = payload.get("categories")
    if not isinstance(categories, list) or len(categories) == 0:
        fields["categories"] = "must be a non-empty list"
        return fields

    for i, category in enumerate(categories):
        cat_prefix = f"categories[{i}]"
        if not isinstance(category, dict):
            fields[cat_prefix] = "must be an object"
            continue

        cat_name = category.get("name")
        if not isinstance(cat_name, str) or not (1 <= len(cat_name) <= 100):
            fields[f"{cat_prefix}.name"] = "must be a non-empty string <= 100 characters"

        accounts = category.get("accounts")
        if not isinstance(accounts, list) or len(accounts) == 0:
            fields[f"{cat_prefix}.accounts"] = "must contain at least one account"
            continue

        for j, account in enumerate(accounts):
            fields.update(_validate_account(account, f"{cat_prefix}.accounts[{j}]"))

    return fields
