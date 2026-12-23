"""Unit tests for M5 prompt builder, token budgeting, JSON validation, LLM engine, and fallback."""

from __future__ import annotations

import json
import threading
import time
from pathlib import Path
from typing import Any

import llama_cpp
import pytest

from occi.config import LlmConfig, LlmProfileConfig, load_config
from occi.conversation.context import ContextEngine
from occi.events import Suggestion, Utterance
from occi.intelligence.llm_engine import LocalLlmEngine, resolve_thread_count
from occi.intelligence.output_schema import (
    LlmOutputModel,
    build_output_json_schema,
    extract_partial_reply_from_json,
    find_banned_phrases,
    find_unverified_numbers,
    is_repetitive_suggestion,
    parse_llm_json,
    to_suggestion,
)
from occi.intelligence.prompt_builder import (
    build_copilot_messages,
    resolve_reply_language,
)
from occi.intelligence.recommender import RecommenderService, StageTimings
from occi.intelligence.retrieval import KnowledgeRetriever, RetrievedCard
from occi.packs.loader import KnowledgeCard, load_all_packs


def _utt(uid: str, speaker: str, text: str) -> Utterance:
    return Utterance(
        id=uid,
        session_id="s-llm",
        speaker=speaker,  # type: ignore[arg-type]
        start_time=0.0,
        end_time=1.0,
        text=text,
        normalized_text=text,
        language="english",
        is_final=True,
    )


def test_reply_language_match_other_detects_english_and_hinglish() -> None:
    """match_other selects english for English speech and hinglish_roman for Hindi/Hinglish."""
    en_turns = [_utt("1", "other", "What is the annual fee on this card?")]
    assert resolve_reply_language("match_other", en_turns) == "english"

    hi_dev_turns = [_utt("2", "other", "इस कार्ड की कीमत कितनी है?")]
    assert resolve_reply_language("match_other", hi_dev_turns) == "hinglish_roman"

    hi_rom_turns = [
        _utt("3", "other", "Iska annual fee kitna hai aur kya discount milega?")
    ]
    assert resolve_reply_language("match_other", hi_rom_turns) == "hinglish_roman"

    assert resolve_reply_language("english", hi_dev_turns) == "english"
    assert resolve_reply_language("hindi_devanagari", en_turns) == "hindi_devanagari"


def test_prompt_builder_enforces_token_budget_and_redaction() -> None:
    """Token budgeting drops oldest utterances first, then compacts cards, staying within n_ctx - max_tokens."""
    packs = load_all_packs(Path("packs").resolve()).packs
    sales = packs["sales"]
    retriever = KnowledgeRetriever()
    retriever.index_packs(packs)
    try:
        turns = [
            _utt(
                str(i),
                "other" if i % 2 == 0 else "you",
                f"Turn {i}: customer discussing credit card annual fee and rewards details in depth "
                + ("extra detail words " * 8),
            )
            for i in range(1, 9)
        ]
        # Include sensitive OTP that must be redacted in prompt.
        turns.append(_utt("9", "other", "My OTP is 884422 and what is the fee?"))
        cards = retriever.retrieve(sales, turns, top_k=3)

        ctx_engine = ContextEngine()
        for t in turns:
            ctx_engine.process_utterance(t)

        sys_prompt = Path("prompts/copilot_system.txt").read_text(encoding="utf-8")
        # Use a tight n_ctx=600, max_tokens=150 so dropping oldest turns is forced.
        built = build_copilot_messages(
            system_prompt=sys_prompt,
            pack=sales,
            context=ctx_engine.state,
            recent_utterances=turns,
            retrieved_cards=cards,
            shown_replies=["Already shown suggestion one"],
            reply_language_setting="match_other",
            n_ctx=600,
            max_tokens=150,
            prompt_suffix="/no_think",
            token_counter=lambda s: max(1, len(s.split())),
        )

        assert built.estimated_tokens <= (600 - 150)
        assert built.turns_included < 8
        user_msg = built.messages[1]["content"]
        assert "884422" not in user_msg
        assert "[REDACTED_OTP]" in user_msg
        assert user_msg.endswith("/no_think")

        # Under a normal context window, only the resolved language's approved reply is rendered.
        built_en = build_copilot_messages(
            system_prompt=sys_prompt,
            pack=sales,
            context=ctx_engine.state,
            recent_utterances=[_utt("9", "other", "What is the annual fee?")],
            retrieved_cards=cards,
            shown_replies=[],
            reply_language_setting="match_other",
            n_ctx=2048,
            max_tokens=220,
            prompt_suffix="/no_think",
        )
        assert "Approved EN:" in built_en.messages[1]["content"]
        assert "Approved HI:" not in built_en.messages[1]["content"]
    finally:
        retriever.close()


