"""Ingest NCERT chapter PDFs: parse -> section-aware chunks -> BM25 + vector indexes on disk.

Usage (from the project root):
    python scripts/ingest.py --list                                  # chapters in the catalog
    python scripts/ingest.py --chapter cbse10_science_life_processes --dry-run --show 3
    python scripts/ingest.py --chapter cbse10_science_life_processes                # full build
    python scripts/ingest.py --chapter cbse10_science_life_processes --skip-embeddings
    python scripts/ingest.py --all

--dry-run          parse + chunk and print a report; writes nothing, no API calls
--skip-embeddings  build only the BM25 index (useful without an API key)
--pdf PATH         use this PDF instead of the one named in data/catalog.json
"""

from __future__ import annotations

import argparse
import hashlib
import logging
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))  # allow `python scripts/ingest.py`

from app.catalog import ChapterInfo, get_chapter, load_catalog  # noqa: E402
from app.chunker import chunk_sections, detect_chapter_prefix, segment_sections  # noqa: E402
from app.config import settings  # noqa: E402
from app.indexer import VectorIndex, build_bm25, save_chapter_index  # noqa: E402
from app.llm import LLMError, embed_texts  # noqa: E402
from app.pdf_parser import parse_pdf  # noqa: E402
from app.schemas import Chunk  # noqa: E402

log = logging.getLogger("ingest")


def _sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def _print_report(chunks: list[Chunk], page_source: str, show: int) -> None:
    print(f"\n{'Section':<10} {'Title':<45} {'Pages':<9} {'Chunks':>6} {'Tokens':>7}")
    print("-" * 82)
    by_section: dict[str, list[Chunk]] = {}
    for chunk in chunks:
        by_section.setdefault(chunk.section_id, []).append(chunk)
    for sid, group in by_section.items():
        pages = f"{min(c.page_start for c in group)}-{max(c.page_end for c in group)}"
        tokens = sum(c.token_count for c in group)
        print(f"{sid:<10} {group[0].section_title[:44]:<45} {pages:<9} {len(group):>6} {tokens:>7}")
    sizes = [c.token_count for c in chunks]
    print("-" * 82)
    print(
        f"{len(chunks)} chunks | tokens min/avg/max = {min(sizes)}/{sum(sizes) // len(sizes)}/{max(sizes)} "
        f"| page numbers from: {page_source}"
    )
    for chunk in chunks[:show]:
        print(f"\n--- {chunk.chunk_id}  [{chunk.citation}]  ~{chunk.token_count} tokens")
        print(chunk.text[:700] + (" ..." if len(chunk.text) > 700 else ""))


