"""Time helpers.

F1 2021 reports lap and sector times as integer milliseconds, so most of the
project converts to float seconds at the boundary and back for display.
"""

from __future__ import annotations

INVALID_TIME_MS = 0xFFFFFFFF
"""Sentinel used by the F1 games for 'no time set' (4294967295 ms)."""

INVALID_SECTOR_MS = 0xFFFF
"""Sentinel used by the F1 games for an unset sector time (65535 ms)."""


def ms_to_seconds(ms: int | float | None) -> float | None:
    """Convert milliseconds to seconds, mapping F1 sentinels to ``None``.

    Args:
        ms: Raw millisecond value from telemetry.

    Returns:
        Seconds as a float, or ``None`` when the value is one of the F1
        "invalid/unset" sentinels.
    """
    if ms is None:
        return None
    value = int(ms)
    if value in (INVALID_TIME_MS, INVALID_SECTOR_MS) or value < 0:
        return None
    return value / 1000.0


def seconds_to_ms(seconds: float | None) -> int:
    """Convert seconds to whole milliseconds, rounding half away from zero."""
    if seconds is None:
        return INVALID_TIME_MS
    return int(round(seconds * 1000.0))


def format_lap_time(seconds: float | None) -> str:
    """Format a lap time as ``M:SS.mmm``.

    Args:
        seconds: Lap or sector time in seconds.

    Returns:
        ``"1:59.412"`` style string, or ``"--.---"`` when the time is unknown.
    """
    if seconds is None or seconds <= 0:
        return "--.---"
    minutes, remainder = divmod(float(seconds), 60.0)
    return f"{int(minutes)}:{remainder:06.3f}"


def format_delta(seconds: float | None, signed: bool = True) -> str:
    """Format a time delta with an explicit sign, e.g. ``+0.400`` or ``-0.211``."""
    if seconds is None:
        return "--.---"
    if signed:
        return f"{seconds:+.3f}"
    return f"{abs(seconds):.3f}"


def format_clock(seconds: float | None) -> str:
    """Format a running session clock as ``MM:SS`` (hours omitted)."""
    if seconds is None or seconds < 0:
        return "--:--"
    total = int(seconds)
    minutes, secs = divmod(total, 60)
    hours, minutes = divmod(minutes, 60)
    if hours:
        return f"{hours}:{minutes:02d}:{secs:02d}"
    return f"{minutes:02d}:{secs:02d}"
