"""Local knowledge base: Markdown files chunked by heading, indexed with BM25."""

from __future__ import annotations

import re
from pathlib import Path

from rank_bm25 import BM25Okapi

from .models import Chunk, Evidence
from .text import content_tokens

_SOURCE_TYPES = {
    "product": ("product", 2),
    "security": ("security", 2),
    "past_responses": ("past_response", 1),
}


def load_chunks(kb_dir: str | Path) -> list[Chunk]:
    kb_dir = Path(kb_dir)
    if not kb_dir.is_dir():
        raise FileNotFoundError(f"Knowledge base folder not found: {kb_dir}")
    chunks: list[Chunk] = []
    for path in sorted(kb_dir.rglob("*.md")):
        if path.name.lower() == "readme.md":
            continue
        rel = path.relative_to(kb_dir)
        source_type, authority = _SOURCE_TYPES.get(rel.parts[0], ("other", 1))
        chunks.extend(_chunk_file(path, rel.as_posix(), source_type, authority))
    if not chunks:
        raise ValueError(f"No Markdown chunks found under {kb_dir}")
    return chunks


def _chunk_file(path: Path, rel: str, source_type: str, authority: int) -> list[Chunk]:
    text = path.read_text(encoding="utf-8")
    doc_id = path.stem
    doc_title = doc_id
    parts: list[tuple[str, list[str]]] = []
    for line in text.splitlines():
        if line.startswith("# "):
            doc_title = line[2:].strip()
        elif re.match(r"^#{2,3}\s", line):
            parts.append((line.lstrip("#").strip(), []))
        elif parts:
            parts[-1][1].append(line)
        elif line.strip():
            parts.append(("Overview", [line]))
    chunks = []
    for i, (heading, lines) in enumerate(parts, start=1):
        body = " ".join(" ".join(lines).split())
        if not body:
            continue
        chunks.append(
            Chunk(
                id=f"{doc_id}#{i}",
                doc_id=doc_id,
                doc_title=doc_title,
                heading=heading,
                text=body,
                source_path=rel,
                source_type=source_type,  # type: ignore[arg-type]
                authority=authority,
            )
        )
    return chunks


class KnowledgeIndex:
    """BM25 over chunk heading + body. Pure Python, no network, deterministic."""

    def __init__(self, chunks: list[Chunk]):
        self.chunks = chunks
        self.by_id = {c.id: c for c in chunks}
        corpus = [content_tokens(f"{c.doc_title} {c.heading} {c.text}") for c in chunks]
        self._bm25 = BM25Okapi(corpus)

    @classmethod
    def from_dir(cls, kb_dir: str | Path) -> KnowledgeIndex:
        return cls(load_chunks(kb_dir))

    def get(self, chunk_id: str) -> Chunk | None:
        return self.by_id.get(chunk_id)

    def search(
        self, query: str, k: int = 4, exclude: set[str] | frozenset[str] = frozenset()
    ) -> list[Evidence]:
        q = content_tokens(query)
        if not q:
            return []
        scores = self._bm25.get_scores(q)
        ranked = sorted(range(len(self.chunks)), key=lambda i: (-scores[i], self.chunks[i].id))
        out: list[Evidence] = []
        for i in ranked:
            if scores[i] <= 0 or len(out) >= k:
                break
            c = self.chunks[i]
            if c.id in exclude:
                continue
            out.append(
                Evidence(
                    chunk_id=c.id,
                    score=round(float(scores[i]), 4),
                    text=c.text,
                    doc_title=c.doc_title,
                    source_type=c.source_type,
                    authority=c.authority,
                )
            )
        return out
