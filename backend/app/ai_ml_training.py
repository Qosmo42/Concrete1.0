"""Small, dependency-free logistic-regression baseline for governed metadata.

Training uses only confirmed labels in the train partition. Validation and
holdout records are evaluation-only and never influence fitted parameters.
The feature set is the allow-listed privacy-minimized contract.
"""
from __future__ import annotations

from dataclasses import dataclass
import math
from typing import Sequence

from .ai_dataset_contract import GovernedDatasetRecord
from .ai_dataset_split import DatasetSplit


FEATURE_NAMES = (
    "deviation_score",
    "corroborating_signal_count",
    "repeated_observations",
    "baseline_sample_count",
)


@dataclass(frozen=True)
class LogisticModel:
    feature_names: tuple[str, ...]
    means: tuple[float, ...]
    scales: tuple[float, ...]
    weights: tuple[float, ...]
    bias: float
    training_sample_count: int
    excluded_uncertain_count: int
    iterations: int


@dataclass(frozen=True)
class ClassificationMetrics:
    sample_count: int
    excluded_uncertain_count: int
    true_positive: int
    false_positive: int
    true_negative: int
    false_negative: int
    accuracy: float
    precision: float
    recall: float
    specificity: float
    f1_score: float


def _vector(record: GovernedDatasetRecord) -> tuple[float, ...]:
    features = record.features
    return (
        float(features.deviation_score),
        float(features.corroborating_signal_count),
        float(features.repeated_observations),
        float(features.baseline_sample_count),
    )


def _sigmoid(value: float) -> float:
    if value >= 0:
        exp_value = math.exp(-min(value, 700.0))
        return 1.0 / (1.0 + exp_value)
    exp_value = math.exp(max(value, -700.0))
    return exp_value / (1.0 + exp_value)


def _confirmed(rows: Sequence[GovernedDatasetRecord]):
    selected = [row for row in rows if row.label != "uncertain"]
    excluded = len(rows) - len(selected)
    if not selected:
        raise ValueError("at least one confirmed label is required")
    return selected, excluded


def _transform(
    record: GovernedDatasetRecord,
    means: tuple[float, ...],
    scales: tuple[float, ...],
) -> tuple[float, ...]:
    return tuple(
        (value - means[index]) / scales[index]
        for index, value in enumerate(_vector(record))
    )


def train_logistic_baseline(
    split: DatasetSplit,
    *,
    learning_rate: float = 0.05,
    iterations: int = 1200,
    l2_penalty: float = 0.01,
) -> LogisticModel:
    """Fit a deterministic logistic model on train records only."""
    _validate_partition_isolation(split)
    if (
        isinstance(learning_rate, bool)
        or not isinstance(learning_rate, (int, float))
        or not math.isfinite(learning_rate)
        or not 0.0 < learning_rate <= 1.0
    ):
        raise ValueError("learning_rate must be a finite number greater than 0 and at most 1")
    if isinstance(iterations, bool) or not isinstance(iterations, int) or not 10 <= iterations <= 20_000:
        raise ValueError("iterations must be an integer between 10 and 20000")
    if (
        isinstance(l2_penalty, bool)
        or not isinstance(l2_penalty, (int, float))
        or not math.isfinite(l2_penalty)
        or not 0.0 <= l2_penalty <= 10.0
    ):
        raise ValueError("l2_penalty must be a finite number between 0 and 10")

    rows, excluded = _confirmed(split.train)
    labels = [1.0 if row.label == "confirmed_incident" else 0.0 for row in rows]
    if len(set(labels)) != 2:
        raise ValueError("training partition must contain both confirmed classes")

    raw = [_vector(row) for row in rows]
    means = tuple(sum(row[i] for row in raw) / len(raw) for i in range(len(FEATURE_NAMES)))
    variances = tuple(
        sum((row[i] - means[i]) ** 2 for row in raw) / len(raw)
        for i in range(len(FEATURE_NAMES))
    )
    scales = tuple(math.sqrt(value) if value > 1e-12 else 1.0 for value in variances)
    transformed = [
        tuple((value - means[i]) / scales[i] for i, value in enumerate(row))
        for row in raw
    ]

    weights = [0.0] * len(FEATURE_NAMES)
    bias = 0.0
    count = len(rows)
    for _ in range(iterations):
        grad_weights = [0.0] * len(weights)
        grad_bias = 0.0
        for vector, label in zip(transformed, labels):
            probability = _sigmoid(sum(w * x for w, x in zip(weights, vector)) + bias)
            error = probability - label
            grad_bias += error
            for index, value in enumerate(vector):
                grad_weights[index] += error * value
        bias -= learning_rate * grad_bias / count
        for index in range(len(weights)):
            gradient = grad_weights[index] / count + l2_penalty * weights[index]
            weights[index] -= learning_rate * gradient

    return LogisticModel(
        feature_names=FEATURE_NAMES,
        means=means,
        scales=scales,
        weights=tuple(weights),
        bias=bias,
        training_sample_count=count,
        excluded_uncertain_count=excluded,
        iterations=iterations,
    )


