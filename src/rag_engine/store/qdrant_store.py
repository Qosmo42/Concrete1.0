"""Qdrant vector store adapter (provisional store — ADR-001).

Implements the :class:`~rag_engine.store.VectorStore` protocol over Qdrant.
Supports both deployment modes so the same adapter serves local dev and a
Docker/server deployment:

- **local mode** — ``QdrantClient(path=...)``: an embedded, persistent Qdrant.
  No server, no Docker. Used for tests and single-node dev.
- **server mode** — ``QdrantClient(url=...)``: a Qdrant server (Docker, cloud).

Point ids: Qdrant requires integer or UUID point ids, while our ``chunk_id``
is a 64-hex SHA-256. We derive a deterministic UUID from the first 32 hex
digits and keep the full ``chunk_id`` in the payload, so idempotency and
``exists``/``get`` lookups stay exact.
"""

from __future__ import annotations

import uuid
from typing import cast

from qdrant_client import QdrantClient
from qdrant_client.models import Distance, PointStruct, VectorParams

from rag_engine.models import StoredChunk

_PAYLOAD_RESERVED = frozenset({"chunk_id", "doc_id", "ord", "text"})


def point_id(chunk_id: str) -> uuid.UUID:
    """Deterministic UUID derived from a chunk_id (first 32 hex digits)."""
    return uuid.UUID(hex=chunk_id[:32])


class QdrantStore:
    """Qdrant-backed :class:`~rag_engine.store.VectorStore`."""

    def __init__(
        self,
        *,
        dim: int,
        collection: str = "rag_chunks",
        url: str | None = None,
        path: str | None = None,
    ) -> None:
        if (url is None) == (path is None):
            raise ValueError("provide exactly one of url= (server) or path= (local)")
        self._client: QdrantClient = (
            QdrantClient(url=url) if url is not None else QdrantClient(path=path)
        )
        self._dim = dim
        self._collection = collection
        self._ensure_collection()

    def _ensure_collection(self) -> None:
        if not self._client.collection_exists(self._collection):
            self._client.create_collection(
                self._collection,
                vectors_config=VectorParams(size=self._dim, distance=Distance.COSINE),
            )

    def upsert(self, chunks: list[StoredChunk]) -> None:
        if not chunks:
            return
        points = [
            PointStruct(
                id=point_id(c.chunk_id),
                vector=c.vector,
                payload={
                    "chunk_id": c.chunk_id,
                    "doc_id": c.doc_id,
                    "ord": c.ord,
                    "text": c.text,
                    **c.payload,
                },
            )
            for c in chunks
        ]
        self._client.upsert(self._collection, points=points)

    def exists(self, chunk_ids: list[str]) -> set[str]:
        if not chunk_ids:
            return set()
        records = self._client.retrieve(
            self._collection,
            ids=[point_id(cid) for cid in chunk_ids],
            with_payload=["chunk_id"],
        )
        found: set[str] = set()
        for record in records:
            payload = record.payload or {}
            cid = payload.get("chunk_id")
            if isinstance(cid, str):
                found.add(cid)
        return found

    def count(self) -> int:
        return int(self._client.count(self._collection, exact=True).count)

    def get(self, chunk_id: str) -> StoredChunk | None:
        records = self._client.retrieve(
            self._collection,
            ids=[point_id(chunk_id)],
            with_payload=True,
            with_vectors=True,
        )
        if not records:
            return None
        record = records[0]
        payload = dict(record.payload or {})
        raw_vector = record.vector
        if not isinstance(raw_vector, list):
            return None
        # Single unnamed dense vector: qdrant types it loosely, so narrow.
        vector = cast("list[float]", raw_vector)
        return StoredChunk(
            chunk_id=str(payload.get("chunk_id", chunk_id)),
            doc_id=str(payload.get("doc_id", "")),
            ord=int(payload.get("ord", 0)),
            text=str(payload.get("text", "")),
            vector=[float(x) for x in vector],
            payload={k: v for k, v in payload.items() if k not in _PAYLOAD_RESERVED},
        )

    def search_dense(
        self, vector: list[float], top_k: int = 5
    ) -> list[tuple[str, float]]:
        """Cosine nearest-neighbour search; returns (chunk_id, score) pairs.

        Not part of the base protocol — the retrieval engine (M3) builds the
        full hybrid query on top of this. Exposed for adapter tests.
        """
        result = self._client.query_points(
            self._collection,
            query=vector,
            limit=top_k,
        )
        pairs: list[tuple[str, float]] = []
        for point in result.points:
            payload = point.payload or {}
            cid = payload.get("chunk_id")
            if isinstance(cid, str):
                pairs.append((cid, float(point.score)))
        return pairs
