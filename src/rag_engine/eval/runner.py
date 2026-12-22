"""Eval entrypoint: `python -m rag_engine.eval.runner`.

M0 stub — exits 0 so `make eval` passes on a clean skeleton. The real
implementation (golden-set retrieval metrics + committed results) lands in M6;
see docs/design/A6-eval.md and docs/design/A7-plan.md.
"""

from __future__ import annotations

import sys


def main() -> int:
    print(
        "make eval: harness stub (M0). Retrieval + judge metrics arrive in M6 "
        "(docs/design/A6-eval.md).",
        file=sys.stderr,
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
