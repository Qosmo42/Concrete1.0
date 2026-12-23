"""Tests for P2.5 scored trigger model, phatic regex families, and holdout rates."""

from __future__ import annotations

import json
from pathlib import Path

from occi.config import load_config
from occi.events import Utterance
from occi.intelligence.retrieval import KnowledgeRetriever
from occi.intelligence.rules import match_pack_rules
from occi.intelligence.trigger import (
    build_pack_vocabulary,
    compute_trigger_score,
    detect_phatic_category,
    evaluate_trigger,
)
from occi.packs.loader import load_all_packs


def _utt(uid: str, text: str) -> Utterance:
    return Utterance(
        id=uid,
        session_id="trig-test",
        speaker="other",
        start_time=0.0,
        end_time=1.0,
        text=text,
        normalized_text=text,
        language="english",
        is_final=True,
    )


def test_phatic_category_families_block_unseen_small_talk() -> None:
    """Phatic greetings, audio checks, repeat requests, waits, thanks, and goodbyes do not trigger."""
    packs = load_all_packs(Path("packs").resolve()).packs
    sales = packs["sales"]
    vocab = build_pack_vocabulary(sales)
    cfg = load_config()

    small_talk_cases = [
        ("greetings", "Hey good afternoon sir, how r u doing today?"),
        ("audio_check", "Could you hear me properly now, is my mic clear?"),
        ("repeat_please", "Beg your pardon, I didn't catch that, say that again?"),
        ("one_minute", "Bear with me please, give me a moment"),
        ("thanks", "Thanks a lot for calling today, much appreciated"),
        ("goodbye", "Alright, talk to you soon, have a nice day"),
        ("audio_check", "Aapko meri awaz clear aa rahi hai kya?"),
    ]
    for expected_cat, text in small_talk_cases:
        assert detect_phatic_category(text) == expected_cat
        dec = evaluate_trigger(
            _utt("st", text),
            match_pack_rules(text, sales.manifest),
            min_words=cfg.trigger.min_words,
            retrieval_score=1.5,
            retrieval_threshold=cfg.trigger.retrieval_threshold,
            pack_vocabulary=vocab,
            score_threshold=cfg.trigger.score_threshold,
        )
        assert dec.should_trigger is False, f"Unexpected trigger on phatic: {text!r}"
        # force=True ('Suggest now') always overrides phatic blocking.
        assert (
            evaluate_trigger(_utt("st-f", text), [], force=True).should_trigger is True
        )


def test_scored_trigger_uses_five_features_and_strong_override() -> None:
    """Strong features override phatic openings; domain vocab + question exceeds threshold."""
    packs = load_all_packs(Path("packs").resolve()).packs
    sales = packs["sales"]
    vocab = build_pack_vocabulary(sales)

    # Greeting + real fee question triggers via strong rule/retrieval signal.
    greeting_plus_q = "Hello, what is the annual fee on this card?"
    rules = match_pack_rules(greeting_plus_q, sales.manifest)
    score, parts = compute_trigger_score(
        greeting_plus_q,
        rules,
        retrieval_score=8.0,
        retrieval_threshold=4.5,
        pack_vocabulary=vocab,
    )
    assert parts["pack_rule_matched"] > 0
    assert parts["retrieval_strong"] > 0
    assert score >= 2.0
    assert (
        evaluate_trigger(
            _utt("q1", greeting_plus_q),
            rules,
            retrieval_score=8.0,
            retrieval_threshold=4.5,
            pack_vocabulary=vocab,
            score_threshold=2.0,
        ).should_trigger
        is True
    )

    # Domain content question without explicit pack rule still triggers (1.5 vocab + 1.0 question >= 2.0).
    domain_q = "Any waiver threshold?"
    score2, parts2 = compute_trigger_score(
        domain_q,
        [],
        retrieval_score=2.0,
        retrieval_threshold=4.5,
        pack_vocabulary=vocab,
    )
    assert parts2["pack_vocab"] > 0 and parts2["question_form"] > 0
    assert score2 >= 2.0
    assert (
        evaluate_trigger(
            _utt("q2", domain_q),
            [],
            retrieval_score=2.0,
            retrieval_threshold=4.5,
            pack_vocabulary=vocab,
            score_threshold=2.0,
        ).should_trigger
        is True
    )


def test_scored_trigger_dev_false_positive_and_recall_bars() -> None:
    """Scored trigger achieves <10% false triggers and >=95% real-question recall on eval_dev/trigger_dev.json."""
    packs = load_all_packs(Path("packs").resolve()).packs
    retriever = KnowledgeRetriever()
    retriever.index_packs(packs)
    cfg = load_config()
    holdout = json.loads(
        Path("tests/fixtures/eval_dev/trigger_dev.json").read_text(encoding="utf-8")
    )
    vocabs = {pid: build_pack_vocabulary(p) for pid, p in packs.items()}

    try:
        st_rows = holdout["small_talk"]
        real_rows = holdout["real_customer_turns"]

        st_triggered = 0
        for row in st_rows:
            pack = packs[row["pack"]]
            u = _utt(row["id"], row["text"])
            rules = match_pack_rules(u.text, pack.manifest)
            top = retriever.retrieve(pack, [u], top_k=1)
            dec = evaluate_trigger(
                u,
                rules,
                min_words=cfg.trigger.min_words,
                retrieval_score=top[0].score if top else 0.0,
                retrieval_threshold=cfg.trigger.retrieval_threshold,
                pack_vocabulary=vocabs[pack.manifest.id],
                score_threshold=cfg.trigger.score_threshold,
            )
            if dec.should_trigger:
                st_triggered += 1

        real_triggered = 0
        for row in real_rows:
            pack = packs[row["pack"]]
            u = _utt(row["id"], row["text"])
            rules = match_pack_rules(u.text, pack.manifest)
            top = retriever.retrieve(pack, [u], top_k=1)
            dec = evaluate_trigger(
                u,
                rules,
                min_words=cfg.trigger.min_words,
                retrieval_score=top[0].score if top else 0.0,
                retrieval_threshold=cfg.trigger.retrieval_threshold,
                pack_vocabulary=vocabs[pack.manifest.id],
                score_threshold=cfg.trigger.score_threshold,
            )
            if dec.should_trigger:
                real_triggered += 1

        fp_rate = st_triggered / len(st_rows)
        recall = real_triggered / len(real_rows)
        print(
            f"Holdout scored trigger: small_talk_fp={st_triggered}/{len(st_rows)} ({fp_rate:.1%}), "
            f"real_recall={real_triggered}/{len(real_rows)} ({recall:.1%})"
        )
        assert fp_rate < 0.10
        assert recall >= 0.95
    finally:
        retriever.close()
