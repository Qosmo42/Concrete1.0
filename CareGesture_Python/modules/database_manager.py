"""SQLite persistence layer implementing the Phase 2 request schema."""

import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

from config import DATABASE_PATH


class DatabaseManager:
    """Local SQLite storage for non-identifiable patient communication requests."""

    def __init__(self, db_path: Path = DATABASE_PATH) -> None:
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._init_schema()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path)
        conn.row_factory = sqlite3.Row
        return conn

    def _init_schema(self) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS requests (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    created_at TEXT NOT NULL,
                    request_type TEXT NOT NULL,
                    source TEXT NOT NULL CHECK(source IN ('gesture', 'manual')),
                    confidence REAL,
                    status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING', 'ACKNOWLEDGED')),
                    acknowledged_at TEXT,
                    session_label TEXT
                )
                """
            )
            conn.commit()

    def has_pending(self, request_type: str) -> bool:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT 1 FROM requests WHERE request_type = ? AND status = 'PENDING' LIMIT 1",
                (request_type,),
            ).fetchone()
            return row is not None

    def add_request(
        self,
        request_type: str,
        source: str = "gesture",
        confidence: Optional[float] = None,
        session_label: str = "Session-01",
        suppress_duplicate_pending: bool = True,
    ) -> Optional[int]:
        if request_type.lower() == "neutral":
            return None
        if source == "gesture" and suppress_duplicate_pending and self.has_pending(request_type):
            return None

        created_at = datetime.now(timezone.utc).isoformat()
        with self._connect() as conn:
            cur = conn.execute(
                """
                INSERT INTO requests (created_at, request_type, source, confidence, status, session_label)
                VALUES (?, ?, ?, ?, 'PENDING', ?)
                """,
                (created_at, request_type, source, confidence, session_label),
            )
            conn.commit()
            return int(cur.lastrowid)

    def acknowledge_request(self, request_id: int) -> bool:
        ack_ts = datetime.now(timezone.utc).isoformat()
        with self._connect() as conn:
            cur = conn.execute(
                """
                UPDATE requests
                SET status = 'ACKNOWLEDGED', acknowledged_at = ?
                WHERE id = ? AND status = 'PENDING'
                """,
                (ack_ts, request_id),
            )
            conn.commit()
            return cur.rowcount > 0

    def list_requests(
        self,
        status: Optional[str] = None,
        request_type: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        query = "SELECT * FROM requests WHERE 1=1"
        params: List[Any] = []
        if status and status.upper() != "ALL":
            query += " AND status = ?"
            params.append(status.upper())
        if request_type and request_type.lower() != "all":
            query += " AND request_type = ?"
            params.append(request_type)
        query += " ORDER BY id DESC"

        with self._connect() as conn:
            rows = conn.execute(query, params).fetchall()
            return [dict(r) for r in rows]
