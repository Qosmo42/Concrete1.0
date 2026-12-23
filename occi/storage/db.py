"""Encrypted SQLite persistence layer using WAL mode and Windows DPAPI.

Stores session metadata, DPAPI-encrypted utterances and suggestions, settings,
and schema migration history at ``%LOCALAPPDATA%\\OCCI\\occi.db``.
"""

from __future__ import annotations

import contextlib
import json
import logging
import shutil
import sqlite3
import threading
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Literal

from occi.conversation.redact import redact_sensitive_text
from occi.events import Utterance
from occi.storage.crypto import protect_text, unprotect_text

_LOGGER = logging.getLogger("occi.storage.db")
CURRENT_SCHEMA_VERSION = 1
SuggestionAction = Literal["shown", "copied", "dismissed", "pinned"]


class DatabaseCorruptError(RuntimeError):
    """Raised when the SQLite database appears corrupt or unreadable."""


@dataclass(frozen=True)
class SessionRecord:
    """Metadata row for a recorded conversation session."""

    id: str
    started_at: float
    ended_at: float | None
    pack_id: str
    session_language: str
    notes: str = ""


@dataclass(frozen=True)
class StoredSuggestion:
    """Decrypted suggestion record loaded from SQLite."""

    id: str
    session_id: str
    utterance_id: str
    payload: dict[str, Any]
    shown_at: float
    action: SuggestionAction


def _migration_v1(conn: sqlite3.Connection) -> None:
    conn.executescript("""
        CREATE TABLE IF NOT EXISTS sessions (
            id TEXT PRIMARY KEY,
            started_at REAL NOT NULL,
            ended_at REAL,
            pack_id TEXT NOT NULL,
            session_language TEXT NOT NULL,
            notes TEXT NOT NULL DEFAULT ''
        );

        CREATE TABLE IF NOT EXISTS utterances (
            id TEXT PRIMARY KEY,
            session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
            speaker TEXT NOT NULL,
            start_ms INTEGER NOT NULL,
            end_ms INTEGER NOT NULL,
            text_encrypted BLOB NOT NULL,
            language TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_utterances_session
            ON utterances(session_id, start_ms);

        CREATE TABLE IF NOT EXISTS suggestions (
            id TEXT PRIMARY KEY,
            session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
            utterance_id TEXT NOT NULL,
            payload_encrypted BLOB NOT NULL,
            shown_at REAL NOT NULL,
            action TEXT NOT NULL CHECK(action IN ('shown', 'copied', 'dismissed', 'pinned'))
        );

        CREATE INDEX IF NOT EXISTS idx_suggestions_session
            ON suggestions(session_id, shown_at);

        CREATE TABLE IF NOT EXISTS settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS schema_version (
            version INTEGER NOT NULL
        );
        """)


MIGRATIONS: list[tuple[int, Any]] = [
    (1, _migration_v1),
]


def backup_corrupt_database(db_path: Path) -> Path | None:
    """Rename a corrupt SQLite file (and its WAL/SHM sidecars) before starting fresh."""
    if not db_path.exists():
        return None
    stamp = time.strftime("%Y%m%d-%H%M%S")
    backup = db_path.with_name(f"{db_path.name}.corrupt.{stamp}.bak")
    shutil.move(str(db_path), str(backup))
    for suffix in ("-wal", "-shm"):
        sidecar = Path(f"{db_path}{suffix}")
        if sidecar.exists():
            shutil.move(str(sidecar), str(Path(f"{backup}{suffix}")))
    _LOGGER.warning("Backed up corrupt database to %s", backup)
    return backup


