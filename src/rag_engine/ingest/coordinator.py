"""Ingest coordinator: normalize -> chunk -> embed -> index, idempotently.

Idempotency and resumability (A2 F1, F11) come from the store being the
source of truth: before embedding, the coordinator asks the store which
``chunk_id``s already exist and only embeds + upserts the missing ones. A
crash mid-ingest is therefore recoverable by simply re-running — completed
points are skipped, missing ones are added.
"""

from __future__ import annotations

import hashlib
import logging
from pathlib import Path

from rag_engine.ingest.chunker import TokenCounter, WordCountTokenCounter, chunk_text
from rag_engine.ingest.normalizer import normalize_text
from rag_engine.llm import Embedder
from rag_engine.models import (
    Chunk,
    ChunkerConfig,
    IngestResult,
    StoredChunk,
    compute_chunk_id,
    compute_content_hash,
)
from rag_engine.store import VectorStore

logger = logging.getLogger(__name__)

DEFAULT_MAX_FILE_BYTES = 5 * 1024 * 1024  # 5 MiB per source file (A3 surface).


class IngestCoordinator:
    """Turns source documents into stored, embedded chunks."""

    def __init__(
        self,
        embedder: Embedder,
        store: VectorStore,
        chunker_config: ChunkerConfig | None = None,
        counter: TokenCounter | None = None,
        max_file_bytes: int = DEFAULT_MAX_FILE_BYTES,
    ) -> None:
        self._embedder = embedder
        self._store = store
        self._config = chunker_config if chunker_config is not None else ChunkerConfig()
        self._counter = counter if counter is not None else WordCountTokenCounter()
        self._max_file_bytes = max_file_bytes

    def ingest_file(self, path: Path) -> IngestResult:
        """Ingest one source file. Idempotent and resumable."""
        raw = path.read_text(encoding="utf-8", errors="replace")
        raw_bytes = len(raw.encode())
        if raw_bytes > self._max_file_bytes:
            reason = f"file exceeds cap: {raw_bytes} > {self._max_file_bytes} bytes"
            logger.warning("ingest rejected %s: %s", path.name, reason)
            return IngestResult(rejected_reason=reason)

        text = normalize_text(raw)
        if not text:
            return IngestResult(rejected_reason="empty after normalization")

        doc_id = hashlib.sha256(text.encode()).hexdigest()
        chunk_texts = chunk_text(text, self._config, self._counter)
        if not chunk_texts:
            return IngestResult(doc_id=doc_id, rejected_reason="no chunks produced")

        chunks = self._build_chunks(doc_id, chunk_texts)
        return self._persist(chunks)

    def _build_chunks(self, doc_id: str, chunk_texts: list[str]) -> list[Chunk]:
        model_id = self._embedder.model_id
        config_id = self._config.config_id
        return [
            Chunk(
                chunk_id=compute_chunk_id(t, model_id, config_id),
                doc_id=doc_id,
                ord=ord,
                text=t,
                token_count=self._counter.count(t),
                embedding_model_id=model_id,
                chunker_config_id=config_id,
                content_hash=compute_content_hash(t),
            )
            for ord, t in enumerate(chunk_texts)
        ]

    def _persist(self, chunks: list[Chunk]) -> IngestResult:
        all_ids = [c.chunk_id for c in chunks]
        existing = self._store.exists(all_ids)
        new_chunks = [c for c in chunks if c.chunk_id not in existing]

        if new_chunks:
            vectors = self._embedder.embed([c.text for c in new_chunks])
            stored = [
                StoredChunk(
                    chunk_id=c.chunk_id,
                    doc_id=c.doc_id,
                    ord=c.ord,
                    text=c.text,
                    vector=v,
                    payload={
                        "token_count": c.token_count,
                        "embedding_model_id": c.embedding_model_id,
                        "chunker_config_id": c.chunker_config_id,
                        "content_hash": c.content_hash,
                    },
                )
                for c, v in zip(new_chunks, vectors, strict=True)
            ]
            self._store.upsert(stored)

        skipped = [c.chunk_id for c in chunks if c.chunk_id in existing]
        added = [c.chunk_id for c in new_chunks]
        logger.info(
            "ingest doc_id=%s added=%d skipped=%d",
            chunks[0].doc_id if chunks else "none",
            len(added),
            len(skipped),
        )
        doc_id = chunks[0].doc_id if chunks else None
        return IngestResult(doc_id=doc_id, added=added, skipped=skipped)
