"""Errors shown to the people using Dustbunny."""

from __future__ import annotations

from enum import StrEnum

from homeassistant.exceptions import ServiceValidationError

from .const import DOMAIN


class Reason(StrEnum):
    """Why a request was refused. Sent to the app as the error code."""

    INVALID = "invalid"
    FORBIDDEN = "forbidden"
    NOT_FOUND = "not_found"
    CONFLICT = "conflict"


class ChoreError(ServiceValidationError):
    """A request that can't be carried out, with a translated explanation."""

    def __init__(
        self, key: str, reason: Reason = Reason.INVALID, **placeholders: str | int
    ) -> None:
        """Initialize the error."""
        super().__init__(
            translation_domain=DOMAIN,
            translation_key=key,
            translation_placeholders={k: str(v) for k, v in placeholders.items()},
        )
        self.reason = reason
