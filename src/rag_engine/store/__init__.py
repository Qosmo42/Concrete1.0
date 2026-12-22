"""Vector store boundary (A4 Part B): one interface, many backends.

The concrete Qdrant/pgvector adapters land in M2 behind this protocol; tests
and early milestones use :class:`FakeStore`.
"""

from __future__ import annotations

from typing import Protocol, runtime_checkable

from rag_engine.models import StoredChunk


@runtime_checkable
class VectorStore(Protocol):
    """Persistence + retrieval primitive shared by all backends."""

    def upsert(self, chunks: list[StoredChunk]) -> None:
        """Insert or update points. Idempotent by ``chunk_id``."""
        ...

    def exists(self, chunk_ids: list[str]) -> set[str]:
        """Return the subset of ``chunk_ids`` already present."""
        ...

    def count(self) -> int:
        """Number of stored points."""
        ...

    def get(self, chunk_id: str) -> StoredChunk | None:
        """Fetch one point by id, or None."""
        ...


from rag_engine.store.fakes import FakeStore  # noqa: E402  (re-export)

__all__ = ["VectorStore", "FakeStore"]
