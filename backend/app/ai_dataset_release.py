"""Fail-closed evidence gate for future learned-model releases.

This module does not train, load, or deploy models. It only checks whether
required governance and evaluation evidence has been supplied.
"""
from __future__ import annotations

from dataclasses import dataclass
import math
import re

from .ai_dataset_quality import DatasetQualityReport
from .ai_dataset_split import DatasetSplit
from .ai_evaluation import BinaryEvaluation


@dataclass(frozen=True)
class ModelReleaseAssessment:
    eligible: bool
    blockers: tuple[str, ...]


def assess_model_release(
    *,
    dataset_id: str,
    dataset_is_synthetic: bool,
    authorization_verified: bool,
    quality_report: DatasetQualityReport,
    split: DatasetSplit,
    holdout_evaluation: BinaryEvaluation,
    independent_approval_ref: str | None,
    artifact_sha256: str,
) -> ModelReleaseAssessment:
    """Return blockers; eligibility is evidence completeness, not deployment approval."""
    blockers: list[str] = []

    if not dataset_id.strip() or dataset_is_synthetic:
        blockers.append("an identified real-world dataset is required")
    if not authorization_verified:
        blockers.append("dataset authorization has not been verified")
    if not quality_report.ready_for_human_review:
        blockers.append("dataset quality audit contains unresolved warnings")
    if not split.train or not split.validation or not split.holdout:
        blockers.append("train, validation, and holdout partitions must all be non-empty")
    if holdout_evaluation.sample_count != len(split.holdout):
        blockers.append("holdout evaluation count does not match the holdout partition")

    confusion_total = (
        holdout_evaluation.true_positive
        + holdout_evaluation.false_positive
        + holdout_evaluation.true_negative
        + holdout_evaluation.false_negative
    )
    if confusion_total != holdout_evaluation.sample_count:
        blockers.append("holdout confusion-matrix counts do not reconcile")

    expected_support = (
        holdout_evaluation.true_positive + holdout_evaluation.false_negative,
        holdout_evaluation.true_negative + holdout_evaluation.false_positive,
        holdout_evaluation.true_positive + holdout_evaluation.false_positive,
        holdout_evaluation.true_negative + holdout_evaluation.false_negative,
    )
    reported_support = (
        holdout_evaluation.actual_positive_count,
        holdout_evaluation.actual_negative_count,
        holdout_evaluation.predicted_positive_count,
        holdout_evaluation.predicted_negative_count,
    )
    if expected_support != reported_support:
        blockers.append("holdout class support counts do not reconcile")
    if not all((
        holdout_evaluation.precision_defined,
        holdout_evaluation.recall_defined,
        holdout_evaluation.specificity_defined,
        holdout_evaluation.f1_defined,
    )):
        blockers.append("holdout contains undefined evaluation metrics")

    metric_values = (
        holdout_evaluation.accuracy,
        holdout_evaluation.precision,
        holdout_evaluation.recall,
        holdout_evaluation.specificity,
        holdout_evaluation.f1_score,
    )
    if any(not math.isfinite(value) or not 0.0 <= value <= 1.0 for value in metric_values):
        blockers.append("holdout metrics must be finite values between 0 and 1")
    if holdout_evaluation.true_positive + holdout_evaluation.false_negative == 0:
        blockers.append("holdout has no confirmed incident examples")
    if holdout_evaluation.true_negative + holdout_evaluation.false_positive == 0:
        blockers.append("holdout has no confirmed benign examples")
    if not independent_approval_ref or not independent_approval_ref.strip():
        blockers.append("independent reviewer approval reference is required")
    if not re.fullmatch(r"[a-fA-F0-9]{64}", artifact_sha256):
        blockers.append("a valid SHA-256 model artifact digest is required")

    return ModelReleaseAssessment(eligible=not blockers, blockers=tuple(blockers))


__all__ = ["ModelReleaseAssessment", "assess_model_release"]
