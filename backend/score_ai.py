"""Score one local JSON metadata summary with a saved research artifact.

Run from backend/: python score_ai.py --model ./ai-research-model.json --input ./metadata-features.json
This command reads only four allow-listed numeric metadata fields.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path
import sys

from app.ai_dataset_contract import PrivacyMinimizedFeatures
from app.ai_model_artifact import load_model_artifact_file
from app.ai_offline_inference import score_metadata_features


def _reject_duplicate_keys(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("duplicate JSON keys are not allowed")
        result[key] = value
    return result


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Score one local privacy-minimized metadata JSON object."
    )
    parser.add_argument("--model", required=True, type=Path, help="Saved research model JSON")
    parser.add_argument("--input", required=True, type=Path, help="Four-field metadata JSON")
    parser.add_argument("--threshold", type=float, default=0.5)
    return parser


def _result_payload(result) -> dict:
    return {
        "research_score": result.research_score,
        "review_recommended": result.review_recommended,
        "review_threshold": result.threshold,
        "operationally_validated": False,
        "interpretation": (
            "research review score only; not an attack probability or "
            "production detection result"
        ),
        "explanation": {
            "space": "standardized_logit",
            "feature_contributions": [
                {"feature": name, "contribution": value}
                for name, value in result.feature_contributions
            ],
            "bias_contribution": result.bias_contribution,
            "note": (
                "Signed arithmetic contributions before the sigmoid; "
                "not probability points, causal explanations, or proof "
                "that an indicator caused an incident."
            ),
        },
    }


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    try:
        model = load_model_artifact_file(args.model)
        raw = json.loads(
            args.input.read_text(encoding="utf-8"),
            object_pairs_hook=_reject_duplicate_keys,
            parse_constant=lambda value: (_ for _ in ()).throw(
                ValueError("non-finite JSON values are not allowed")
            ),
        )
        features = PrivacyMinimizedFeatures.model_validate(raw)
        result = score_metadata_features(
            model, features, review_threshold=args.threshold
        )
    except (OSError, UnicodeError, json.JSONDecodeError, ValueError) as exc:
        print(f"Scoring stopped safely: {exc}", file=sys.stderr)
        return 2

    print(json.dumps(_result_payload(result), sort_keys=True, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
