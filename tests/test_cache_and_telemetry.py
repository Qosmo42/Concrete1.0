"""Phase 7 tests: answer cache (exact + similar question), invalidation, and request logging."""

from __future__ import annotations

import pytest

import app.pipeline as pipeline
from app.answer import LLMAnswer, answer_question
from app.cache import AnswerCache, normalize_question
from app.db import Database
from app.llm import LLMError
from app.retriever import HybridRetriever
from app.telemetry import log_request, percentile, usage_summary
from tests.helpers import fake_embed
from tests.test_answer import must_not_call, stub
from tests.test_quiz import MANIFEST, gen_stub, good_batch, verify_all_correct

Q = "Where is pyruvate broken down in the mitochondria?"
Q_REORDERED = "In the mitochondria, where is pyruvate broken down?"   # same words: cosine 1.0, different text
GOOD = LLMAnswer(answerable=True, refusal_reason="none", answer="In the **mitochondria** [1].", source_ids=[1])
NOT_IN_BOOK = LLMAnswer(answerable=False, refusal_reason="not_in_chapter", answer="", source_ids=[])


@pytest.fixture
def db(tmp_path) -> Database:
    return Database(tmp_path / "cache.db")


@pytest.fixture
def cache(db) -> AnswerCache:
    return AnswerCache(db, enabled=True)


def make_retriever(index, threshold: float = 0.3) -> HybridRetriever:
    return HybridRetriever(index, embed_query=fake_embed, rewrite_mode="never", relevance_threshold=threshold)


def ask(index, question, cache, generate, threshold=0.3):
    return answer_question(question, "test", retriever=make_retriever(index, threshold), generate=generate, cache=cache)


# ---------------------------------------------------------------- normalisation
@pytest.mark.parametrize("a, b", [
    ("What is ATP?", "what is atp"),
    ("  What   is ATP ??", "What is ATP"),
    ("WHAT'S ATP!", "what s atp"),
    ("हृदय में कितने कक्ष होते हैं?", "हृदय में कितने कक्ष होते हैं"),
])
def test_normalize_question(a, b):
    assert normalize_question(a) == normalize_question(b)


def test_normalize_keeps_devanagari_vowel_signs():
    assert normalize_question("कक्ष होते हैं?") == "कक्ष होते हैं"


# ---------------------------------------------------------------- exact layer
def test_exact_repeat_served_without_any_api_call(index, cache):
    first = ask(index, Q, cache, stub(GOOD))
    assert first.status == "answered" and first.cache == "miss"

    again = ask(index, "  WHERE is pyruvate broken down in the mitochondria ", cache, must_not_call)
    assert again.cache == "exact" and again.usage == []          # no rewrite, no embedding, no LLM
    assert again.answer == first.answer
    assert [c.label for c in again.citations] == [c.label for c in first.citations]
    assert [c.chunk_id for c in again.source_chunks] == [c.chunk_id for c in first.source_chunks]  # quiz still works
    assert cache.stats() == {"entries": 1, "hits": 1}


def test_cache_off_means_no_reuse(index, db):
    off = AnswerCache(db, enabled=False)
    ask(index, Q, off, stub(GOOD))
    calls: list = []
    second = ask(index, Q, off, stub(GOOD, calls))
    assert second.cache == "off" and len(calls) == 1


def test_no_cache_object_means_off(index):
    assert answer_question(Q, "t", retriever=make_retriever(index), generate=stub(GOOD)).cache == "off"


# ---------------------------------------------------------------- similar-question layer
def test_similar_question_reuses_answer_but_still_retrieves(index, cache):
    ask(index, Q, cache, stub(GOOD))
    hit = ask(index, Q_REORDERED, cache, must_not_call)
    assert hit.cache == "semantic" and hit.cached_question == Q
    assert [u.purpose for u in hit.usage] == ["query_embed"]       # retrieval ran, the LLM did not
    assert hit.question == Q_REORDERED


def test_different_rare_term_blocks_reuse_even_at_any_similarity(index, db):
    r = make_retriever(index, threshold=0.0)
    rare = [t for t, df in r._doc_freq.items() if df == 1 and t.isalpha() and len(t) > 4][:2]
    assert len(rare) == 2, "sample chapter should have words that occur in a single chunk"
    loose = AnswerCache(db, similarity=-1.0, enabled=True)          # cosine check switched off
    ask(index, f"Explain {rare[0]} in respiration", loose, stub(GOOD), threshold=0.0)
    calls: list = []
    second = ask(index, f"Explain {rare[1]} in respiration", loose, stub(GOOD, calls), threshold=0.0)
    assert second.cache == "miss" and len(calls) == 1               # the rare-term guard said no


