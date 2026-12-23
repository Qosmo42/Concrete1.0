"""Tests for D13 bad/undecryptable DB rows in History with type-only logging."""

from __future__ import annotations

import logging
import sqlite3
from pathlib import Path

import pytest

from occi.events import Utterance
from occi.storage.db import OcciDatabase
from occi.ui.history_view import format_session_export_text


def test_d13_damaged_db_rows_show_placeholder_and_preserve_healthy_rows(
    tmp_path: Path, caplog: pytest.LogCaptureFixture
) -> None:
    """D13: One corrupt DPAPI utterance & suggestion row yields placeholders without crashing History."""
    db_path = tmp_path / "occi.db"
    db = OcciDatabase(db_path)
    try:
        db.create_session(
            "s-bad", started_at=100.0, pack_id="sales", session_language="english"
        )
        db.add_utterance(
            Utterance(
                id="u-good",
                session_id="s-bad",
                speaker="other",
                start_time=1.0,
                end_time=2.0,
                text="Healthy utterance survives",
                normalized_text="Healthy utterance survives",
                language="english",
                is_final=True,
            )
        )
        db.add_utterance(
            Utterance(
                id="u-corrupt",
                session_id="s-bad",
                speaker="you",
                start_time=3.0,
                end_time=4.0,
                text="Temporary plaintext",
                normalized_text="Temporary plaintext",
                language="english",
                is_final=True,
            )
        )
        db.add_suggestion(
            suggestion_id="sug-good",
            session_id="s-bad",
            utterance_id="u-good",
            payload={"suggested_reply": "Healthy reply", "intent": "pricing_concern"},
            shown_at=102.0,
        )
        db.add_suggestion(
            suggestion_id="sug-corrupt",
            session_id="s-bad",
            utterance_id="u-corrupt",
            payload={"suggested_reply": "Will corrupt", "intent": "other"},
            shown_at=104.0,
        )
        db.close()

        # Corrupt ciphertext bytes on one utterance row and one suggestion row directly in SQLite.
        raw = sqlite3.connect(str(db_path))
        raw.execute(
            "UPDATE utterances SET text_encrypted = ? WHERE id = 'u-corrupt'",
            (sqlite3.Binary(b"CORRUPTED_BYTES_DO_NOT_DECRYPT"),),
        )
        raw.execute(
            "UPDATE suggestions SET payload_encrypted = ? WHERE id = 'sug-corrupt'",
            (sqlite3.Binary(b"CORRUPTED_SUG_BYTES"),),
        )
        raw.commit()
        raw.close()

        reopened = OcciDatabase(db_path)
        try:
            with caplog.at_level(logging.WARNING, logger="occi.storage.db"):
                utts = reopened.load_session_utterances("s-bad")
                sugs = reopened.load_session_suggestions("s-bad")
                export_txt = format_session_export_text(
                    reopened.list_sessions()[0], reopened
                )
            assert [u.normalized_text for u in utts] == [
                "Healthy utterance survives",
                "[could not decrypt]",
            ]
            assert [s.payload.get("suggested_reply") for s in sugs] == [
                "Healthy reply",
                "[could not decrypt]",
            ]
            assert "Healthy utterance survives" in export_txt
            assert "[could not decrypt]" in export_txt
            log_text = "\n".join(r.getMessage() for r in caplog.records)
            assert "CORRUPTED_BYTES" not in log_text
            assert "Temporary plaintext" not in log_text
        finally:
            reopened.close()
    finally:
        pass
