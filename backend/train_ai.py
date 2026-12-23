"""Command-line entry point for offline governed-metadata model research.

Run from the backend directory:
  python train_ai.py --input ./authorized-metadata.jsonl --format jsonl \
      --dataset-id lab-study-01 --output ./research-report.json

Only the allow-listed metadata schema is accepted. No network input is used.
"""
from __future__ import annotations

import argparse
from pathlib import Path
import sys

from app.ai_dataset_loader import load_governed_csv, load_governed_jsonl
from app.ai_offline_training import run_offline_training
from app.ai_model_artifact import save_model_artifact


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Train and evaluate the offline defensive metadata baseline."
    )
    parser.add_argument("--input", required=True, type=Path, help="Local governed CSV or JSONL file")
    parser.add_argument("--format", required=True, choices=("csv", "jsonl"))
    parser.add_argument("--dataset-id", required=True, help="Non-secret research dataset identifier")
    parser.add_argument("--output", type=Path, default=Path("ai-research-report.json"))
    parser.add_argument("--model-output", type=Path, default=Path("ai-research-model.json"))
    parser.add_argument("--seed", type=int, default=20261221)
    parser.add_argument("--threshold", type=float, default=0.5)
    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    try:
        source_text = args.input.read_text(encoding="utf-8")
        loader = load_governed_csv if args.format == "csv" else load_governed_jsonl
        dataset = loader(source_text)
        result = run_offline_training(
            dataset,
            dataset_id=args.dataset_id,
            random_seed=args.seed,
            review_threshold=args.threshold,
        )
        args.output.write_text(result.exported_report.json_text + "\n", encoding="utf-8")
        model_digest = save_model_artifact(result.model, args.model_output)
    except (OSError, UnicodeError, ValueError) as exc:
        print(f"Training stopped safely: {exc}", file=sys.stderr)
        return 2

    print(f"Research report: {args.output}")
    print(f"Research model artifact: {args.model_output}")
    print(f"Model artifact SHA-256: {model_digest}")
    print(f"Dataset version: {dataset.dataset_version}")
    print(f"Source SHA-256: {dataset.source_sha256}")
    print(f"Run fingerprint: {result.manifest.run_fingerprint}")
    print(
        "Partition counts: "
        f"train={result.manifest.train_sample_count}, "
        f"validation={result.manifest.validation_sample_count}, "
        f"holdout={result.manifest.holdout_sample_count}"
    )
    print(f"Report SHA-256: {result.exported_report.report_sha256}")
    print("Scope: authorized metadata research only; operationally validated: false")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
