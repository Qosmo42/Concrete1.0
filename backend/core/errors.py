"""Typed application errors mapped to JSON responses by FastAPI handlers."""

from __future__ import annotations

from typing import Any


class ApiXtractError(Exception):
    """Base class for expected, user-facing errors."""

    status_code = 400
    code = "bad_request"

    def __init__(
        self,
        message: str,
        *,
        status_code: int | None = None,
        code: str | None = None,
        details: Any = None,
    ) -> None:
        super().__init__(message)
        self.message = message
        if status_code is not None:
            self.status_code = status_code
        if code is not None:
            self.code = code
        self.details = details


class ValidationError(ApiXtractError):
    status_code = 422
    code = "validation_error"


class NotFoundError(ApiXtractError):
    status_code = 404
    code = "not_found"


class ParseError(ApiXtractError):
    """Raised when an uploaded document cannot be understood."""

    status_code = 422
    code = "parse_error"


class UnsafeTargetError(ApiXtractError):
    """Raised when a request targets a blocked address or scheme."""

    status_code = 403
    code = "blocked_target"


class InvalidTargetError(ApiXtractError):
    status_code = 400
    code = "invalid_target"


class RequestExecutionError(ApiXtractError):
    status_code = 502
    code = "request_failed"


class FeatureDisabledError(ApiXtractError):
    status_code = 409
    code = "feature_disabled"
