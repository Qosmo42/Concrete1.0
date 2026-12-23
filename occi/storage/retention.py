"""Automatic data retention cleanup for expired conversation sessions.

Deletes encrypted transcripts and suggestions older than the configured
``retention_days`` (7 days by default) on startup and once per day while running.
"""

from __future__ import annotations

import logging
import sqlite3
import threading
import time

from occi.storage.db import OcciDatabase

_LOGGER = logging.getLogger("occi.storage.retention")
SECONDS_PER_DAY = 86_400.0


def purge_expired_sessions(
    db: OcciDatabase,
    retention_days: int,
    now_timestamp: float | None = None,
) -> int:
    """Delete sessions older than ``retention_days`` and return how many were removed."""
    if retention_days < 1:
        raise ValueError("retention_days must be >= 1")
    now = time.time() if now_timestamp is None else float(now_timestamp)
    cutoff = now - (retention_days * SECONDS_PER_DAY)
    deleted = db.delete_sessions_older_than(cutoff)
    if deleted > 0:
        _LOGGER.info(
            "Retention cleanup deleted %d session(s) older than %d day(s).",
            deleted,
            retention_days,
        )
    return deleted


class RetentionScheduler:
    """Runs retention cleanup on startup and once every 24 hours in a daemon thread."""

    def __init__(
        self,
        db: OcciDatabase,
        retention_days: int,
        interval_seconds: float = SECONDS_PER_DAY,
    ) -> None:
        self._db = db
        self._retention_days = retention_days
        self._interval_seconds = interval_seconds
        self._stop_event = threading.Event()
        self._thread: threading.Thread | None = None

    def run_once(self) -> int:
        """Execute a single retention pass immediately."""
        try:
            return purge_expired_sessions(self._db, self._retention_days)
        except (OSError, sqlite3.Error, RuntimeError) as exc:
            _LOGGER.warning("Retention cleanup failed: %s", exc, exc_info=True)
            return 0

    def start(self) -> None:
        """Run startup cleanup and launch the daily background retention loop."""
        if self._thread is not None and self._thread.is_alive():
            return
        self._stop_event.clear()
        self.run_once()
        self._thread = threading.Thread(
            target=self._loop,
            name="occi-retention",
            daemon=True,
        )
        self._thread.start()

    def stop(self, timeout: float = 1.0) -> None:
        """Stop the background retention timer cleanly."""
        self._stop_event.set()
        if self._thread is not None and self._thread.is_alive():
            self._thread.join(timeout=timeout)
        self._thread = None

    def _loop(self) -> None:
        while not self._stop_event.wait(self._interval_seconds):
            self.run_once()
