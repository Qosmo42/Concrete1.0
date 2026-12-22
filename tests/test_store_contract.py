"""Shared vector-store contract test (A7 M2): every store implementation must
satisfy the same behaviour. Runs against FakeStore always and against Qdrant
(local mode) when available. pgvector is the documented fallback in ADR-001;
its contract run is skipped here because this environment has no Postgres and
Docker is not permissioned (logged in DESIGN.md)."""

from __future__ import annotations

import hashlib
from collections.abc import Iterator
from pathlib import Path

import pytest

from rag_engine.models import StoredChunk
from rag_engine.store import VectorStore
from rag_engine.store.fakes import FakeStore

DIM = 8


def _chunk(i: int, vector: list[float] | None = None) -> StoredChunk:
    chunk_id = hashlib.sha256(f"chunk-{i}".encode()).hexdigest()
    return StoredChunk(
        chunk_id=chunk_id,
        doc_id="doc-1",
        ord=i,
        text=f"text {i}",
        vector=vector if vector is not None else [0.1 * (i + 1)] * DIM,
        payload={"token_count": 10, "embedding_model_id": "test"},
    )


@pytest.fixture(params=["fake", "qdrant"])
def store(
    request: pytest.FixtureRequest, tmp_path: Path
) -> Iterator[VectorStore]:
    kind = request.param
    if kind == "fake":
        yield FakeStore()
    else:
        qdrant_store = pytest.importorskip("qdrant_client")
        del qdrant_store
        from rag_engine.store.qdrant_store import QdrantStore

        yield QdrantStore(
            dim=DIM, collection=f"contract-{kind}", path=str(tmp_path / "qdrant")
        )


def test_satisfies_protocol(store: VectorStore) -> None:
    assert isinstance(store, VectorStore)


def test_upsert_then_exists_count_get(store: VectorStore) -> None:
    chunks = [_chunk(0), _chunk(1), _chunk(2)]
    store.upsert(chunks)
    assert store.count() == 3
    ids = [c.chunk_id for c in chunks]
    assert store.exists(ids) == set(ids)
    got = store.get(ids[1])
    assert got is not None
    assert got.chunk_id == ids[1]
    assert got.text == "text 1"
    assert got.ord == 1


def test_upsert_is_idempotent(store: VectorStore) -> None:
    chunks = [_chunk(0), _chunk(1)]
    store.upsert(chunks)
    store.upsert(chunks)  # same ids again
    assert store.count() == 2


def test_exists_partial_overlap(store: VectorStore) -> None:
    chunks = [_chunk(0), _chunk(1), _chunk(2)]
    store.upsert(chunks[:2])
    present = store.exists([chunks[0].chunk_id, chunks[2].chunk_id])
    assert present == {chunks[0].chunk_id}


def test_get_missing_returns_none(store: VectorStore) -> None:
    assert store.get(hashlib.sha256(b"absent").hexdigest()) is None


def test_empty_upsert_is_noop(store: VectorStore) -> None:
    store.upsert([])
    assert store.count() == 0


def test_qdrant_dense_search_orders_by_similarity(tmp_path: Path) -> None:
    from rag_engine.store.qdrant_store import QdrantStore

    store = QdrantStore(
        dim=DIM, collection="dense-search", path=str(tmp_path / "qdrant")
    )
    # Orthogonal unit vectors along each axis; query axis 0.
    a = _chunk(0, vector=[1.0, 0, 0, 0, 0, 0, 0, 0])
    b = _chunk(1, vector=[0, 1.0, 0, 0, 0, 0, 0, 0])
    store.upsert([a, b])
    results = store.search_dense([1.0, 0, 0, 0, 0, 0, 0, 0], top_k=2)
    assert results, "expected search results"
    assert results[0][0] == a.chunk_id, "nearest neighbour must be the axis-0 vector"
