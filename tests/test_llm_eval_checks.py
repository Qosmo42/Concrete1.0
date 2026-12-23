"""Tests for honest eval fixtures, deferred summaries, and prefill abort budgeting."""

from __future__ import annotations

import json
import threading
import time
from pathlib import Path

import pytest

from occi.config import LlmConfig, LlmProfileConfig, load_config
from occi.conversation.context import ContextEngine
from occi.events import Suggestion, Utterance
from occi.intelligence.llm_engine import LocalLlmEngine
from occi.intelligence.output_schema import build_output_json_schema
from occi.intelligence.recommender import RecommenderService, StageTimings
from occi.intelligence.retrieval import KnowledgeRetriever
from occi.packs.loader import load_all_packs


def _utt(uid: str, speaker: str, text: str) -> Utterance:
    return Utterance(
        id=uid,
        session_id="s-eval-checks",
        speaker=speaker,  # type: ignore[arg-type]
        start_time=0.0,
        end_time=1.0,
        text=text,
        normalized_text=text,
        language="english",
        is_final=True,
    )


def test_fix5_honest_eval_fixture_and_metrics() -> None:
    """Fix 5: honest eval fixture covers clean/negative/noisy ASR cases and trigger blocks >= 9/10 negatives."""
    from occi.intelligence.rules import match_pack_rules
    from occi.intelligence.trigger import evaluate_trigger

    honest = json.loads(
        Path("tests/fixtures/llm_snippets_honest.json").read_text(encoding="utf-8")
    )
    assert len(honest) >= 50
    clean = [x for x in honest if x.get("category") == "clean"]
    neg = [x for x in honest if x.get("category") == "negative"]
    noisy = [x for x in honest if x.get("category") == "noisy"]
    assert len(clean) == 30
    assert len(neg) >= 10
    assert len(noisy) == 10
    for item in honest:
        assert "expected_should_suggest" in item

    packs = load_all_packs(Path("packs").resolve()).packs
    blocked = 0
    for item in neg:
        u = _utt(item["id"], "other", item["turns"][-1]["text"])
        dec = evaluate_trigger(
            u, match_pack_rules(u.text, packs[item["pack"]].manifest)
        )
        if not dec.should_trigger:
            blocked += 1
    assert blocked >= 9

    for item in clean + noisy:
        u = _utt(item["id"], "other", item["turns"][-1]["text"])
        dec = evaluate_trigger(
            u, match_pack_rules(u.text, packs[item["pack"]].manifest)
        )
        assert dec.should_trigger is True, f"{item['id']} should trigger automatically"


