"""Consolidated Account Statement (CAS) parsing (mirrors ``fx_service``).

All calls to the external ``casparser`` library are routed through this module
so tests can mock ``casparser.read_cas_pdf`` in one place.

Security / PII: the eCAS PDF contains the investor's PAN, email, mobile,
address and folio numbers. ``parse_cas`` returns a SANITIZED structure only:
investor identity fields are dropped entirely and folio numbers are masked to
their last four characters. The PDF password is used solely to open the file
and is never stored, logged, or echoed in error messages.
"""

import io
import re
from typing import Any, Optional

import casparser


class CasParseError(Exception):
    """Raised when a CAS PDF cannot be parsed (bad password / unreadable file).

    The message is intentionally generic: it must never echo the PDF bytes or
    the password.
    """


def _as_dict(result: Any) -> dict[str, Any]:
    """Normalize a ``read_cas_pdf`` result into a plain, JSON-safe dict.

    ``casparser>=1.0`` returns a pydantic model; ``model_dump(mode="json")``
    yields plain strings for Decimals/dates. A dict (e.g. from a test mock) is
    passed through unchanged.
    """
    if hasattr(result, "model_dump"):
        return result.model_dump(by_alias=True, mode="json")
    if isinstance(result, dict):
        return result
    raise CasParseError("Unexpected CAS parser result")


def _to_float(value: Any) -> Optional[float]:
    """Coerce a numeric-ish value (str/Decimal/number) to float, else None."""
    if value is None or value == "":
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _mask_folio(folio: Any) -> str:
    """Mask a folio number to its last four alphanumeric chars (``****1234``)."""
    if not folio:
        return ""
    alnum = re.sub(r"[^A-Za-z0-9]", "", str(folio))
    return "****" + alnum[-4:]


def parse_cas(pdf_bytes: bytes, password: str) -> dict[str, Any]:
    """Parse an eCAS PDF and return a sanitized portfolio structure.

    Returns::

        {
          "statement_period": {"from": <str>, "to": <str>},
          "cas_type": <str>,
          "holdings": [
            {scheme_name, amfi_code, isin, folio (masked), units, nav,
             nav_date, value, cost, scheme_type},
            ...
          ],
        }

    Raises ``CasParseError`` on an incorrect password or an unreadable PDF.
    Investor PAN / email / mobile / name / address are never included.
    """
    try:
        result = casparser.read_cas_pdf(io.BytesIO(pdf_bytes), password, output="dict")
    except Exception:
        # Re-raise a sanitized error. ``from None`` suppresses the original
        # exception chain so the password / file bytes can never leak.
        raise CasParseError(
            "Unable to parse CAS PDF (incorrect password or unreadable file)"
        ) from None

    raw = _as_dict(result)

    period = raw.get("statement_period") or {}
    statement_period = {"from": period.get("from"), "to": period.get("to")}

    holdings: list[dict[str, Any]] = []
    for folio in raw.get("folios", []) or []:
        masked_folio = _mask_folio(folio.get("folio"))
        for scheme in folio.get("schemes", []) or []:
            valuation = scheme.get("valuation") or {}
            holdings.append(
                {
                    "scheme_name": scheme.get("scheme") or "",
                    "amfi_code": scheme.get("amfi") or "",
                    "isin": scheme.get("isin"),
                    "folio": masked_folio,
                    "units": _to_float(scheme.get("close")) or 0.0,
                    "nav": _to_float(valuation.get("nav")) or 0.0,
                    "nav_date": (
                        str(valuation.get("date"))
                        if valuation.get("date") is not None
                        else None
                    ),
                    "value": _to_float(valuation.get("value")) or 0.0,
                    "cost": _to_float(valuation.get("cost")),
                    "scheme_type": scheme.get("type"),
                }
            )

    return {
        "statement_period": statement_period,
        "cas_type": raw.get("cas_type"),
        "holdings": holdings,
    }
