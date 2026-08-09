"""JSON file storage layer.

Layout (spec §4)::

    db/
      <user>/
        YYYY-MM-DD.json

Single-writer assumption: NO thread-safety and NO file locks by deliberate
design decision. Writes are still crash-safe via atomic replace (write to a
``.tmp`` sibling then ``os.replace``).
"""

import json
import os
import re
from typing import Any, Optional

_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_USER_RE = re.compile(r"^[a-z0-9_-]+$")


class PathTraversalError(ValueError):
    """Raised when a resolved path escapes the DB root (defense in depth)."""


# Repo root is three levels up from this file: backend/app/db_io.py -> repo/.
_REPO_ROOT = os.path.dirname(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
)


def get_db_root() -> str:
    """Resolve the DB root directory.

    Uses ``NW_DB_PATH`` when set; otherwise defaults to the repo-root ``.db``
    directory, resolved absolutely so it does not depend on the process's
    current working directory (the dev launcher starts Flask from ``backend/``).
    """
    return os.environ.get("NW_DB_PATH") or os.path.join(_REPO_ROOT, ".db")


def _ensure_within_root(path: str) -> str:
    """Verify a resolved path stays inside the DB root.

    Route handlers validate ``user``/``date`` before reaching here; this is a
    second line of defense against path traversal.
    """
    root = os.path.realpath(get_db_root())
    resolved = os.path.realpath(path)
    if resolved != root and not resolved.startswith(root + os.sep):
        raise PathTraversalError(f"path escapes DB root: {path}")
    return path


def user_dir(user: str) -> str:
    return _ensure_within_root(os.path.join(get_db_root(), user))


def date_file_path(user: str, date: str) -> str:
    return _ensure_within_root(os.path.join(user_dir(user), f"{date}.json"))


def user_exists(user: str) -> bool:
    return os.path.isdir(user_dir(user))


def list_users() -> list[str]:
    root = get_db_root()
    if not os.path.isdir(root):
        return []
    users = [
        name
        for name in os.listdir(root)
        if os.path.isdir(os.path.join(root, name)) and _USER_RE.match(name)
    ]
    return sorted(users)


def create_user(user: str) -> None:
    os.makedirs(user_dir(user), exist_ok=True)


def list_dates(
    user: str, from_date: Optional[str] = None, to_date: Optional[str] = None
) -> list[str]:
    """Return snapshot dates for a user, newest first, optionally filtered."""
    d = user_dir(user)
    if not os.path.isdir(d):
        return []
    dates = []
    for name in os.listdir(d):
        if not name.endswith(".json"):
            continue
        stem = name[: -len(".json")]
        if not _DATE_RE.match(stem):
            continue
        if from_date and stem < from_date:
            continue
        if to_date and stem > to_date:
            continue
        dates.append(stem)
    return sorted(dates, reverse=True)


def read_date_file(user: str, date: str) -> Optional[dict[str, Any]]:
    """Read a date file, or return ``None`` if it does not exist.

    Raises ``json.JSONDecodeError`` if the file is corrupt (callers translate
    this to a 500 response per spec §10).
    """
    path = date_file_path(user, date)
    if not os.path.isfile(path):
        return None
    with open(path, "r", encoding="utf-8") as fh:
        return json.load(fh)


def read_all_date_files(user: str) -> list[dict[str, Any]]:
    """Read every date file for a user, newest date first."""
    files = []
    for date in list_dates(user):
        obj = read_date_file(user, date)
        if obj is not None:
            files.append(obj)
    return files


def write_date_file(user: str, date: str, obj: dict[str, Any]) -> None:
    """Atomically write a date file (write ``.tmp`` then ``os.replace``)."""
    os.makedirs(user_dir(user), exist_ok=True)
    path = date_file_path(user, date)
    tmp_path = path + ".tmp"
    with open(tmp_path, "w", encoding="utf-8") as fh:
        json.dump(obj, fh, indent=2, ensure_ascii=False)
    os.replace(tmp_path, path)


def delete_date_file(user: str, date: str) -> None:
    path = date_file_path(user, date)
    if os.path.isfile(path):
        os.remove(path)
