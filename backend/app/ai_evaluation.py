"""Small dependency-free metrics for evaluating the synthetic AI baseline."""
from __future__ import annotations

from dataclasses import dataclass
import math
from typing import Iterable

from .ai_engine import analyze_synthetic_window
from .ai_synthetic_dataset import LabeledSyntheticSample


@dataclass(frozen=True)
class BinaryEvaluation:
    sample_count: int
    true_positive: int
    false_positive: int
    true_negative: int
    false_negative: int
    actual_positive_count: int
    actual_negative_count: int
    predicted_positive_count: int
    predicted_negative_count: int
    accuracy: float
    precision: float
    precision_defined: bool
    recall: float
    recall_defined: bool
    specificity: float
    specificity_defined: bool
    f1_score: float
    f1_defined: bool


def _validate_review_threshold(review_threshold: float) -> None:
    """Reject booleans and non-finite/non-numeric review thresholds."""
    if (
        isinstance(review_threshold, bool)
        or not isinstance(review_threshold, (int, float))
        or not math.isfinite(review_threshold)
        or not 0.0 <= review_threshold <= 1.0
    ):
        raise ValueError("review_threshold must be a finite number between 0 and 1")


def evaluate_synthetic_dataset(
    samples: Iterable[LabeledSyntheticSample], *, review_threshold: float = 0.35
) -> BinaryEvaluation:
    """Evaluate review-threshold decisions; metrics describe only supplied data."""
    _validate_review_threshold(review_threshold)

    rows = list(samples)
    if not rows:
        raise ValueError("at least one labelled sample is required")

    tp = fp = tn = fn = 0
    for row in rows:
        result = analyze_synthetic_window(row.telemetry)
        predicted = result.anomaly_score >= review_threshold
        if predicted and row.expected_anomaly:
            tp += 1
        elif predicted and not row.expected_anomaly:
            fp += 1
        elif not predicted and not row.expected_anomaly:
            tn += 1
        else:
            fn += 1

    total = len(rows)
    precision = tp / (tp + fp) if tp + fp else 0.0
    recall = tp / (tp + fn) if tp + fn else 0.0
    specificity = tn / (tn + fp) if tn + fp else 0.0
    accuracy = (tp + tn) / total
    f1 = (
        2 * precision * recall / (precision + recall)
        if precision + recall
        else 0.0
    )
    return BinaryEvaluation(
        sample_count=total,
        true_positive=tp,
        false_positive=fp,
        true_negative=tn,
        false_negative=fn,
        actual_positive_count=tp + fn,
        actual_negative_count=tn + fp,
        predicted_positive_count=tp + fp,
        predicted_negative_count=tn + fn,
        accuracy=round(accuracy, 4),
        precision=round(precision, 4),
        precision_defined=(tp + fp) > 0,
        recall=round(recall, 4),
        recall_defined=(tp + fn) > 0,
        specificity=round(specificity, 4),
        specificity_defined=(tn + fp) > 0,
        f1_score=round(f1, 4),
        f1_defined=(precision + recall) > 0,
    )


def evaluate_synthetic_dataset_by_scenario(
    samples: Iterable[LabeledSyntheticSample], *, review_threshold: float = 0.35
) -> dict[str, BinaryEvaluation]:
    """Return separate metrics per scenario to expose uneven synthetic behavior."""
    rows = list(samples)
    if not rows:
        raise ValueError("at least one labelled sample is required")
    grouped: dict[str, list[LabeledSyntheticSample]] = {}
    for row in rows:
        grouped.setdefault(row.telemetry.scenario, []).append(row)
    return {
        scenario: evaluate_synthetic_dataset(group, review_threshold=review_threshold)
        for scenario, group in sorted(grouped.items())
    }


def evaluate_threshold_sweep(
    samples: Iterable[LabeledSyntheticSample],
    *,
    thresholds: tuple[float, ...] = (0.20, 0.35, 0.45, 0.55, 0.65, 0.75),
) -> dict[float, BinaryEvaluation]:
    """Compare review-threshold trade-offs on the same synthetic fixture set."""
    rows = list(samples)
    if not rows:
        raise ValueError("at least one labelled sample is required")
    if not thresholds:
        raise ValueError("at least one threshold is required")
    if any(
        isinstance(threshold, bool)
        or not isinstance(threshold, (int, float))
        or not math.isfinite(threshold)
        or not 0.0 <= threshold <= 1.0
        for threshold in thresholds
    ):
        raise ValueError("all thresholds must be finite numbers between 0.0 and 1.0")
    if len(set(thresholds)) != len(thresholds):
        raise ValueError("thresholds must be unique")
    return {
        threshold: evaluate_synthetic_dataset(rows, review_threshold=threshold)
        for threshold in sorted(thresholds)
    }
