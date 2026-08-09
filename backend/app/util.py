"""Small shared utilities."""

from datetime import datetime


def now_iso() -> str:
    """Current local time as an ISO 8601 string with timezone offset."""
    return datetime.now().astimezone().isoformat()
