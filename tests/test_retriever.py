"""Phase 2 tests: RRF, language detection, and the retriever's decision and fallback logic.

No API calls: the embedder is a deterministic bag-of-words hash and the rewriter is a stub,
so these tests check *our* logic, not Gemini's quality (scripts/calibrate.py does that).
"""

from __future__ import annotations

import pytest

from app.language import detect_language_style
from app.llm import LLMError
from app.retriever import HybridRetriever, QueryRewrite, reciprocal_rank_fusion, term_coverage
from tests.helpers import fake_embed

def make_retriever(index, rewrite=None, embed=fake_embed, mode="auto", threshold=0.3) -> HybridRetriever:
    def must_not_rewrite(question):
        raise AssertionError("rewrite should not be called for this question")

    return HybridRetriever(index, embed_query=embed, rewrite=rewrite or must_not_rewrite, rewrite_mode=mode,
                           relevance_threshold=threshold)


# ---------------------------------------------------------------- RRF
def test_rrf_rewards_agreement_between_retrievers():
    scores = reciprocal_rank_fusion([[7, 8, 3], [3, 9, 10]], k=60)
    # doc 3: ranked 3rd and 1st -> 1/63 + 1/61 beats doc 7 (1st in one list only: 1/61)
    assert max(scores, key=scores.get) == 3
    assert scores[3] == pytest.approx(1 / 63 + 1 / 61)


def test_rrf_handles_empty_ranking():
    assert reciprocal_rank_fusion([[1, 2], []]) == reciprocal_rank_fusion([[1, 2]])


def test_term_coverage():
    assert term_coverage(["xylem", "water"], ["water", "root", "xylem"]) == 1.0
    assert term_coverage(["xylem", "cricket"], ["xylem"]) == 0.5
    assert term_coverage([], ["xylem"]) == 0.0


# ---------------------------------------------------------------- language detection
@pytest.mark.parametrize(
    "text, expected",
    [
        ("How does photosynthesis happen?", "english"),
        ("What is the role of ATP in cells", "english"),
        ("photosynthesis kaise hota hai?", "hinglish"),
        ("kidney blood ko saaf karti hai", "hinglish"),
        ("dil ke chambers aur unka kaam", "hinglish"),     # two weak markers: ke, aur
        ("पौधों में पानी ऊपर कैसे जाता है?", "hindi"),
        ("cricket world cup kisne jeeta?", "hinglish"),
        ("xylem ka kaam?", "english"),                     # one weak marker is not enough
    ],
)
def test_language_detection(text, expected):
    assert detect_language_style(text) == expected


# ---------------------------------------------------------------- retriever decisions
def test_in_chapter_question_is_relevant_and_finds_section(index):
    result = make_retriever(index).retrieve("Where is pyruvate broken down in the mitochondria?")
    assert result.mode == "hybrid"
    assert result.is_relevant
    assert result.chunks[0].chunk.section_id == "6.3"
    assert result.query.rewritten is False  # English: no LLM call


def test_off_topic_question_is_refused(index):
    result = make_retriever(index).retrieve("Who won the cricket world cup final?")
    assert not result.is_relevant
    assert result.confidence < 0.3


def test_hinglish_question_uses_rewrite_and_keeps_language(index):
    def rewrite(question):
        return QueryRewrite(search_query="How do fungi break down food outside their bodies", language="english"), None

    result = make_retriever(index, rewrite=rewrite).retrieve("fungi khana kaise lete hain?")
    assert result.query.rewritten
    assert result.query.language == "hinglish"  # offline detector wins over the model's label
    assert result.query.search_query.startswith("How do fungi")
    assert result.chunks[0].chunk.section_id == "6.2.2"


def test_rewrite_failure_falls_back_to_original_question(index):
    def broken_rewrite(question):
        raise LLMError("simulated outage")

    result = make_retriever(index, rewrite=broken_rewrite).retrieve("pyruvate mitochondria kya hai?")
    assert not result.query.rewritten
    assert "rewrite failed" in (result.query.note or "")
    assert result.chunks[0].chunk.section_id == "6.3"


def test_embedding_failure_falls_back_to_bm25(index):
    def broken_embed(text):
        raise LLMError("simulated embedding outage")

    result = make_retriever(index, embed=broken_embed).retrieve("pyruvate mitochondria energy")
    assert result.mode == "bm25_only"
    assert result.chunks[0].chunk.section_id == "6.3"
    assert result.chunks[0].cosine is None
    assert result.confidence == pytest.approx(1.0)  # all keywords present in the chunk


def test_never_mode_skips_rewrite_even_for_hinglish(index):
    result = make_retriever(index, mode="never").retrieve("pyruvate kya hai?")
    assert not result.query.rewritten


def test_empty_question_rejected(index):
    with pytest.raises(ValueError):
        make_retriever(index).retrieve("   ")


def test_top_k_respected_and_ranks_reported(index):
    result = make_retriever(index).retrieve("leaf stomata carbon dioxide", top_k=2)
    assert len(result.chunks) == 2
    assert all(rc.bm25_rank or rc.vector_rank for rc in result.chunks)
    assert result.chunks[0].rrf_score >= result.chunks[1].rrf_score
