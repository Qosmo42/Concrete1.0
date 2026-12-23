"""Unit tests for M4 knowledge packs, rules, trigger policy, debouncer, and FTS5 retrieval."""

from __future__ import annotations

import json
import time
from pathlib import Path

from occi.events import Utterance
from occi.intelligence.retrieval import KnowledgeRetriever, build_fts_query
from occi.intelligence.rules import extract_pack_entities, match_pack_rules
from occi.intelligence.trigger import (
    OtherUtteranceDebouncer,
    contains_question,
    evaluate_trigger,
    is_short_filler,
)
from occi.packs.loader import load_all_packs

ALLOWED_STRATEGIES = {
    "acknowledge_and_clarify",
    "discover_needs",
    "handle_objection",
    "explain_value",
    "troubleshoot",
    "escalate",
    "propose_alternative",
    "agree_and_confirm",
    "negotiate",
    "close_next_step",
}


def _utt(uid: str, speaker: str, text: str, is_final: bool = True) -> Utterance:
    return Utterance(
        id=uid,
        session_id="s-test",
        speaker=speaker,  # type: ignore[arg-type]
        start_time=0.0,
        end_time=1.0,
        text=text,
        normalized_text=text,
        language="english",
        is_final=is_final,
    )


def test_starter_packs_load_valid_counts_and_topics() -> None:
    """All four starter packs load cleanly with exact card counts and valid strategies."""
    res = load_all_packs(Path("packs").resolve())
    assert res.warnings == []
    assert set(res.packs.keys()) == {"sales", "support", "software", "business"}

    assert len(res.packs["sales"].cards) == 20
    assert len(res.packs["support"].cards) == 12
    assert len(res.packs["software"].cards) == 12
    assert len(res.packs["business"].cards) == 12

    for pack in res.packs.values():
        for card in pack.cards:
            assert card.strategy in ALLOWED_STRATEGIES

    sw_titles = " ".join(c.title.lower() for c in res.packs["software"].cards)
    for topic in ("monolith", "sql", "build", "technical debt", "latency", "security"):
        assert topic in sw_titles

    biz_titles = " ".join(c.title.lower() for c in res.packs["business"].cards)
    for topic in ("discount", "scope", "deadline", "risk"):
        assert topic in biz_titles


def test_corrupt_pack_and_card_files_are_skipped_with_warnings(tmp_path: Path) -> None:
    """Invalid JSON or schema errors skip corrupt packs/cards without crashing."""
    bad_pack = tmp_path / "broken_pack"
    bad_pack.mkdir()
    (bad_pack / "pack.json").write_text("{not valid json", encoding="utf-8")

    good_pack = tmp_path / "good_pack"
    (good_pack / "cards").mkdir(parents=True)
    (good_pack / "pack.json").write_text(
        json.dumps(
            {
                "id": "good",
                "name": "Good Pack",
                "version": "1.0.0",
                "intents": ["product_inquiry"],
                "rules": [],
                "entities": {},
            }
        ),
        encoding="utf-8",
    )
    (good_pack / "cards" / "bad_card.json").write_text(
        json.dumps({"id": "c1"}),
        encoding="utf-8",
    )
    (good_pack / "cards" / "valid_card.json").write_text(
        json.dumps(
            {
                "id": "c-valid",
                "intent": "product_inquiry",
                "title": "Valid Card",
                "facts": ["Fact one"],
                "approved_reply_en": "Here is the answer.",
                "approved_reply_hi": "Yeh jawab hai.",
                "strategy": "explain_value",
                "do_not_say": [],
                "approved_by": "Lead",
                "last_reviewed": "2026-12-01",
            }
        ),
        encoding="utf-8",
    )

    res = load_all_packs(tmp_path)
    assert "good" in res.packs
    assert len(res.packs["good"].cards) == 1
    assert len(res.warnings) == 2


