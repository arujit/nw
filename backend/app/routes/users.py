"""User endpoints (spec §6)."""

from flask import Blueprint, jsonify, request

from .. import db_io, validators
from ..errors import error_response, validation_error

bp = Blueprint("users", __name__)


@bp.get("/users")
def list_users():
    return jsonify(db_io.list_users())


@bp.post("/users")
def create_user():
    payload = request.get_json(silent=True) or {}
    username = payload.get("username")

    fields = validators.validate_username(username)
    if fields:
        return validation_error(fields)

    if db_io.user_exists(username):
        return validation_error({"username": "already exists"})

    db_io.create_user(username)
    return jsonify({"username": username}), 201
