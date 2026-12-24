"""Build, save and load the per-chapter search indexes.

On disk, each chapter gets its own folder: data/indexes/<chapter_key>/
    chunks.jsonl       one Chunk per line (text + all citation metadata)
    bm25_corpus.json   tokenized chunks; BM25 is rebuilt from this on load (milliseconds)
    vectors.npy        L2-normalised Gemini embeddings (source of truth for the vector index)
    vectors.faiss      FAISS IndexFlatIP built from vectors.npy
    manifest.json      what was built, with which models/settings, and a section summary

Design notes:
  * One index per chapter means "filter by selected chapter" is a hard guarantee: a question
    asked in Life Processes can never retrieve text from another chapter.
  * BM25 is stored as JSON rather than pickle: pickle files can execute code when loaded and
    break across library versions.
  * vectors.npy is kept so we can switch FAISS index types later (e.g. HNSW for many chapters)
    without paying to re-embed.
"""

from __future__ import annotations

import json
import logging
import shutil
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np
from rank_bm25 import BM25Okapi

from app.config import settings
from app.schemas import Chunk
from app.text_utils import tokenize_for_bm25

log = logging.getLogger(__name__)

try:
    import faiss  # type: ignore[import-untyped]
except ImportError as _exc:  # e.g. Windows "filename too long" DLL errors in deep folders
    faiss = None
    log.warning("FAISS unavailable (%s); falling back to exact NumPy search, which gives identical results.", _exc)

CHUNKS_FILE = "chunks.jsonl"
BM25_FILE = "bm25_corpus.json"
VECTORS_FILE = "vectors.npy"
FAISS_FILE = "vectors.faiss"
MANIFEST_FILE = "manifest.json"


class VectorIndex:
    """Cosine-similarity search over unit vectors. Uses FAISS when installed, NumPy otherwise.

    IndexFlatIP is exact (brute force). With tens of chunks per chapter that is both fastest
    and most accurate; approximate indexes (IVF/HNSW) only pay off at ~100k+ vectors.
    """

    def __init__(self, vectors: np.ndarray):
        self.vectors = np.ascontiguousarray(vectors, dtype=np.float32)
        self._faiss = None
        if faiss is not None and len(self.vectors):
            self._faiss = faiss.IndexFlatIP(self.vectors.shape[1])
            self._faiss.add(self.vectors)

    @property
    def backend(self) -> str:
        return "faiss" if self._faiss is not None else "numpy"

    @property
    def dim(self) -> int:
        return int(self.vectors.shape[1])

    def search(self, query: np.ndarray, k: int) -> list[tuple[int, float]]:
        """Return [(row_index, cosine_similarity), ...] best first."""
        k = min(k, len(self.vectors))
        if k == 0:
            return []
        query = np.ascontiguousarray(query.reshape(1, -1), dtype=np.float32)
        if self._faiss is not None:
            scores, ids = self._faiss.search(query, k)
            return [(int(i), float(s)) for i, s in zip(ids[0], scores[0]) if i >= 0]
        sims = self.vectors @ query[0]
        top = np.argsort(-sims)[:k]
        return [(int(i), float(sims[i])) for i in top]

    def similarity(self, query: np.ndarray, rows: list[int]) -> dict[int, float]:
        """Cosine similarity of the query to specific rows (e.g. chunks found only by BM25)."""
        if not rows:
            return {}
        sims = self.vectors[rows] @ query.reshape(-1).astype(np.float32)
        return {row: float(sim) for row, sim in zip(rows, sims)}

    def save(self, folder: Path) -> None:
        np.save(folder / VECTORS_FILE, self.vectors)
        if self._faiss is not None:
            # serialize_index + write_bytes avoids FAISS's C++ file I/O, which can fail on
            # Windows paths containing non-ASCII characters.
            (folder / FAISS_FILE).write_bytes(faiss.serialize_index(self._faiss).tobytes())

    @classmethod
    def load(cls, folder: Path) -> VectorIndex | None:
        path = folder / VECTORS_FILE
        return cls(np.load(path)) if path.exists() else None


@dataclass
class ChapterIndex:
    chapter_key: str
    chunks: list[Chunk]
    bm25: BM25Okapi
    vectors: VectorIndex | None
    manifest: dict[str, Any]


def build_bm25(chunks: list[Chunk]) -> tuple[BM25Okapi, list[list[str]]]:
    corpus = [tokenize_for_bm25(chunk.bm25_text()) for chunk in chunks]
    return BM25Okapi(corpus), corpus


def save_chapter_index(
    folder: Path,
    chunks: list[Chunk],
    bm25_corpus: list[list[str]],
    vectors: VectorIndex | None,
    manifest: dict[str, Any],
) -> None:
    """Write everything to a temp folder first, then swap it in.

    If embedding or writing fails halfway, the previous working index is left untouched.
    """
    tmp = folder.with_name(folder.name + ".tmp")
    if tmp.exists():
        shutil.rmtree(tmp)
    tmp.mkdir(parents=True)

    with (tmp / CHUNKS_FILE).open("w", encoding="utf-8") as f:
        for chunk in chunks:
            f.write(chunk.model_dump_json() + "\n")
    (tmp / BM25_FILE).write_text(json.dumps(bm25_corpus), encoding="utf-8")
    if vectors is not None:
        vectors.save(tmp)
    (tmp / MANIFEST_FILE).write_text(json.dumps(manifest, indent=2), encoding="utf-8")

    if folder.exists():
        shutil.rmtree(folder)
    tmp.rename(folder)
    log.info("Saved index for %s to %s", manifest.get("chapter_key"), folder)


def load_chapter_index(chapter_key: str, index_dir: Path | None = None) -> ChapterIndex:
    folder = (index_dir or settings.index_dir) / chapter_key
    if not (folder / MANIFEST_FILE).exists():
        raise FileNotFoundError(
            f"No index for {chapter_key!r}. Run: python scripts/ingest.py --chapter {chapter_key}"
        )
    manifest = json.loads((folder / MANIFEST_FILE).read_text(encoding="utf-8"))
    with (folder / CHUNKS_FILE).open(encoding="utf-8") as f:
        chunks = [Chunk.model_validate_json(line) for line in f if line.strip()]
    corpus = json.loads((folder / BM25_FILE).read_text(encoding="utf-8"))
    vectors = VectorIndex.load(folder)

    if vectors is not None and manifest.get("embed_model") != settings.embed_model:
        log.warning(
            "Index %s was embedded with %s but GEMINI_EMBED_MODEL is %s; vector search would be "
            "meaningless, so it is disabled. Re-run ingest.", chapter_key, manifest.get("embed_model"),
            settings.embed_model,
        )
        vectors = None
    if len(corpus) != len(chunks) or (vectors is not None and len(vectors.vectors) != len(chunks)):
        raise ValueError(f"Index files for {chapter_key} are out of sync; re-run ingest.")

    return ChapterIndex(chapter_key, chunks, BM25Okapi(corpus), vectors, manifest)
