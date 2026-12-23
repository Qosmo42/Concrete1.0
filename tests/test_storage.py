"""Unit tests for M3 DPAPI encryption, SQLite WAL persistence, retention, and corruption recovery."""

from __future__ import annotations

import sqlite3
import time
from pathlib import Path

import pytest

from occi.events import Utterance
from occi.storage.crypto import protect_text, unprotect_text
from occi.storage.db import (
    CURRENT_SCHEMA_VERSION,
    DatabaseCorruptError,
    OcciDatabase,
    backup_corrupt_database,
)
from occi.storage.retention import SECONDS_PER_DAY, purge_expired_sessions


def test_dpapi_roundtrip_unicode() -> None:
    """Windows DPAPI encrypts and decrypts English + Hindi strings cleanly."""
    original = "Customer asked about क्रेडिट कार्ड annual fee ₹999."
    encrypted = protect_text(original)
    assert isinstance(encrypted, bytes)
    assert original.encode("utf-8") not in encrypted
    assert unprotect_text(encrypted) == original


def test_database_saves_and_reloads_encrypted_sessions(tmp_path: Path) -> None:
    """Sessions, redacted encrypted utterances, and suggestions round-trip via SQLite WAL."""
    db_path = tmp_path / "occi.db"
    db = OcciDatabase(db_path)
    try:
        assert db.schema_version() == CURRENT_SCHEMA_VERSION

        mode = db._conn.execute("PRAGMA journal_mode;").fetchone()[0]
        assert str(mode).lower() == "wal"

        db.create_session(
            session_id="sess-1",
            started_at=1000.0,
            pack_id="sales",
            session_language="hindi_hinglish",
        )
        db.add_utterance(
            Utterance(
                id="utt-1",
                session_id="sess-1",
                speaker="other",
                start_time=1.0,
                end_time=3.5,
                text="Annual fee is high and OTP is 445566",
                normalized_text="Annual fee is high and OTP is 445566",
                language="hindi_hinglish",
                is_final=True,
            )
        )
        db.add_suggestion(
            suggestion_id="sug-1",
            session_id="sess-1",
            utterance_id="utt-1",
            payload={
                "suggested_reply": "First year is free.",
                "intent": "pricing_concern",
            },
            shown_at=1004.0,
            action="shown",
        )
        db.update_suggestion_action("sug-1", "copied")
        db.end_session("sess-1", ended_at=1060.0)
    finally:
        db.close()

    # Verify raw database bytes do NOT contain plaintext transcript or suggestion content.
    raw_conn = sqlite3.connect(str(db_path))
    blob = raw_conn.execute(
        "SELECT text_encrypted FROM utterances WHERE id = 'utt-1'"
    ).fetchone()[0]
    raw_conn.close()
    assert b"Annual fee" not in bytes(blob)
    assert b"445566" not in bytes(blob)

    # Reopen and reload decrypted session data.
    reopened = OcciDatabase(db_path)
    try:
        sessions = reopened.list_sessions()
        assert len(sessions) == 1
        assert sessions[0].ended_at == 1060.0

        utts = reopened.load_session_utterances("sess-1")
        assert len(utts) == 1
        assert utts[0].normalized_text == "Annual fee is high and OTP is [REDACTED_OTP]"

        sugs = reopened.load_session_suggestions("sess-1")
        assert len(sugs) == 1
        assert sugs[0].action == "copied"
        assert sugs[0].payload["intent"] == "pricing_concern"
    finally:
        reopened.close()


def test_delete_session_and_delete_all_data(tmp_path: Path) -> None:
    """Deleting a session cascades to utterances/suggestions; delete_all_data clears everything."""
    db = OcciDatabase(tmp_path / "occi.db")
    try:
        for sid in ("s1", "s2"):
            db.create_session(
                sid, started_at=100.0, pack_id="sales", session_language="english"
            )
            db.add_utterance(
                Utterance(
                    id=f"u-{sid}",
                    session_id=sid,
                    speaker="you",
                    start_time=0.0,
                    end_time=1.0,
                    text="Hello",
                    normalized_text="Hello",
                    language="english",
                    is_final=True,
                )
            )
        assert db.delete_session("s1") is True
        assert db.load_session_utterances("s1") == []
        assert len(db.list_sessions()) == 1

        db.set_setting("theme", "dark")
        db.delete_all_data()
        assert db.list_sessions() == []
        assert db.get_setting("theme") is None
    finally:
        db.close()


