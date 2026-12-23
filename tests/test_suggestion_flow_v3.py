"""Tests for v3 UI & intelligence fixes: D3 no unchecked AI text, D8 single DB row, D9 single budget, D10 card-first debounce."""

from __future__ import annotations

import json
import sqlite3
import threading
import time
from pathlib import Path
from typing import Any

from PySide6.QtWidgets import QApplication

from occi.config import load_config
from occi.conversation.context import ContextEngine
from occi.events import Suggestion, Utterance
from occi.intelligence.recommender import RecommenderService, StageTimings
from occi.intelligence.retrieval import KnowledgeRetriever
from occi.packs.loader import load_all_packs
from occi.storage.db import OcciDatabase
from occi.ui.suggestion_panel import CHECKING_REPLY_PLACEHOLDER, SuggestionPanel


def _ensure_qt() -> QApplication:
    app = QApplication.instance()
    if isinstance(app, QApplication):
        return app
    return QApplication([])


def test_d3_no_unchecked_ai_text_reaches_panel_while_streaming() -> None:
    """D3: Unchecked streamed tokens never appear in SuggestionPanel before validation."""
    _ensure_qt()
    panel = SuggestionPanel()
    try:
        panel.begin_streaming()
        assert panel._reply_box.toPlainText() == CHECKING_REPLY_PLACEHOLDER
        seen_texts: list[str] = []
        for chunk in (
            '{"should_suggest": true, ',
            '"reply": "You get 5% cashback guaranteed forever',
            ' only 0 annual fee"}',
        ):
            panel.append_stream_token(chunk)
            seen_texts.append(panel._reply_box.toPlainText())
        assert all(t == CHECKING_REPLY_PLACEHOLDER for t in seen_texts)
        assert not any("cashback" in t or "5%" in t for t in seen_texts)

        checked_sug = Suggestion(
            id="s-d3",
            utterance_id="u-d3",
            should_suggest=True,
            intent="pricing_concern",
            suggested_reply="Let me check the exact fee waiver details for you.",
            reason="Card grounded",
            strategy="handle_objection",
            confidence="high",
            card_ids_used=["sales-price-001"],
            stage="ai",
        )
        panel.show_suggestion(checked_sug)
        assert panel._reply_box.toPlainText() == checked_sug.suggested_reply
    finally:
        panel.close()


def test_d8_one_db_row_per_suggestion_and_copied_card_preserved(tmp_path: Path) -> None:
    """D8: Stage-1 card + Stage-2 AI share one DB row; copied card reply is preserved."""
    db_path = tmp_path / "occi.db"
    db = OcciDatabase(db_path)
    try:
        db.create_session(
            "s1", started_at=100.0, pack_id="sales", session_language="english"
        )
        db.add_suggestion(
            suggestion_id="sug-card-1",
            session_id="s1",
            utterance_id="utt-1",
            payload={
                "suggested_reply": "Approved card reply",
                "intent": "pricing_concern",
            },
            shown_at=101.0,
            action="shown",
        )
        db.update_suggestion_action("sug-card-1", "copied")

        # AI refinement for same utterance arrives after user copied card.
        db.add_suggestion(
            suggestion_id="sug-card-1",
            session_id="s1",
            utterance_id="utt-1",
            payload={
                "suggested_reply": "AI refined reply",
                "intent": "pricing_concern",
            },
            shown_at=103.0,
            action="shown",
            preserve_copied_reply=True,
        )
        raw_conn = sqlite3.connect(str(db_path))
        row_count = raw_conn.execute(
            "SELECT COUNT(*) FROM suggestions WHERE session_id='s1'"
        ).fetchone()[0]
        raw_conn.close()
        assert row_count == 1

        rows = db.load_session_suggestions("s1")
        assert len(rows) == 1
        assert rows[0].action == "copied"
        assert rows[0].payload["suggested_reply"] == "Approved card reply"
        assert rows[0].payload["alternative_reply"] == "AI refined reply"
    finally:
        db.close()


