"""Shared error helpers for JSON API responses."""

from typing import Optional

from flask import jsonify


def error_response(message: str, status: int, fields: Optional[dict] = None):
    payload = {"error": message}
    if fields is not None:
        payload["fields"] = fields
    return jsonify(payload), status


def validation_error(fields: dict):
    return error_response("Validation failed", 400, fields=fields)
