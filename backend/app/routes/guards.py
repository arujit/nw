"""Shared request guards.

Every route that maps ``user`` or ``date`` (from the URL path or the ``date``
query param) onto a filesystem path must validate them BEFORE any db_io call,
to prevent path traversal (e.g. ``user='..'`` or ``date='../../etc/foo'``).

Attach ``validate_path_and_query`` as a blueprint ``before_request`` so no
handler can forget the check.
"""

from flask import request

from .. import validators
from ..errors import validation_error


def validate_path_and_query():
    view_args = request.view_args or {}

    user = view_args.get("user")
    if user is not None:
        fields = validators.validate_username(user)
        if fields:
            return validation_error(fields)

    date_val = view_args.get("date") or request.args.get("date")
    if date_val is not None:
        fields = validators.validate_date(date_val)
        if fields:
            return validation_error(fields)

    return None
