"""Unit tests for P3.4 strong-card LLM skip and 64-entry session reply cache."""

from __future__ import annotations

import copy
import json
import logging
from pathlib import Path

from occi.config import load_config
from occi.conversation.context import ContextEngine
from occi.events import Utterance
from occi.intelligence.recommender import SESSION_REPLY_CACHE_MAX, RecommenderService
from occi.intelligence.retrieval import KnowledgeRetriever
from occi.packs.loader import load_all_packs
from occi.storage.db import OcciDatabase


def _utt(uid: str, text: str, speaker: str = "other") -> Utterance:
    return Utterance(
        id=uid,
        session_id="s-cache",
        speaker=speaker,
        start_time=float(uid) if uid.isdigit() else 0.0,
        end_time=(float(uid) if uid.isdigit() else 0.0) + 0.5,
        text=text,
        normalized_text=text,
        language="en-IN",
        is_final=True,
    )


class _CountingJsonBackend:
    """Fake LLM generating disjoint non-numeric grounded replies (never trips repetition)."""

    is_loaded = True
    _BANK_A = (
        "alpha",
        "bravo",
        "charlie",
        "delta",
        "echo",
        "foxtrot",
        "golf",
        "hotel",
        "india",
        "juliet",
    )
    _BANK_B = (
        "kilo",
        "lima",
        "mike",
        "november",
        "oscar",
        "papa",
        "quebec",
        "romeo",
        "sierra",
        "tango",
    )

    def __init__(self, custom_first: str | None = None) -> None:
        self.calls = 0
        self.custom_first = custom_first

    def count_tokens(self, text: str) -> int:
        return len(text) // 4

    def generate_json_stream(
        self,
        messages,
        json_schema,
        on_token=None,
        on_first_token=None,
        cancel_event=None,
    ) -> str:
        idx = self.calls
        self.calls += 1
        if idx == 0 and self.custom_first:
            reply = self.custom_first
        else:
            a = self._BANK_A[idx % len(self._BANK_A)]
            b = self._BANK_B[(idx // len(self._BANK_A)) % len(self._BANK_B)]
            tag = f"tag{chr(97 + (idx % 26))}{chr(97 + ((idx // 26) % 26))}"
            reply = f"{a.capitalize()} {b} option {tag}."
        return json.dumps({"should_suggest": True, "reply": reply})

    def generate_summary(self, turns_text, previous_summary, cancel_event=None):
        return None


def test_strong_high_priority_card_skips_llm_unless_forced_or_repetitive() -> None:
    """High-priority rule + high retrieval score skips LLM; force=True & repetition do not."""
    packs = load_all_packs(Path("packs")).packs
    retriever = KnowledgeRetriever()
    retriever.index_packs(packs)
    cfg = load_config()
    backend = _CountingJsonBackend(
        "I respect your current card and can explain differences clearly."
    )
    svc = RecommenderService(
        config=cfg,
        system_prompt_path=Path("prompts/copilot_system.txt"),
        retriever=retriever,
        context_engine=ContextEngine(),
        llm_engine=backend,
    )
    try:
        u1 = _utt(
            "1", "I already have an HDFC credit card so I do not need another one."
        )
        sug1, tim1 = svc.generate_suggestion_sync(packs["sales"], [u1], u1, force=False)
        assert backend.calls == 0
        assert tim1.llm_skipped is True
        assert tim1.used_cards_only is False
        assert sug1.intent == "existing_product_objection"
        assert sug1.confidence == "high"
        assert "Strong rule + card match" in sug1.reason

        # Repeating the exact same turn right away honors repetition guard (does NOT skip blindly).
        u2 = _utt(
            "2", "I already have an HDFC credit card so I do not need another one."
        )
        sug2, tim2 = svc.generate_suggestion_sync(packs["sales"], [u2], u2, force=False)
        assert backend.calls == 1
        assert tim2.llm_skipped is False
        assert sug2.stage == "ai"

        # force=True ("Suggest now") always invokes LLM even on high-priority turns.
        svc.reset_session()
        u3 = _utt("3", "I already have an HDFC credit card right now.")
        sug3, tim3 = svc.generate_suggestion_sync(packs["sales"], [u3], u3, force=True)
        assert backend.calls == 2
        assert tim3.llm_skipped is False
        assert sug3.stage == "ai"
    finally:
        retriever.close()


def test_software_and_business_packs_and_low_scores_never_skip_llm() -> None:
    """Technical/business discussions and lower-score turns always run the LLM."""
    packs = load_all_packs(Path("packs")).packs
    retriever = KnowledgeRetriever()
    retriever.index_packs(packs)
    cfg = load_config()
    backend = _CountingJsonBackend(
        "Trade-offs depend on team needs and operational constraints."
    )
    svc = RecommenderService(
        config=cfg,
        system_prompt_path=Path("prompts/copilot_system.txt"),
        retriever=retriever,
        context_engine=ContextEngine(),
        llm_engine=backend,
    )
    try:
        sw_pack = copy.deepcopy(packs["software"])
        sw_pack.manifest.rules[0].priority = "high"
        u_sw = _utt("1", "Should we move to microservices or stay modular monolith?")
        _sug_sw, tim_sw = svc.generate_suggestion_sync(
            sw_pack, [u_sw], u_sw, force=False
        )
        assert backend.calls == 1
        assert tim_sw.llm_skipped is False

        biz_pack = copy.deepcopy(packs["business"])
        biz_pack.manifest.rules[0].priority = "high"
        u_biz = _utt("2", "Can we revisit the project scope and delivery timeline?")
        _sug_biz, tim_biz = svc.generate_suggestion_sync(
            biz_pack, [u_biz], u_biz, force=False
        )
        assert backend.calls == 2
        assert tim_biz.llm_skipped is False

        # High skip threshold prevents skipping on weaker retrieval scores.
        cfg.trigger.skip_llm_score_threshold = 95.0
        sales_u = _utt("3", "I already have an HDFC credit card.")
        _sug_low, tim_low = svc.generate_suggestion_sync(
            packs["sales"], [sales_u], sales_u, force=False
        )
        assert backend.calls == 3
        assert tim_low.llm_skipped is False
    finally:
        retriever.close()


def test_session_reply_cache_lru_redaction_and_zero_sqlite_or_log_leakage(
    tmp_path: Path, caplog
) -> None:
    """64-entry LRU cache reuses replies after window expiry, excludes redacted/DB/logs."""
    packs = load_all_packs(Path("packs")).packs
    retriever = KnowledgeRetriever()
    retriever.index_packs(packs)
    cfg = load_config()
    backend = _CountingJsonBackend(
        "Let me explain the card features and eligibility details carefully."
    )
    svc = RecommenderService(
        config=cfg,
        system_prompt_path=Path("prompts/copilot_system.txt"),
        retriever=retriever,
        context_engine=ContextEngine(),
        llm_engine=backend,
    )
    caplog.set_level(logging.DEBUG, logger="occi.intelligence.recommender")
    db = OcciDatabase(tmp_path / "cache_privacy.db")
    try:
        # 1. Populate cache entry for a normal non-skipped turn.
        q1 = _utt(
            "1", "What cashback or reward benefits do you offer on dining spends?"
        )
        sug1, tim1 = svc.generate_suggestion_sync(packs["sales"], [q1], q1, force=False)
        assert backend.calls == 1
        assert tim1.cache_hit is False
        assert svc.cache_size == 1

        # Repeating immediately within the 30-reply window avoids repetition; calls LLM.
        q1_imm = _utt(
            "2", "What cashback or reward benefits do you offer on dining spends?"
        )
        sug_imm, tim_imm = svc.generate_suggestion_sync(
            packs["sales"], [q1_imm], q1_imm, force=False
        )
        assert backend.calls == 2
        assert tim_imm.cache_hit is False

        # Advance 35 unrelated shown replies so older reply rolls out of repetition window.
        with svc._lock:  # noqa: SLF001
            svc._shown_replies = [
                f"Unrelated prior advice item {chr(65 + (i % 26))}" for i in range(35)
            ]
        q1_again = _utt(
            "3", "What cashback or reward benefits do you offer on dining spends?!"
        )
        sug_hit, tim_hit = svc.generate_suggestion_sync(
            packs["sales"], [q1_again], q1_again, force=False
        )
        assert backend.calls == 2
        assert tim_hit.cache_hit is True
        assert sug_hit.suggested_reply == sug_imm.suggested_reply

        # 2. Utterances containing OTPs/redacted markers never enter cache.
        q_otp = _utt("4", "My OTP is 482915 and what is the annual fee on this card?")
        _sug_otp, _ = svc.generate_suggestion_sync(
            packs["sales"], [q_otp], q_otp, force=False
        )
        with svc._lock:  # noqa: SLF001
            cached_keys_str = " ".join(str(k) for k in svc._reply_cache)
        assert "482915" not in cached_keys_str
        assert "REDACTED" not in cached_keys_str

        # 3. Verify 64-entry LRU eviction ceiling and reset_session clearing.
        for i in range(SESSION_REPLY_CACHE_MAX + 10):
            qi = _utt(
                str(10 + i),
                f"What reward benefits apply on travel booking query {i}?",
            )
            svc.generate_suggestion_sync(packs["sales"], [qi], qi, force=False)
        assert svc.cache_size <= SESSION_REPLY_CACHE_MAX

        # 4. Confirm SQLite has zero cache tables/rows and logs contain zero raw utterance text.
        assert db.list_sessions() == []
        table_names = [
            r[0]
            for r in db._conn.execute(  # noqa: SLF001
                "SELECT name FROM sqlite_master WHERE type='table'"
            ).fetchall()
        ]
        assert not any("cache" in name.lower() for name in table_names)
        joined_logs = "\n".join(rec.getMessage() for rec in caplog.records)
        assert "dining spends" not in joined_logs
        assert "eligibility details" not in joined_logs
        assert "482915" not in joined_logs

        svc.reset_session()
        assert svc.cache_size == 0
    finally:
        db.close()
        retriever.close()
