"""Asset-class tagging for categories.

Each category carries an optional ``asset_class`` tag from a fixed set. When a
category has no explicit tag (older snapshots, or a fresh category), we derive a
sensible default from its name so allocation/XIRR grouping still works without a
destructive migration of historical files.
"""

from typing import Any, Optional

ASSET_CLASSES = (
    "cash",
    "equity",
    "debt",
    "liability",
    "crypto",
    "real_estate",
    "commodities",
)

# Human labels for display (frontend keeps its own copy for the form).
ASSET_CLASS_LABELS = {
    "cash": "Cash",
    "equity": "Equity",
    "debt": "Debt",
    "liability": "Liability",
    "crypto": "Crypto",
    "real_estate": "Real Estate",
    "commodities": "Commodities",
}

# Ordered (class, keywords) rules; first match wins. Keywords are matched as
# case-insensitive substrings against the category name.
_RULES: list[tuple[str, tuple[str, ...]]] = [
    ("crypto", ("crypto", "bitcoin", "btc", "ether", "eth", "coin", "solana")),
    ("real_estate", ("real estate", "property", "land", "home", "house", "rent", "flat", "apartment")),
    ("commodities", ("gold", "silver", "commodit", "bullion")),
    ("cash", ("bank", "saving", "cash", "checking", "wallet", "current account", "liquid")),
    ("debt", ("debt", "epf", "nps", "ppf", "bond", "provident", "fixed deposit", "loan", "receivable", " fd")),
    ("equity", ("equit", "stock", "mutual", " mf", "rsu", "share", "index", "etf", "fund")),
    ("liability", ("credit card", "mortgage", "liabilit", "payable", "emi")),
]


def default_asset_class(
    category_name: str, accounts: Optional[list[dict[str, Any]]] = None
) -> str:
    """Best-effort asset-class for an untagged category, from its name.

    Falls back to ``liability`` when every account is a liability, else
    ``equity`` as a neutral catch-all the user can override.
    """
    name = (category_name or "").lower()
    for asset_class, keywords in _RULES:
        if any(kw.strip() in name for kw in keywords):
            return asset_class

    if accounts:
        if all(a.get("type") == "liability" for a in accounts):
            return "liability"
    return "equity"


def resolve_asset_class(category: dict[str, Any]) -> str:
    """The category's explicit ``asset_class`` if valid, else a derived default."""
    explicit = category.get("asset_class")
    if isinstance(explicit, str) and explicit in ASSET_CLASSES:
        return explicit
    return default_asset_class(category.get("name", ""), category.get("accounts"))
