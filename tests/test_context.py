"""Unit tests for M3 rolling conversation context linking, objection resolution, and entities."""

from __future__ import annotations

from occi.config import load_config
from occi.conversation.context import ContextEngine
from occi.events import Utterance


def _utt(uid: str, speaker: str, text: str) -> Utterance:
    return Utterance(
        id=uid,
        session_id="sess-ctx",
        speaker=speaker,  # type: ignore[arg-type]
        start_time=0.0,
        end_time=1.0,
        text=text,
        normalized_text=text,
        language="english",
        is_final=True,
    )


def test_context_links_pricing_and_budget_into_single_open_issue() -> None:
    """A pricing objection followed later by a budget mention links into one price_budget issue."""
    engine = ContextEngine(
        competitors=["HDFC", "SBI"],
        products=["Rewards Card", "Platinum Card"],
    )

    engine.process_utterance(_utt("1", "other", "Your annual fee seems too expensive."))
    engine.process_utterance(_utt("2", "you", "We waive the first year joining fee."))
    engine.process_utterance(
        _utt("3", "other", "I already have an HDFC card right now.")
    )
    state = engine.process_utterance(
        _utt("4", "other", "Also our quarterly budget is really tight this month.")
    )

    price_issues = [i for i in state.open_issues if i.type == "price_budget"]
    assert len(price_issues) == 1
    assert price_issues[0].first_turn == 1
    assert price_issues[0].last_turn == 4
    assert "expensive" in price_issues[0].summary.lower()
    assert "budget" in price_issues[0].summary.lower()
    assert "HDFC" in state.entities.competitors


def test_objection_marked_addressed_only_when_not_repeated() -> None:
    """An objection is addressed once operator replies and Other moves on without repeating it."""
    engine = ContextEngine()

    engine.process_utterance(_utt("1", "other", "This product is way too costly."))
    assert len(engine.state.objections_raised) == 1
    assert engine.state.objections_raised[0].addressed is False

    # Operator responds.
    engine.process_utterance(
        _utt("2", "you", "We offer a 20% discount for annual plans.")
    )
    # Still waiting for Other's next turn to confirm it wasn't repeated.
    assert engine.state.objections_raised[0].addressed is False

    # Other repeats pricing concern -> stays unaddressed!
    engine.process_utterance(
        _utt("3", "other", "Even with that discount, the price is high.")
    )
    assert engine.state.objections_raised[0].addressed is False

    # Operator replies again, then Other moves to timeline -> marked addressed!
    engine.process_utterance(_utt("4", "you", "We also have a monthly EMI option."))
    engine.process_utterance(_utt("5", "other", "Okay, can you deliver by Friday?"))
    assert engine.state.objections_raised[0].addressed is True
    assert engine.state.objections_raised[0].addressed_at_turn == 4


def test_entity_extraction_amounts_dates_deadlines_and_summary_cap() -> None:
    """Amounts, dates, deadlines, LLM topic/needs, and 120-word summary cap are enforced."""
    engine = ContextEngine(low_memory_mode=False)

    engine.process_utterance(
        _utt(
            "1", "other", "Can we get ₹5,000 off or 15% discount by Friday 2026-12-25?"
        )
    )
    assert any("5,000" in a for a in engine.state.entities.amounts)
    assert any("15%" in a for a in engine.state.entities.amounts)
    assert "2026-12-25" in engine.state.entities.dates
    assert any("by Friday" in d for d in engine.state.entities.deadlines)

    engine.apply_llm_output(
        topic="Discount and delivery deadline",
        customer_need="Lower upfront fee and delivery by Friday",
        shown_id="sales-price-001",
    )
    assert engine.state.current_topic == "Discount and delivery deadline"
    assert "Lower upfront fee and delivery by Friday" in engine.state.customer_wants
    assert "sales-price-001" in engine.state.shown_suggestion_ids

    # Apply overly long summary and confirm 120-word ceiling.
    long_summary = " ".join(f"word{i}" for i in range(200))
    engine.apply_llm_summary(long_summary)
    assert len(engine.state.summary.split()) == 120

    # Default config disables LLM rolling summary so live turns are never blocked.
    cfg = load_config()
    assert cfg.context.llm_summary_enabled is False

    default_engine = ContextEngine()
    for i in range(12):
        default_engine.process_utterance(
            _utt(str(i), "other", f"Turn {i} fee budget details.")
        )
    assert default_engine.should_request_llm_summary() is False
    assert default_engine.state.summary  # Rule-based summary stays populated

    enabled_engine = ContextEngine(llm_summary_enabled=True, low_memory_mode=False)
    for i in range(10):
        enabled_engine.process_utterance(_utt(str(i), "other", f"Turn {i} details."))
    assert enabled_engine.should_request_llm_summary() is True

    # Low-memory mode suppresses LLM summary triggers even when enabled.
    low_engine = ContextEngine(low_memory_mode=True, llm_summary_enabled=True)
    for i in range(12):
        low_engine.process_utterance(_utt(str(i), "other", f"Turn number {i} details."))
    assert low_engine.should_request_llm_summary() is False
