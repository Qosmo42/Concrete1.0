"""Central configuration.

Every tunable value lives here and is read from environment variables (loaded from
`.env` by python-dotenv). Nothing else in the codebase should call `os.getenv` directly,
so there is exactly one place to look when you want to know "what can I configure?".
"""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

PROJECT_ROOT = Path(__file__).resolve().parent.parent
load_dotenv(PROJECT_ROOT / ".env")


def _env_str(name: str, default: str) -> str:
    value = os.getenv(name)
    return value.strip() if value and value.strip() else default


def _env_float(name: str, default: float) -> float:
    raw = os.getenv(name)
    try:
        return float(raw) if raw else default
    except ValueError as exc:
        raise ValueError(f"Environment variable {name} must be a number, got {raw!r}") from exc


def _env_int(name: str, default: int) -> int:
    raw = os.getenv(name)
    try:
        return int(raw) if raw else default
    except ValueError as exc:
        raise ValueError(f"Environment variable {name} must be an integer, got {raw!r}") from exc


@dataclass(frozen=True)
class Settings:
    # --- Gemini ---
    gemini_api_key: str
    gen_model: str           # answers, MCQs (quality matters)
    fast_model: str          # query rewriting (speed matters)
    verifier_model: str      # checks each generated MCQ against the sources
    thinking_level: str      # Gemini 3 thinking level: minimal | low | medium | high
    llm_timeout_s: float     # per-request timeout for generation calls
    embed_model: str
    embed_dim: int
    embed_batch_size: int

    # --- Chunking (token counts are estimates: ~4 characters per token) ---
    chunk_target_tokens: int
    chunk_max_tokens: int
    chunk_overlap_tokens: int

    # --- Retrieval ---
    top_k: int
    retrieval_candidates: int   # how many results each retriever contributes before fusion
    rrf_k: int                  # Reciprocal Rank Fusion constant (60 is the value from the paper)
    relevance_threshold: float  # min cosine similarity of the best chunk; below -> refuse
    lexical_threshold: float    # fallback when vectors are unavailable: min query-term coverage
    query_rewrite: str          # auto (only non-English) | always | never

    # --- Answer cache ---
    cache_enabled: bool
    cache_similarity: float     # min cosine between search queries for a "similar question" hit
    cache_rare_term_df: int     # words found in <= this many chunks must match exactly

    # --- Paths ---
    data_dir: Path
    pdf_dir: Path
    index_dir: Path
    catalog_path: Path
    db_path: Path


def load_settings() -> Settings:
    data_dir = PROJECT_ROOT / "data"
    return Settings(
        gemini_api_key=_env_str("GEMINI_API_KEY", ""),
        gen_model=_env_str("GEMINI_GEN_MODEL", "gemini-3.5-flash-lite"),
        fast_model=_env_str("GEMINI_FAST_MODEL", "gemini-3.5-flash-lite"),
        verifier_model=_env_str("GEMINI_VERIFIER_MODEL", "gemini-3.5-flash-lite"),
        thinking_level=_env_str("GEMINI_THINKING_LEVEL", "low"),
        llm_timeout_s=_env_float("LLM_TIMEOUT_SECONDS", 45.0),
        embed_model=_env_str("GEMINI_EMBED_MODEL", "gemini-embedding-001"),
        embed_dim=_env_int("EMBED_DIM", 768),
        embed_batch_size=_env_int("EMBED_BATCH_SIZE", 50),
        chunk_target_tokens=_env_int("CHUNK_TARGET_TOKENS", 450),
        chunk_max_tokens=_env_int("CHUNK_MAX_TOKENS", 600),
        chunk_overlap_tokens=_env_int("CHUNK_OVERLAP_TOKENS", 60),
        top_k=_env_int("TOP_K", 5),
        retrieval_candidates=_env_int("RETRIEVAL_CANDIDATES", 20),
        rrf_k=_env_int("RRF_K", 60),
        relevance_threshold=_env_float("RELEVANCE_THRESHOLD", 0.61),
        lexical_threshold=_env_float("LEXICAL_THRESHOLD", 0.5),
        query_rewrite=_env_str("QUERY_REWRITE", "auto"),
        cache_enabled=_env_str("CACHE_ENABLED", "true").lower() in ("1", "true", "yes", "on"),
        cache_similarity=_env_float("CACHE_SIMILARITY", 0.85),
        cache_rare_term_df=_env_int("CACHE_RARE_TERM_DF", 2),
        data_dir=data_dir,
        pdf_dir=data_dir / "pdfs",
        index_dir=data_dir / "indexes",
        catalog_path=data_dir / "catalog.json",
        db_path=data_dir / "app.db",
    )


settings = load_settings()
