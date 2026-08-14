"""Flask application factory for the net worth tracker backend."""

import json
import os

from flask import Flask
from flask_cors import CORS
from werkzeug.exceptions import HTTPException

from .db_io import PathTraversalError
from .errors import error_response


def create_app() -> Flask:
    app = Flask(__name__)

    frontend_origin = os.environ.get("FRONTEND_ORIGIN", "http://localhost:3000")
    CORS(app, resources={r"/api/*": {"origins": frontend_origin}})

    # Bound upload size for the CAS import endpoint (10 MB).
    app.config["MAX_CONTENT_LENGTH"] = 10 * 1024 * 1024

    from .routes.analytics_routes import bp as analytics_bp
    from .routes.fx import bp as fx_bp
    from .routes.mf import bp as mf_bp
    from .routes.snapshots import bp as snapshots_bp
    from .routes.users import bp as users_bp

    for blueprint in (users_bp, snapshots_bp, analytics_bp, fx_bp, mf_bp):
        app.register_blueprint(blueprint, url_prefix="/api")

    @app.errorhandler(HTTPException)
    def handle_http_exception(exc: HTTPException):
        return error_response(exc.description or exc.name, exc.code or 500)

    @app.errorhandler(PathTraversalError)
    def handle_path_traversal(exc: PathTraversalError):
        app.logger.warning("Rejected path traversal attempt: %s", exc)
        return error_response("Invalid path", 400)

    @app.errorhandler(json.JSONDecodeError)
    def handle_corrupt_file(exc: json.JSONDecodeError):
        app.logger.exception("Corrupt JSON date file")
        return error_response("Corrupt data file", 500)

    @app.errorhandler(Exception)
    def handle_unexpected(exc: Exception):
        app.logger.exception("Unhandled exception")
        return error_response("Internal server error", 500)

    return app
