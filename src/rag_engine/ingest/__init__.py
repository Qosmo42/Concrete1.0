"""Ingestion pipeline: normalize -> chunk -> embed -> index (idempotent)."""

from __future__ import annotations

from rag_engine.ingest.chunker import chunk_text
from rag_engine.ingest.coordinator import IngestCoordinator
from rag_engine.ingest.normalizer import normalize_text

__all__ = ["IngestCoordinator", "chunk_text", "normalize_text"]
