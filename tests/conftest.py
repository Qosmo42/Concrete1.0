"""Test-only clock for retention and recovery scheduling."""

from datetime import UTC, datetime, timedelta

from snapthyr.clock import Clock


class FakeClock(Clock):
    """Manually advanced clock; sleep() advances virtual time instantly."""

    def __init__(self, start: datetime | None = None):
        self._now = start or datetime(2026, 1, 1, tzinfo=UTC)

    def now(self) -> datetime:
        return self._now

    def advance(self, **kwargs) -> datetime:
        self._now += timedelta(**kwargs)
        return self._now

    def sleep(self, seconds: float) -> None:
        self._now += timedelta(seconds=seconds)
