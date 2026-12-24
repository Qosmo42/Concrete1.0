"""Hybrid retrieval: BM25 + vector search, fused with Reciprocal Rank Fusion, plus a
confidence score that decides whether the chapter can answer the question at all.

Pipeline for one question:
    1. analyse   detect English / Hinglish / Hindi; if not English, ask Gemini (fast model)
                 to rewrite it into an English search query
    2. BM25      keyword search over the chapter's chunks        -> ranking A
    3. vector    Gemini query embedding, cosine search (FAISS)   -> ranking B
    4. RRF       score(chunk) = sum over rankings of 1 / (k + rank)
    5. confidence = best cosine similarity among the final top-k chunks
                 below RELEVANCE_THRESHOLD -> "not covered in this chapter"

Why both retrievers? BM25 is exact on textbook terms ("ATP", "nephron", "villi") that
embeddings can blur; embeddings match meaning when the student's words differ from the book's
("how does food get digested" vs "breakdown of food in the alimentary canal"). RRF combines
them using only *ranks*, so we never have to put BM25 scores and cosine scores on one scale.

Why is the confidence the cosine and not the RRF score? RRF is relative: the best chunk always
gets a high RRF score, even for "Who won the 2011 World Cup?". Cosine similarity is absolute,
so it can tell "best match, and a good one" from "best match, but still unrelated".

Failure handling: a failed rewrite falls back to the original question; a failed query
embedding falls back to BM25-only search with a keyword-coverage confidence. The student gets
an answer path either way, and the result records what happened.
"""

from __future__ import annotations

import logging
import time
from collections import Counter
from collections.abc import Callable
from dataclasses import dataclass, field
from functools import lru_cache
from typing import Any, Literal

import numpy as np
from pydantic import BaseModel, Field

from app import prompts
from app.config import settings
from app.indexer import ChapterIndex, load_chapter_index
from app.language import LanguageStyle, detect_language_style
from app.llm import LLMError, LLMUsage, embed_texts, generate_json
from app.schemas import Chunk
from app.text_utils import tokenize_for_bm25

log = logging.getLogger(__name__)

MAX_QUESTION_CHARS = 1000


# --------------------------------------------------------------------------------------------
# Data models
# --------------------------------------------------------------------------------------------
class QueryRewrite(BaseModel):
    """Schema the fast model must return when rewriting a question."""

    search_query: str = Field(min_length=2, max_length=400)
    language: Literal["english", "hinglish", "hindi"]


@dataclass
class QueryAnalysis:
    original: str
    search_query: str
    language: LanguageStyle   # the style the answer should be written in
    rewritten: bool
    note: str | None = None   # e.g. why a rewrite was skipped or failed


@dataclass
class RetrievedChunk:
    chunk: Chunk
    rrf_score: float
    bm25_rank: int | None      # 1-based rank in the BM25 list, None if BM25 didn't find it
    vector_rank: int | None    # 1-based rank in the vector list
    cosine: float | None       # similarity to the query (None in BM25-only mode)
    term_coverage: float       # share of the query's keywords that occur in the chunk


@dataclass
class RetrievalResult:
    query: QueryAnalysis
    chunks: list[RetrievedChunk]
    confidence: float
    threshold: float
    is_relevant: bool
    mode: Literal["hybrid", "bm25_only"]
    timings_ms: dict[str, int] = field(default_factory=dict)
    usage: list[LLMUsage] = field(default_factory=list)
    query_vector: np.ndarray | None = field(default=None, repr=False)   # reused by the answer cache

    @property
    def section_ids(self) -> list[str]:
        return list(dict.fromkeys(rc.chunk.section_id for rc in self.chunks))

    def to_debug_dict(self) -> dict[str, Any]:
        return {
            "search_query": self.query.search_query,
            "language": self.query.language,
            "rewritten": self.query.rewritten,
            "mode": self.mode,
            "confidence": round(self.confidence, 3),
            "threshold": self.threshold,
            "is_relevant": self.is_relevant,
            "sections": self.section_ids,
            "timings_ms": self.timings_ms,
        }


EmbedQueryFn = Callable[[str], np.ndarray]
RewriteFn = Callable[[str], tuple[QueryRewrite, LLMUsage | None]]


