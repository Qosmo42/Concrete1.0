"""IST (+05:30) helpers. No DST, no locale APIs, no wall-clock reads.

Epoch seconds in (UTC), deterministic civil strings out. The engine uses an
injected ``now`` everywhere; nothing in this module reads the system clock.
"""

from __future__ import annotations

import math
import re
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Literal

from .stats import is_finite_num

IST_OFFSET_SEC = int(5.5 * 3600)  # 19800 s; fixed +05:30, no DST

MONTH_KEYS: tuple[str, ...] = (
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
)

MonthKey = Literal[
    "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"
]

_EPOCH = datetime(1970, 1, 1, tzinfo=UTC)
_IST_ISO_RE = re.compile(r"^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?\+05:30$")


@dataclass(frozen=True, slots=True)
class IstParts:
    """Civil time in IST for an epoch-seconds instant."""

    year: int
    month: int  # 1-12
    day: int
    hour: int
    minute: int
    second: int


def _safe_epoch(epoch_sec: float) -> float:
    return float(epoch_sec) if is_finite_num(epoch_sec) else 0.0


def ist_parts(epoch_sec: float) -> IstParts:
    """Civil time in IST for an epoch-seconds instant."""
    safe = _safe_epoch(epoch_sec)
    millis = math.floor(safe * 1000)
    shifted = _EPOCH + timedelta(milliseconds=millis + IST_OFFSET_SEC * 1000)
    return IstParts(
        year=shifted.year,
        month=shifted.month,
        day=shifted.day,
        hour=shifted.hour,
        minute=shifted.minute,
        second=shifted.second,
    )


def ist_to_epoch(
    year: int,
    month: int,
    day: int,
    hour: int,
    minute: int,
    second: int = 0,
) -> float:
    """Epoch seconds for an IST civil time. Month is 1-12."""
    dt = datetime(int(year), int(month), int(day), int(hour), int(minute), int(second), tzinfo=UTC)
    return (dt - _EPOCH).total_seconds() - IST_OFFSET_SEC


def parse_ist_iso(iso: str) -> float:
    """Parse ``YYYY-MM-DDTHH:MM[:SS]+05:30`` as IST; any other offset is rejected."""
    match = _IST_ISO_RE.match(iso)
    if not match:
        raise ValueError(f"Invalid IST timestamp (expected ...+05:30): {iso}")
    return ist_to_epoch(
        int(match.group(1)),
        int(match.group(2)),
        int(match.group(3)),
        int(match.group(4)),
        int(match.group(5)),
        int(match.group(6) or 0),
    )


def ist_month_key(epoch_sec: float) -> MonthKey:
    """Three-letter IST month key (``Jan`` .. ``Dec``)."""
    idx = ist_parts(epoch_sec).month - 1
    if 0 <= idx < len(MONTH_KEYS):
        return MONTH_KEYS[idx]  # type: ignore[return-value]
    return "Jan"


def format_ist_clock(epoch_sec: float) -> str:
    """``HH:MM`` in IST (24h). Deterministic, independent of host timezone/locale."""
    parts = ist_parts(epoch_sec)
    return f"{parts.hour:02d}:{parts.minute:02d}"


def format_utc_iso(epoch_sec: float) -> str:
    """``YYYY-MM-DDTHH:MM:SSZ`` in UTC (used for provenance ``at`` timestamps)."""
    safe = _safe_epoch(epoch_sec)
    dt = _EPOCH + timedelta(seconds=math.floor(safe))
    return (
        f"{dt.year:04d}-{dt.month:02d}-{dt.day:02d}"
        f"T{dt.hour:02d}:{dt.minute:02d}:{dt.second:02d}Z"
    )


__all__ = [
    "IST_OFFSET_SEC",
    "MONTH_KEYS",
    "IstParts",
    "MonthKey",
    "format_ist_clock",
    "format_utc_iso",
    "ist_month_key",
    "ist_parts",
    "ist_to_epoch",
    "parse_ist_iso",
]
