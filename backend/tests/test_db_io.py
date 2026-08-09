import json
import os

import pytest

from app import db_io


def test_get_db_root_from_env(db_dir):
    assert db_io.get_db_root() == str(db_dir)


def test_create_and_list_users(db_dir):
    db_io.create_user("alice")
    db_io.create_user("bob")
    assert db_io.list_users() == ["alice", "bob"]
    assert db_io.user_exists("alice")
    assert not db_io.user_exists("carol")


def test_write_read_delete_date_file(db_dir):
    db_io.create_user("alice")
    obj = {"user": "alice", "date": "2026-08-09", "entries": [{"entry_id": "x"}]}
    db_io.write_date_file("alice", "2026-08-09", obj)

    read = db_io.read_date_file("alice", "2026-08-09")
    assert read == obj

    assert db_io.list_dates("alice") == ["2026-08-09"]
    db_io.delete_date_file("alice", "2026-08-09")
    assert db_io.read_date_file("alice", "2026-08-09") is None


def test_atomic_write_no_tmp_left_behind(db_dir):
    db_io.create_user("alice")
    db_io.write_date_file("alice", "2026-08-09", {"entries": []})
    files = os.listdir(db_io.user_dir("alice"))
    assert files == ["2026-08-09.json"]
    assert not any(f.endswith(".tmp") for f in files)


def test_list_dates_newest_first_and_filtered(db_dir):
    db_io.create_user("alice")
    for d in ("2026-07-01", "2026-08-01", "2026-08-09"):
        db_io.write_date_file("alice", d, {"entries": []})

    assert db_io.list_dates("alice") == ["2026-08-09", "2026-08-01", "2026-07-01"]
    assert db_io.list_dates("alice", from_date="2026-08-01") == ["2026-08-09", "2026-08-01"]
    assert db_io.list_dates("alice", to_date="2026-08-01") == ["2026-08-01", "2026-07-01"]


def test_read_missing_returns_none(db_dir):
    db_io.create_user("alice")
    assert db_io.read_date_file("alice", "2026-01-01") is None


def test_read_corrupt_raises(db_dir):
    db_io.create_user("alice")
    path = db_io.date_file_path("alice", "2026-08-09")
    with open(path, "w") as fh:
        fh.write("{ not valid json")
    with pytest.raises(json.JSONDecodeError):
        db_io.read_date_file("alice", "2026-08-09")