def test_answer_language_must_match(index, cache):
    ask(index, Q, cache, stub(GOOD))
    r = make_retriever(index)
    vec = fake_embed(Q_REORDERED)
    assert cache.get_similar("test", r.index_version, "english", vec, r.rare_terms(Q_REORDERED)) is not None
    assert cache.get_similar("test", r.index_version, "hinglish", vec, r.rare_terms(Q_REORDERED)) is None


# ---------------------------------------------------------------- what is (not) cached
def test_layer2_refusal_is_cached_layer1_and_errors_are_not(index, cache):
    assert ask(index, Q, cache, stub(NOT_IN_BOOK)).status == "refused"
    assert ask(index, Q, cache, must_not_call).cache == "exact"      # LLM refusal reused

    off_topic = "What is Ohm's law for electric circuits?"
    assert ask(index, off_topic, cache, must_not_call).refusal_reason == "low_relevance"
    assert cache.stats()["entries"] == 1                              # layer-1 refusal not stored

    def broken(prompt, system):
        raise LLMError("503")
    assert ask(index, "How is glucose broken down in yeast?", cache, broken).status == "error"
    assert cache.stats()["entries"] == 1                              # error not stored: retried next time


def test_reindex_or_new_prompt_invalidates(index, cache):
    ask(index, Q, cache, stub(GOOD))
    r = make_retriever(index)
    assert cache.get_exact("test", r.index_version, Q) is not None
    assert cache.get_exact("test", "rebuilt-later|model", Q) is None   # chapter re-indexed
    cache.config = "different-model-or-prompt"
    assert cache.get_exact("test", r.index_version, Q) is None


# ---------------------------------------------------------------- telemetry
def test_percentile_nearest_rank():
    assert percentile([], 95) == 0
    assert percentile([10], 50) == 10
    assert percentile(list(range(1, 101)), 50) == 50
    assert percentile(list(range(1, 101)), 95) == 95


def test_request_log_and_summary(index, db):
    pipeline.ask(Q, "test", db=db, retriever=make_retriever(index), generate=stub(GOOD))
    pipeline.ask(Q, "test", db=db, retriever=make_retriever(index), generate=must_not_call)
    pipeline.ask("What is Ohm's law for electric circuits?", "test", db=db, retriever=make_retriever(index),
                 generate=must_not_call)
    s = usage_summary(db)
    assert s["answers"]["requests"] == 3
    assert set(s["answers_by_cache"]) == {"miss", "exact"}
    assert s["cache_hit_rate"] == round(1 / 3, 3)
    assert s["by_purpose"]["answer"] == {"calls": 1, "prompt_tokens": 100, "output_tokens": 20,
                                         "latency_ms": 5}
    assert s["by_purpose"]["query_embed"]["calls"] == 2              # the exact hit skipped embedding
    assert s["answers_by_status"]["refused"]["requests"] == 1


def test_logging_failure_never_breaks_answering(index, db, monkeypatch):
    def boom():
        raise RuntimeError("disk full")
    monkeypatch.setattr(db, "connect", boom)
    assert log_request(db, kind="answer", chapter_key="t", question="q", status="answered", cache="off",
                       latency_ms=1, usage=[]) == -1


def test_quiz_for_logs_and_registers(index, db):
    student = db.get_or_create_student("Asha")
    answer = answer_question(Q, "test", retriever=make_retriever(index), generate=stub(GOOD))
    quiz = pipeline.quiz_for(answer, "test", student.id, db=db, manifest=MANIFEST,
                             generate=gen_stub([good_batch("p")]), verify=verify_all_correct, seed=1)
    assert quiz.complete and db.get_quiz(quiz.quiz_id) is not None
    s = usage_summary(db)
    assert s["quizzes"]["requests"] == 1 and s["quizzes"]["llm_calls_per_request"] == len(quiz.usage)


def test_failed_quiz_is_logged_but_not_saved(index, db):
    student = db.get_or_create_student("Asha")
    answer = answer_question(Q, "test", retriever=make_retriever(index), generate=stub(GOOD))
    quiz = pipeline.quiz_for(answer, "test", student.id, db=db, manifest=MANIFEST,
                             generate=gen_stub([LLMError("x")] * 4), verify=verify_all_correct, seed=1)
    assert quiz.questions == [] and db.get_quiz(quiz.quiz_id) is None
    with db.connect() as conn:
        assert conn.execute("SELECT status FROM requests WHERE kind = 'quiz'").fetchone()["status"] == "failed"
