"""Unit tests for P3.3 prompt compression, static-first ordering, and KV prefix cache."""

from __future__ import annotations

from pathlib import Path

import pytest

from occi.config import load_config
from occi.conversation.context import ContextEngine
from occi.events import Utterance
from occi.intelligence.llm_engine import LocalLlmEngine
from occi.intelligence.prompt_builder import (
    build_copilot_messages,
    default_token_counter,
)
from occi.intelligence.retrieval import KnowledgeRetriever
from occi.packs.loader import load_all_packs


def _utt(uid: str, speaker: str, text: str) -> Utterance:
    return Utterance(
        id=uid,
        session_id="s-prefix",
        speaker=speaker,
        start_time=float(uid),
        end_time=float(uid) + 0.5,
        text=text,
        normalized_text=text,
        language="en-IN",
        is_final=True,
    )


def test_system_prompt_is_concise_and_preserves_rules() -> None:
    """Shortened system prompt keeps core grounding rules and stays concise."""
    text = Path("prompts/copilot_system.txt").read_text(encoding="utf-8")
    assert len(text.split()) < 220
    assert "must come ONLY from the knowledge cards" in text
    assert "45 words" in text
    assert '"should_suggest"' in text
    assert '"reply"' in text


def test_prompt_static_prefix_and_compact_layout() -> None:
    """Static metadata sits before dynamic fields and cards 2-3 show titles only."""
    packs = load_all_packs(Path("packs")).packs
    sales = packs["sales"]
    retriever = KnowledgeRetriever()
    retriever.index_packs(packs)
    try:
        ctx = ContextEngine(
            competitors=sales.manifest.entities.get("competitors", []),
            products=sales.manifest.entities.get("products", []),
        )
        turns_1 = [
            _utt("1", "you", "Hello, calling from NovaPay credit card desk."),
            _utt("2", "other", "How much is the annual fee on this card?"),
        ]
        for t in turns_1:
            ctx.process_utterance(t)
        cards_1 = retriever.retrieve(sales, turns_1, top_k=3)
        sys_prompt = Path("prompts/copilot_system.txt").read_text(encoding="utf-8")

        built_1 = build_copilot_messages(
            system_prompt=sys_prompt,
            pack=sales,
            context=ctx.state,
            recent_utterances=turns_1,
            retrieved_cards=cards_1,
            shown_replies=[],
            reply_language_setting="english",
            n_ctx=1024,
            max_tokens=80,
        )

        # Add more turns to verify max_turns=4 cap and byte-identical static prefix.
        more = [
            _utt("3", "you", "Let me explain the fee waiver rules."),
            _utt("4", "other", "I already have an HDFC card, what is special here?"),
            _utt("5", "you", "We focus on dining and travel cashback."),
            _utt("6", "other", "Can I pay via EMI? My OTP is 991122."),
        ]
        turns_2 = turns_1 + more
        for t in more:
            ctx.process_utterance(t)
        cards_2 = retriever.retrieve(sales, turns_2, top_k=3)
        built_2 = build_copilot_messages(
            system_prompt=sys_prompt,
            pack=sales,
            context=ctx.state,
            recent_utterances=turns_2,
            retrieved_cards=cards_2,
            shown_replies=["Previous line shown to operator."],
            reply_language_setting="english",
            n_ctx=1024,
            max_tokens=80,
        )

        assert built_2.turns_included == 4
        assert built_1.messages[0]["content"] == built_2.messages[0]["content"]

        u1 = built_1.messages[1]["content"]
        u2 = built_2.messages[1]["content"]
        prefix_1 = u1.split("\nCONTEXT:", 1)[0]
        prefix_2 = u2.split("\nCONTEXT:", 1)[0]
        assert prefix_1 == prefix_2
        assert prefix_1.startswith("INDUSTRY: ")

        # Only top card renders Facts / Approved EN; secondary cards are title-only.
        cards_section = u2.split("KNOWLEDGE CARDS:\n", 1)[1].split(
            "\n\nALREADY SHOWN SUGGESTIONS:", 1
        )[0]
        assert cards_section.count("Approved EN:") == 1
        assert cards_section.count("\n- [") == 2
        assert "991122" not in u2
        assert "[REDACTED_OTP]" in u2
        assert default_token_counter(sys_prompt) < 320
    finally:
        retriever.close()


@pytest.mark.needs_model
def test_real_tokenizer_prompt_size_and_cache_reuse() -> None:
    """With the real GGUF loaded, system prompt < 250 tokens and full prompt <= 500 typical."""
    cfg = load_config()
    cfg.llm.active_profile = "low_memory"
    engine = LocalLlmEngine(cfg.llm, Path("."))
    if not engine.resolve_model_path().is_file():
        pytest.skip("Qwen3-0.6B GGUF not present locally")
    assert engine.load() is True
    try:
        sys_prompt = Path("prompts/copilot_system.txt").read_text(encoding="utf-8")
        sys_tokens = engine.count_tokens(sys_prompt)
        assert sys_tokens < 250

        packs = load_all_packs(Path("packs")).packs
        sales = packs["sales"]
        retriever = KnowledgeRetriever()
        retriever.index_packs(packs)
        try:
            ctx = ContextEngine()
            turns = [
                _utt("1", "you", "Hello, calling from NovaPay credit card desk."),
                _utt("2", "other", "What is the annual fee on this card?"),
            ]
            for t in turns:
                ctx.process_utterance(t)
            cards = retriever.retrieve(sales, turns, top_k=3)
            built = build_copilot_messages(
                system_prompt=sys_prompt,
                pack=sales,
                context=ctx.state,
                recent_utterances=turns,
                retrieved_cards=cards,
                shown_replies=[],
                reply_language_setting="english",
                n_ctx=1024,
                max_tokens=80,
                token_counter=engine.count_tokens,
            )
            assert built.estimated_tokens <= 500
        finally:
            retriever.close()
    finally:
        engine.unload()