def test_fix9_deferred_summary_cancels_on_new_request_and_skips_low_memory() -> None:
    """Fix 9: Summary runs only after 3s idle, cancels immediately on new request, and skips in low_memory_mode."""
    packs = load_all_packs(Path("packs").resolve()).packs
    sales_pack = packs["sales"]
    retriever = KnowledgeRetriever()
    retriever.index_packs(packs)

    class _SlowSummaryBackend:
        is_loaded = True
        active_profile_name = "normal"

        def __init__(self) -> None:
            self.json_call_times: list[float] = []
            self.summary_calls = 0
            self.summary_started = threading.Event()
            self.summary_cancelled = threading.Event()
            self.second_req_started = threading.Event()

        def count_tokens(self, text: str) -> int:
            return len(text.split())

        def generate_json_stream(
            self,
            messages,
            json_schema,
            on_token=None,
            on_first_token=None,
            cancel_event=None,
        ) -> str:
            now = time.perf_counter()
            self.json_call_times.append(now)
            if len(self.json_call_times) >= 2:
                self.second_req_started.set()
            if on_first_token:
                on_first_token()
            replies = [
                "Let me check the exact annual fee schedule on our card for you.",
                "Let me share the exact rewards and benefits options available for you.",
            ]
            reply_text = replies[min(len(self.json_call_times) - 1, len(replies) - 1)]
            return json.dumps(
                {
                    "should_suggest": True,
                    "intent": "pricing_concern",
                    "suggested_reply": reply_text,
                    "reason": "Direct answer",
                    "strategy": "handle_objection",
                    "confidence": "high",
                    "card_ids_used": ["sales-price-001"],
                    "needs_info": None,
                    "topic": "Pricing",
                    "customer_need": None,
                }
            )

        def generate_summary(self, turns_text, previous_summary, cancel_event=None):
            self.summary_calls += 1
            self.summary_started.set()
            if cancel_event is not None:
                if cancel_event.wait(5.0):
                    self.summary_cancelled.set()
                    return None
            else:
                time.sleep(5.0)
            return "Updated summary"

    try:
        # 1) Default 3.0s idle delay holds off summary immediately after a turn.
        cfg_default = load_config(Path("config/default.yaml")).model_copy(deep=True)
        cfg_default.low_memory_mode = False
        cfg_default.context.llm_summary_enabled = True
        ctx_default = ContextEngine(llm_summary_enabled=True, low_memory_mode=False)
        turns_10 = [
            _utt(
                f"u-{i}",
                "other" if i % 2 == 0 else "you",
                f"Turn {i}: annual fee question?",
            )
            for i in range(1, 11)
        ]
        for u in turns_10:
            ctx_default.process_utterance(u)

        backend_delay = _SlowSummaryBackend()
        svc_delay = RecommenderService(
            config=cfg_default,
            system_prompt_path=Path("prompts/copilot_system.txt"),
            retriever=retriever,
            context_engine=ctx_default,
            llm_engine=backend_delay,
        )
        assert svc_delay._summary_idle_delay_s == 3.0
        svc_delay.set_active_pack(sales_pack)
        svc_delay.start()
        try:
            svc_delay.suggest_now(turns_10)
            time.sleep(0.35)
            assert backend_delay.summary_calls == 0
        finally:
            svc_delay.stop(timeout=1.0)

        # 2) Fake 5s summary runs when idle and cancels at once when a new request arrives (< 300ms).
        ctx_fast = ContextEngine(llm_summary_enabled=True, low_memory_mode=False)
        for u in turns_10:
            ctx_fast.process_utterance(u)
        backend_fast = _SlowSummaryBackend()
        done_second = threading.Event()

        def _on_sug(sug: Suggestion, _timings: StageTimings) -> None:
            if sug.utterance_id == "u-11" and sug.stage == "ai":
                done_second.set()

        svc = RecommenderService(
            config=cfg_default,
            system_prompt_path=Path("prompts/copilot_system.txt"),
            retriever=retriever,
            context_engine=ctx_fast,
            llm_engine=backend_fast,
            on_suggestion=_on_sug,
            summary_idle_delay_s=0.05,
        )
        svc.set_active_pack(sales_pack)
        svc.start()
        try:
            svc.suggest_now(turns_10)
            assert backend_fast.summary_started.wait(timeout=1.5)
            u11 = _utt("u-11", "other", "Also explain rewards cashback")
            t_req = time.perf_counter()
            svc.suggest_now(turns_10 + [u11])
            assert backend_fast.summary_cancelled.wait(timeout=0.3)
            assert backend_fast.second_req_started.wait(timeout=0.3)
            start_latency_ms = (backend_fast.json_call_times[-1] - t_req) * 1000.0
            assert start_latency_ms < 300.0
            assert done_second.wait(timeout=1.0)
        finally:
            svc.stop(timeout=1.0)

        # 3) low_memory_mode skips LLM summaries completely even after idle elapsed.
        cfg_low = load_config(Path("config/default.yaml")).model_copy(deep=True)
        cfg_low.low_memory_mode = True
        cfg_low.context.llm_summary_enabled = True
        ctx_low = ContextEngine(llm_summary_enabled=True, low_memory_mode=False)
        for u in turns_10:
            ctx_low.process_utterance(u)
        backend_low = _SlowSummaryBackend()
        svc_low = RecommenderService(
            config=cfg_low,
            system_prompt_path=Path("prompts/copilot_system.txt"),
            retriever=retriever,
            context_engine=ctx_low,
            llm_engine=backend_low,
            summary_idle_delay_s=0.02,
        )
        svc_low.set_active_pack(sales_pack)
        svc_low.start()
        try:
            svc_low.suggest_now(turns_10)
            time.sleep(0.25)
            assert backend_low.summary_calls == 0
        finally:
            svc_low.stop(timeout=1.0)
    finally:
        retriever.close()


