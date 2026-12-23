"""Tests for number-word normalization, protected claim synonyms, and pack card grounding."""

from __future__ import annotations

import json
from pathlib import Path

from occi.config import load_config
from occi.conversation.context import ContextEngine
from occi.events import Utterance
from occi.intelligence.output_schema import find_unverified_numbers
from occi.intelligence.recommender import RecommenderService
from occi.intelligence.retrieval import KnowledgeRetriever, RetrievedCard
from occi.packs.loader import KnowledgeCard, load_all_packs


def _utt(uid: str, speaker: str, text: str) -> Utterance:
    return Utterance(
        id=uid,
        session_id="s-grounding",
        speaker=speaker,  # type: ignore[arg-type]
        start_time=0.0,
        end_time=1.0,
        text=text,
        normalized_text=text,
        language="english",
        is_final=True,
    )


def test_fix8_number_words_claims_and_hidden_unverified_retry_flow() -> None:
    """Fix 8: word numbers and claims flag against annual_fee_concern; unverified AI output retries once then hides."""
    from occi.intelligence.output_schema import UNVERIFIED_HIDDEN_NOTE

    packs = load_all_packs(Path("packs").resolve()).packs
    sales_pack = packs["sales"]
    fee_card = next(c for c in sales_pack.cards if c.id == "sales-price-001")

    assert find_unverified_numbers("You get five percent cashback", [fee_card])
    assert find_unverified_numbers("There is zero annual fee for life", [fee_card])
    assert find_unverified_numbers(
        "Ismein paanch percent cashback milta hai", [fee_card]
    )
    assert find_unverified_numbers("Lifetime free offer guaranteed today", [fee_card])
    assert (
        find_unverified_numbers("Let me check the exact fee for you", [fee_card]) == []
    )

    # Normal English verbs ('do') and 'day one' must not be converted into false numbers.
    assert (
        find_unverified_numbers("How do you plan to check from day one?", [fee_card])
        == []
    )

    # Symmetric normalization: facts with word numbers verify matching digits in reply.
    word_fact_card = KnowledgeCard(
        id="wf-1",
        intent="pricing_concern",
        title="Word fact test",
        facts=[
            "Cashback is five percent up to two thousand rupees, zero joining fee waived first year."
        ],
        approved_reply_en="You get 5% up to 2000.",
        approved_reply_hi="5% cashback.",
        strategy="handle_objection",
        do_not_say=[],
        approved_by="Lead",
        last_reviewed="2026-12-01",
    )
    assert (
        find_unverified_numbers(
            "You get 5% cashback up to 2,000 rupees with zero fee waived.",
            [word_fact_card],
        )
        == []
    )

    # Recommender retries once on unverified figure, then shows approved card reply with hidden note.
    retriever = KnowledgeRetriever()
    retriever.index_packs(packs)
    cfg = load_config()

    class _HallucinatingBackend:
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
            return json.dumps(
                {
                    "should_suggest": True,
                    "intent": "pricing_concern",
                    "suggested_reply": "You get five percent cashback guaranteed forever.",
                    "reason": "Attracts customer",
                    "strategy": "handle_objection",
                    "confidence": "high",
                    "card_ids_used": ["sales-price-001"],
                    "needs_info": None,
                    "topic": "Pricing",
                    "customer_need": None,
                }
            )

        def generate_summary(self, turns_text, previous_summary, cancel_event=None):
            return None

    try:
        bad_backend = _HallucinatingBackend()
        svc = RecommenderService(
            config=cfg,
            system_prompt_path=Path("prompts/copilot_system.txt"),
            retriever=retriever,
            context_engine=ContextEngine(),
            llm_engine=bad_backend,
        )
        u = _utt("u-f8", "other", "Your annual fee is too expensive.")
        sug, tim = svc.generate_suggestion_sync(sales_pack, [u], u, force=True)
        assert bad_backend.calls == 2
        assert tim.used_cards_only is True
        assert tim.fallback_reason == "unverified_number"
        assert sug.suggested_reply == fee_card.approved_reply_en
        assert UNVERIFIED_HIDDEN_NOTE in sug.reason
    finally:
        retriever.close()


