"""Shared test helpers: a fake embedder and a small in-memory chapter index (no API calls)."""

from __future__ import annotations

import zlib
from pathlib import Path

import numpy as np

from app.catalog import ChapterInfo
from app.chunker import chunk_sections, segment_sections
from app.indexer import ChapterIndex, VectorIndex, build_bm25
from app.pdf_parser import parse_pdf
from app.text_utils import tokenize_for_bm25
from tests.sample_pdf import build_sample_pdf

DIM = 256

CHAPTER = ChapterInfo(
    chapter_key="test_life_processes",
    class_level=10,
    subject="Science",
    chapter_no=6,
    chapter_title="Life Processes",
    pdf_file="unused.pdf",
)


def fake_embed(text: str) -> np.ndarray:
    """Bag-of-words hashed into DIM buckets, L2-normalised. Shared words -> similar vectors."""
    vec = np.zeros(DIM, dtype=np.float32)
    for token in tokenize_for_bm25(text):
        vec[zlib.crc32(token.encode()) % DIM] += 1.0
    norm = np.linalg.norm(vec)
    return vec / norm if norm else vec


def build_sample_index(folder: Path) -> ChapterIndex:
    parsed = parse_pdf(build_sample_pdf(folder / "sample.pdf"))
    sections = segment_sections(parsed.lines, 6, parsed.body_font_size)
    chunks = chunk_sections(sections, CHAPTER, 6, 450, 600, 60)
    bm25, _ = build_bm25(chunks)
    vectors = VectorIndex(np.stack([fake_embed(c.embedding_text()) for c in chunks]))
    manifest = {
        "chapter_key": CHAPTER.chapter_key,
        "chapter_title": CHAPTER.chapter_title,
        "class_level": 10,
        "subject": "Science",
        "sections": [{"section_id": s.section_id, "section_title": s.section_title} for s in sections],
    }
    return ChapterIndex(CHAPTER.chapter_key, chunks, bm25, vectors, manifest)
