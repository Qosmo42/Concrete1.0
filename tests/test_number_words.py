"""Tests for context-aware Hinglish and English number word parsing (P2.1)."""

from __future__ import annotations

from occi.intelligence.output_schema import (
    NUMBER_CONTEXT_RULES,
    find_unverified_numbers,
    normalize_number_words,
)
from occi.packs.loader import KnowledgeCard


def _empty_card() -> KnowledgeCard:
    return KnowledgeCard(
        id="sales-test-num",
        intent="pricing_concern",
        title="Test Card",
        facts=["Verify exact fee schedule in policy sheet."],
        approved_reply_en="Let me check the exact fee for you.",
        approved_reply_hi="Main exact fee check karke batata hoon.",
        strategy="handle_objection",
        do_not_say=[],
        approved_by="test",
        last_reviewed="2026-12-21",
    )


def test_saath_prose_vs_numeric_context() -> None:
    """'Main aapke saath hoon' has no number; 'saath rupees' and 'saath percent' give 60."""
    card = _empty_card()
    assert NUMBER_CONTEXT_RULES
    assert find_unverified_numbers("Main aapke saath hoon", [card]) == []
    assert find_unverified_numbers("Main aapke saath kaam karunga", [card]) == []
    assert find_unverified_numbers("saath rupees", [card]) == ["60"]
    assert find_unverified_numbers("saath percent", [card]) == ["60"]
    assert normalize_number_words("saath pratishat cashback") == "60 pratishat cashback"
    assert normalize_number_words("saath ₹ fee") == "60 ₹ fee"


def test_do_minute_and_mujhe_do_din_do() -> None:
    """Ambiguous 'do' converts in unit phrases like 'do din', once in 'mujhe do din do'."""
    card = _empty_card()
    assert find_unverified_numbers("do minute mein", [card]) == ["2"]
    assert normalize_number_words("mujhe do din do") == "mujhe 2 din do"
    assert find_unverified_numbers("mujhe do din do", [card]) == ["2"]


def test_other_ambiguous_hinglish_words_preserved_in_prose() -> None:
    """Ordinary Hinglish uses of ek, teen, char, nau, das, tees, sau stay prose."""
    card = _empty_card()
    assert (
        find_unverified_numbers(
            "Ek baat boliye, char log teen team mein kaam karte hain, nau problem!",
            [card],
        )
        == []
    )
    assert find_unverified_numbers("How do you track from day one?", [card]) == []
    assert find_unverified_numbers("teen ghante mein callback milega", [card]) == ["3"]
    assert find_unverified_numbers("nau percent return", [card]) == ["9"]
    assert find_unverified_numbers("sixty percent discount", [card]) == ["60"]
