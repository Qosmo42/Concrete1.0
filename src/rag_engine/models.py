"""Core data models and identity functions for the RAG engine.

The chunk-identity scheme (A4 Part B) is a frozen seam: ``chunk_id`` is a
deterministic hash of (chunk text, embedding model id, chunker config id), so
re-ingesting the same corpus is a no-op and changing a model or the chunker
produces distinguishable points. ``content_hash`` is the text-only identity,
used for dedupe across configurations.
"""

from __future__ import annotations

import hashlib
from typing import Literal

from pydantic import BaseModel, Field, computed_field

ChunkStrategy = Literal["paragraph"]


def compute_content_hash(normalized_text: str) -> str:
    """SHA-256 of the normalized chunk text (text-only identity)."""
    return hashlib.sha256(normalized_text.encode()).hexdigest()


def compute_chunk_id(text: str, embedding_model_id: str, chunker_config_id: str) -> str:
    """Full point identity: text + embedding model + chunker configuration.

    Same text under a different embedding model or chunker config is a
    different point (it would be embedded/indexed differently), so all three
    inputs are mixed into the hash.
    """
    h = hashlib.sha256()
    h.update(text.encode())
    h.update(b"\x00")
    h.update(embedding_model_id.encode())
    h.update(b"\x00")
    h.update(chunker_config_id.encode())
    return h.hexdigest()


class ChunkerConfig(BaseModel):
    """Chunking configuration. ``config_id`` is mixed into every chunk_id."""

    strategy: ChunkStrategy = "paragraph"
    token_cap: int = Field(default=400, gt=0)
    overlap_tokens: int = Field(default=0, ge=0)

    @computed_field  # type: ignore[prop-decorator]
    @property
    def config_id(self) -> str:
        """Stable id derived from the configuration parameters."""
        return hashlib.sha256(
            f"{self.strategy}|{self.token_cap}|{self.overlap_tokens}".encode()
        ).hexdigest()[:16]


class Chunk(BaseModel):
    """A chunk produced by the chunker, before embedding."""

    chunk_id: str
    doc_id: str
    ord: int
    text: str
    context_prefix: str | None = None
    token_count: int
    embedding_model_id: str
    chunker_config_id: str
    content_hash: str


class StoredChunk(BaseModel):
    """A chunk as persisted in the vector store: vector + payload."""

    chunk_id: str
    doc_id: str
    ord: int
    text: str
    vector: list[float]
    payload: dict[str, object] = Field(default_factory=dict)


class IngestResult(BaseModel):
    """Outcome of ingesting one source document."""

    doc_id: str | None = None
    added: list[str] = Field(default_factory=list)
    skipped: list[str] = Field(default_factory=list)
    rejected_reason: str | None = None

    @property
    def chunk_ids(self) -> list[str]:
        return [*self.added, *self.skipped]