class OcciDatabase:
    """Thread-safe wrapper around OCCI's local WAL SQLite database."""

    def __init__(self, db_path: Path) -> None:
        self.db_path = db_path
        self._lock = threading.Lock()
        self._conn = self._open_and_migrate(db_path)

    def _open_and_migrate(self, db_path: Path) -> sqlite3.Connection:
        db_path.parent.mkdir(parents=True, exist_ok=True)
        conn: sqlite3.Connection | None = None
        try:
            conn = sqlite3.connect(
                str(db_path),
                timeout=5.0,
                check_same_thread=False,
            )
            conn.row_factory = sqlite3.Row
            conn.execute("PRAGMA journal_mode=WAL;")
            conn.execute("PRAGMA foreign_keys=ON;")
            conn.execute("PRAGMA busy_timeout=5000;")
            conn.execute("PRAGMA secure_delete=ON;")
            integrity = conn.execute("PRAGMA quick_check;").fetchone()
            if not integrity or str(integrity[0]).lower() != "ok":
                raise sqlite3.DatabaseError(f"SQLite quick_check failed for {db_path}")
            self._apply_migrations(conn)
            return conn
        except sqlite3.DatabaseError as exc:
            if conn is not None:
                with contextlib.suppress(Exception):
                    conn.close()
            raise DatabaseCorruptError(
                f"Database error opening {db_path}: {exc}"
            ) from exc

    @staticmethod
    def _apply_migrations(conn: sqlite3.Connection) -> None:
        has_version_table = (
            conn.execute(
                "SELECT name FROM sqlite_master WHERE type='table' AND name='schema_version'"
            ).fetchone()
            is not None
        )
        current_version = 0
        if has_version_table:
            row = conn.execute(
                "SELECT MAX(version) AS v FROM schema_version"
            ).fetchone()
            if row and row["v"] is not None:
                current_version = int(row["v"])

        for version, fn in MIGRATIONS:
            if version > current_version:
                with conn:
                    fn(conn)
                    conn.execute("DELETE FROM schema_version")
                    conn.execute(
                        "INSERT INTO schema_version(version) VALUES (?)", (version,)
                    )
                current_version = version

    def schema_version(self) -> int:
        """Return the active database schema version."""
        with self._lock:
            row = self._conn.execute(
                "SELECT MAX(version) AS v FROM schema_version"
            ).fetchone()
            return int(row["v"]) if row and row["v"] is not None else 0

    def close(self) -> None:
        """Close the SQLite connection cleanly."""
        with self._lock:
            self._conn.close()

    def create_session(
        self,
        session_id: str,
        started_at: float,
        pack_id: str,
        session_language: str,
        notes: str = "",
    ) -> SessionRecord:
        """Insert a new session record."""
        with self._lock, self._conn:
            self._conn.execute(
                """
                INSERT INTO sessions(id, started_at, ended_at, pack_id, session_language, notes)
                VALUES (?, ?, NULL, ?, ?, ?)
                """,
                (session_id, started_at, pack_id, session_language, notes),
            )
        return SessionRecord(
            id=session_id,
            started_at=started_at,
            ended_at=None,
            pack_id=pack_id,
            session_language=session_language,
            notes=notes,
        )

    def end_session(self, session_id: str, ended_at: float) -> None:
        """Mark an existing session as ended at timestamp ``ended_at``."""
        with self._lock, self._conn:
            self._conn.execute(
                "UPDATE sessions SET ended_at = ? WHERE id = ?",
                (ended_at, session_id),
            )

    def list_sessions(self) -> list[SessionRecord]:
        """Return all stored sessions ordered newest first."""
        with self._lock:
            rows = self._conn.execute("""
                SELECT id, started_at, ended_at, pack_id, session_language, notes
                FROM sessions
                ORDER BY started_at DESC
                """).fetchall()
        return [
            SessionRecord(
                id=str(r["id"]),
                started_at=float(r["started_at"]),
                ended_at=float(r["ended_at"]) if r["ended_at"] is not None else None,
                pack_id=str(r["pack_id"]),
                session_language=str(r["session_language"]),
                notes=str(r["notes"]),
            )
            for r in rows
        ]

    def add_utterance(
        self,
        utterance: Utterance,
        redact_phone_numbers: bool = True,
    ) -> None:
        """Redact sensitive data and persist an encrypted final utterance."""
        safe_text = redact_sensitive_text(
            utterance.normalized_text or utterance.text,
            redact_phone_numbers=redact_phone_numbers,
        )
        encrypted = protect_text(safe_text)
        start_ms = max(0, int(round(utterance.start_time * 1000.0)))
        end_ms = max(start_ms, int(round(utterance.end_time * 1000.0)))
        with self._lock, self._conn:
            self._conn.execute(
                """
                INSERT OR REPLACE INTO utterances(
                    id, session_id, speaker, start_ms, end_ms, text_encrypted, language
                )
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    utterance.id,
                    utterance.session_id,
                    utterance.speaker,
                    start_ms,
                    end_ms,
                    sqlite3.Binary(encrypted),
                    utterance.language,
                ),
            )

    def update_utterance_text(
        self,
        utterance: Utterance,
        redact_phone_numbers: bool = True,
    ) -> None:
        """Re-encrypt and update an existing stored utterance in place after retroactive redaction."""
        safe_text = redact_sensitive_text(
            utterance.normalized_text or utterance.text,
            redact_phone_numbers=redact_phone_numbers,
        )
        encrypted = protect_text(safe_text)
        with self._lock, self._conn:
            self._conn.execute(
                "UPDATE utterances SET text_encrypted = ? WHERE id = ?",
                (sqlite3.Binary(encrypted), utterance.id),
            )

    def load_session_utterances(self, session_id: str) -> list[Utterance]:
        """Load and DPAPI-decrypt all utterances belonging to ``session_id``."""
        with self._lock:
            rows = self._conn.execute(
                """
                SELECT id, session_id, speaker, start_ms, end_ms, text_encrypted, language
                FROM utterances
                WHERE session_id = ?
                ORDER BY start_ms ASC
                """,
                (session_id,),
            ).fetchall()
        result: list[Utterance] = []
        for row in rows:
            try:
                plaintext = unprotect_text(bytes(row["text_encrypted"]))
            except Exception as exc:
                _LOGGER.warning(
                    "Failed to decrypt utterance row (%s)", type(exc).__name__
                )
                plaintext = "[could not decrypt]"
            result.append(
                Utterance(
                    id=str(row["id"]),
                    session_id=str(row["session_id"]),
                    speaker=row["speaker"],
                    start_time=float(row["start_ms"]) / 1000.0,
                    end_time=float(row["end_ms"]) / 1000.0,
                    text=plaintext,
                    normalized_text=plaintext,
                    language=str(row["language"]),
                    is_final=True,
                )
            )
        return result

    def add_suggestion(
        self,
        suggestion_id: str,
        session_id: str,
        utterance_id: str,
        payload: dict[str, Any],
        shown_at: float,
        action: SuggestionAction = "shown",
        preserve_copied_reply: bool = True,
    ) -> str:
        """Encrypt and upsert one suggestion row per ``(session_id, utterance_id)`` (D8)."""
        with self._lock, self._conn:
            existing = self._conn.execute(
                """
                SELECT id, payload_encrypted, action
                FROM suggestions
                WHERE session_id = ? AND utterance_id = ?
                ORDER BY shown_at ASC
                LIMIT 1
                """,
                (session_id, utterance_id),
            ).fetchone()
            target_id = str(existing["id"]) if existing is not None else suggestion_id
            effective_action: SuggestionAction = action
            final_payload = dict(payload)
            if existing is not None:
                prior_action = str(existing["action"])
                if prior_action in {"copied", "pinned"} and action == "shown":
                    effective_action = prior_action  # type: ignore[assignment]
                if prior_action == "copied" and preserve_copied_reply:
                    try:
                        prior_payload = json.loads(
                            unprotect_text(bytes(existing["payload_encrypted"]))
                        )
                        if isinstance(prior_payload, dict) and prior_payload.get(
                            "suggested_reply"
                        ):
                            new_reply = final_payload.get("suggested_reply", "")
                            prior_reply = prior_payload.get("suggested_reply", "")
                            final_payload["suggested_reply"] = prior_reply
                            if new_reply and new_reply != prior_reply:
                                final_payload["alternative_reply"] = new_reply
                    except Exception as exc:
                        _LOGGER.warning(
                            "Could not preserve prior copied reply (%s)",
                            type(exc).__name__,
                        )
            raw_json = json.dumps(final_payload, ensure_ascii=False)
            encrypted = protect_text(raw_json)
            if existing is not None:
                self._conn.execute(
                    """
                    UPDATE suggestions
                    SET payload_encrypted = ?, shown_at = ?, action = ?
                    WHERE id = ?
                    """,
                    (
                        sqlite3.Binary(encrypted),
                        shown_at,
                        effective_action,
                        target_id,
                    ),
                )
            else:
                self._conn.execute(
                    """
                    INSERT INTO suggestions(
                        id, session_id, utterance_id, payload_encrypted, shown_at, action
                    )
                    VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (
                        target_id,
                        session_id,
                        utterance_id,
                        sqlite3.Binary(encrypted),
                        shown_at,
                        effective_action,
                    ),
                )
        return target_id

    def update_suggestion_action(
        self,
        suggestion_id: str,
        action: SuggestionAction,
    ) -> None:
        """Update the user feedback action (shown/copied/dismissed/pinned) on a suggestion."""
        with self._lock, self._conn:
            self._conn.execute(
                "UPDATE suggestions SET action = ? WHERE id = ?",
                (action, suggestion_id),
            )

    def load_session_suggestions(self, session_id: str) -> list[StoredSuggestion]:
        """Load and DPAPI-decrypt all suggestions belonging to ``session_id``."""
        with self._lock:
            rows = self._conn.execute(
                """
                SELECT id, session_id, utterance_id, payload_encrypted, shown_at, action
                FROM suggestions
                WHERE session_id = ?
                ORDER BY shown_at ASC
                """,
                (session_id,),
            ).fetchall()
        items: list[StoredSuggestion] = []
        for row in rows:
            try:
                raw_json = unprotect_text(bytes(row["payload_encrypted"]))
                parsed_payload = json.loads(raw_json)
                payload = parsed_payload if isinstance(parsed_payload, dict) else {}
            except Exception as exc:
                _LOGGER.warning(
                    "Failed to decrypt suggestion row (%s)", type(exc).__name__
                )
                payload = {
                    "suggested_reply": "[could not decrypt]",
                    "reason": "Corrupted or unreadable row",
                    "intent": "other",
                }
            items.append(
                StoredSuggestion(
                    id=str(row["id"]),
                    session_id=str(row["session_id"]),
                    utterance_id=str(row["utterance_id"]),
                    payload=payload,
                    shown_at=float(row["shown_at"]),
                    action=row["action"],
                )
            )
        return items

    def _secure_vacuum_unlocked(self) -> None:
        """Zero freed pages and truncate WAL/SHM sidecars outside a transaction."""
        self._conn.commit()
        self._conn.execute("PRAGMA wal_checkpoint(TRUNCATE);")
        self._conn.execute("VACUUM;")
        self._conn.execute("PRAGMA wal_checkpoint(TRUNCATE);")

    def delete_session(self, session_id: str) -> bool:
        """Delete a single session, zero freed pages, and vacuum the database."""
        with self._lock:
            with self._conn:
                cursor = self._conn.execute(
                    "DELETE FROM sessions WHERE id = ?",
                    (session_id,),
                )
                deleted = cursor.rowcount > 0
            if deleted:
                self._secure_vacuum_unlocked()
            return deleted

    def delete_sessions_older_than(self, cutoff_timestamp: float) -> int:
        """Delete expired sessions and reclaim/zero freed database pages."""
        with self._lock:
            with self._conn:
                cursor = self._conn.execute(
                    "DELETE FROM sessions WHERE COALESCE(ended_at, started_at) < ?",
                    (cutoff_timestamp,),
                )
                count = int(cursor.rowcount)
            if count > 0:
                self._secure_vacuum_unlocked()
            return count

    def delete_all_data(self) -> None:
        """Erase all stored sessions, utterances, suggestions, and vacuum cleanly."""
        with self._lock:
            with self._conn:
                self._conn.execute("DELETE FROM suggestions")
                self._conn.execute("DELETE FROM utterances")
                self._conn.execute("DELETE FROM sessions")
                self._conn.execute("DELETE FROM settings")
            self._secure_vacuum_unlocked()

    def set_setting(self, key: str, value: str) -> None:
        """Persist a key-value setting string."""
        with self._lock, self._conn:
            self._conn.execute(
                "INSERT OR REPLACE INTO settings(key, value) VALUES (?, ?)",
                (key, value),
            )

    def get_setting(self, key: str, default: str | None = None) -> str | None:
        """Retrieve a setting value, or ``default`` if missing."""
        with self._lock:
            row = self._conn.execute(
                "SELECT value FROM settings WHERE key = ?",
                (key,),
            ).fetchone()
            return str(row["value"]) if row is not None else default
