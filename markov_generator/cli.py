"""CLI for Markov Text Generator."""
from __future__ import annotations
import argparse
import json
import sys
from pathlib import Path
from .core import DataValidationError, model_report, train_from_file


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Train a word-level Markov model and generate deterministic text.")
    parser.add_argument("--corpus", required=True)
    parser.add_argument("--order", type=int, default=2)
    parser.add_argument("--length", type=int, default=30)
    parser.add_argument("--seed", type=int, default=7)
    parser.add_argument("--start", help="Optional exact starting state, e.g. 'Data science'")
    parser.add_argument("--output")
    args = parser.parse_args(argv)
    try:
        rendered = json.dumps(model_report(train_from_file(args.corpus, args.order), args.length, args.seed, args.start), indent=2) + "\n"
        if args.output:
            Path(args.output).write_text(rendered, encoding="utf-8")
        print(rendered, end="")
        return 0
    except DataValidationError as error:
        print(f"error: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
