"""Per-profile source cache; empty fetches never erase useful results."""
from __future__ import annotations

import re
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

from vagaxcore.core.storage import locked, read_json, write_json


class SourceCache:
    """Thread- and process-safe JSON cache keyed by source name."""

    def __init__(self, directory: Path):
        self.directory = Path(directory)

    def _path(self, source: str) -> Path:
        if not re.fullmatch(r"[a-zA-Z0-9_-]+", source):
            raise ValueError(f"Invalid source name: {source!r}")
        return self.directory / f"{source}.json"

    def load_cache(self, source: str, max_age_hours: float | None = 8) -> list[dict[str, Any]] | None:
        try:
            data = read_json(self._path(source))
            jobs = data.get("jobs")
            timestamp = datetime.fromisoformat(data["cached_at"])
            if timestamp.tzinfo is None:
                timestamp = timestamp.replace(tzinfo=UTC)
            if not isinstance(jobs, list) or not all(isinstance(job, dict) for job in jobs):
                return None
            if jobs and (
                max_age_hours is None
                or datetime.now(UTC) - timestamp < timedelta(hours=max_age_hours)
            ):
                return jobs
        except (ValueError, KeyError, TypeError, OSError):
            pass
        return None

    def save_cache(self, source: str, jobs: list[dict[str, Any]]) -> None:
        if jobs:
            write_json(
                self._path(source),
                {"cached_at": datetime.now(UTC).isoformat(), "jobs": jobs},
            )

    def cache_info(self, source: str) -> str | None:
        try:
            data = read_json(self._path(source))
            timestamp = datetime.fromisoformat(data["cached_at"])
            if timestamp.tzinfo is None:
                timestamp = timestamp.replace(tzinfo=UTC)
            age = datetime.now(UTC) - timestamp
            minutes = max(0, int(age.total_seconds() // 60))
            return f"cache {minutes}min atrás" if minutes < 60 else f"cache {minutes // 60}h atrás"
        except (ValueError, KeyError, TypeError, OSError):
            return None

    def load_seen_ids(self) -> set[str]:
        try:
            return set(read_json(self.directory / "seen_ids.json", []))
        except (ValueError, TypeError, OSError):
            return set()

    def mark_seen(self, ids: set[str] | list[str]) -> None:
        path = self.directory / "seen_ids.json"
        with locked(path):
            write_json(path, sorted(self.load_seen_ids() | set(ids)))
