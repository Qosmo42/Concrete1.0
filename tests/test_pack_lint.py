"""Tests for P2.2 claim equivalence, P2.3 draft card guards, and tools/lint_packs.py."""

from __future__ import annotations

import json
import os
from pathlib import Path

from PySide6.QtWidgets import QApplication

from occi.conversation.context import ContextEngine
from occi.events import Utterance
from occi.intelligence.output_schema import (
    build_cards_only_suggestion,
    find_unverified_numbers,
)
from occi.intelligence.prompt_builder import build_copilot_messages
from occi.intelligence.retrieval import RetrievedCard
from occi.packs.loader import KnowledgeCard, load_all_packs
from occi.ui.suggestion_panel import SuggestionPanel
from tools.lint_packs import lint_packs

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")


def _ensure_qapp() -> QApplication:
    app = QApplication.instance()
    if app is None:
        return QApplication([])
    assert isinstance(app, QApplication)
    return app


def test_fee_zero_claim_equivalence_and_approved_reply_grounding() -> None:
    """Equivalent zero-fee phrasings pass when any wording appears in facts or approved replies."""
    card = KnowledgeCard(
        id="sales-eq-1",
        intent="pricing_concern",
        title="No joining fee option",
        facts=["Eligible accounts carry no joining fee in the first year."],
        approved_reply_en="There is nil fee in year one, koi fee nahi lagega.",
        approved_reply_hi="Pehle saal koi fee nahi hai.",
        strategy="handle_objection",
        do_not_say=[],
        approved_by="Lead",
        last_reviewed="2026-12-21",
    )
    for ok_reply in (
        "There is zero fee for year one.",
        "This comes free of cost in the first year.",
        "The joining fee is fee waived for year one.",
        "Ismein koi fee nahi hai.",
    ):
        assert find_unverified_numbers(ok_reply, [card]) == []


def test_draft_cards_strip_placeholder_facts_and_show_check_badge() -> None:
    """P2.3: Draft cards omit placeholders from prompts/replies and show 'Check before quoting'."""
    _ensure_qapp()
    packs = load_all_packs(Path("packs").resolve()).packs
    sales = packs["sales"]
    fee_card = next(c for c in sales.cards if c.id == "sales-price-001")
    assert fee_card.status == "draft"
    assert fee_card.quotable_facts() == []

    rc = RetrievedCard(card=fee_card, score=1.0, intent_boosted=True)
    utt = Utterance(
        id="u1",
        session_id="s1",
        speaker="other",
        start_time=0.0,
        end_time=1.0,
        text="Your annual fee is high",
        normalized_text="Your annual fee is high",
        language="english",
        is_final=True,
    )
    built = build_copilot_messages(
        system_prompt="Rules",
        pack=sales,
        context=ContextEngine().state,
        recent_utterances=[utt],
        retrieved_cards=[rc],
        shown_replies=[],
        reply_language_setting="english",
        n_ctx=1536,
        max_tokens=220,
    )
    combined_prompt = "\n".join(m["content"] for m in built.messages)
    assert "Placeholder:" not in combined_prompt

    sug = build_cards_only_suggestion("u1", [rc], "english")
    assert sug.needs_check_before_quoting is True
    assert "Placeholder" not in sug.suggested_reply

    panel = SuggestionPanel()
    panel.show_suggestion(sug)
    assert "Check before quoting" in panel._warning_badge.text()
    assert not panel._warning_badge.isHidden()


def test_lint_packs_passes_on_real_packs_and_flags_release_drafts(
    tmp_path: Path,
) -> None:
    """tools/lint_packs.py verifies 21 draft cards, 0 flagged replies, and fails release=true drafts."""
    real_res = lint_packs(Path("packs").resolve())
    assert real_res.pack_count == 4
    assert real_res.card_count == 56
    assert len(real_res.draft_cards) == 21
    assert real_res.errors == []
    assert real_res.flagged_replies == []

    bad_pack = tmp_path / "packs" / "demo"
    (bad_pack / "cards").mkdir(parents=True)
    (bad_pack / "pack.json").write_text(
        json.dumps(
            {
                "id": "demo",
                "name": "Demo",
                "version": "0.1.0",
                "release": True,
                "intents": ["other"],
            }
        ),
        encoding="utf-8",
    )
    draft_card = {
        "id": "dup-1",
        "intent": "other",
        "title": "Sample",
        "status": "draft",
        "facts": ["Placeholder: add real SLA number."],
        "approved_reply_en": "Okay.",
        "approved_reply_hi": "Theek hai.",
        "strategy": "clarify",
        "do_not_say": [],
        "approved_by": "Lead",
        "last_reviewed": "2026-12-21",
    }
    empty_card = {
        "id": "dup-1",
        "intent": "other",
        "title": "Sample 2",
        "status": "approved",
        "facts": [],
        "approved_reply_en": "Okay.",
        "approved_reply_hi": "Theek hai.",
        "strategy": "clarify",
        "do_not_say": [],
        "approved_by": "Lead",
        "last_reviewed": "2026-12-21",
    }
    (bad_pack / "cards" / "a.json").write_text(json.dumps(draft_card), encoding="utf-8")
    (bad_pack / "cards" / "b.json").write_text(json.dumps(empty_card), encoding="utf-8")
    bad_res = lint_packs(tmp_path / "packs")
    assert any("Release pack 'demo' contains draft card" in e for e in bad_res.errors)
    assert any("Duplicate card id 'dup-1'" in e for e in bad_res.errors)
    assert any("Empty facts" in e for e in bad_res.errors)
    assert Path("reports/2026-12-21_approved_copy_review.md").is_file()
