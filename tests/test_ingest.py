"""M1 ingestion tests: idempotency, stable chunk ids, resumability, oversized
file rejection. Proves F1, F2, F11 and the A3 oversized-file surface."""

from __future__ import annotations

from pathlib import Path

from rag_engine.ingest import IngestCoordinator
from rag_engine.llm.fakes import FakeEmbedder
from rag_engine.models import ChunkerConfig, compute_chunk_id
from rag_engine.store.fakes import FakeStore

CORPUS = (
    "Deployment runbook for TS-999.\n\n"
    "Error code TS-999 indicates a failed health probe during rollout.\n\n"
    "To recover, roll back to the previous revision and re-run the probe.\n"
)


def _write(tmp_path: Path, name: str, content: str) -> Path:
    p = tmp_path / name
    p.write_text(content, encoding="utf-8")
    return p


def test_ingest_is_idempotent(tmp_path: Path) -> None:
    path = _write(tmp_path, "runbook.txt", CORPUS)
    store = FakeStore()
    coord = IngestCoordinator(FakeEmbedder(), store, ChunkerConfig(token_cap=50))

    first = coord.ingest_file(path)
    count_after_first = store.count()
    assert first.added, "first ingest should add chunks"
    assert not first.skipped

    second = coord.ingest_file(path)
    assert store.count() == count_after_first, "re-ingest must not duplicate"
    assert not second.added, "second ingest adds nothing new"
    assert second.skipped == first.added, "everything is skipped the second time"


def test_chunk_id_is_stable_and_model_sensitive(tmp_path: Path) -> None:
    path = _write(tmp_path, "runbook.txt", CORPUS)
    config = ChunkerConfig(token_cap=50)

    store_a = FakeStore()
    coord_a = IngestCoordinator(FakeEmbedder(model_id="model-a"), store_a, config)
    res_a = coord_a.ingest_file(path)

    store_b = FakeStore()
    coord_b = IngestCoordinator(FakeEmbedder(model_id="model-b"), store_b, config)
    res_b = coord_b.ingest_file(path)

    # Same text + same config, different model -> different chunk ids.
    assert set(res_a.added).isdisjoint(res_b.added)
    # And the ids match the documented identity function.
    stored = store_a.get(res_a.added[0])
    assert stored is not None
    expected = compute_chunk_id(stored.text, "model-a", config.config_id)
    assert res_a.added[0] == expected


def test_ingest_resume_after_partial(tmp_path: Path) -> None:
    """Simulate a crash mid-ingest, then re-run: final state == full ingest."""
    path = _write(tmp_path, "runbook.txt", CORPUS)
    config = ChunkerConfig(token_cap=50)
    store = FakeStore()
    coord = IngestCoordinator(FakeEmbedder(), store, config)

    # Determine the full chunk set first (dry run against a throwaway store).
    full = IngestCoordinator(FakeEmbedder(), FakeStore(), config).ingest_file(path)
    all_ids = full.added
    assert all_ids

    # Ingest into the real store, then remove the second half to emulate a
    # crash after ``half`` points were persisted.
    coord.ingest_file(path)
    half = len(all_ids) // 2
    for cid in all_ids[half:]:
        store._points.pop(cid, None)
    assert store.count() == half

    # Re-run: must add exactly the missing half, skip the rest.
    resumed = coord.ingest_file(path)
    assert store.count() == len(all_ids)
    assert set(resumed.added) == set(all_ids[half:])
    assert set(resumed.skipped) == set(all_ids[:half])


def test_oversized_file_is_rejected_not_crash(tmp_path: Path) -> None:
    big = "x " * 100_000  # ~200k bytes
    path = _write(tmp_path, "big.txt", big)
    store = FakeStore()
    coord = IngestCoordinator(
        FakeEmbedder(), store, ChunkerConfig(token_cap=50), max_file_bytes=1000
    )
    result = coord.ingest_file(path)
    assert result.rejected_reason is not None
    assert "cap" in result.rejected_reason
    assert store.count() == 0


def test_empty_file_is_rejected(tmp_path: Path) -> None:
    path = _write(tmp_path, "empty.txt", "   \n\n  ")
    coord = IngestCoordinator(FakeEmbedder(), FakeStore(), ChunkerConfig())
    result = coord.ingest_file(path)
    assert result.rejected_reason is not None


def test_fakes_satisfy_protocols() -> None:
    from rag_engine.llm import Embedder
    from rag_engine.store import VectorStore

    assert isinstance(FakeEmbedder(), Embedder)
    assert isinstance(FakeStore(), VectorStore)


def test_ingest_without_chunker_config_uses_default(tmp_path: Path) -> None:
    path = _write(tmp_path, "runbook.txt", CORPUS)
    coord = IngestCoordinator(FakeEmbedder(), FakeStore())
    result = coord.ingest_file(path)
    assert result.added
