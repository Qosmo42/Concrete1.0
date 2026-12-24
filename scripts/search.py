"""Try retrieval from the command line and see exactly why each chunk was chosen.

    python scripts/search.py "photosynthesis kaise hota hai?"
    python scripts/search.py "What is Ohm's law?" --top-k 3
    python scripts/search.py "nephron kya hai" --chapter cbse10_science_life_processes --text
"""

from __future__ import annotations

import argparse
import logging
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.catalog import load_catalog  # noqa: E402
from app.config import settings  # noqa: E402
from app.retriever import get_retriever  # noqa: E402


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("question")
    parser.add_argument("--chapter", default=None, help="chapter_key (default: first in catalog)")
    parser.add_argument("--top-k", type=int, default=settings.top_k)
    parser.add_argument("--text", action="store_true", help="print the chunk texts too")
    parser.add_argument("-v", "--verbose", action="store_true")
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO if args.verbose else logging.WARNING, format="%(levelname)s %(name)s: %(message)s")

    chapter_key = args.chapter or load_catalog().chapters[0].chapter_key
    result = get_retriever(chapter_key).retrieve(args.question, top_k=args.top_k)

    q = result.query
    print(f"question     : {q.original}")
    print(f"language     : {q.language}" + ("  (rewritten by Gemini)" if q.rewritten else ""))
    print(f"search query : {q.search_query}" + (f"   [{q.note}]" if q.note else ""))
    print(f"mode         : {result.mode}")
    verdict = "ANSWER from chapter" if result.is_relevant else "REFUSE - not covered in this chapter"
    print(f"confidence   : {result.confidence:.3f} (threshold {result.threshold:.2f}) -> {verdict}")
    print(f"timings      : {result.timings_ms}\n")

    print(f"{'#':<3} {'section':<9} {'title':<38} {'page':<9} {'rrf':>7} {'bm25#':>6} {'vec#':>5} {'cos':>6} {'kw':>5}")
    for i, rc in enumerate(result.chunks, start=1):
        c = rc.chunk
        cos = f"{rc.cosine:.3f}" if rc.cosine is not None else "-"
        print(
            f"{i:<3} {c.section_id:<9} {c.section_title[:37]:<38} {c.page_label:<9} {rc.rrf_score:7.4f} "
            f"{rc.bm25_rank or '-':>6} {rc.vector_rank or '-':>5} {cos:>6} {rc.term_coverage:5.0%}"
        )
        if args.text:
            print(f"    {c.text[:400]}...\n")


if __name__ == "__main__":
    main()
