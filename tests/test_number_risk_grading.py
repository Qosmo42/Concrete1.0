"""Tests for N5 risk-graded number checking (product_fact, service_promise, operator_action)."""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

import pytest

from occi.config import load_config
from occi.conversation.context import ContextEngine
from occi.events import Utterance
from occi.intelligence.output_schema import (
    UNVERIFIED_HIDDEN_NOTE,
    UNVERIFIED_NUMBER_WARNING,
    classify_unverified_issues,
)
from occi.intelligence.recommender import RecommenderService
from occi.intelligence.retrieval import KnowledgeRetriever
from occi.packs.loader import KnowledgeCard, KnowledgePack, PackManifest


def _make_card() -> KnowledgeCard:
    return KnowledgeCard(
        id="annual_fee_concern",
        intent="annual_fee_concern",
        title="Annual Fee Concern",
        why="Acknowledge the concern and clarify verification options.",
        facts=[
            "Standard card terms apply based on customer eligibility.",
            "Fee details must be confirmed from the official schedule.",
        ],
        approved_reply_en="Let me check the exact fee structure for your eligibility.",
        approved_reply_hi="Main aapke liye exact fee details check karta hoon.",
        strategy="handle_objection",
        do_not_say=["It is completely free for everyone"],
        status="approved",
        approved_by="Lead",
        last_reviewed="2026-12-21",
    )


def _make_pack(card: KnowledgeCard) -> KnowledgePack:
    return KnowledgePack(
        manifest=PackManifest(
            id="sales",
            name="Sales Pack",
            version="1.0",
            description="Test sales pack",
            domain="sales",
            intents=["annual_fee_concern"],
            default_language="hinglish",
        ),
        cards=[card],
    )


class _FixedBackend:
    is_loaded = True

    def __init__(self, replies: list[str]) -> None:
        self._replies = list(replies)
        self.calls = 0

    def count_tokens(self, text: str) -> int:
        return len(text) // 4

    def generate_json_stream(
        self,
        messages: Any,
        json_schema: Any,
        on_token: Any = None,
        on_first_token: Any = None,
        cancel_event: Any = None,
    ) -> str:
        idx = min(self.calls, len(self._replies) - 1)
        self.calls += 1
        return json.dumps({"should_suggest": True, "reply": self._replies[idx]})

    def generate_summary(
        self, turns_text: Any, previous_summary: Any, cancel_event: Any = None
    ) -> None:
        return None


_PRODUCT_FACT_CASES = [
    "You get 5% cashback on every dining spend.",
    "The joining fee is 499 rupees only.",
    "Only ₹999 annual fee applies from year two.",
    "Interest rate is 3.5 percent per month.",
    "You receive 2000 bonus reward points immediately.",
    "We offer a 50000 credit limit right away.",
    "Ismein paanch percent cashback milta hai.",
    "Iska charge sirf ek hazaar rupaye hai.",
    "Annual fee bilkul free hai lifetime ke liye.",
    "EMI sirf 1500 per month padegi.",
    "Aapko 4x multiplier reward points milenge.",
    "इस पर 10% कैशबैक और 500 रुपये छूट है।",
]

_SERVICE_PROMISE_CASES = [
    "Aapko 2 din mein card mil jayega.",
    "Your new card will arrive within 5 working days.",
    "Replacement dispatch happens within 48 hours.",
    "Your request will be resolved in 3 business days.",
    "Verification gets approved within 24 hours.",
    "Card delivery takes 4 days after KYC.",
    "2 दिन में आपका कार्ड डिलीवर हो जाएगा।",
    "Amount gets processed in 7 working days.",
    "Account will activate within 6 hours.",
    "Aapki application 3 din mein dispatch ho jayegi.",
    "Aapko 2 minute mein callback milega.",
    "I will call you back in 5 minutes with the fee details.",
]

