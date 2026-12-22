from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any


class AppError(Exception):
    """A safe, machine-readable application error."""

    def __init__(
        self,
        *,
        code: str,
        message: str,
        status_code: int,
        details: Sequence[Mapping[str, Any]] | Mapping[str, Any] | None = None,
        retryable: bool = False,
    ) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code
        self.details = details
        self.retryable = retryable


class NotFoundError(AppError):
    def __init__(self, resource: str, resource_id: object) -> None:
        super().__init__(
            code="RESOURCE_NOT_FOUND",
            message=f"{resource}不存在",
            status_code=404,
            details={"resource": resource, "resource_id": str(resource_id)},
        )


class ConflictError(AppError):
    def __init__(
        self,
        *,
        code: str,
        message: str,
        details: Mapping[str, Any] | None = None,
    ) -> None:
        super().__init__(
            code=code,
            message=message,
            status_code=409,
            details=details,
        )


class PermissionDeniedError(AppError):
    def __init__(self, message: str = "当前授权不足以执行该操作") -> None:
        super().__init__(
            code="PERMISSION_DENIED",
            message=message,
            status_code=403,
        )


class ServiceUnavailableError(AppError):
    def __init__(
        self,
        *,
        code: str,
        message: str,
        details: Mapping[str, Any] | None = None,
    ) -> None:
        super().__init__(
            code=code,
            message=message,
            status_code=503,
            details=details,
            retryable=True,
        )
