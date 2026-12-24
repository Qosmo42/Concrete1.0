"""SQLite connection helpers enforcing read-only business access by default."""

from __future__ import annotations

from pathlib import Path
import sqlite3

from hr_assistant.config import settings


def resolve_db_path(db_path: str | Path | None = None) -> Path:
    """Resolve the SQLite database path from argument or settings."""
    if db_path is not None:
        return Path(db_path).resolve()
    return settings.resolved_database_path


def connect(readonly: bool = True, db_path: str | Path | None = None) -> sqlite3.Connection:
    """Open a SQLite connection. Business queries must use readonly=True."""
    path = resolve_db_path(db_path)
    if not path.is_file():
        raise FileNotFoundError(f"SQLite database not found: {path}")
    if readonly:
        db = sqlite3.connect(f"file:{path.as_posix()}?mode=ro", uri=True)
    else:
        db = sqlite3.connect(str(path))
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys=ON")
    return db


def connect_audit(db_path: str | Path | None = None) -> sqlite3.Connection:
    """Open a dedicated read-write SQLite connection solely for audit_log entries."""
    return connect(readonly=False, db_path=db_path)
