"""Shared adapter / input-validation exceptions."""

from __future__ import annotations


class AdapterUnavailable(RuntimeError):
    """A live adapter could not produce a trustworthy observation.

    Raised for a missing key, HTTP error, timeout, malformed payload or an
    exhausted daily call budget. Callers degrade gracefully (backoff / None).
    """

    def __init__(self, reason: str, detail: str | None = None) -> None:
        self.reason = reason
        self.detail = detail
        super().__init__(f"{reason}: {detail}" if detail else reason)


class UnknownScenario(ValueError):
    """Scenario id or alias not found among the replay fixtures."""

    def __init__(self, scenario_id: str) -> None:
        self.scenario_id = scenario_id
        super().__init__(f"Unknown scenario: {scenario_id}")


class UnknownTripInput(ValueError):
    """Trip form validation failure mapped to HTTP 422 ``{field, code, message}``."""

    def __init__(self, field: str | None, code: str, message: str) -> None:
        self.field = field
        self.code = code
        self.message = message
        super().__init__(message)


__all__ = ["AdapterUnavailable", "UnknownScenario", "UnknownTripInput"]
