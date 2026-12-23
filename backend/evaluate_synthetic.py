"""Generate a reproducible aggregate report from local synthetic fixtures.

Run from the backend directory:
  python evaluate_synthetic.py --output synthetic-evaluation.json
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path
import sys

from app.ai_synthetic_evaluation_report import build_synthetic_evaluation_report


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Evaluate the defensive baseline on generated toy fixtures only."
    )
    parser.add_argument("--benign-count", type=int, default=100)
    parser.add_argument("--anomalous-count", type=int, default=100)
    parser.add_argument("--seed", type=int, default=20261221)
    parser.add_argument("--threshold", type=float, default=0.35)
    parser.add_argument("--output", type=Path, default=Path("synthetic-evaluation.json"))
    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    try:
        report = build_synthetic_evaluation_report(
            benign_count=args.benign_count,
            anomalous_count=args.anomalous_count,
            seed=args.seed,
            review_threshold=args.threshold,
        )
        args.output.write_text(
            json.dumps(report, sort_keys=True, indent=2, allow_nan=False) + "\n",
            encoding="utf-8",
        )
    except (OSError, ValueError) as exc:
        print(f"Synthetic evaluation stopped safely: {exc}", file=sys.stderr)
        return 2
    print(f"Synthetic evaluation report: {args.output}")
    print(f"Dataset SHA-256: {report['dataset']['sha256']}")
    print(f"Samples: {report['dataset']['sample_count']}")
    print("Scope: synthetic fixtures only; operationally validated: false")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