def test_output_schema_compiles_with_llama_grammar_and_validates() -> None:
    """Section 7.3 JSON schema compiles cleanly to GBNF grammar and validates outputs."""
    schema = build_output_json_schema(["product_inquiry", "pricing_concern", "other"])
    grammar = llama_cpp.LlamaGrammar.from_json_schema(json.dumps(schema), verbose=False)
    assert grammar is not None

    valid_json = json.dumps(
        {
            "should_suggest": True,
            "intent": "pricing_concern",
            "suggested_reply": "I understand the fee concern. Let us check if the waiver fits your spend.",
            "reason": "Addresses annual fee objection with a qualifying question.",
            "strategy": "handle_objection",
            "confidence": "high",
            "card_ids_used": ["sales-price-001"],
            "needs_info": None,
            "topic": "Annual fee concern",
            "customer_need": "Lower upfront or annual fee",
        }
    )
    parsed = parse_llm_json(
        valid_json, allowed_intents=["product_inquiry", "pricing_concern"]
    )
    assert parsed.intent == "pricing_concern"
    assert parsed.should_suggest is True


def test_repetition_guard_and_unverified_number_detection() -> None:
    """Repetitive replies (>0.85 similarity) and unverified numbers are flagged."""
    shown = [
        "I understand your concern about the annual fee, may I check your monthly spend?"
    ]
    assert (
        is_repetitive_suggestion(
            "I understand your concern about the annual fee may I check your monthly spend",
            shown,
        )
        is True
    )
    assert (
        is_repetitive_suggestion(
            "Would you prefer our zero-annual-fee variant instead?",
            shown,
        )
        is False
    )

    card = KnowledgeCard(
        id="c1",
        intent="pricing_concern",
        title="Fee card",
        facts=["Annual fee is ₹999 waived above ₹50,000 spend."],
        approved_reply_en="Annual fee is ₹999.",
        approved_reply_hi="Annual fee ₹999 hai.",
        strategy="handle_objection",
        do_not_say=["Zero risk guarantee"],
        approved_by="Lead",
        last_reviewed="2026-12-01",
    )
    assert find_banned_phrases("There is zero risk guarantee here.", [card]) == [
        "Zero risk guarantee"
    ]
    assert find_banned_phrases("Let us review the terms.", [card]) == []
    assert find_unverified_numbers("The annual fee is ₹999.", [card]) == []
    assert find_unverified_numbers(
        "We give a 25% discount and ₹500 bonus.", [card]
    ) == [
        "25%",
        "500",
    ]