def test_rules_and_entity_matching() -> None:
    """Pack rules match English and Hinglish phrases while respecting ASCII boundaries."""
    packs = load_all_packs(Path("packs").resolve()).packs
    sales = packs["sales"].manifest

    matches = match_pack_rules(
        "I already have an HDFC card, annual fee is costly", sales
    )
    intents = [m.intent for m in matches]
    assert "existing_product_objection" in intents
    assert "pricing_concern" in intents

    hindi_matches = match_pack_rules("कस्टमर बोला पहले से है और बहुत महंगा है", sales)
    hindi_intents = {m.intent for m in hindi_matches}
    assert "existing_product_objection" in hindi_intents
    assert "pricing_concern" in hindi_intents

    # Word boundary check: 'coffee' must not match 'fee'
    assert match_pack_rules("Would you like coffee", sales) == []
    assert extract_pack_entities("Compare HDFC vs Platinum Card", sales) == [
        "HDFC",
        "Platinum Card",
    ]


def test_sales_hdfc_headline_sentence_matches_high_priority_objection() -> None:
    """Competitor + 'already have' phrases trigger existing_product_objection at high priority."""
    packs = load_all_packs(Path("packs").resolve()).packs
    sales_pack = packs["sales"]
    retriever = KnowledgeRetriever()
    retriever.index_packs(packs)
    try:
        headline = "I already have an HDFC credit card so I do not need another one."
        for text in (
            headline,
            "I am already using SBI card right now.",
            "Mere paas pehle se Kotak ka card hai.",
            "मेरे पास पहले से Axis का कार्ड है।",
        ):
            matches = match_pack_rules(text, sales_pack.manifest)
            assert matches
            assert matches[0].intent == "existing_product_objection"
            assert matches[0].priority == "high"

        top = retriever.retrieve(
            sales_pack, [_utt("hdfc-1", "other", headline)], top_k=3
        )
        assert top
        assert top[0].card.intent == "existing_product_objection"
        assert top[0].card.id == "sales-obj-001"
    finally:
        retriever.close()


def test_trigger_policy_questions_rules_length_and_fillers() -> None:
    """Trigger activates on questions, rule hits, >8 words, or force; skips fillers."""
    sales = load_all_packs(Path("packs").resolve()).packs["sales"].manifest

    # Short fillers never trigger automatically.
    for filler in ("ok", "haan", "hmm", "theek hai", "yes.", "ठीक है"):
        assert is_short_filler(filler) is True
        dec = evaluate_trigger(_utt("1", "other", filler), [], min_words=8)
        assert dec.should_trigger is False

    # Hindi and English questions trigger.
    assert contains_question("Iska annual charge kitna hai") is True
    assert contains_question("क्या कोई डिस्काउंट मिलेगा") is True
    q_dec = evaluate_trigger(_utt("2", "other", "How does this work"), [], min_words=8)
    assert q_dec.should_trigger is True
    assert q_dec.reason == "question_detected"

    # Rule match triggers even when under 8 words without a question mark.
    rule_utt = _utt("3", "other", "Too expensive")
    rule_matches = match_pack_rules(rule_utt.text, sales)
    r_dec = evaluate_trigger(rule_utt, rule_matches, min_words=8)
    assert r_dec.should_trigger is True
    assert r_dec.reason == "pack_rule_matched"

    # Long utterance (> 8 words) triggers without rule or question.
    long_utt = _utt(
        "4",
        "other",
        "We discussed this option with our internal finance department yesterday afternoon",
    )
    l_dec = evaluate_trigger(long_utt, [], min_words=8)
    assert l_dec.should_trigger is True

    # Speaker 'you' does not auto-trigger, unless force=True.
    you_utt = _utt("5", "you", "Can you hear me?")
    assert evaluate_trigger(you_utt, [], force=False).should_trigger is False
    assert evaluate_trigger(you_utt, [], force=True).should_trigger is True


def test_other_utterance_debouncer_merges_rapid_turns() -> None:
    """Rapid sequential Other utterances merge into one utterance after debounce delay."""
    flushed: list[Utterance] = []
    debouncer = OtherUtteranceDebouncer(debounce_ms=120, on_ready=flushed.append)

    debouncer.submit(_utt("1", "other", "Actually"))
    time.sleep(0.03)
    debouncer.submit(_utt("2", "other", "the annual fee is too expensive."))

    deadline = time.monotonic() + 1.0
    while not flushed and time.monotonic() < deadline:
        time.sleep(0.02)

    assert len(flushed) == 1
    assert flushed[0].normalized_text == "Actually the annual fee is too expensive."