def test_d9_single_suggestion_budget_not_doubled_on_retry() -> None:
    """D9: Retries share one llm.suggestion_budget_s instead of getting a fresh full timeout."""
    packs = load_all_packs(Path("packs").resolve()).packs
    retriever = KnowledgeRetriever()
    retriever.index_packs(packs)

    class _SlowBadBackend:
        is_loaded = True

        def __init__(self) -> None:
            self.calls = 0

        def count_tokens(self, text: str) -> int:
            return len(text) // 4

        def generate_json_stream(
            self,
            messages: Any,
            json_schema: Any,
            on_token: Any = None,
            on_first_token: Any = None,
            cancel_event: threading.Event | None = None,
        ) -> str:
            self.calls += 1
            for _ in range(20):
                if cancel_event is not None and cancel_event.is_set():
                    raise InterruptedError("cancelled")
                time.sleep(0.025)
            return json.dumps(
                {"should_suggest": True, "reply": "You get 50% off guaranteed"}
            )

        def generate_summary(self, **_kwargs: Any) -> None:
            return None

    try:
        cfg = load_config()
        cfg.llm.timeout_seconds = 5.0
        cfg.llm.suggestion_budget_s = 0.25
        backend = _SlowBadBackend()
        svc = RecommenderService(
            config=cfg,
            system_prompt_path=Path("prompts/copilot_system.txt"),
            retriever=retriever,
            context_engine=ContextEngine(),
            llm_engine=backend,
        )
        utt = Utterance(
            id="u-d9",
            session_id="s-d9",
            speaker="other",
            start_time=0.0,
            end_time=1.0,
            text="The annual fee is very expensive.",
            normalized_text="The annual fee is very expensive.",
            language="english",
            is_final=True,
        )
        t0 = time.monotonic()
        sug, timings = svc.generate_suggestion_sync(
            packs["sales"], [utt], utt, force=True
        )
        elapsed = time.monotonic() - t0
        assert elapsed < 0.8
        assert backend.calls == 1
        assert timings.timed_out is True
        assert sug.stage == "card"
    finally:
        retriever.close()


def test_d10_card_fires_immediately_while_ai_debounces() -> None:
    """D10: Final Other turn shows card under 0.3s while AI stage waits for 400ms/1200ms debounce."""
    packs = load_all_packs(Path("packs").resolve()).packs
    retriever = KnowledgeRetriever()
    retriever.index_packs(packs)

    class _FastAiBackend:
        is_loaded = True

        def count_tokens(self, text: str) -> int:
            return len(text) // 4

        def generate_json_stream(self, **_kwargs: Any) -> str:
            return json.dumps(
                {
                    "should_suggest": True,
                    "reply": "Let me check fee waiver eligibility for you.",
                }
            )

        def generate_summary(self, **_kwargs: Any) -> None:
            return None

    try:
        cfg = load_config()
        cfg.trigger.debounce_ms = 600
        cfg.trigger.fast_debounce_ms = 300
        cfg.trigger.skip_llm_on_strong_card = False

        events: list[tuple[str, float, str]] = []
        done = threading.Event()

        def _on_sug(sug: Suggestion, _timings: StageTimings) -> None:
            events.append((sug.stage, time.monotonic(), sug.id))
            if sug.stage == "ai":
                done.set()

        svc = RecommenderService(
            config=cfg,
            system_prompt_path=Path("prompts/copilot_system.txt"),
            retriever=retriever,
            context_engine=ContextEngine(),
            llm_engine=_FastAiBackend(),
            on_suggestion=_on_sug,
        )
        svc.set_active_pack(packs["sales"])
        utt = Utterance(
            id="u-d10",
            session_id="s-d10",
            speaker="other",
            start_time=0.0,
            end_time=1.0,
            text="Why is your annual fee so high compared to others?",
            normalized_text="Why is your annual fee so high compared to others?",
            language="english",
            is_final=True,
        )
        svc.set_recent_finals_provider(lambda: [utt])
        svc.start()
        try:
            t_start = time.monotonic()
            svc.on_final_utterance(utt)
            # Card must arrive immediately (< 0.3s), well before 300ms+ AI debounce completes.
            assert events and events[0][0] == "card"
            assert (events[0][1] - t_start) < 0.3
            assert done.wait(timeout=2.0)
            ai_events = [e for e in events if e[0] == "ai"]
            assert ai_events
            assert ai_events[0][2] == events[0][2]  # D8: AI reuses card Suggestion.id
        finally:
            svc.stop()
    finally:
        retriever.close()
