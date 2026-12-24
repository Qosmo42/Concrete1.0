"""Grounded answer generation with citations and two layers of refusal.

    question
       │
       ▼
    retrieve (Phase 2) ── confidence < threshold ──► REFUSE, layer 1 (no LLM call, costs nothing)
       │
       ▼
    Gemini + strict grounding prompt, sources numbered [1]..[k]
       │
       ├── model says "not in the sources" ───────► REFUSE, layer 2 (catches what layer 1 missed)
       ├── API failure / blocked ─────────────────► show the most relevant sections + pages instead
       ▼
    validate citations: keep only [n] that exist, renumber 1..m, attach section + page metadata

Answer cache (Phase 7, app/cache.py), optional: an EXACT repeat is served before retrieval; a
SIMILAR question is served after retrieval (which already embedded it) and before the LLM call.

Why the model cites by *number* only: section ids, titles and page numbers always come from our
chunk metadata, never from generated text, so a citation can't point at a page that doesn't exist.
"""

from __future__ import annotations

import logging
import re
import time
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Literal

from pydantic import BaseModel, Field

from app import prompts
from app.cache import AnswerCache, CacheHit, chunks_from_json, chunks_to_json
from app.language import LanguageStyle
from app.llm import LLMError, LLMResult, LLMUsage, generate_json
from app.retriever import HybridRetriever, RetrievalResult, get_retriever
from app.schemas import Chunk

log = logging.getLogger(__name__)

_MARKER_RE = re.compile(r"\[(\d+(?:\s*,\s*\d+)*)\]")
_TOP_LEVEL_SECTION_RE = re.compile(r"^\d+\.[1-9]\d*$")

AnswerStatus = Literal["answered", "refused", "error"]
CacheStatus = Literal["off", "miss", "exact", "semantic"]
# low_relevance  = refused by retrieval (layer 1); not_in_chapter = refused by the model (layer 2)
RefusalReason = Literal["low_relevance", "not_in_chapter", "inappropriate", "service_error"]


class LLMAnswer(BaseModel):
    """What the model must return."""

    answerable: bool
    refusal_reason: Literal["none", "not_in_chapter", "inappropriate"]
    answer: str = Field(default="", max_length=4000)
    source_ids: list[int] = Field(default_factory=list)


class Citation(BaseModel):
    number: int
    chunk_id: str
    section_id: str
    section_title: str
    page_start: int
    page_end: int

    @property
    def page_label(self) -> str:
        return f"p. {self.page_start}" if self.page_start == self.page_end else f"pp. {self.page_start}-{self.page_end}"

    @property
    def label(self) -> str:
        return f"Section {self.section_id} {self.section_title}, {self.page_label}"


@dataclass
class AnswerResult:
    question: str
    answer: str                         # markdown shown to the student (answer or refusal text)
    language: LanguageStyle
    status: AnswerStatus
    refusal_reason: RefusalReason | None
    citations: list[Citation]
    source_chunks: list[Chunk]          # what the model saw; the quiz (Phase 4) is built from these
    retrieval: RetrievalResult | None
    usage: list[LLMUsage] = field(default_factory=list)
    latency_ms: int = 0
    cache: CacheStatus = "off"
    cached_question: str | None = None   # for a similar-question hit: the question it was written for

    @property
    def answered(self) -> bool:
        return self.status == "answered"

    @property
    def cited_chunks(self) -> list[Chunk]:
        by_id = {c.chunk_id: c for c in self.source_chunks}
        return [by_id[c.chunk_id] for c in self.citations if c.chunk_id in by_id]


GenerateFn = Callable[[str, str], LLMResult[LLMAnswer]]


def _default_generate(prompt: str, system: str) -> LLMResult[LLMAnswer]:
    return generate_json(prompt, LLMAnswer, purpose="answer", system=system, temperature=0.2)


# --------------------------------------------------------------------------------------------
# Helpers
# --------------------------------------------------------------------------------------------
def format_sources(chunks: list[Chunk]) -> str:
    return "\n\n".join(
        prompts.SOURCE_TEMPLATE.format(
            n=n, section_id=c.section_id, section_title=c.section_title, page_label=c.page_label, text=c.text
        )
        for n, c in enumerate(chunks, start=1)
    )


def _chapter_topics(manifest: dict) -> str:
    titles = [
        s["section_title"]
        for s in manifest.get("sections", [])
        if _TOP_LEVEL_SECTION_RE.match(s["section_id"]) and not s["section_title"].endswith("?")  # skip "What are...?"
    ]
    return ", ".join(titles) or "the topics in this chapter"


def _section_hint(chunks: list[Chunk], limit: int = 3) -> str:
    seen: dict[str, Chunk] = {}
    for c in chunks:
        seen.setdefault(c.section_id, c)
    return "; ".join(f"Section {c.section_id} {c.section_title} ({c.page_label})" for c in list(seen.values())[:limit])