def test_r9_prefill_abort_prompt_budget_and_benchmark_metrics(
    caplog: pytest.LogCaptureFixture,
) -> None:
    """Item 9: Prefill abort callback cancels/times out cleanly, low_memory stays <900 prompt tokens, benchmark emits prompt_tokens & prefill_ms."""
    import logging

    cfg = load_config()
    assert cfg.llm.profiles["low_memory"].n_batch <= 64

    class _FakeAbortingLlama:
        def tokenize(self, b, add_bos=False):
            return b.decode("utf-8", errors="ignore").split()

        def create_chat_completion(self, **kwargs):
            if engine._check_abort(None):
                raise RuntimeError("llama_decode returned 2")
            raise AssertionError("Expected abort callback to stop prefill")

    llm_cfg = LlmConfig(
        active_profile="low_memory",
        timeout_seconds=0.05,
        profiles={
            "low_memory": LlmProfileConfig(
                model_path="models/llm/Qwen3-0.6B-Q4_K_M.gguf",
                n_ctx=1536,
                n_batch=64,
                max_tokens=220,
                prompt_suffix="/no_think",
            )
        },
    )
    engine = LocalLlmEngine(llm_cfg, Path("."))
    engine._llama = _FakeAbortingLlama()  # type: ignore[assignment]
    schema = build_output_json_schema(["other"], force_suggest=True)

    cancel_ev = threading.Event()
    cancel_ev.set()
    engine._abort_cancel_event = cancel_ev
    assert engine._check_abort(None) is True

    cancel_ev2 = threading.Event()
    orig_create = engine._llama.create_chat_completion

    def _cancel_mid_prefill(**kwargs):
        cancel_ev2.set()
        return orig_create(**kwargs)

    engine._llama.create_chat_completion = _cancel_mid_prefill  # type: ignore[method-assign]
    try:
        engine.generate_json_stream(
            messages=[{"role": "user", "content": "hi"}],
            json_schema=schema,
            cancel_event=cancel_ev2,
        )
        raise AssertionError("Expected InterruptedError")
    except InterruptedError:
        pass
    assert engine._abort_cancel_event is None
    assert engine._abort_deadline_s is None

    packs = load_all_packs(Path("packs").resolve()).packs
    retriever = KnowledgeRetriever()
    retriever.index_packs(packs)
    low_cfg = load_config().model_copy(deep=True)
    low_cfg.low_memory_mode = True
    low_cfg = type(low_cfg).model_validate(low_cfg.model_dump())

    class _OkBackend:
        is_loaded = True
        active_profile_name = "low_memory"

        def count_tokens(self, text: str) -> int:
            return len(text.split()) + 1

        def generate_json_stream(
            self,
            messages,
            json_schema,
            on_token=None,
            on_first_token=None,
            cancel_event=None,
        ) -> str:
            if on_first_token:
                on_first_token()
            return json.dumps(
                {
                    "should_suggest": True,
                    "intent": "pricing_concern",
                    "suggested_reply": "Let me share the details for our annual fee waiver.",
                    "reason": "Direct response",
                    "strategy": "handle_objection",
                    "confidence": "high",
                    "card_ids_used": ["sales-price-001"],
                    "needs_info": None,
                    "topic": "Fee",
                    "customer_need": None,
                }
            )

        def generate_summary(self, turns_text, previous_summary, cancel_event=None):
            return None

    try:
        caplog.set_level(logging.INFO, logger="occi.intelligence.recommender")
        svc = RecommenderService(
            config=low_cfg,
            system_prompt_path=Path("prompts/copilot_system.txt"),
            retriever=retriever,
            context_engine=ContextEngine(low_memory_mode=True),
            llm_engine=_OkBackend(),
        )
        long_turns = [
            _utt(
                f"u{i}",
                "other",
                "Customer asking detailed question about annual fee " * 12,
            )
            for i in range(8)
        ]
        _sug, timings = svc.generate_suggestion_sync(
            packs["sales"], long_turns, long_turns[-1], force=True
        )
        assert 0 < timings.prompt_tokens < 900
        assert any("prompt_tokens=" in rec.message for rec in caplog.records)

        from occi.system.timing import TimingRecord, summarize_stage_percentiles

        trec = TimingRecord.from_timestamps(
            utterance_id="u1",
            eot_detected_s=10.0,
            asr_final_s=10.01,
            retrieval_done_s=10.02,
            llm_first_token_s=10.52,
            llm_complete_s=12.02,
            ui_shown_s=12.03,
            used_cards_only=False,
            trigger_start_s=10.01,
            card_shown_s=10.025,
            prompt_tokens=timings.prompt_tokens,
            prefill_ms=500.0,
        )
        assert trec.prompt_tokens == timings.prompt_tokens
        assert trec.prefill_ms == 500.0
        pct = summarize_stage_percentiles([trec])
        assert pct["prefill_ms"]["p50_ms"] == 500.0
    finally:
        retriever.close()