# --------------------------------------------------------------------------------------------
# Pure helpers (unit-tested without any API)
# --------------------------------------------------------------------------------------------
def reciprocal_rank_fusion(rankings: list[list[int]], k: int = 60) -> dict[int, float]:
    """Fuse several best-first rankings of document ids. Higher score = better.

    k dampens the advantage of being ranked #1 by a single retriever: with k=60, a chunk ranked
    #3 by both retrievers beats one ranked #1 by one retriever and missing from the other.
    """
    scores: dict[int, float] = {}
    for ranking in rankings:
        for rank, doc_id in enumerate(ranking, start=1):
            scores[doc_id] = scores.get(doc_id, 0.0) + 1.0 / (k + rank)
    return scores


def term_coverage(query_tokens: list[str], chunk_tokens: list[str]) -> float:
    unique = set(query_tokens)
    return len(unique & set(chunk_tokens)) / len(unique) if unique else 0.0


# --------------------------------------------------------------------------------------------
# Retriever
# --------------------------------------------------------------------------------------------
class HybridRetriever:
    def __init__(
        self,
        index: ChapterIndex,
        embed_query: EmbedQueryFn | None = None,
        rewrite: RewriteFn | None = None,
        rewrite_mode: str | None = None,
        relevance_threshold: float | None = None,
    ):
        self.index = index
        self.manifest = index.manifest
        self._tokens = [tokenize_for_bm25(c.bm25_text()) for c in index.chunks]
        self._doc_freq = Counter(t for tokens in self._tokens for t in set(tokens))
        self._embed_query = embed_query or (lambda q: embed_texts([q], task_type="RETRIEVAL_QUERY")[0])
        self._rewrite = rewrite or self._rewrite_with_gemini
        self.rewrite_mode = (rewrite_mode or settings.query_rewrite).lower()
        self.relevance_threshold = settings.relevance_threshold if relevance_threshold is None else relevance_threshold

    @property
    def index_version(self) -> str:
        """Changes whenever the chapter is re-indexed (used to invalidate cached answers)."""
        return f"{self.manifest.get('built_at', 'unknown')}|{self.manifest.get('embed_model', '')}"

    def rare_terms(self, text: str, max_df: int | None = None) -> list[str]:
        """Chapter words in `text` that occur in at most `max_df` chunks: 'xylem', 'amoeba', 'bile'.
        Two questions that differ in such a word are about different things, however similar
        their embeddings are."""
        max_df = settings.cache_rare_term_df if max_df is None else max_df
        return sorted({t for t in tokenize_for_bm25(text) if 0 < self._doc_freq.get(t, 0) <= max_df})

    # ---------------------------------------------------------------- step 1: query analysis
    def _rewrite_with_gemini(self, question: str) -> tuple[QueryRewrite, LLMUsage | None]:
        prompt = prompts.QUERY_REWRITE_TEMPLATE.format(
            class_level=self.manifest.get("class_level", ""),
            subject=self.manifest.get("subject", ""),
            chapter_title=self.manifest.get("chapter_title", ""),
            question=question,
        )
        result = generate_json(
            prompt,
            QueryRewrite,
            purpose="query_rewrite",
            model=settings.fast_model,
            system=prompts.QUERY_REWRITE_SYSTEM,
            temperature=0.0,
            timeout_s=15,      # a slow rewrite is worse than no rewrite
            max_attempts=2,
        )
        return result.value, result.usage

    def analyze_query(self, question: str) -> tuple[QueryAnalysis, LLMUsage | None]:
        detected = detect_language_style(question)
        needs_rewrite = self.rewrite_mode == "always" or (self.rewrite_mode == "auto" and detected != "english")
        if not needs_rewrite:
            return QueryAnalysis(question, question, detected, rewritten=False), None
        try:
            rewrite, usage = self._rewrite(question)
        except LLMError as exc:
            log.warning("Query rewrite failed, searching with the original question: %s", exc)
            return QueryAnalysis(question, question, detected, rewritten=False, note=f"rewrite failed: {exc}"), None
        # Trust the offline detector when it found Hindi/Hinglish; otherwise take the model's label.
        language = detected if detected != "english" else rewrite.language
        return QueryAnalysis(question, rewrite.search_query.strip(), language, rewritten=True), usage

    # ---------------------------------------------------------------- steps 2-5: search
    def search(
        self, search_query: str, top_k: int | None = None
    ) -> tuple[list[RetrievedChunk], float, str, dict[str, int], np.ndarray | None, LLMUsage | None]:
        top_k = top_k or settings.top_k
        n_candidates = max(settings.retrieval_candidates, top_k)
        timings: dict[str, int] = {}
        query_tokens = tokenize_for_bm25(search_query)

        # BM25 (keep only chunks that share at least one keyword with the query)
        started = time.perf_counter()
        bm25_scores = self.index.bm25.get_scores(query_tokens) if query_tokens else np.zeros(len(self.index.chunks))
        bm25_ranking = [int(i) for i in np.argsort(-bm25_scores) if bm25_scores[i] > 0][:n_candidates]
        timings["bm25_ms"] = int((time.perf_counter() - started) * 1000)

        # Vector search
        vector_ranking: list[int] = []
        cosines: dict[int, float] = {}
        query_vec: np.ndarray | None = None
        embed_usage: LLMUsage | None = None
        mode = "bm25_only"
        if self.index.vectors is not None:
            started = time.perf_counter()
            try:
                query_vec = self._embed_query(search_query)
                hits = self.index.vectors.search(query_vec, n_candidates)
                vector_ranking = [row for row, _ in hits]
                cosines = dict(hits)
                missing = [row for row in bm25_ranking if row not in cosines]
                cosines.update(self.index.vectors.similarity(query_vec, missing))
                mode = "hybrid"
            except LLMError as exc:
                query_vec = None
                log.warning("Query embedding failed, falling back to BM25 only: %s", exc)
            timings["vector_ms"] = int((time.perf_counter() - started) * 1000)
            if query_vec is not None:   # the embed API reports no token counts; latency is what we log
                embed_usage = LLMUsage("query_embed", settings.embed_model, timings["vector_ms"])

        fused = reciprocal_rank_fusion([bm25_ranking, vector_ranking], k=settings.rrf_k)
        best = sorted(fused, key=fused.get, reverse=True)[:top_k]
        bm25_pos = {row: rank for rank, row in enumerate(bm25_ranking, start=1)}
        vec_pos = {row: rank for rank, row in enumerate(vector_ranking, start=1)}

        results = [
            RetrievedChunk(
                chunk=self.index.chunks[row],
                rrf_score=fused[row],
                bm25_rank=bm25_pos.get(row),
                vector_rank=vec_pos.get(row),
                cosine=cosines.get(row),
                term_coverage=term_coverage(query_tokens, self._tokens[row]),
            )
            for row in best
        ]
        if not results:
            confidence = 0.0
        elif mode == "hybrid":
            confidence = max(r.cosine or 0.0 for r in results)
        else:
            confidence = max(r.term_coverage for r in results)
        return results, confidence, mode, timings, query_vec, embed_usage

    # ---------------------------------------------------------------- public entry point
    def retrieve(self, question: str, top_k: int | None = None) -> RetrievalResult:
        question = (question or "").strip()
        if len(question) < 2:
            raise ValueError("Please type a question.")
        question = question[:MAX_QUESTION_CHARS]

        started = time.perf_counter()
        analysis, rewrite_usage = self.analyze_query(question)
        rewrite_ms = int((time.perf_counter() - started) * 1000)

        chunks, confidence, mode, timings, query_vec, embed_usage = self.search(analysis.search_query, top_k)
        threshold = self.relevance_threshold if mode == "hybrid" else settings.lexical_threshold
        timings = {"rewrite_ms": rewrite_ms, **timings, "total_ms": int((time.perf_counter() - started) * 1000)}

        result = RetrievalResult(
            query=analysis,
            chunks=chunks,
            confidence=confidence,
            threshold=threshold,
            is_relevant=bool(chunks) and confidence >= threshold,
            mode=mode,
            timings_ms=timings,
            usage=[u for u in (rewrite_usage, embed_usage) if u is not None],
            query_vector=query_vec,
        )
        log.info(
            "retrieve q=%r search=%r lang=%s mode=%s conf=%.3f thr=%.2f relevant=%s sections=%s %dms",
            question[:80], analysis.search_query[:80], analysis.language, mode, confidence, threshold,
            result.is_relevant, result.section_ids, timings["total_ms"],
        )
        return result


@lru_cache(maxsize=16)
def get_retriever(chapter_key: str) -> HybridRetriever:
    """One retriever per chapter, loaded from disk once and reused (Streamlit reruns a lot)."""
    return HybridRetriever(load_chapter_index(chapter_key))