_OPERATOR_ACTION_CASES = [
    "Ek second rukiye, main details dekh raha hoon.",
    "Do minute dijiye, main schedule check karta hoon.",
    "Please hold for 2 minutes while I check your eligibility.",
    "Step 1: confirm your registered email address.",
    "Let me check option 2 for your account tier.",
    "Do minute rukiye, main check karta hoon.",
    "दो मिनट रुकिए, मैं अभी चेक करता हूँ।",
    "Give me 30 seconds to pull up the fee schedule.",
    "Can we connect again after 10 minutes?",
    "Let me verify point 1 before sharing the quote.",
    "Ek second rukiye, main transfer karta hoon.",
]


@pytest.mark.parametrize("reply", _PRODUCT_FACT_CASES)
def test_product_fact_numbers_are_blocking(reply: str) -> None:
    report = classify_unverified_issues(reply, [_make_card()])
    assert report.blocking_items, f"Expected blocking_items for: {reply}"


@pytest.mark.parametrize("reply", _SERVICE_PROMISE_CASES)
def test_service_promise_numbers_are_warnings_not_blocking(reply: str) -> None:
    report = classify_unverified_issues(reply, [_make_card()])
    assert (
        not report.blocking_items
    ), f"Unexpected blocking_items for: {reply} -> {report}"
    assert report.warning_items, f"Expected warning_items for: {reply}"


@pytest.mark.parametrize("reply", _OPERATOR_ACTION_CASES)
def test_operator_action_numbers_are_allowed(reply: str) -> None:
    report = classify_unverified_issues(reply, [_make_card()])
    assert (
        not report.blocking_items
    ), f"Unexpected blocking_items for: {reply} -> {report}"
    assert (
        not report.warning_items
    ), f"Unexpected warning_items for: {reply} -> {report}"
    assert report.allowed_items, f"Expected allowed_items for: {reply}"


def _run_recommender(reply_text: str):
    card = _make_card()
    pack = _make_pack(card)
    cfg = load_config()
    cfg.llm.active_profile = "normal"
    retriever = KnowledgeRetriever()
    retriever.index_packs({"sales": pack})
    backend = _FixedBackend([reply_text, reply_text])
    ctx = ContextEngine()
    utt = Utterance(
        id="u-n5",
        session_id="s-n5",
        speaker="other",
        start_time=0.0,
        end_time=1.0,
        text="What is the annual fee on this card?",
        normalized_text="What is the annual fee on this card?",
        language="english",
        is_final=True,
    )
    svc = RecommenderService(
        config=cfg,
        system_prompt_path=Path("prompts/copilot_system.txt"),
        retriever=retriever,
        context_engine=ctx,
        llm_engine=backend,
    )
    try:
        sug, timings = svc.generate_suggestion_sync(
            pack=pack,
            recent_utterances=[utt],
            trigger_utterance=utt,
            force=True,
        )
    finally:
        retriever.close()
    return sug, timings, backend.calls


def test_recommender_hides_blocking_product_fact() -> None:
    sug, timings, calls = _run_recommender("You get 5% cashback and 500 rupees off.")
    assert calls == 2
    assert sug.stage == "card"
    assert UNVERIFIED_HIDDEN_NOTE in sug.reason
    assert timings.used_cards_only is True


def test_recommender_warns_without_hiding_service_promise() -> None:
    reply = (
        "Aapko 2 din mein card mil jayega, fee details main verify karke batata hoon."
    )
    sug, timings, calls = _run_recommender(reply)
    assert calls == 1
    assert sug.stage == "ai"
    assert sug.suggested_reply == reply
    assert sug.has_unverified_numbers is True
    assert sug.needs_info == UNVERIFIED_NUMBER_WARNING
    assert timings.used_cards_only is False


def test_recommender_allows_operator_action_without_warning() -> None:
    reply = (
        "Ek second rukiye, please hold for 2 minutes while I check exact fee details."
    )
    sug, timings, calls = _run_recommender(reply)
    assert calls == 1
    assert sug.stage == "ai"
    assert sug.suggested_reply == reply
    assert sug.has_unverified_numbers is False
    assert sug.unverified_numbers == []
    assert timings.used_cards_only is False


if __name__ == "__main__":
    sys.exit(pytest.main([__file__]))
