"""In-memory vector store for tests and early milestones."""

from __future__ import annotations

from rag_engine.models import StoredChunk


class FakeStore:
    """Dict-backed :class:`~rag_engine.store.VectorStore` implementation."""

    def __init__(self) -> None:
        self._points: dict[str, StoredChunk] = {}

    def upsert(self, chunks: list[StoredChunk]) -> None:
        for chunk in chunks:
            self._points[chunk.chunk_id] = chunk

    def exists(self, chunk_ids: list[str]) -> set[str]:
        return {cid for cid in chunk_ids if cid in self._points}

    def count(self) -> int:
        return len(self._points)

    def get(self, chunk_id: str) -> StoredChunk | None:
        return self._points.get(chunk_id)
