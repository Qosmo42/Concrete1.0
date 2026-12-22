"""Runtime defaults and time helpers."""

from __future__ import annotations

import time
from dataclasses import dataclass
from datetime import datetime, timezone

DEFAULT_HOST = "127.0.0.1"
DEFAULT_PORT = 8770
DEFAULT_DB = "var/mini_spinnaker.db"
DEFAULT_HEALTH_DELAY = 0.25
DEFAULT_POLL_INTERVAL = 0.02
DEFAULT_HEALTH_TIMEOUT = 10.0
DEFAULT_WORKERS = 8
MAX_REQUEST_BYTES = 1_000_000
LOOPBACK_HOSTS = {"127.0.0.1", "localhost", "::1"}


def iso_from_epoch(ts: float) -> str:
    """Return an ISO-8601 UTC timestamp with millisecond precision and Z suffix."""
    return (
        datetime.fromtimestamp(float(ts), tz=timezone.utc)
        .isoformat(timespec="milliseconds")
        .replace("+00:00", "Z")
    )


def utc_now_iso() -> str:
    return iso_from_epoch(time.time())


def epoch_from_iso(value: str) -> float:
    return datetime.fromisoformat(value.replace("Z", "+00:00")).timestamp()


@dataclass(frozen=True)
class RuntimeConfig:
    host: str = DEFAULT_HOST
    port: int = DEFAULT_PORT
    db_path: str = DEFAULT_DB
    health_delay: float = DEFAULT_HEALTH_DELAY
    poll_interval: float = DEFAULT_POLL_INTERVAL
    workers: int = DEFAULT_WORKERS
    allow_non_loopback: bool = False
