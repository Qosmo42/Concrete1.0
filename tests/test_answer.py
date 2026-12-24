"""Phase 3 tests: citation validation, both refusal layers, and failure handling.

The LLM is replaced by a stub that returns a fixed LLMAnswer, so these tests check our logic:
what we do with the model's output, not how good the model is (scripts/ask.py shows that).
"""

from __future__ import annotations

import pytest

from app.answer import LLMAnswer, answer_question, resolve_citations
from app.llm import LLMError, LLMResult, LLMUsage
from app.retriever import HybridRetriever, QueryRewrite
from tests.helpers import fake_embed

RESPIRATION_Q = "Where is pyruvate broken down in the mitochondria?"


def retriever(index, threshold: float = 0.3) -> HybridRetriever:
    def rewrite(question):
        return QueryRewrite(search_query="pyruvate mitochondria energy", language="hinglish"), None

    return HybridRetriever(index, embed_query=fake_embed, rewrite=rewrite, relevance_threshold=threshold)


def stub(answer: LLMAnswer, calls: list | None = None):
    def generate(prompt: str, system: str) -> LLMResult[LLMAnswer]:
        if calls is not None:
            calls.append((prompt, system))
        return LLMResult(answer, LLMUsage("answer", "stub-model", 5, 100, 20))

    return generate


def must_not_call(prompt: str, system: str):
    raise AssertionError("the LLM must not be called for this question")


# ---------------------------------------------------------------- citation handling
def test_resolve_citations_renumbers_and_drops_invalid(index):
    chunks = index.chunks[:3]
    text, cites = resolve_citations("Fact A [3]. Fact B [9]. Fact C [1, 3].", [3, 1, 2], chunks)
    assert text == "Fact A [1]. Fact B. Fact C [2][1]."   # [9] removed, 3->1, 1->2
    assert [c.number for c in cites] == [1, 2, 3]
    assert [c.chunk_id for c in cites] == [chunks[2].chunk_id, chunks[0].chunk_id, chunks[1].chunk_id]  # [2] listed only in source_ids
    assert cites[0].page_start == chunks[2].page_start     # pages come from metadata, not the model


def test_resolve_citations_falls_back_to_top_source(index):
    text, cites = resolve_citations("An answer with no markers.", [], index.chunks[:2])
    assert text == "An answer with no markers."
    assert [c.chunk_id for c in cites] == [index.chunks[0].chunk_id]


# ---------------------------------------------------------------- answering
def test_answer_happy_path(index):
    calls: list = []
    llm = LLMAnswer(answerable=True, refusal_reason="none", answer="Pyruvate is broken down in **mitochondria** [1].", source_ids=[1])
    result = answer_question(RESPIRATION_Q, "x", retriever=retriever(index), generate=stub(llm, calls))

    assert result.status == "answered"
    assert result.citations[0].section_id == "6.3"
    assert result.cited_chunks[0].section_id == "6.3"
    assert len(result.source_chunks) >= 1  # kept for quiz generation
    prompt, system = calls[0]
    assert '"""' + RESPIRATION_Q + '"""' in prompt     # question delimited as data
    assert "[1] Section 6.3 Respiration" in prompt      # numbered sources with section + page
    assert "Class 10" in system
    assert [u.purpose for u in result.usage] == ["query_embed", "answer"]


def test_layer1_refusal_skips_llm(index):
    result = answer_question("Who won the cricket world cup final?", "x", retriever=retriever(index), generate=must_not_call)
    assert result.status == "refused"
    assert result.refusal_reason == "low_relevance"
    assert "isn't covered" in result.answer
    assert "Nutrition" in result.answer and "Respiration" in result.answer  # suggests real topics
    assert result.citations == []


def test_layer2_refusal_when_model_says_not_in_sources(index):
    llm = LLMAnswer(answerable=False, refusal_reason="not_in_chapter", answer="", source_ids=[])
    result = answer_question(RESPIRATION_Q, "x", retriever=retriever(index), generate=stub(llm))
    assert result.status == "refused"
    assert result.refusal_reason == "not_in_chapter"


def test_inappropriate_question_refused(index):
    llm = LLMAnswer(answerable=False, refusal_reason="inappropriate", answer="", source_ids=[])
    result = answer_question(RESPIRATION_Q, "x", retriever=retriever(index), generate=stub(llm))
    assert result.refusal_reason == "inappropriate"
    assert "study doubt" in result.answer


def test_answerable_but_empty_text_is_refused(index):
    llm = LLMAnswer(answerable=True, refusal_reason="none", answer="   ", source_ids=[1])
    result = answer_question(RESPIRATION_Q, "x", retriever=retriever(index), generate=stub(llm))
    assert result.status == "refused"


def test_llm_failure_shows_relevant_sections(index):
    def broken(prompt, system):
        raise LLMError("simulated outage")

    result = answer_question(RESPIRATION_Q, "x", retriever=retriever(index), generate=broken)
    assert result.status == "error"
    assert result.refusal_reason == "service_error"
    assert "Section 6.3 Respiration" in result.answer and "p." in result.answer


def test_refusal_message_matches_student_language(index):
    result = answer_question("cricket world cup kisne jeeta?", "x", retriever=retriever(index, threshold=0.99),
                             generate=must_not_call)
    assert result.language == "hinglish"
    assert "cover nahi hai" in result.answer


def test_empty_question_raises(index):
    with pytest.raises(ValueError):
        answer_question("  ", "x", retriever=retriever(index), generate=must_not_call)
