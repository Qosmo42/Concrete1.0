"""Ask a doubt from the command line: grounded answer + citations + cost/latency.

    python scripts/ask.py "photosynthesis kaise hota hai?"
    python scripts/ask.py "What is Ohm's law?"
    python scripts/ask.py "What does bile do?" --debug
    python scripts/ask.py "What does bile do?" --no-cache     (always call the LLM)

Answers are cached and every request is logged (see scripts/usage_report.py).
"""

from __future__ import annotations

import argparse
import json
import logging
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.catalog import load_catalog  # noqa: E402
from app.pipeline import ask  # noqa: E402


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("question")
    parser.add_argument("--chapter", default=None, help="chapter_key (default: first in catalog)")
    parser.add_argument("--debug", action="store_true", help="show retrieval details and the source chunks")
    parser.add_argument("--no-cache", action="store_true", help="don't reuse or save cached answers")
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO if args.debug else logging.WARNING, format="%(levelname)s %(name)s: %(message)s")

    chapter_key = args.chapter or load_catalog().chapters[0].chapter_key
    result = ask(args.question, chapter_key, use_cache=not args.no_cache)

    print(f"\n{result.answer}\n")
    if result.citations:
        print("Sources:")
        for c in result.citations:
            print(f"  [{c.number}] {c.label}")
    tokens_in = sum(u.prompt_tokens for u in result.usage)
    tokens_out = sum(u.output_tokens for u in result.usage)
    print(f"\n-- {result.status}{' (' + result.refusal_reason + ')' if result.refusal_reason else ''} | "
          f"language {result.language} | {result.latency_ms} ms | tokens in {tokens_in} out {tokens_out} | "
          f"LLM calls {len(result.usage)} | cache {result.cache}")
    if result.cached_question and result.cache == "semantic":
        print(f"   (reused the answer to a similar question: {result.cached_question!r})")
    if args.debug and result.retrieval:
        print(json.dumps(result.retrieval.to_debug_dict(), indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