def resolve_citations(answer: str, source_ids: list[int], chunks: list[Chunk]) -> tuple[str, list[Citation]]:
    """Validate the model's source numbers and renumber them 1..m in order of first use.

    * markers pointing at sources that don't exist are deleted from the text
    * sources listed in source_ids but never marked inline are still cited
    * if the model cited nothing at all, we cite the top-ranked source and log it
    """
    valid = set(range(1, len(chunks) + 1))
    order: list[int] = []
    for match in _MARKER_RE.finditer(answer):
        for n in (int(x) for x in match.group(1).split(",")):
            if n in valid and n not in order:
                order.append(n)
    for n in source_ids:
        if n in valid and n not in order:
            order.append(n)
    if not order and chunks:
        log.warning("Answer had no valid citations; citing the top retrieved source")
        order = [1]

    renumber = {old: new for new, old in enumerate(order, start=1)}

    def fix_marker(match: re.Match[str]) -> str:
        kept = [renumber[n] for n in (int(x) for x in match.group(1).split(",")) if n in renumber]
        return "".join(f"[{n}]" for n in dict.fromkeys(kept))

    text = _MARKER_RE.sub(fix_marker, answer)
    text = re.sub(r"[ \t]+([.,;:!?])", r"\1", text).strip()  # tidy spaces left by removed markers

    citations = [
        Citation(
            number=renumber[old],
            chunk_id=chunks[old - 1].chunk_id,
            section_id=chunks[old - 1].section_id,
            section_title=chunks[old - 1].section_title,
            page_start=chunks[old - 1].page_start,
            page_end=chunks[old - 1].page_end,
        )
        for old in order
    ]
    return text, citations


# --------------------------------------------------------------------------------------------
# Main entry point
# --------------------------------------------------------------------------------------------
def answer_question(
    question: str,
    chapter_key: str,
    *,
    retriever: HybridRetriever | None = None,
    generate: GenerateFn | None = None,
    cache: AnswerCache | None = None,
) -> AnswerResult:
    """Answer a student's doubt from the chapter, or refuse. Raises ValueError for an empty question.
    Pass `cache` to reuse earlier answers (the app does; evaluation runs don't)."""
    started = time.perf_counter()
    retriever = retriever or get_retriever(chapter_key)
    generate = generate or _default_generate
    manifest = retriever.manifest
    chapter_title = manifest.get("chapter_title", "this chapter")
    cache_status: CacheStatus = "miss" if cache is not None and cache.enabled else "off"

    def from_cache(hit: CacheHit, retrieval: RetrievalResult | None) -> AnswerResult:
        data = hit.payload
        result = AnswerResult(
            question=question.strip(), answer=data["answer"], language=data["language"], status=data["status"],
            refusal_reason=data["refusal_reason"], citations=[Citation.model_validate(c) for c in data["citations"]],
            source_chunks=chunks_from_json(data["source_chunks"]), retrieval=retrieval,
            usage=list(retrieval.usage) if retrieval else [],
            latency_ms=int((time.perf_counter() - started) * 1000), cache=hit.kind, cached_question=hit.question,
        )
        log.info("answer from cache (%s, sim=%.3f) %dms", hit.kind, hit.similarity, result.latency_ms)
        return result

    # Cache layer 1: exact repeat (normalised text), before any API call
    if cache_status == "miss":
        hit = cache.get_exact(chapter_key, retriever.index_version, question)
        if hit:
            return from_cache(hit, None)

    retrieval = retriever.retrieve(question)
    language = retrieval.query.language
    chunks = [rc.chunk for rc in retrieval.chunks]
    usage = list(retrieval.usage)

    def finish(status: AnswerStatus, text: str, reason: RefusalReason | None, citations: list[Citation]) -> AnswerResult:
        result = AnswerResult(
            question=question,
            answer=text,
            language=language,
            status=status,
            refusal_reason=reason,
            citations=citations,
            source_chunks=chunks,
            retrieval=retrieval,
            usage=usage,
            latency_ms=int((time.perf_counter() - started) * 1000),
            cache=cache_status,
        )
        log.info("answer status=%s reason=%s citations=%s %dms", status, reason,
                 [c.section_id for c in citations], result.latency_ms)
        return result

    def refusal(reason: RefusalReason) -> AnswerResult:
        key = "not_in_chapter" if reason == "low_relevance" else reason
        text = prompts.REFUSAL_MESSAGES[key][language].format(
            chapter_title=chapter_title, topics=_chapter_topics(manifest), sections=_section_hint(chunks)
        )
        return finish("error" if reason == "service_error" else "refused", text, reason, [])

    # Layer 1: retrieval confidence
    if not retrieval.is_relevant:
        return refusal("low_relevance")

    # Cache layer 2: a similar earlier question (vector already computed by retrieval)
    rare_terms = retriever.rare_terms(retrieval.query.search_query)
    if cache_status == "miss":
        hit = cache.get_similar(chapter_key, retriever.index_version, language, retrieval.query_vector, rare_terms)
        if hit:
            return from_cache(hit, retrieval)

    def remember(result: AnswerResult) -> AnswerResult:
        if cache_status == "miss" and result.status != "error":
            payload = {"answer": result.answer, "language": result.language, "status": result.status,
                       "refusal_reason": result.refusal_reason,
                       "citations": [c.model_dump() for c in result.citations],
                       "source_chunks": chunks_to_json(result.source_chunks)}
            cache.put(chapter_key, retriever.index_version, question.strip(), language, payload,
                      retrieval.query_vector, rare_terms)
        return result

    class_level = manifest.get("class_level", 10)
    system = prompts.ANSWER_SYSTEM.format(class_level=class_level)
    prompt = prompts.ANSWER_TEMPLATE.format(
        class_level=class_level,
        subject=manifest.get("subject", ""),
        chapter_title=chapter_title,
        language_instruction=prompts.LANGUAGE_INSTRUCTIONS[language],
        sources=format_sources(chunks),
        question=question,
    )
    try:
        llm = generate(prompt, system)
    except LLMError as exc:
        log.error("Answer generation failed: %s", exc)
        return refusal("service_error")
    usage.append(llm.usage)
    out = llm.value

    # Layer 2: the model says the sources don't answer it (or it's inappropriate)
    if not out.answerable or not out.answer.strip():
        return remember(refusal("inappropriate" if out.refusal_reason == "inappropriate" else "not_in_chapter"))

    text, citations = resolve_citations(out.answer, out.source_ids, chunks)
    return remember(finish("answered", text, None, citations))
