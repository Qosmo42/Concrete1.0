"""SQLite audit logger and JSON Lines exporter for Agentguard."""

from __future__ import annotations

import json
import os
import sqlite3
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

DEFAULT_LOG_DIR = Path.home() / ".agentguard"
DEFAULT_DB_PATH = DEFAULT_LOG_DIR / "audit.db"


def default_db_path() -> Path:
    """Return the active audit database path (supports AGENTGUARD_DB override)."""
    override = os.environ.get("AGENTGUARD_DB")
    if override:
        return Path(override)
    return DEFAULT_DB_PATH


def default_session_id() -> str:
    """Generate a date-grouped default session id if none is provided."""
    override = os.environ.get("AGENTGUARD_SESSION")
    if override:
        return override
    return datetime.now(timezone.utc).strftime("%Y-%m-%d")


@dataclass
class AuditEntry:
    """One recorded command check in the audit log."""

    id: int | None
    timestamp: str
    session_id: str
    command: str
    decision: str
    rule_id: str | None
    rule_name: str | None
    reason: str
    cwd: str
    user_answer: str | None
    source: str


_SCHEMA = """
CREATE TABLE IF NOT EXISTS audit_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    timestamp TEXT NOT NULL,
    session_id TEXT NOT NULL,
    command TEXT NOT NULL,
    decision TEXT NOT NULL,
    rule_id TEXT,
    rule_name TEXT,
    reason TEXT NOT NULL,
    cwd TEXT NOT NULL,
    user_answer TEXT,
    source TEXT NOT NULL DEFAULT 'cli'
);
CREATE INDEX IF NOT EXISTS idx_audit_timestamp ON audit_log(timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_audit_decision ON audit_log(decision);
CREATE INDEX IF NOT EXISTS idx_audit_session ON audit_log(session_id);
"""


class AuditLogger:
    """Thin wrapper around SQLite for storing and querying command checks."""

    def __init__(self, db_path: str | Path | None = None) -> None:
        self.db_path = Path(db_path) if db_path is not None else default_db_path()
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._init_db()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path)
        conn.row_factory = sqlite3.Row
        return conn

    def _init_db(self) -> None:
        with self._connect() as conn:
            conn.executescript(_SCHEMA)

    def log(
        self,
        *,
        command: str,
        decision: str,
        reason: str,
        rule_id: str | None = None,
        rule_name: str | None = None,
        cwd: str | None = None,
        user_answer: str | None = None,
        session_id: str | None = None,
        source: str = "cli",
        timestamp: str | None = None,
    ) -> int:
        ts = timestamp or datetime.now(timezone.utc).isoformat()
        sess = session_id or default_session_id()
        work_dir = cwd or os.getcwd()

        with self._connect() as conn:
            cursor = conn.execute(
                """
                INSERT INTO audit_log
                    (timestamp, session_id, command, decision, rule_id, rule_name, reason, cwd, user_answer, source)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (ts, sess, command, decision, rule_id, rule_name, reason, work_dir, user_answer, source),
            )
            return int(cursor.lastrowid)

    def query(
        self,
        *,
        decision: str | None = None,
        session_id: str | None = None,
        search: str | None = None,
        limit: int = 200,
    ) -> list[AuditEntry]:
        clauses: list[str] = []
        params: list[Any] = []

        if decision and decision in ("allow", "ask", "block"):
            clauses.append("decision = ?")
            params.append(decision)
        if session_id:
            clauses.append("session_id = ?")
            params.append(session_id)
        if search:
            like = f"%{search}%"
            clauses.append("(command LIKE ? OR reason LIKE ? OR COALESCE(rule_id, '') LIKE ? OR cwd LIKE ?)")
            params.extend([like, like, like, like])

        where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        sql = f"SELECT * FROM audit_log {where} ORDER BY timestamp DESC, id DESC LIMIT ?"
        params.append(limit)

        with self._connect() as conn:
            rows = conn.execute(sql, params).fetchall()

        return [
            AuditEntry(
                id=row["id"],
                timestamp=row["timestamp"],
                session_id=row["session_id"],
                command=row["command"],
                decision=row["decision"],
                rule_id=row["rule_id"],
                rule_name=row["rule_name"],
                reason=row["reason"],
                cwd=row["cwd"],
                user_answer=row["user_answer"],
                source=row["source"],
            )
            for row in rows
        ]

    def stats(self) -> dict[str, int]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT decision, COUNT(*) AS cnt FROM audit_log GROUP BY decision"
            ).fetchall()
        counts = {"total": 0, "allow": 0, "ask": 0, "block": 0}
        for row in rows:
            d = row["decision"]
            c = int(row["cnt"])
            counts["total"] += c
            if d in counts:
                counts[d] = c
        return counts

    def sessions(self) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute(
                """
                SELECT
                    session_id,
                    COUNT(*) AS total,
                    SUM(CASE WHEN decision = 'block' THEN 1 ELSE 0 END) AS blocked,
                    SUM(CASE WHEN decision = 'ask' THEN 1 ELSE 0 END) AS asked,
                    MAX(timestamp) AS latest
                FROM audit_log
                GROUP BY session_id
                ORDER BY latest DESC
                """
            ).fetchall()
        return [
            {
                "session_id": row["session_id"],
                "total": int(row["total"]),
                "blocked": int(row["blocked"]),
                "asked": int(row["asked"]),
                "latest": row["latest"],
            }
            for row in rows
        ]

    def export_jsonl(self, output_path: str | Path, limit: int = 10_000) -> int:
        entries = self.query(limit=limit)
        target = Path(output_path)
        target.parent.mkdir(parents=True, exist_ok=True)
        with target.open("w", encoding="utf-8") as f:
            for entry in entries:
                f.write(json.dumps(asdict(entry), ensure_ascii=False) + "\n")
        return len(entries)
