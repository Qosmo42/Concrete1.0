"""Tests for P3.2 compact reply-only LLM JSON schema, code metadata resolution, and early stop."""

from __future__ import annotations

import json
import time
from pathlib import Path

import llama_cpp

from occi.config import LlmConfig, LlmProfileConfig, load_config
from occi.conversation.context import ContextEngine
from occi.events import Utterance
from occi.intelligence.llm_engine import LocalLlmEngine
from occi.intelligence.output_schema import (
    build_output_json_schema,
    extract_partial_reply_from_json,
    parse_llm_json,
    to_suggestion,
)
from occi.intelligence.recommender import RecommenderService
from occi.intelligence.retrieval import KnowledgeRetriever
from occi.intelligence.rules import match_pack_rules
from occi.packs.loader import load_all_packs


def test_compact_reply_only_schema_and_grammar_compile() -> None:
    """P3.2 schema contains only should_suggest and reply, and compiles to LlamaGrammar."""
    cfg = load_config()
    assert 80 <= cfg.llm.profiles["normal"].max_tokens <= 120
    assert 80 <= cfg.llm.profiles["low_memory"].max_tokens <= 120

    schema = build_output_json_schema(force_suggest=True)
    assert set(schema["properties"].keys()) == {"should_suggest", "reply"}
    assert schema["required"] == ["should_suggest", "reply"]
    grammar = llama_cpp.LlamaGrammar.from_json_schema(json.dumps(schema), verbose=False)
    assert grammar is not None

    parsed = parse_llm_json(
        '{"should_suggest": true, "reply": "Let me check that fee waiver."}'
    )
    assert parsed.should_suggest is True
    assert parsed.suggested_reply == "Let me check that fee waiver."


def test_code_populates_intent_strategy_reason_confidence_and_topic() -> None:
    """to_suggestion + RecommenderService derive metadata cleanly when LLM emits reply only."""
    packs = load_all_packs(Path("packs").resolve()).packs
    retriever = KnowledgeRetriever()
    retriever.index_packs(packs)
    try:
        sales = packs["sales"]
        utt = Utterance(
            id="u-p32",
            session_id="s-p32",
            speaker="other",
            start_time=0.0,
            end_time=1.0,
            text="I already have an HDFC credit card",
            normalized_text="I already have an HDFC credit card",
            language="english",
            is_final=True,
            eot_detected_s=time.perf_counter(),
            asr_final_s=time.perf_counter(),
        )
        rules = match_pack_rules(utt.text, sales.manifest)
        retrieved = retriever.retrieve(sales, [utt], top_k=3)
        parsed = parse_llm_json(
            '{"should_suggest": true, "reply": "May I ask what benefits matter most on your current card?"}'
        )
        sug = to_suggestion(
            parsed,
            utterance_id="u-p32",
            retrieved_cards=retrieved,
            pack_claims=sales.claims,
            rule_matches=rules,
            customer_need="Compare card benefits",
        )
        assert sug.intent == "existing_product_objection"
        assert sug.strategy == retrieved[0].card.strategy
        assert sug.reason == f"Card: {retrieved[0].card.title}"
        assert sug.card_ids_used == [retrieved[0].card.id]
        assert sug.confidence == "high"
        assert sug.topic == retrieved[0].card.title
        assert sug.customer_need == "Compare card benefits"
    finally:
        retriever.close()


def test_early_stop_stops_stream_right_when_json_closes(
    tmp_path: Path, monkeypatch
) -> None:
    """generate_json_stream stops consuming trailing tokens right after closing JSON brace."""
    gguf = tmp_path / "m.gguf"
    gguf.write_bytes(b"GGUF")
    consumed: list[str] = []

    class _EarlyStopLlama:
        metadata: dict[str, str] = {}

        def tokenize(self, data: bytes, add_bos: bool = False) -> list[int]:
            return list(range(max(1, len(data.split()))))

        def create_chat_completion(self, **_kw):
            def _gen():
                for tok in (
                    '{"should_suggest": true, ',
                    '"reply": "Hello.',
                    '"}',
                    "\n\n",
                    "EXTRA_TRAILING_TOKENS_MUST_STOP",
                ):
                    consumed.append(tok)
                    yield {"choices": [{"delta": {"content": tok}}]}

            return _gen()

    monkeypatch.setattr(llama_cpp, "Llama", lambda **_kw: _EarlyStopLlama())
    monkeypatch.setattr(
        llama_cpp.LlamaGrammar, "from_json_schema", lambda *_a, **_kw: object()
    )
    cfg = LlmConfig(
        active_profile="normal",
        timeout_seconds=2.0,
        profiles={"normal": LlmProfileConfig(model_path=str(gguf), max_tokens=80)},
    )
    eng = LocalLlmEngine(cfg, tmp_path)
    assert eng.load() is True
    out = eng.generate_json_stream(
        [{"role": "user", "content": "hi"}],
        build_output_json_schema(force_suggest=True),
    )
    assert out.strip().endswith('"}')
    assert "EXTRA_TRAILING_TOKENS_MUST_STOP" not in consumed
    assert extract_partial_reply_from_json(
        '{"should_suggest": true, "reply": "Hi\\u20b'
    ) == ("Hi", False)
    assert extract_partial_reply_from_json(
        '{"should_suggest": true, "reply": "Hi\\u20b9!"}'
    ) == ("Hi₹!", True)


def test_recommender_end_to_end_with_compact_reply_only_json() -> None:
    """RecommenderService fills metadata cleanly when backend returns 2-field reply-only JSON."""
    packs = load_all_packs(Path("packs").resolve()).packs
    retriever = KnowledgeRetriever()
    retriever.index_packs(packs)

    class _CompactBackend:
        is_loaded = True

        def count_tokens(self, text: str) -> int:
            return max(1, len(text.split()))

        def generate_json_stream(
            self,
            messages,
            json_schema,
            on_token=None,
            on_first_token=None,
            cancel_event=None,
        ) -> str:
            assert set(json_schema["properties"].keys()) == {"should_suggest", "reply"}
            if on_first_token:
                on_first_token()
            return '{"should_suggest": true, "reply": "Let me check our annual fee waiver rules for your spend."}'

        def generate_summary(self, *_a, **_kw):
            return None

    try:
        cfg = load_config()
        svc = RecommenderService(
            config=cfg,
            system_prompt_path=Path("prompts/copilot_system.txt"),
            retriever=retriever,
            context_engine=ContextEngine(),
            llm_engine=_CompactBackend(),
        )
        utt = Utterance(
            id="p32-e2e",
            session_id="s-p32",
            speaker="other",
            start_time=0.0,
            end_time=1.0,
            text="Your annual fee looks high for me",
            normalized_text="Your annual fee looks high for me",
            language="english",
            is_final=True,
        )
        sug, _timings = svc.generate_suggestion_sync(
            packs["sales"], [utt], utt, force=True
        )
        assert sug.should_suggest is True
        assert sug.intent == "pricing_concern"
        assert sug.reason.startswith("Card:")
        assert sug.card_ids_used == ["sales-price-001"]
    finally:
        retriever.close()
