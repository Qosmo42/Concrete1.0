"""Unified, offline research report for paired defensive model evaluation.

This report combines a frozen logistic baseline's validation/holdout metrics
with a paired holdout comparison against the transparent weighted rule.
It contains aggregate metrics and fingerprints only, never raw records.
"""
from __future__ import annotations

from dataclasses import asdict, dataclass
from hashlib import sha256
import json
import math

from .ai_dataset_split import DatasetSplit
from .ai_ml_training import (
    _validate_review_threshold,
    BaselineComparison,
    ClassificationMetrics,
    LogisticModel,
    FEATURE_NAMES,
    compare_baselines_on_holdout,
    evaluate_validation_and_holdout,
)
from .ai_training_manifest import TrainingRunManifest


@dataclass(frozen=True)
class AIResearchEvaluationReport:
    """Deterministic aggregate report; not evidence of field performance."""

    dataset_id: str
    dataset_version: str
    algorithm_id: str
    run_fingerprint: str
    split_fingerprint: str
    configuration_fingerprint: str
    train_sample_count: int
    validation_sample_count: int
    holdout_sample_count: int
    review_threshold: float
    validation_logistic: ClassificationMetrics
    holdout_logistic: ClassificationMetrics
    holdout_comparison: BaselineComparison
    evaluation_scope: str = "authorized_metadata_research_only"
    operationally_validated: bool = False

    def to_dict(self) -> dict:
        """Return stable JSON-compatible data with explicit research limits."""
        return {
            "algorithm_id": self.algorithm_id,
            "configuration_fingerprint": self.configuration_fingerprint,
            "dataset_id": self.dataset_id,
            "dataset_version": self.dataset_version,
            "evaluation_scope": self.evaluation_scope,
            "holdout_comparison": {
                "holdout_is_independent": self.holdout_comparison.holdout_is_independent,
                "logistic": asdict(self.holdout_comparison.logistic),
                "review_threshold": self.holdout_comparison.review_threshold,
                "weighted_rule": asdict(self.holdout_comparison.weighted_rule),
            },
            "holdout_logistic": asdict(self.holdout_logistic),
            "holdout_sample_count": self.holdout_sample_count,
            "operationally_validated": self.operationally_validated,
            "review_threshold": self.review_threshold,
            "run_fingerprint": self.run_fingerprint,
            "split_fingerprint": self.split_fingerprint,
            "train_sample_count": self.train_sample_count,
            "validation_logistic": asdict(self.validation_logistic),
            "validation_sample_count": self.validation_sample_count,
            "limitations": [
                "research_metrics_only",
                "not_real_world_detection_accuracy",
                "not_an_attack_probability",
                "requires_independent_dataset_and_security_review",
            ],
        }


def build_ai_research_evaluation_report(
    *,
    model: LogisticModel,
    split: DatasetSplit,
    manifest: TrainingRunManifest,
    review_threshold: float = 0.5,
) -> AIResearchEvaluationReport:
    """Build a paired, privacy-minimized report from one frozen training run."""
    if not isinstance(manifest, TrainingRunManifest):
        raise ValueError("a validated training-run manifest is required")
    if not isinstance(model, LogisticModel):
        raise ValueError("a validated logistic model is required")
    if (
        model.feature_names != FEATURE_NAMES
        or len(model.means) != len(FEATURE_NAMES)
        or len(model.scales) != len(FEATURE_NAMES)
        or len(model.weights) != len(FEATURE_NAMES)
        or not all(math.isfinite(value) for value in (*model.means, *model.scales, *model.weights, model.bias))
        or any(value <= 0.0 for value in model.scales)
        or isinstance(model.training_sample_count, bool)
        or not isinstance(model.training_sample_count, int)
        or model.training_sample_count < 1
        or isinstance(model.excluded_uncertain_count, bool)
        or not isinstance(model.excluded_uncertain_count, int)
        or model.excluded_uncertain_count < 0
    ):
        raise ValueError("model parameters or training metadata are invalid")
    _validate_review_threshold(review_threshold)

    actual_counts = (
        len(split.train),
        len(split.validation),
        len(split.holdout),
    )
    declared_counts = (
        manifest.train_sample_count,
        manifest.validation_sample_count,
        manifest.holdout_sample_count,
    )
    if actual_counts != declared_counts:
        raise ValueError("manifest partition counts do not match the supplied split")

    partitions = split.as_dict()
    if any(
        record.dataset_version != manifest.dataset_version
        for records in partitions.values()
        for record in records
    ):
        raise ValueError("split records do not match the manifest dataset version")

    partition_ids = {
        name: sorted(record.sample_id for record in records)
        for name, records in partitions.items()
    }
    canonical_split = json.dumps(
        partition_ids, sort_keys=True, separators=(",", ":"), ensure_ascii=True,
        allow_nan=False,
    )
    actual_split_fingerprint = sha256(canonical_split.encode("utf-8")).hexdigest()
    if actual_split_fingerprint != manifest.split_fingerprint:
        raise ValueError("manifest split fingerprint does not match the supplied split")

    confirmed_training_count = sum(
        record.label != "uncertain" for record in split.train
    )
    excluded_training_count = len(split.train) - confirmed_training_count
    if (
        model.training_sample_count != confirmed_training_count
        or model.excluded_uncertain_count != excluded_training_count
    ):
        raise ValueError("model training counts do not match the supplied train partition")

    validation_metrics, holdout_metrics = evaluate_validation_and_holdout(
        model, split, review_threshold=review_threshold
    )
    paired = compare_baselines_on_holdout(
        model, split, review_threshold=review_threshold
    )
    return AIResearchEvaluationReport(
        dataset_id=manifest.dataset_id,
        dataset_version=manifest.dataset_version,
        algorithm_id=manifest.algorithm_id,
        run_fingerprint=manifest.run_fingerprint,
        split_fingerprint=manifest.split_fingerprint,
        configuration_fingerprint=manifest.configuration_fingerprint,
        train_sample_count=actual_counts[0],
        validation_sample_count=actual_counts[1],
        holdout_sample_count=actual_counts[2],
        review_threshold=review_threshold,
        validation_logistic=validation_metrics,
        holdout_logistic=holdout_metrics,
        holdout_comparison=paired,
    )


__all__ = ["AIResearchEvaluationReport", "build_ai_research_evaluation_report"]
