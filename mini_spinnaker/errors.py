"""Error types shared by the Mini Spinnaker domain, API, and CLI."""

from __future__ import annotations

from typing import Any


class MiniSpinnakerError(Exception):
    """Base error carrying an API-friendly code, status, message, and details."""

    code = "INTERNAL_ERROR"
    status = 500

    def __init__(
        self,
        message: str,
        *,
        code: str | None = None,
        status: int | None = None,
        details: Any = None,
    ) -> None:
        super().__init__(message)
        self.message = str(message)
        if code is not None:
            self.code = code
        if status is not None:
            self.status = status
        self.details = details

    def to_dict(self) -> dict[str, Any]:
        return {
            "error": {
                "code": self.code,
                "message": self.message,
                "details": self.details,
            }
        }


class BadRequestError(MiniSpinnakerError):
    code = "BAD_REQUEST"
    status = 400


class ValidationError(MiniSpinnakerError):
    code = "VALIDATION_ERROR"
    status = 422


class NotFoundError(MiniSpinnakerError):
    code = "NOT_FOUND"
    status = 404


class ExpressionError(ValidationError):
    code = "EXPRESSION_ERROR"


class ConflictError(MiniSpinnakerError):
    code = "CONFLICT"
    status = 409


class OperationError(MiniSpinnakerError):
    code = "OPERATION_FAILED"
    status = 409


class HealthTimeoutError(OperationError):
    code = "HEALTH_TIMEOUT"


class PayloadTooLargeError(MiniSpinnakerError):
    code = "PAYLOAD_TOO_LARGE"
    status = 413


class ConfigError(Exception):
    """Invalid local CLI/configuration value (not an HTTP API error)."""
