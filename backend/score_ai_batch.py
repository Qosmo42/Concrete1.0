"""Aggregate-only local scorer for a bounded JSON Lines metadata file."""
from __future__ import annotations

import argparse
import json
from pathlib import Path
import sys

from app.ai_dataset_contract import PrivacyMinimizedFeatures
from app.ai_model_artifact import load_model_artifact_file
from app.ai_offline_batch import summarize_metadata_batch

MAX_INPUT_BYTES = 5 * 1024 * 1024
MAX_ROWS = 10_000


def _reject_duplicate_keys(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("duplicate JSON keys are not allowed")
        result[key] = value
    return result


def _load_rows(path: Path):
    if path.stat().st_size > MAX_INPUT_BYTES:
        raise ValueError("input file exceeds the 5 MiB limit")
    with path.open("r", encoding="utf-8") as stream:
        for line_number, line in enumerate(stream, start=1):
            if line_number > MAX_ROWS:
                raise ValueError(f"input exceeds the {MAX_ROWS}-line limit")
            if not line.strip():
                continue
            try:
                raw = json.loads(
                    line,
                    object_pairs_hook=_reject_duplicate_keys,
                    parse_constant=lambda value: (_ for _ in ()).throw(
                        ValueError("non-finite JSON values are not allowed")
                    ),
                )
                yield PrivacyMinimizedFeatures.model_validate(raw)
            except (json.JSONDecodeError, ValueError) as exc:
                raise ValueError(f"invalid metadata JSON on line {line_number}: {exc}") from exc


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Summarize local privacy-minimized JSONL metadata; no row-level output."
    )
    parser.add_argument("--model", required=True, type=Path)
    parser.add_argument("--input", required=True, type=Path, help="JSON Lines file")
    parser.add_argument("--threshold", type=float, default=0.5)
    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    try:
        model = load_model_artifact_file(args.model)
        summary = summarize_metadata_batch(
            model, _load_rows(args.input), review_threshold=args.threshold,
            max_rows=MAX_ROWS,
        )
    except (OSError, UnicodeError, ValueError) as exc:
        print(f"Batch scoring stopped safely: {exc}", file=sys.stderr)
        return 2
    print(json.dumps({
        "sample_count": summary.sample_count,
        "review_recommended_count": summary.review_recommended_count,
        "review_fraction": summary.review_fraction,
        "mean_research_score": summary.mean_research_score,
        "median_research_score": summary.median_research_score,
        "maximum_research_score": summary.maximum_research_score,
        "review_threshold": summary.threshold,
        "operationally_validated": False,
        "interpretation": "aggregate research metrics only; not attack probabilities",
    }, sort_keys=True, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
