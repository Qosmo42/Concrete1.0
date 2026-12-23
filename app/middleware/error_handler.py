"""Global error handlers returning standardized JSON envelopes."""

from __future__ import annotations

import logging

from flask import Flask
from werkzeug.exceptions import HTTPException

from app.middleware.authentication import AppError
from app.utils.responses import error_response

logger = logging.getLogger(__name__)


def register_error_handlers(app: Flask) -> None:
    @app.errorhandler(AppError)
    def handle_app_error(err: AppError):
        return error_response(err.message, err.error_code, err.status_code, err.details)

    @app.errorhandler(RuntimeError)
    def handle_runtime_error(err: RuntimeError):
        msg = str(err)
        if "Database unavailable" in msg:
            return error_response(msg, "DATABASE_UNAVAILABLE", 503)
        logger.exception("Unhandled RuntimeError: %s", err)
        return error_response("An internal error occurred.", "INTERNAL_ERROR", 500)

    @app.errorhandler(HTTPException)
    def handle_http_exception(err: HTTPException):
        code_map = {
            400: "BAD_REQUEST",
            401: "UNAUTHORIZED",
            403: "FORBIDDEN",
            404: "NOT_FOUND",
            405: "METHOD_NOT_ALLOWED",
            429: "TOO_MANY_REQUESTS",
        }
        return error_response(
            err.description or err.name,
            code_map.get(err.code or 500, "HTTP_ERROR"),
            err.code or 500,
        )

    @app.errorhandler(Exception)
    def handle_generic(err: Exception):
        logger.exception("Unhandled exception: %s", err)
        return error_response("Internal server error.", "INTERNAL_ERROR", 500)
