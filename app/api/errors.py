"""API error type mapped to ``{field?, code, message}`` responses."""

from __future__ import annotations


class ApiError(Exception):
    def __init__(
        self,
        status_code: int,
        code: str,
        message: str,
        field: str | None = None,
    ) -> None:
        self.status_code = status_code
        self.code = code
        self.message = message
        self.field = field
        super().__init__(message)

    def body(self) -> dict[str, str]:
        payload: dict[str, str] = {}
        if self.field:
            payload["field"] = self.field
        payload["code"] = self.code
        payload["message"] = self.message
        return payload


__all__ = ["ApiError"]