def test_r1_ambiguous_roman_hindi_number_words_require_context() -> None:
    """Item 1: saath/char/das/tees/sau/ek/do stay words in normal prose and convert with units or compounds."""
    from occi.intelligence.output_schema import normalize_number_words

    packs = load_all_packs(Path("packs").resolve()).packs
    annual_fee_card = next(c for c in packs["sales"].cards if c.id == "sales-price-001")

    assert (
        find_unverified_numbers(
            "Main aapke saath hoon, fee waiver check karte hain",
            [annual_fee_card],
        )
        == []
    )
    assert (
        find_unverified_numbers(
            "Hum ek saath handover documentation banate hain aur char log dekhenge.",
            [annual_fee_card],
        )
        == []
    )

    assert find_unverified_numbers("saath hazaar rupees", [annual_fee_card]) == [
        "60000"
    ]
    assert find_unverified_numbers("do sau rupees", [annual_fee_card]) == ["200"]
    assert find_unverified_numbers(
        "Ismein paanch percent cashback milta hai", [annual_fee_card]
    ) == ["5"]
    assert normalize_number_words("saat din mein") == "7 din mein"
    assert normalize_number_words("saat") == "7"


def test_r2_all_pack_cards_approved_replies_have_no_unverified_numbers() -> None:
    """Item 2: Every card across all 4 starter packs passes self-verification against its own facts."""
    from occi.intelligence.output_schema import build_cards_only_suggestion

    packs = load_all_packs(Path("packs").resolve()).packs
    checked_cards = 0
    for pack_id, pack in packs.items():
        for card in pack.cards:
            checked_cards += 1
            if card.approved_reply_en:
                assert (
                    find_unverified_numbers(card.approved_reply_en, [card]) == []
                ), f"{pack_id}/{card.id} approved_reply_en flagged"
                rc_en = RetrievedCard(card=card, score=1.0, intent_boosted=True)
                sug_en = build_cards_only_suggestion(
                    utterance_id="chk-en",
                    retrieved_cards=[rc_en],
                    reply_language="english",
                )
                assert (
                    not sug_en.has_unverified_numbers
                ), f"{pack_id}/{card.id} cards-only EN showed warning"
            if card.approved_reply_hi:
                assert (
                    find_unverified_numbers(card.approved_reply_hi, [card]) == []
                ), f"{pack_id}/{card.id} approved_reply_hi flagged"
                rc_hi = RetrievedCard(card=card, score=1.0, intent_boosted=True)
                sug_hi = build_cards_only_suggestion(
                    utterance_id="chk-hi",
                    retrieved_cards=[rc_hi],
                    reply_language="hinglish_roman",
                )
                assert (
                    not sug_hi.has_unverified_numbers
                ), f"{pack_id}/{card.id} cards-only HI showed warning"
    assert checked_cards == 56


def test_r3_protected_claim_synonyms_flagged_against_annual_fee_card() -> None:
    """Item 3: Indirect unverified fee/multiplier claims flag against annual_fee_concern."""
    packs = load_all_packs(Path("packs").resolve()).packs
    annual_fee_card = next(c for c in packs["sales"].cards if c.id == "sales-price-001")

    for bad_reply in (
        "There is no annual charge",
        "It is completely complimentary for you",
        "You pay half the fee on renewal",
        "You earn double the reward points",
        "Fee aadha ho jayega with spending",
        "You get triple points and dugna benefit bilkul free, muft, no cost, cost-free",
    ):
        assert find_unverified_numbers(
            bad_reply, [annual_fee_card]
        ), f"Expected unverified claim flag for: {bad_reply!r}"

    assert (
        find_unverified_numbers("Let me check the exact fee for you", [annual_fee_card])
        == []
    )

    supported_card = KnowledgeCard(
        id="claim-ok",
        intent="pricing_concern",
        title="Supported claim test",
        facts=["Complimentary airport lounge access with no annual charge."],
        approved_reply_en="It includes complimentary access with no annual charge.",
        approved_reply_hi="Complimentary access milta hai.",
        strategy="explain_value",
        do_not_say=[],
        approved_by="Lead",
        last_reviewed="2026-12-01",
    )
    assert (
        find_unverified_numbers(
            "You get complimentary access with no annual charge.", [supported_card]
        )
        == []
    )