def test_fts5_retrieval_scripted_conversations_and_dismissal() -> None:
    """Scripted conversations retrieve expected cards, sanitize queries, and skip dismissed cards."""
    packs = load_all_packs(Path("packs").resolve()).packs
    retriever = KnowledgeRetriever()
    try:
        total = retriever.index_packs(packs)
        assert total == 56

        # Punctuation and FTS5 reserved keywords do not break query generation.
        q = build_fts_query(["Wait", "OR", "not", "annual?", "fee!"])
        assert '"annual?"' not in q
        assert "annual" in q

        cases = [
            (
                "sales",
                [
                    _utt("1", "you", "Hello, calling about our Rewards Card."),
                    _utt(
                        "2", "other", "I already have an HDFC credit card, why switch?"
                    ),
                ],
                "sales-obj-001",
            ),
            (
                "support",
                [_utt("1", "other", "My card was charged twice for the same order!")],
                "sup-bill-001",
            ),
            (
                "software",
                [
                    _utt(
                        "1",
                        "other",
                        "Should we break our monolith into microservices right now?",
                    )
                ],
                "sw-arch-001",
            ),
            (
                "business",
                [
                    _utt(
                        "1",
                        "other",
                        "We need three extra features added out of scope before launch.",
                    )
                ],
                "biz-scope-001",
            ),
        ]

        for pack_id, turns, expected_top_id in cases:
            results = retriever.retrieve(
                pack=packs[pack_id],
                recent_utterances=turns,
                top_k=3,
            )
            assert len(results) >= 1
            assert results[0].card.id == expected_top_id

        # Dismissed card is excluded until include_dismissed=True ('Suggest now').
        sales_turns = [_utt("1", "other", "I already have an HDFC credit card.")]
        filtered = retriever.retrieve(
            pack=packs["sales"],
            recent_utterances=sales_turns,
            top_k=3,
            dismissed_card_ids={"sales-obj-001"},
            include_dismissed=False,
        )
        assert all(r.card.id != "sales-obj-001" for r in filtered)

        forced = retriever.retrieve(
            pack=packs["sales"],
            recent_utterances=sales_turns,
            top_k=3,
            dismissed_card_ids={"sales-obj-001"},
            include_dismissed=True,
        )
        assert forced[0].card.id == "sales-obj-001"
    finally:
        retriever.close()


def test_r4_general_small_talk_filter_on_holdout() -> None:
    """Item 4: General small-talk rule skips >=18/20 held-out small talk and triggers >=19/20 real lines."""
    import json

    holdout_path = Path("tests/fixtures/eval_dev/trigger_dev.json").resolve()
    holdout = json.loads(holdout_path.read_text(encoding="utf-8"))
    honest_path = Path("tests/fixtures/llm_snippets_honest.json").resolve()
    honest_texts = {
        x["turns"][-1]["text"].strip().lower()
        for x in json.loads(honest_path.read_text(encoding="utf-8"))
    }
    packs = load_all_packs(Path("packs").resolve()).packs

    small_talk_rows = holdout["small_talk"]
    real_rows = holdout["real_customer_turns"]
    assert len(small_talk_rows) >= 20
    assert len(real_rows) >= 20

    # Ensure held-out small talk lines are not copied from llm_snippets_honest.json.
    for row in small_talk_rows:
        assert row["text"].strip().lower() not in honest_texts

    st_skipped = 0
    for row in small_talk_rows:
        pack = packs[row["pack"]]
        utt = _utt(row["id"], "other", row["text"])
        rules = match_pack_rules(utt.text, pack.manifest)
        dec = evaluate_trigger(utt, rules, min_words=8, force=False)
        if not dec.should_trigger:
            st_skipped += 1
        # force=True ('Suggest now') must always still trigger.
        assert evaluate_trigger(utt, rules, min_words=8, force=True).should_trigger

    real_triggered = 0
    for row in real_rows:
        pack = packs[row["pack"]]
        utt = _utt(row["id"], "other", row["text"])
        rules = match_pack_rules(utt.text, pack.manifest)
        dec = evaluate_trigger(utt, rules, min_words=8, force=False)
        if dec.should_trigger:
            real_triggered += 1

    print(
        f"Holdout measured: small_talk_skipped={st_skipped}/{len(small_talk_rows)}, "
        f"real_triggered={real_triggered}/{len(real_rows)}"
    )
    assert st_skipped >= 18
    assert real_triggered >= 19
