"""Sentiment evaluation with abstentions included in accuracy and per-class F1."""
import argparse
import csv
import json
from pathlib import Path

from .demo import labeled_examples
from .domain import SENTIMENTS
from .ollama_client import OllamaClient, DEFAULT_MODEL
from .pipeline import analyze


def metrics(expected: dict[str, str], predicted: dict[str, str]) -> dict:
    if not expected:
        raise ValueError("Evaluation requires reference labels.")
    classes = list(SENTIMENTS)
    matrix = {label: dict.fromkeys(classes + ["missing"], 0) for label in classes}
    for key, label in expected.items():
        guess = predicted.get(key, "missing")
        matrix[label][guess if guess in classes else "missing"] += 1
    scores = {}
    for label in classes[:3]:
        tp = matrix[label][label]
        fp = sum(matrix[other][label] for other in classes if other != label)
        fn = sum(matrix[label][other] for other in matrix[label] if other != label)
        scores[label] = {
            "support": sum(matrix[label].values()),
            "precision": tp / (tp + fp) if tp + fp else 0.0,
            "recall": tp / (tp + fn) if tp + fn else 0.0,
            "f1": 2 * tp / (2 * tp + fp + fn) if 2 * tp + fp + fn else 0.0,
        }
    return {
        "total": len(expected),
        "accuracy": sum(matrix[label][label] for label in classes) / len(expected),
        "coverage": sum(sum(matrix[label][guess] for guess in classes[:3])
                        for label in classes) / len(expected),
        "macro_f1": sum(score["f1"] for score in scores.values()) / len(scores),
        "per_class": scores, "confusion_matrix": matrix,
    }


def read_reference(path: Path) -> list[dict]:
    """Accept independently labeled examples without changing the demo assets."""
    with path.open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.DictReader(stream)
        if not {"comment", "sentiment"}.issubset(reader.fieldnames or []):
            raise ValueError("Reference CSV requires comment and sentiment columns.")
        rows = list(reader)
    if not rows:
        raise ValueError("Reference CSV has no examples.")
    for row in rows:
        row["sentiment"] = (row.get("sentiment") or "").strip().casefold()
        if not (row.get("comment") or "").strip() or row["sentiment"] not in SENTIMENTS:
            raise ValueError("Each example requires nonempty text and a valid sentiment label.")
    return rows


def main():
    parser = argparse.ArgumentParser(description="Evaluate real local model sentiment against reference labels")
    parser.add_argument("--model", default=DEFAULT_MODEL)
    parser.add_argument("--output", type=Path, default=Path("evaluation-results.json"))
    parser.add_argument("--labels", type=Path, help="CSV with comment and sentiment columns")
    args = parser.parse_args()
    try:
        examples = read_reference(args.labels) if args.labels else labeled_examples()
    except (ValueError, OSError) as exc:
        parser.error(str(exc))
    expected = {f"C{i:04d}": row["sentiment"] for i, row in enumerate(examples, 1)}
    result = analyze((row["comment"] for row in examples), OllamaClient(args.model),
                     progress=lambda message: print(message, flush=True), synthetic=args.labels is None)
    predicted = {row.id: row.sentiment for row in result.verified}
    predicted.update({key: "ambiguous" for key in result.review})
    verified = {row.id: row for row in result.verified}
    report = {"model": args.model, "dataset": ("Custom independently labeled CSV" if args.labels else
                                               "100 synthetic manually labeled examples"),
              "retry_rounds": result.retries, "review_ids": sorted(result.review),
              "elapsed_s": result.elapsed_seconds, "agent_seconds": result.agent_seconds,
              **metrics(expected, predicted),
              "predictions": [{"id": key, "expected": label, "predicted": predicted.get(key, "missing"),
                               "verified_topics": verified[key].topics if key in verified else [],
                               "requested_items": verified[key].requested_items if key in verified else [],
                               "review_reason": result.review.get(key)}
                              for key, label in expected.items()]}
    args.output.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