def _validate_model_parameters(model: LogisticModel) -> None:
    """Reject malformed in-memory models before scoring any record."""
    if model.feature_names != FEATURE_NAMES:
        raise ValueError("model feature contract does not match this implementation")
    expected = len(FEATURE_NAMES)
    if any(
        len(values) != expected
        for values in (model.means, model.scales, model.weights)
    ):
        raise ValueError("model parameter dimensions do not match the feature contract")
    numeric_values = (*model.means, *model.scales, *model.weights, model.bias)
    if any(
        isinstance(value, bool)
        or not isinstance(value, (int, float))
        or not math.isfinite(value)
        for value in numeric_values
    ):
        raise ValueError("model parameters must be finite numeric values")
    if any(scale <= 0 for scale in model.scales):
        raise ValueError("model scales must be greater than zero")


def predict_incident_score(model: LogisticModel, record: GovernedDatasetRecord) -> float:
    """Return a score for analyst review, not a probability of an attack."""
    _validate_model_parameters(model)
    vector = _transform(record, model.means, model.scales)
    score = _sigmoid(sum(w * x for w, x in zip(model.weights, vector)) + model.bias)
    return round(score, 8)


def _validate_review_threshold(review_threshold: float) -> None:
    """Require a real finite numeric threshold; bool is not a threshold."""
    if (
        isinstance(review_threshold, bool)
        or not isinstance(review_threshold, (int, float))
        or not math.isfinite(review_threshold)
        or not 0.0 <= review_threshold <= 1.0
    ):
        raise ValueError("review_threshold must be a finite number between 0 and 1")


def evaluate_logistic_baseline(
    model: LogisticModel,
    records: Sequence[GovernedDatasetRecord],
    *,
    review_threshold: float = 0.5,
) -> ClassificationMetrics:
    """Evaluate a frozen model on one supplied partition; never refit it."""
    _validate_review_threshold(review_threshold)
    rows, excluded = _confirmed(records)
    tp = fp = tn = fn = 0
    for row in rows:
        predicted = predict_incident_score(model, row) >= review_threshold
        actual = row.label == "confirmed_incident"
        if predicted and actual:
            tp += 1
        elif predicted and not actual:
            fp += 1
        elif not predicted and not actual:
            tn += 1
        else:
            fn += 1
    total = len(rows)
    precision = tp / (tp + fp) if tp + fp else 0.0
    recall = tp / (tp + fn) if tp + fn else 0.0
    specificity = tn / (tn + fp) if tn + fp else 0.0
    accuracy = (tp + tn) / total
    f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0.0
    return ClassificationMetrics(
        sample_count=total,
        excluded_uncertain_count=excluded,
        true_positive=tp,
        false_positive=fp,
        true_negative=tn,
        false_negative=fn,
        accuracy=round(accuracy, 4),
        precision=round(precision, 4),
        recall=round(recall, 4),
        specificity=round(specificity, 4),
        f1_score=round(f1, 4),
    )