def test_retention_deletes_only_expired_sessions(tmp_path: Path) -> None:
    """purge_expired_sessions removes sessions older than retention_days while keeping recent ones."""
    db = OcciDatabase(tmp_path / "occi.db")
    try:
        now = time.time()
        db.create_session(
            "old-sess",
            started_at=now - (10 * SECONDS_PER_DAY),
            pack_id="sales",
            session_language="english",
        )
        db.end_session("old-sess", ended_at=now - (8 * SECONDS_PER_DAY))

        db.create_session(
            "recent-sess",
            started_at=now - (2 * SECONDS_PER_DAY),
            pack_id="sales",
            session_language="english",
        )
        db.end_session("recent-sess", ended_at=now - (2 * SECONDS_PER_DAY))

        deleted = purge_expired_sessions(db, retention_days=7, now_timestamp=now)
        assert deleted == 1
        remaining_ids = [s.id for s in db.list_sessions()]
        assert remaining_ids == ["recent-sess"]
    finally:
        db.close()


def test_corrupt_database_detection_and_recovery(tmp_path: Path) -> None:
    """Corrupt SQLite files raise DatabaseCorruptError and can be backed up and recreated."""
    db_path = tmp_path / "occi.db"
    db_path.write_bytes(b"not-a-valid-sqlite-database-header")

    with pytest.raises(DatabaseCorruptError):
        OcciDatabase(db_path)

    backup = backup_corrupt_database(db_path)
    assert backup is not None
    assert backup.exists()
    assert not db_path.exists()

    fresh = OcciDatabase(db_path)
    try:
        assert fresh.schema_version() == CURRENT_SCHEMA_VERSION
    finally:
        fresh.close()


def test_p44_secure_delete_vacuum_leaves_zero_forensic_plaintext(
    tmp_path: Path,
) -> None:
    """P4.4: PRAGMA secure_delete=ON + VACUUM leaves zero deleted plaintext bytes on disk."""
    db_path = tmp_path / "forensic.db"
    db = OcciDatabase(db_path)
    marker_note = "FORENSIC_MARKER_SENSITIVE_SESSION_991827"
    marker_id = "sess-forensic-xyz-4455"
    try:
        assert int(db._conn.execute("PRAGMA secure_delete;").fetchone()[0]) == 1

        db.create_session(
            marker_id,
            started_at=1000.0,
            pack_id="sales",
            session_language="english",
            notes=marker_note,
        )
        db.add_utterance(
            Utterance(
                id="utt-f1",
                session_id=marker_id,
                speaker="other",
                start_time=0.0,
                end_time=1.0,
                text="Call me at 9876543210 right now",
                normalized_text="Call me at 9876543210 right now",
                language="english",
                is_final=True,
            ),
            redact_phone_numbers=False,
        )
        assert "9876543210" in db.load_session_utterances(marker_id)[0].normalized_text

        # Phone redaction flag is respected cleanly when True.
        db.add_utterance(
            Utterance(
                id="utt-f2",
                session_id=marker_id,
                speaker="other",
                start_time=1.0,
                end_time=2.0,
                text="Call me at 9876543210 right now",
                normalized_text="Call me at 9876543210 right now",
                language="english",
                is_final=True,
            ),
            redact_phone_numbers=True,
        )
        assert (
            "[REDACTED_PHONE]"
            in db.load_session_utterances(marker_id)[1].normalized_text
        )

        db.delete_all_data()
    finally:
        db.close()

    for suffix in ("", "-wal", "-shm"):
        candidate = Path(f"{db_path}{suffix}")
        if candidate.is_file():
            raw = candidate.read_bytes()
            assert marker_note.encode("utf-8") not in raw
            assert marker_id.encode("utf-8") not in raw
