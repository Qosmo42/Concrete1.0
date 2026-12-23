"""Lightweight Hybrid Semantic Vector RAG engine for PEC-SAARTHI.

Uses Google's free `gemini-embedding-001` embeddings cached in SQLite + pure-Python
cosine similarity (zero heavy C++/FAISS dependencies).
"""

from __future__ import annotations

import math
import os
import re
from typing import Any, Optional

from dotenv import load_dotenv
from google import genai

from database import (
    BACKEND_DIR,
    get_active_pages_for_subject,
    get_embeddings_for_doc_ids,
    save_page_embeddings,
)

load_dotenv(BACKEND_DIR / ".env")

EMBED_MODEL = "gemini-embedding-001"
BATCH_SIZE = 20

STOPWORDS = {
    "the", "and", "for", "with", "that", "this", "from", "what", "how", "why",
    "when", "where", "which", "into", "about", "your", "are", "was", "were",
    "have", "has", "can", "will", "explain", "solve", "give", "show", "find",
    "write", "notes", "pec", "unit", "exam", "question", "using", "derive",
}


def _get_api_key() -> str:
    load_dotenv(BACKEND_DIR / ".env", override=False)
    key = (os.getenv("GEMINI_API_KEY") or "").strip()
    if not key or key == "your_google_ai_studio_key_here":
        return ""
    return key


def _get_client() -> Optional[genai.Client]:
    api_key = _get_api_key()
    if not api_key:
        return None
    return genai.Client(api_key=api_key)


def _tokenize(text: str) -> set[str]:
    words = re.findall(r"[a-zA-Z0-9_]{3,}", (text or "").lower())
    return {w for w in words if w not in STOPWORDS}


def cosine_similarity(vec_a: list[float], vec_b: list[float]) -> float:
    """Pure-Python cosine similarity in [-1.0, 1.0]."""
    if not vec_a or not vec_b or len(vec_a) != len(vec_b):
        return 0.0
    dot = 0.0
    norm_a = 0.0
    norm_b = 0.0
    for a, b in zip(vec_a, vec_b):
        fa = float(a)
        fb = float(b)
        dot += fa * fb
        norm_a += fa * fa
        norm_b += fb * fb
    if norm_a <= 0.0 or norm_b <= 0.0:
        return 0.0
    return dot / (math.sqrt(norm_a) * math.sqrt(norm_b))


def _embed_texts(client: genai.Client, texts: list[str]) -> list[list[float]]:
    """Call Gemini embedding model for a batch of texts."""
    if not texts:
        return []
    resp = client.models.embed_content(model=EMBED_MODEL, contents=texts)
    embeddings = getattr(resp, "embeddings", None) or []
    vectors: list[list[float]] = []
    for emb in embeddings:
        values = getattr(emb, "values", None) or []
        vectors.append([float(v) for v in values])
    return vectors


def index_document_embeddings(doc_id: str, pages: list[dict[str, Any]]) -> int:
    """Embed all non-empty pages for a document in batches and cache in SQLite.

    Returns the number of page vectors newly indexed (0 if key missing or error).
    """
    client = _get_client()
    if client is None or not doc_id or not pages:
        return 0

    clean_items: list[tuple[int, str]] = []
    for p in pages:
        p_num = int(p.get("page", 1))
        text = str(p.get("text") or "").strip()
        if text:
            clean_items.append((p_num, text[:8000]))

    if not clean_items:
        return 0

    total_saved = 0
    try:
        for start in range(0, len(clean_items), BATCH_SIZE):
            batch = clean_items[start : start + BATCH_SIZE]
            batch_texts = [t for _, t in batch]
            vectors = _embed_texts(client, batch_texts)
            if len(vectors) != len(batch):
                continue
            pairs = [(batch[i][0], vectors[i]) for i in range(len(batch)) if vectors[i]]
            total_saved += save_page_embeddings(doc_id, pairs)
    except Exception:
        return total_saved

    return total_saved


def _keyword_score(q_tokens: set[str], text: str) -> float:
    if not q_tokens:
        return 0.0
    p_tokens = _tokenize(text)
    if not p_tokens:
        return 0.0
    return len(q_tokens & p_tokens) / max(1, len(q_tokens))


def retrieve_relevant_pages(
    subject_code: str,
    query: str,
    max_chars: int = 18000,
    top_k: int = 8,
) -> tuple[str, list[str], str]:
    """Hybrid Semantic Vector + Keyword retrieval grounded in SQLite cache.

    Returns (formatted_context_text, ordered_source_filenames, retrieval_method)
    where retrieval_method is "semantic_vector" or "keyword_fallback".
    """
    code = (subject_code or "PH-101").strip().upper()
    docs = get_active_pages_for_subject(code)
    if not docs:
        return "", [], "keyword_fallback"

    all_pages: list[dict[str, Any]] = []
    for doc in docs:
        for p in doc.get("pages", []):
            text = str(p.get("text") or "").strip()
            if not text:
                continue
            all_pages.append(
                {
                    "doc_id": doc["id"],
                    "filename": doc["filename"],
                    "source_type": doc["source_type"],
                    "page": int(p.get("page", 1)),
                    "text": text,
                }
            )

    if not all_pages:
        return "", [], "keyword_fallback"

    q_tokens = _tokenize(query)
    doc_ids = list({doc["id"] for doc in docs})
    client = _get_client()
    query_vec: Optional[list[float]] = None
    emb_cache: dict[tuple[str, int], list[float]] = {}
    retrieval_method = "keyword_fallback"

    if client is not None:
        try:
            emb_cache = get_embeddings_for_doc_ids(doc_ids)

            # Lazily backfill any un-embedded active pages (e.g. seeded PEC official docs)
            missing_by_doc: dict[str, list[dict[str, Any]]] = {}
            for item in all_pages:
                if (item["doc_id"], item["page"]) not in emb_cache:
                    missing_by_doc.setdefault(item["doc_id"], []).append(
                        {"page": item["page"], "text": item["text"]}
                    )

            for doc_id, missing_pages in missing_by_doc.items():
                index_document_embeddings(doc_id, missing_pages)

            if missing_by_doc:
                emb_cache = get_embeddings_for_doc_ids(doc_ids)

            q_vecs = _embed_texts(client, [(query or code).strip()])
            if q_vecs and q_vecs[0]:
                query_vec = q_vecs[0]
                retrieval_method = "semantic_vector"
        except Exception:
            query_vec = None
            retrieval_method = "keyword_fallback"

    scored: list[tuple[float, dict[str, Any]]] = []
    for item in all_pages:
        kw = _keyword_score(q_tokens, item["text"])
        personal_boost = 0.05 if item["source_type"] == "personal" else 0.0
        if query_vec is not None:
            p_vec = emb_cache.get((item["doc_id"], item["page"]))
            sem = max(0.0, cosine_similarity(query_vec, p_vec)) if p_vec else 0.0
            score = 0.75 * sem + 0.25 * kw + personal_boost
        else:
            score = kw + personal_boost
        scored.append((score, item))

    scored.sort(key=lambda pair: pair[0], reverse=True)

    parts: list[str] = []
    used_sources: list[str] = []
    total_chars = 0

    for _score, item in scored[: max(1, top_k)]:
        chunk = f"[Source: {item['filename']} • p.{item['page']}]\n{item['text']}"
        if total_chars + len(chunk) > max_chars and parts:
            break
        parts.append(chunk)
        total_chars += len(chunk) + 2
        if item["filename"] not in used_sources:
            used_sources.append(item["filename"])

    return "\n\n".join(parts), used_sources, retrieval_method
