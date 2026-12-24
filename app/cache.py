"""Answer cache: common doubts are answered once, then served without calling the LLM again.

Two layers, checked at different points of answer_question():

1. EXACT (before anything else, zero API calls, a few ms)
   key = sha256(chapter | index_version | config_key | normalized question)
   "What is ATP?", "what is ATP", "What is  ATP ??" all normalise to "what is atp".

2. SIMILAR QUESTION (after retrieval, before the expensive answer call)
   Retrieval has already embedded the search query, so comparing it with cached questions costs
   nothing extra. A cached answer is reused only if BOTH hold:
     * cosine(search-query vectors) >= CACHE_SIMILARITY (0.85), and
     * the same "rare" chapter words (found in <= 2 chunks: xylem, phloem, amoeba, bile...).
   Why both: embeddings rate "function of xylem?" vs "function of phloem?" as quite similar, and
   on our labelled pairs no single cosine cut-off separated paraphrases from near-misses. The
   rare-word check catches what the cosine misses. A wrong reused answer is far worse than a
   cache miss, so the settings favour precision (scripts/evaluate.py on data/eval/cache_pairs.json:
   5/10 paraphrases reused, 0/12 near-misses reused).
   The answer language must match too (a Hinglish question never gets a cached English answer).

What is cached: answers, and refusals that came from the LLM (layer 2). Not cached: layer-1
refusals (already free) and service errors (must be retried).
Invalidation: index_version changes when a chapter is re-indexed; config_key changes when the
answer model or answer prompts change. Old entries simply stop matching.
"""

from __future__ import annotations

import hashlib
import json
import logging
import re
import unicodedata
from dataclasses import dataclass
from typing import Any, Literal

import numpy as np

from app import prompts
from app.config import settings
from app.db import Database, utc_now
from app.schemas import Chunk

log = logging.getLogger(__name__)

CacheKind = Literal["exact", "semantic"]


def normalize_question(question: str) -> str:
    """Lowercase, drop punctuation, collapse spaces. Keeps letters of any script (incl. Devanagari
    vowel signs) and digits, so Hindi questions normalise correctly too."""
    text = unicodedata.normalize("NFKC", question or "").casefold()
    text = "".join(ch if unicodedata.category(ch)[0] in "LMN" else " " for ch in text)
    return re.sub(r"\s+", " ", text).strip()


def config_key() -> str:
    """Everything that changes what an answer looks like: model + answer prompts."""
    parts = [settings.gen_model, prompts.ANSWER_SYSTEM, prompts.ANSWER_TEMPLATE,
             json.dumps(prompts.LANGUAGE_INSTRUCTIONS, sort_keys=True, ensure_ascii=False)]
    return hashlib.sha256("\x1f".join(parts).encode("utf-8")).hexdigest()[:16]


@dataclass
class CacheHit:
    kind: CacheKind
    payload: dict[str, Any]        # the stored AnswerResult fields
    question: str                  # the question the cached answer was written for
    similarity: float = 1.0


class AnswerCache:
    def __init__(self, db: Database, similarity: float | None = None, enabled: bool | None = None):
        self.db = db
        self.similarity = settings.cache_similarity if similarity is None else similarity
        self.enabled = settings.cache_enabled if enabled is None else enabled
        self.config = config_key()

    # ---------------------------------------------------------------- keys
    def key(self, chapter_key: str, index_version: str, question: str) -> str:
        raw = "\x1f".join([chapter_key, index_version, self.config, normalize_question(question)])
        return hashlib.sha256(raw.encode("utf-8")).hexdigest()

    # ---------------------------------------------------------------- lookups
    def get_exact(self, chapter_key: str, index_version: str, question: str) -> CacheHit | None:
        if not self.enabled:
            return None
        cache_key = self.key(chapter_key, index_version, question)
        with self.db.connect() as conn:
            row = conn.execute("SELECT question, result_json FROM answer_cache WHERE cache_key = ?", (cache_key,)).fetchone()
            if row is None:
                return None
            conn.execute("UPDATE answer_cache SET hits = hits + 1, last_hit_at = ? WHERE cache_key = ?", (utc_now(), cache_key))
        log.info("cache EXACT hit for %r", question[:60])
        return CacheHit("exact", json.loads(row["result_json"]), row["question"])

    def get_similar(self, chapter_key: str, index_version: str, language: str, vector: np.ndarray | None,
                    rare_terms: list[str]) -> CacheHit | None:
        if not self.enabled or vector is None:
            return None
        with self.db.connect() as conn:
            rows = conn.execute(
                "SELECT cache_key, question, rare_terms, embedding FROM answer_cache "
                "WHERE chapter_key = ? AND index_version = ? AND config_key = ? AND language = ? AND embedding IS NOT NULL",
                (chapter_key, index_version, self.config, language),
            ).fetchall()
        if not rows:
            return None
        query = np.asarray(vector, dtype=np.float32)
        matrix = np.stack([np.frombuffer(r["embedding"], dtype=np.float32) for r in rows])
        if matrix.shape[1] != query.shape[0]:
            return None
        sims = matrix @ query
        # Best candidate that also has exactly the same rare terms.
        for i in np.argsort(-sims):
            if sims[i] < self.similarity:
                break
            if json.loads(rows[i]["rare_terms"]) != sorted(rare_terms):
                continue
            with self.db.connect() as conn:
                row = conn.execute("SELECT result_json FROM answer_cache WHERE cache_key = ?", (rows[i]["cache_key"],)).fetchone()
                conn.execute("UPDATE answer_cache SET hits = hits + 1, last_hit_at = ? WHERE cache_key = ?",
                             (utc_now(), rows[i]["cache_key"]))
            log.info("cache SIMILAR hit (%.3f), cached question %r", sims[i], rows[i]["question"][:60])
            return CacheHit("semantic", json.loads(row["result_json"]), rows[i]["question"], float(sims[i]))
        return None

    # ---------------------------------------------------------------- store
    def put(self, chapter_key: str, index_version: str, question: str, language: str, payload: dict[str, Any],
            vector: np.ndarray | None, rare_terms: list[str]) -> None:
        if not self.enabled:
            return
        blob = None if vector is None else np.asarray(vector, dtype=np.float32).tobytes()
        with self.db.connect() as conn:
            conn.execute(
                "INSERT OR REPLACE INTO answer_cache (cache_key, chapter_key, index_version, config_key, language, "
                "question, normalized_question, rare_terms, embedding, result_json, created_at, hits) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)",
                (self.key(chapter_key, index_version, question), chapter_key, index_version, self.config, language,
                 question, normalize_question(question), json.dumps(sorted(rare_terms)), blob,
                 json.dumps(payload, ensure_ascii=False), utc_now()),
            )

    def clear(self, chapter_key: str | None = None) -> int:
        with self.db.connect() as conn:
            if chapter_key:
                return conn.execute("DELETE FROM answer_cache WHERE chapter_key = ?", (chapter_key,)).rowcount
            return conn.execute("DELETE FROM answer_cache").rowcount

    def stats(self) -> dict[str, int]:
        with self.db.connect() as conn:
            row = conn.execute("SELECT COUNT(*) AS entries, COALESCE(SUM(hits), 0) AS hits FROM answer_cache").fetchone()
        return {"entries": row["entries"], "hits": row["hits"]}


def chunks_to_json(chunks: list[Chunk]) -> list[dict[str, Any]]:
    return [c.model_dump() for c in chunks]


def chunks_from_json(items: list[dict[str, Any]]) -> list[Chunk]:
    return [Chunk.model_validate(c) for c in items]