def _validate_partition_isolation(split: DatasetSplit) -> None:
    """Reject reused samples or environment/time groups across partitions."""
    seen_samples: set[str] = set()
    environment_owner: dict[str, str] = {}
    window_owner: dict[str, str] = {}
    for partition_name, records in split.as_dict().items():
        for record in records:
            if record.sample_id in seen_samples:
                raise ValueError("sample IDs must not cross dataset partitions")
            seen_samples.add(record.sample_id)
            previous_environment = environment_owner.setdefault(
                record.environment_ref, partition_name
            )
            if previous_environment != partition_name:
                raise ValueError("environment groups must not cross dataset partitions")
            previous_window = window_owner.setdefault(
                record.time_window_ref, partition_name
            )
            if previous_window != partition_name:
                raise ValueError("time-window groups must not cross dataset partitions")


def evaluate_validation_and_holdout(
    model: LogisticModel,
    split: DatasetSplit,
    *,
    review_threshold: float = 0.5,
) -> tuple[ClassificationMetrics, ClassificationMetrics]:
    """Score validation and holdout separately with one frozen threshold."""
    _validate_partition_isolation(split)
    validation = evaluate_logistic_baseline(
        model, split.validation, review_threshold=review_threshold
    )
    holdout = evaluate_logistic_baseline(
        model, split.holdout, review_threshold=review_threshold
    )
    return validation, holdout


__all__ = [
    "FEATURE_NAMES",
    "LogisticModel",
    "ClassificationMetrics",
    "train_logistic_baseline",
    "predict_incident_score",
    "evaluate_logistic_baseline",
    "evaluate_validation_and_holdout",
    "evaluate_weighted_rule_baseline",
    "BaselineComparison",
    "compare_baselines_on_holdout",
]


def evaluate_weighted_rule_baseline(
    records: Sequence[GovernedDatasetRecord],
    *,
    review_threshold: float = 0.5,
) -> ClassificationMetrics:
    """Evaluate the transparent weighted rule on the same metadata partition."""
    _validate_review_threshold(review_threshold)
    rows, excluded = _confirmed(records)
    tp = fp = tn = fn = 0
    for row in rows:
        features = row.features
        score = (
            0.50 * float(features.deviation_score)
            + 0.25 * min(float(features.corroborating_signal_count) / 4.0, 1.0)
            + 0.15 * min(float(features.repeated_observations) / 5.0, 1.0)
            + 0.10 * min(float(features.baseline_sample_count) / 100.0, 1.0)
        )
        predicted = score >= review_threshold
        actual = row.label == "confirmed_incident"
        if predicted and actual:
            tp += 1
        elif predicted and not actual:
            fp += 1
        elif not predicted and not actual:
            tn += 1
        else:
            fn += 1
    total = len(rows)
    precision = tp / (tp + fp) if tp + fp else 0.0
    recall = tp / (tp + fn) if tp + fn else 0.0
    specificity = tn / (tn + fp) if tn + fp else 0.0
    accuracy = (tp + tn) / total
    f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0.0
    return ClassificationMetrics(
        sample_count=total,
        excluded_uncertain_count=excluded,
        true_positive=tp,
        false_positive=fp,
        true_negative=tn,
        false_negative=fn,
        accuracy=round(accuracy, 4),
        precision=round(precision, 4),
        recall=round(recall, 4),
        specificity=round(specificity, 4),
        f1_score=round(f1, 4),
    )


@dataclass(frozen=True)
class BaselineComparison:
    """Paired holdout metrics; descriptive research output, not model approval."""

    review_threshold: float
    logistic: ClassificationMetrics
    weighted_rule: ClassificationMetrics
    holdout_is_independent: bool


def compare_baselines_on_holdout(
    model: LogisticModel,
    split: DatasetSplit,
    *,
    review_threshold: float = 0.5,
) -> BaselineComparison:
    """Compare frozen logistic and weighted-rule scores on the same holdout."""
    _validate_partition_isolation(split)
    logistic = evaluate_logistic_baseline(
        model, split.holdout, review_threshold=review_threshold
    )
    weighted = evaluate_weighted_rule_baseline(
        split.holdout, review_threshold=review_threshold
    )
    return BaselineComparison(
        review_threshold=review_threshold,
        logistic=logistic,
        weighted_rule=weighted,
        holdout_is_independent=True,
    )
