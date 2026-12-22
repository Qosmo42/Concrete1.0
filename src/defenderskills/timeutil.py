"""UTC timestamp parsing and normalization helpers shared by log and timeline analyzers."""
from __future__ import annotations

from datetime import datetime, timezone


def normalize_utc_timestamp(value: str) -> tuple[datetime, str] | None:
    """Return (UTC datetime, canonical Z timestamp) or None when unparseable.

    ISO-8601 values with a trailing Z/z or an explicit offset are converted to
    UTC. Naive values are treated as UTC. Invalid values are rejected rather
    than mislabeled as UTC.
    """
    raw = (value or "").strip()
    if not raw:
        return None
    candidate = raw[:-1] + "+00:00" if raw.endswith(("Z", "z")) else raw
    try:
        parsed = datetime.fromisoformat(candidate)
    except ValueError:
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    utc = parsed.astimezone(timezone.utc)
    return utc, utc.isoformat().replace("+00:00", "Z")