def ingest_chapter(
    chapter: ChapterInfo,
    pdf_override: Path | None = None,
    dry_run: bool = False,
    skip_embeddings: bool = False,
    include_exercises: bool = False,
    show: int = 0,
) -> list[Chunk]:
    started = time.perf_counter()
    pdf_path = pdf_override or chapter.pdf_path
    log.info("Ingesting %s from %s", chapter.chapter_key, pdf_path)

    parsed = parse_pdf(pdf_path)
    chapter_no = detect_chapter_prefix(parsed.lines, hint=chapter.chapter_no)
    sections = segment_sections(
        parsed.lines, chapter_no, parsed.body_font_size, keep_question_boxes=include_exercises
    )
    numbered = [s for s in sections if s.section_id[0].isdigit() and not s.section_id.endswith(".0")]
    if not numbered:
        log.warning(
            "No numbered section headings (like %d.1) were found. Citations will only say "
            "'Introduction'. Check the PDF with --dry-run --show 5.", chapter_no,
        )

    chunks = chunk_sections(
        sections,
        chapter,
        chapter_no=chapter_no,
        target_tokens=settings.chunk_target_tokens,
        max_tokens=settings.chunk_max_tokens,
        overlap_tokens=settings.chunk_overlap_tokens,
        include_exercises=include_exercises,
    )
    if not chunks:
        raise ValueError(f"No chunks produced from {pdf_path.name}; is it the right PDF?")

    _print_report(chunks, parsed.page_number_source, show)
    if dry_run:
        print("\n(dry run: nothing written)")
        return chunks

    _, corpus = build_bm25(chunks)  # building it once here catches tokenizer problems early

    vectors: VectorIndex | None = None
    if not skip_embeddings:
        try:
            vectors = VectorIndex(embed_texts([c.embedding_text() for c in chunks], task_type="RETRIEVAL_DOCUMENT"))
        except LLMError as exc:
            log.error("Embedding failed: %s", exc)
            log.error("Nothing was written. Fix the problem, or re-run with --skip-embeddings for BM25 only.")
            raise SystemExit(1) from exc

    manifest = {
        "chapter_key": chapter.chapter_key,
        "chapter_title": chapter.chapter_title,
        "chapter_no": chapter_no,
        "class_level": chapter.class_level,
        "subject": chapter.subject,
        "pdf_file": pdf_path.name,
        "pdf_sha256": _sha256(pdf_path),
        "built_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "num_chunks": len(chunks),
        "page_number_source": parsed.page_number_source,
        "chunking": {
            "target_tokens": settings.chunk_target_tokens,
            "max_tokens": settings.chunk_max_tokens,
            "overlap_tokens": settings.chunk_overlap_tokens,
            "include_exercises": include_exercises,
        },
        "has_vectors": vectors is not None,
        "vector_backend": vectors.backend if vectors else None,
        "embed_model": settings.embed_model if vectors else None,
        "embed_dim": vectors.dim if vectors else None,
        "sections": [
            {"section_id": s.section_id, "section_title": s.section_title, "parent_section_id": s.parent_section_id}
            for s in sections
            if include_exercises or s.section_id != "exercises"
        ],
    }
    save_chapter_index(chapter.index_path, chunks, corpus, vectors, manifest)
    log.info(
        "Done: %d chunks, vectors=%s, %.1fs", len(chunks), manifest["vector_backend"] or "none",
        time.perf_counter() - started,
    )
    return chunks


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    target = parser.add_mutually_exclusive_group(required=True)
    target.add_argument("--chapter", help="chapter_key from data/catalog.json")
    target.add_argument("--all", action="store_true", help="ingest every chapter in the catalog")
    target.add_argument("--list", action="store_true", help="list chapters in the catalog")
    parser.add_argument("--pdf", type=Path, help="override the PDF path (single chapter only)")
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--skip-embeddings", action="store_true")
    parser.add_argument("--include-exercises", action="store_true", help="also index Exercises and in-text QUESTIONS boxes")
    parser.add_argument("--show", type=int, default=0, help="print the first N chunks")
    args = parser.parse_args()

    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")

    if args.list:
        for c in load_catalog().chapters:
            status = "indexed" if (c.index_path / "manifest.json").exists() else "not indexed"
            pdf = "pdf ok" if c.pdf_path.exists() else f"missing data/pdfs/{c.pdf_file}"
            print(f"{c.chapter_key:<40} Class {c.class_level} {c.subject} {c.display_name:<30} [{pdf}, {status}]")
        return

    if args.pdf and args.all:
        parser.error("--pdf can only be used with --chapter")

    chapters = load_catalog().chapters if args.all else [get_chapter(args.chapter)]
    for chapter in chapters:
        try:
            ingest_chapter(
                chapter,
                pdf_override=args.pdf,
                dry_run=args.dry_run,
                skip_embeddings=args.skip_embeddings,
                include_exercises=args.include_exercises,
                show=args.show,
            )
        except (FileNotFoundError, ValueError) as exc:
            log.error("%s: %s", chapter.chapter_key, exc)
            if not args.all:
                raise SystemExit(1) from exc


if __name__ == "__main__":
    main()