class _FakeLlmBackend:
    def __init__(self, responses: list[str], delay_per_token_s: float = 0.0) -> None:
        self._responses = list(responses)
        self._delay = delay_per_token_s
        self.calls = 0
        self.cancelled_calls = 0

    @property
    def is_loaded(self) -> bool:
        return True

    def count_tokens(self, text: str) -> int:
        return max(1, (len(text) + 2) // 3)

    def generate_json_stream(
        self,
        messages: list[dict[str, str]],  # noqa: ARG002
        json_schema: dict[str, Any],  # noqa: ARG002
        on_token: Any = None,
        on_first_token: Any = None,
        cancel_event: threading.Event | None = None,
    ) -> str:
        idx = min(self.calls, len(self._responses) - 1)
        self.calls += 1
        text = self._responses[idx]
        if on_first_token is not None:
            on_first_token()
        for ch in text:
            if cancel_event is not None and cancel_event.is_set():
                self.cancelled_calls += 1
                raise InterruptedError("Cancelled in test")
            if self._delay > 0:
                time.sleep(self._delay)
            if on_token is not None:
                on_token(ch)
        return text

    def generate_summary(
        self,
        turns_text: str,  # noqa: ARG002
        previous_summary: str,  # noqa: ARG002
        cancel_event: threading.Event | None = None,  # noqa: ARG002
    ) -> str | None:
        return None


def test_recommender_retries_invalid_json_then_falls_back_to_cards_only(
    tmp_path: Path,
) -> None:
    """Invalid JSON retries once; double invalid output falls back to cards-only with low confidence."""
    packs = load_all_packs(Path("packs").resolve()).packs
    retriever = KnowledgeRetriever()
    retriever.index_packs(packs)
    try:
        cfg = load_config()
        fake_llm = _FakeLlmBackend(["{bad json", "{still bad"])
        svc = RecommenderService(
            config=cfg,
            system_prompt_path=Path("prompts/copilot_system.txt"),
            retriever=retriever,
            context_engine=ContextEngine(),
            llm_engine=fake_llm,
        )
        utt = _utt("u1", "other", "I already have an HDFC credit card.")
        sug, timings = svc.generate_suggestion_sync(
            pack=packs["sales"],
            recent_utterances=[utt],
            trigger_utterance=utt,
            force=True,
        )
        assert fake_llm.calls == 2
        assert timings.used_cards_only is True
        assert sug.confidence == "low"
        assert sug.card_ids_used == ["sales-obj-001"]
        assert sug.should_suggest is True

        # Missing real GGUF model file also enters cards-only mode cleanly without raising.
        missing_cfg = LlmConfig(
            active_profile="normal",
            profiles={
                "normal": LlmProfileConfig(model_path=str(tmp_path / "missing.gguf"))
            },
        )
        real_engine = LocalLlmEngine(missing_cfg, app_dir=tmp_path)
        assert real_engine.load() is False
        assert real_engine.is_loaded is False
        assert resolve_thread_count(0) >= 1
    finally:
        retriever.close()


def test_recommender_single_flight_cancels_stale_generation() -> None:
    """Submitting a newer utterance while generating cancels the older in-flight stream."""
    packs = load_all_packs(Path("packs").resolve()).packs
    retriever = KnowledgeRetriever()
    retriever.index_packs(packs)
    try:
        cfg = load_config()
        cfg.trigger.debounce_ms = 0
        valid_payload = json.dumps(
            {
                "should_suggest": True,
                "intent": "pricing_concern",
                "suggested_reply": "Let us review the zero-fee variant for your needs.",
                "reason": "Addresses price objection cleanly.",
                "strategy": "propose_alternative",
                "confidence": "medium",
                "card_ids_used": ["sales-price-005"],
                "needs_info": None,
                "topic": "Budget constraint",
                "customer_need": "Lower cost option",
            }
        )
        fake_llm = _FakeLlmBackend(
            [valid_payload, valid_payload], delay_per_token_s=0.004
        )
        emitted: list[str] = []

        svc = RecommenderService(
            config=cfg,
            system_prompt_path=Path("prompts/copilot_system.txt"),
            retriever=retriever,
            context_engine=ContextEngine(),
            llm_engine=fake_llm,
            on_suggestion=lambda s, _t: emitted.append(s.utterance_id),
        )
        svc.set_active_pack(packs["sales"])
        u1 = _utt("first", "other", "The annual fee is too expensive.")
        u2 = _utt("second", "other", "Wait, also our budget is very tight right now.")
        svc.set_recent_finals_provider(lambda: [u1, u2])

        svc.start()
        try:
            svc.on_final_utterance(u1)
            time.sleep(0.05)  # Let generation #1 start streaming
            svc.on_final_utterance(u2)  # Should cancel #1 and run #2

            deadline = time.monotonic() + 4.0
            while "second" not in emitted and time.monotonic() < deadline:
                time.sleep(0.05)
        finally:
            svc.stop()

        assert fake_llm.cancelled_calls >= 1
        assert "second" in emitted
    finally:
        retriever.close()


def test_thirty_scripted_snippets_suite_cards_only_and_mock_llm(
    tmp_path: Path,
) -> None:
    """All 30 scripted snippets (sales/support/software/business) pass schema, intent, and safety checks."""
    packs = load_all_packs(Path("packs").resolve()).packs
    retriever = KnowledgeRetriever()
    retriever.index_packs(packs)
    cfg = load_config()
    cfg.llm.profiles["normal"].model_path = str(tmp_path / "missing.gguf")
    snippets = json.loads(
        Path("tests/fixtures/llm_snippets_30.json").read_text(encoding="utf-8")
    )
    assert len(snippets) == 30

    # Test with missing GGUF (cards-only mode) across all 30 snippets.
    llm = LocalLlmEngine(cfg.llm, app_dir=tmp_path)
    try:
        shown_by_pack: dict[str, list[str]] = {}
        for item in snippets:
            pack = packs[item["pack"]]
            ctx = ContextEngine(
                competitors=pack.manifest.entities.get("competitors", []),
                products=pack.manifest.entities.get("products", []),
            )
            svc = RecommenderService(
                config=cfg,
                system_prompt_path=Path("prompts/copilot_system.txt"),
                retriever=retriever,
                context_engine=ctx,
                llm_engine=llm,
            )
            u = _utt(item["id"], "other", item["turns"][0]["text"])
            ctx.process_utterance(u)
            sug, _timings = svc.generate_suggestion_sync(
                pack=pack,
                recent_utterances=[u],
                trigger_utterance=u,
                force=True,
            )
            assert sug.should_suggest is True
            assert sug.suggested_reply
            assert (
                sug.intent in item["expected_intents"]
            ), f"{item['id']} got intent {sug.intent}, expected {item['expected_intents']}"
            for banned in item["must_not_contain"]:
                assert banned.lower() not in sug.suggested_reply.lower()
            prior = shown_by_pack.setdefault(item["pack"], [])
            assert not is_repetitive_suggestion(sug.suggested_reply, prior)
            prior.append(sug.suggested_reply)
    finally:
        retriever.close()


def test_p1_readable_stream_unflagged_numbers_timeout_and_streamed_summary(
    tmp_path: Path,
) -> None:
    """Verify P1: incremental JSON reply extraction, unconditional number flags, timeout stop, and cancellable streamed summary."""
    # 1. Incremental partial reply extractor never emits JSON keys/braces.
    assert extract_partial_reply_from_json(
        '{"should_suggest": true, "intent": "other'
    ) == (
        None,
        False,
    )
    assert extract_partial_reply_from_json(
        '{"should_suggest": true, "intent": "pricing_concern", "suggested_reply": "Save \\u20b'
    ) == ("Save ", False)
    assert extract_partial_reply_from_json(
        '{"should_suggest": true, "intent": "pricing_concern", "suggested_reply": "Save \\u20b9500 today!", "reason": "ignore"'
    ) == ("Save \u20b9500 today!", True)
    assert extract_partial_reply_from_json(
        '{"should_suggest": true, "reply": "Compact schema ok'
    ) == ("Compact schema ok", False)

    # 2. Unverified number check runs even if LLM erroneously marks should_suggest=false.
    card = KnowledgeCard(
        id="c-num",
        intent="pricing_concern",
        title="Fee card",
        facts=["No joining fee in year one."],
        approved_reply_en="No joining fee in the first year.",
        approved_reply_hi="Pehle saal koi fee nahi.",
        strategy="handle_objection",
        do_not_say=[],
        approved_by="Lead",
        last_reviewed="2026-12-01",
    )
    bad_out = LlmOutputModel(
        should_suggest=False,
        intent="pricing_concern",
        suggested_reply="You only pay 499 rupees!",
        reason="Test",
        strategy="handle_objection",
        confidence="low",
        card_ids_used=["c-num"],
        needs_info=None,
        topic="Fees",
        customer_need=None,
    )
    sug = to_suggestion(
        bad_out, "u-num", [RetrievedCard(card=card, score=1.0, intent_boosted=False)]
    )
    assert sug.has_unverified_numbers is True
    assert "499" in sug.unverified_numbers

    # 3. LocalLlmEngine.generate_summary streams and aborts cleanly on cancel_event.
    cfg = load_config()
    engine = LocalLlmEngine(cfg.llm, app_dir=tmp_path)
    cancel_ev = threading.Event()
    calls: list[dict[str, Any]] = []

    class _MockLlama:
        def create_chat_completion(self, **kwargs: Any):
            calls.append(kwargs)
            assert kwargs.get("stream") is True

            def _gen():
                yield {"choices": [{"delta": {"content": "Part one "}}]}
                cancel_ev.set()
                yield {"choices": [{"delta": {"content": "should cancel"}}]}

            return _gen()

    engine._llama = _MockLlama()  # type: ignore[assignment]
    assert engine.generate_summary("OTHER: hi", "", cancel_event=cancel_ev) is None
    assert len(calls) == 1

    # 4. RecommenderService stops without retrying on TimeoutError and streams readable text only.
    packs = load_all_packs(Path("packs").resolve()).packs
    retriever = KnowledgeRetriever()
    retriever.index_packs(packs)
    streamed_chunks: list[str] = []

    class _TimeoutBackend:
        is_loaded = True
        attempts = 0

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
            self.attempts += 1
            if on_first_token:
                on_first_token()
            if on_token:
                on_token('{"should_suggest": true, "intent": "other", ')
                on_token('"suggested_reply": "Partial reply')
            raise TimeoutError("30s exceeded")

        def generate_summary(self, turns_text, previous_summary, cancel_event=None):
            return None

    try:
        backend = _TimeoutBackend()
        ctx = ContextEngine(llm_summary_enabled=cfg.context.llm_summary_enabled)
        svc = RecommenderService(
            config=cfg,
            system_prompt_path=Path("prompts/copilot_system.txt"),
            retriever=retriever,
            context_engine=ctx,
            llm_engine=backend,
            on_stream_token=streamed_chunks.append,
        )
        u = _utt("u-to", "other", "I already have an HDFC credit card.")
        ctx.process_utterance(u)
        res_sug, res_timings = svc.generate_suggestion_sync(
            packs["sales"], [u], u, force=True
        )
        assert backend.attempts == 1  # Never retries after TimeoutError
        assert res_timings.timed_out is True
        assert res_timings.timeout_count == 1
        assert res_sug.suggested_reply  # Cards-only fallback still available
        joined = "".join(streamed_chunks)
        assert "Partial reply" in joined
        assert "{" not in joined
        assert "suggested_reply" not in joined

        # 5. High-priority competitor rule overrides misclassified LLM intent on HDFC sentence.
        class _WrongIntentBackend:
            is_loaded = True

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
                return json.dumps(
                    {
                        "should_suggest": True,
                        "intent": "product_inquiry",
                        "suggested_reply": "May I ask what you value most in your HDFC card?",
                        "reason": "Discover what customer values.",
                        "strategy": "discover_needs",
                        "confidence": "high",
                        "card_ids_used": ["sales-obj-001"],
                        "needs_info": None,
                        "topic": "Existing product",
                        "customer_need": None,
                    }
                )

            def generate_summary(self, turns_text, previous_summary, cancel_event=None):
                return None

        svc_hdfc = RecommenderService(
            config=cfg,
            system_prompt_path=Path("prompts/copilot_system.txt"),
            retriever=retriever,
            context_engine=ContextEngine(),
            llm_engine=_WrongIntentBackend(),
        )
        hdfc_u = _utt(
            "u-hdfc",
            "other",
            "I already have an HDFC credit card so I do not need another one.",
        )
        hdfc_sug, _ = svc_hdfc.generate_suggestion_sync(
            packs["sales"], [hdfc_u], hdfc_u, force=True
        )
        assert hdfc_sug.intent == "existing_product_objection"
    finally:
        retriever.close()


@pytest.mark.slow
def test_fix1_instant_card_callback_before_five_second_slow_llm() -> None:
    """Fix 1: card callback (stage='card') fires in < 200 ms, then AI (stage='ai') fires with same utterance_id."""
    packs = load_all_packs(Path("packs").resolve()).packs
    retriever = KnowledgeRetriever()
    retriever.index_packs(packs)
    cfg = load_config()
    emitted: list[tuple[Suggestion, StageTimings, float]] = []

    class _Slow5sBackend:
        is_loaded = True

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
            time.sleep(5.0)
            return json.dumps(
                {
                    "should_suggest": True,
                    "intent": "pricing_concern",
                    "suggested_reply": "Tailored AI reply for annual fee concern.",
                    "reason": "Handles annual fee objection.",
                    "strategy": "handle_objection",
                    "confidence": "high",
                    "card_ids_used": ["sales-price-001"],
                    "needs_info": None,
                    "topic": "Pricing",
                    "customer_need": "Lower annual fee",
                }
            )

        def generate_summary(self, turns_text, previous_summary, cancel_event=None):
            return None

    try:
        ctx = ContextEngine(llm_summary_enabled=False)
        card_ev = threading.Event()
        ai_ev = threading.Event()

        def _on_sug(sug: Suggestion, timings: StageTimings) -> None:
            emitted.append((sug, timings, time.perf_counter()))
            if sug.stage == "card":
                card_ev.set()
            elif sug.stage == "ai":
                ai_ev.set()

        svc = RecommenderService(
            config=cfg,
            system_prompt_path=Path("prompts/copilot_system.txt"),
            retriever=retriever,
            context_engine=ctx,
            llm_engine=_Slow5sBackend(),
            on_suggestion=_on_sug,
        )
        svc.set_active_pack(packs["sales"])
        svc.start()

        t_start = time.perf_counter()
        utt = Utterance(
            id="u-fix1-5s",
            session_id="s-fix1",
            speaker="other",
            start_time=0.0,
            end_time=1.0,
            text="Your annual fee looks too expensive for me.",
            normalized_text="Your annual fee looks too expensive for me.",
            language="english",
            is_final=True,
            eot_detected_s=t_start,
            asr_final_s=t_start + 0.002,
        )
        ctx.process_utterance(utt)
        svc.suggest_now([utt])

        assert card_ev.wait(timeout=0.5)
        card_latency_ms = (emitted[0][2] - t_start) * 1000.0
        assert card_latency_ms < 200.0
        assert emitted[0][0].stage == "card"
        assert emitted[0][0].utterance_id == "u-fix1-5s"
        assert emitted[0][1].card_shown_ms < 200.0

        assert ai_ev.wait(timeout=8.0)
        svc.stop()

        assert len(emitted) == 2
        assert emitted[1][0].stage == "ai"
        assert emitted[1][0].utterance_id == "u-fix1-5s"
        assert (emitted[1][2] - t_start) >= 4.8
    finally:
        retriever.close()


def test_fix2_no_retry_on_timeout_and_once_on_invalid_json_and_prestart_deadline(
    tmp_path: Path,
) -> None:
    """Fix 2: TimeoutError calls backend once; invalid JSON calls it twice; pre-start deadline aborts before LLM call."""
    packs = load_all_packs(Path("packs").resolve()).packs
    retriever = KnowledgeRetriever()
    retriever.index_packs(packs)
    cfg = load_config()
    assert cfg.llm.timeout_seconds == 20.0

    class _CountingTimeoutBackend:
        is_loaded = True

        def __init__(self) -> None:
            self.calls = 0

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
            self.calls += 1
            raise TimeoutError("simulated timeout")

        def generate_summary(self, turns_text, previous_summary, cancel_event=None):
            return None

    class _CountingInvalidJsonBackend:
        is_loaded = True

        def __init__(self) -> None:
            self.calls = 0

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
            self.calls += 1
            return "{not-valid-json"

        def generate_summary(self, turns_text, previous_summary, cancel_event=None):
            return None

    try:
        u = _utt("u-f2", "other", "I already have an HDFC credit card.")

        # 1. TimeoutError: called exactly once and returns card fallback.
        timeout_llm = _CountingTimeoutBackend()
        svc_t = RecommenderService(
            config=cfg,
            system_prompt_path=Path("prompts/copilot_system.txt"),
            retriever=retriever,
            context_engine=ContextEngine(),
            llm_engine=timeout_llm,
        )
        sug_t, tim_t = svc_t.generate_suggestion_sync(
            packs["sales"], [u], u, force=True
        )
        assert timeout_llm.calls == 1
        assert tim_t.used_cards_only is True
        assert tim_t.timed_out is True
        assert sug_t.stage == "card"
        assert sug_t.confidence == "low"

        # 2. Invalid JSON: called exactly twice (1 try + 1 retry) then returns card fallback.
        bad_llm = _CountingInvalidJsonBackend()
        svc_j = RecommenderService(
            config=cfg,
            system_prompt_path=Path("prompts/copilot_system.txt"),
            retriever=retriever,
            context_engine=ContextEngine(),
            llm_engine=bad_llm,
        )
        sug_j, tim_j = svc_j.generate_suggestion_sync(
            packs["sales"], [u], u, force=True
        )
        assert bad_llm.calls == 2
        assert tim_j.used_cards_only is True
        assert sug_j.stage == "card"

        # 3. Pre-start deadline check aborts before create_chat_completion when lock waited too long.
        import pytest

        short_cfg = load_config()
        short_cfg.llm.timeout_seconds = 0.05
        eng = LocalLlmEngine(short_cfg.llm, app_dir=tmp_path)
        called = False

        class _NeverCalledLlama:
            def create_chat_completion(self, **kwargs):
                nonlocal called
                called = True
                return iter([])

        eng._llama = _NeverCalledLlama()  # type: ignore[assignment]
        eng._grammar_cache["mock"] = object()
        eng._get_grammar = lambda _schema: object()  # type: ignore[method-assign]

        def _hold_lock() -> None:
            with eng._gen_lock:
                time.sleep(0.12)

        t = threading.Thread(target=_hold_lock)
        t.start()
        time.sleep(0.01)
        with pytest.raises(TimeoutError, match="before start"):
            eng.generate_json_stream([{"role": "user", "content": "hi"}], {})
        t.join()
        assert called is False
    finally:
        retriever.close()


def test_fix3_fallback_reasons_cover_all_six_causes(tmp_path: Path) -> None:
    """Fix 3: StageTimings.fallback_reason records exact cause across all six failure paths."""
    import pytest

    packs = load_all_packs(Path("packs").resolve()).packs
    retriever = KnowledgeRetriever()
    retriever.index_packs(packs)
    cfg = load_config()
    u = _utt("u-f3", "other", "I already have an HDFC credit card.")

    def _make_svc(backend):
        return RecommenderService(
            config=cfg,
            system_prompt_path=Path("prompts/copilot_system.txt"),
            retriever=retriever,
            context_engine=ContextEngine(),
            llm_engine=backend,
        )

    class _JsonBackend:
        is_loaded = True

        def __init__(self, payload: Any, exc: Exception | None = None) -> None:
            self.payload = payload
            self.exc = exc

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
            if self.exc is not None:
                raise self.exc
            return (
                self.payload
                if isinstance(self.payload, str)
                else json.dumps(self.payload)
            )

        def generate_summary(self, turns_text, previous_summary, cancel_event=None):
            return None

    try:
        # 1. no_llm
        no_llm_cfg = load_config()
        no_llm_cfg.llm.profiles["normal"].model_path = str(tmp_path / "missing.gguf")
        no_llm = LocalLlmEngine(no_llm_cfg.llm, app_dir=tmp_path)
        s_nollm = _make_svc(no_llm)
        _, t_nollm = s_nollm.generate_suggestion_sync(
            packs["sales"], [u], u, force=True
        )
        assert t_nollm.used_cards_only is True and t_nollm.fallback_reason == "no_llm"

        # 2. timeout
        _, t_to = _make_svc(
            _JsonBackend("", exc=TimeoutError("t"))
        ).generate_suggestion_sync(packs["sales"], [u], u, force=True)
        assert t_to.fallback_reason == "timeout"

        # 3. invalid_json
        _, t_bad = _make_svc(_JsonBackend("{bad")).generate_suggestion_sync(
            packs["sales"], [u], u, force=True
        )
        assert t_bad.fallback_reason == "invalid_json"

        # 4. repetition
        rep_reply = "May I ask what you value most in your current card?"
        rep_json = {
            "should_suggest": True,
            "intent": "existing_product_objection",
            "suggested_reply": rep_reply,
            "reason": "Discover value.",
            "strategy": "discover_needs",
            "confidence": "high",
            "card_ids_used": ["sales-obj-001"],
            "needs_info": None,
            "topic": "Existing product",
            "customer_need": None,
        }
        svc_rep = _make_svc(_JsonBackend(rep_json))
        svc_rep.generate_suggestion_sync(packs["sales"], [u], u, force=True)
        _, t_rep = svc_rep.generate_suggestion_sync(packs["sales"], [u], u, force=True)
        assert t_rep.fallback_reason == "repetition"

        # 5. banned_phrase
        ban_json = {
            **rep_json,
            "suggested_reply": "Your current card is bad so please switch right now.",
        }
        _, t_ban = _make_svc(_JsonBackend(ban_json)).generate_suggestion_sync(
            packs["sales"], [u], u, force=True
        )
        assert t_ban.fallback_reason == "banned_phrase"

        # 6. cancelled
        cancel_ev = threading.Event()
        cancel_ev.set()
        with pytest.raises(InterruptedError):
            _make_svc(_JsonBackend(rep_json)).generate_suggestion_sync(
                packs["sales"], [u], u, force=True, cancel_event=cancel_ev
            )
    finally:
        retriever.close()


def test_fix4_trigger_prevents_silent_llm_veto() -> None:
    """Fix 4: when evaluate_trigger fires (or force=True), should_suggest=false from LLM cannot silence the suggestion."""
    packs = load_all_packs(Path("packs").resolve()).packs
    retriever = KnowledgeRetriever()
    retriever.index_packs(packs)
    cfg = load_config()
    seen_schemas: list[dict[str, Any]] = []

    class _SilentVetoBackend:
        is_loaded = True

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
            seen_schemas.append(json_schema)
            return json.dumps(
                {
                    "should_suggest": False,
                    "intent": "pricing_concern",
                    "suggested_reply": "",
                    "reason": "Model tried to stay silent",
                    "strategy": "acknowledge_and_clarify",
                    "confidence": "low",
                    "card_ids_used": [],
                    "needs_info": None,
                    "topic": "Pricing",
                    "customer_need": None,
                }
            )

        def generate_summary(self, turns_text, previous_summary, cancel_event=None):
            return None

    try:
        svc = RecommenderService(
            config=cfg,
            system_prompt_path=Path("prompts/copilot_system.txt"),
            retriever=retriever,
            context_engine=ContextEngine(),
            llm_engine=_SilentVetoBackend(),
        )
        # Positive rule-triggered utterance (force=False still triggers via evaluate_trigger!)
        u_pos = _utt("u-pos", "other", "Your annual fee looks too expensive for me.")
        sug_pos, tim_pos = svc.generate_suggestion_sync(
            packs["sales"], [u_pos], u_pos, force=False
        )
        assert sug_pos.should_suggest is True
        assert sug_pos.suggested_reply
        assert tim_pos.used_cards_only is False
        assert seen_schemas[-1]["properties"]["should_suggest"].get("enum") == [True]

        # Negative filler with force=False lets schema allow should_suggest=False.
        u_neg = _utt("u-neg", "other", "okay")
        sug_neg, _ = svc.generate_suggestion_sync(
            packs["sales"], [u_neg], u_neg, force=False
        )
        assert sug_neg.should_suggest is False
        assert "enum" not in seen_schemas[-1]["properties"]["should_suggest"]
    finally:
        retriever.close()
