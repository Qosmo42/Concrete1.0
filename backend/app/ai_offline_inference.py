"""Local-only scoring for privacy-minimized, governed metadata features.

This module has no network access and is not wired to a live monitoring route.
Its numeric output is a research review score, not an attack probability.
"""
from __future__ import annotations

from dataclasses import dataclass
import math

from .ai_dataset_contract import PrivacyMinimizedFeatures
from .ai_ml_training import FEATURE_NAMES, LogisticModel


@dataclass(frozen=True)
class OfflineResearchScore:
    """A bounded score and a human-review suggestion for one metadata row."""

    research_score: float
    review_recommended: bool
    threshold: float
    # Signed contributions are in logit space, not probability points.
    feature_contributions: tuple[tuple[str, float], ...]
    bias_contribution: float
    operationally_validated: bool = False


def _sigmoid(value: float) -> float:
    if value >= 0:
        exp_value = math.exp(-min(value, 700.0))
        return 1.0 / (1.0 + exp_value)
    exp_value = math.exp(max(value, -700.0))
    return exp_value / (1.0 + exp_value)


def score_metadata_features(
    model: LogisticModel,
    features: PrivacyMinimizedFeatures,
    *,
    review_threshold: float = 0.5,
) -> OfflineResearchScore:
    """Score one already-collected metadata summary; never inspect traffic."""
    if not isinstance(model, LogisticModel):
        raise ValueError("a validated offline logistic model is required")
    if model.feature_names != FEATURE_NAMES:
        raise ValueError("model feature contract does not match this implementation")
    if not (
        len(model.means) == len(model.scales) == len(model.weights) == len(FEATURE_NAMES)
    ):
        raise ValueError("model parameter dimensions are invalid")
    numeric = (*model.means, *model.scales, *model.weights, model.bias)
    if any(
        isinstance(value, bool)
        or not isinstance(value, (int, float))
        or not math.isfinite(value)
        for value in numeric
    ):
        raise ValueError("model parameters must be finite")
    if any(value <= 0 for value in model.scales):
        raise ValueError("model scales must be positive")
    if not isinstance(features, PrivacyMinimizedFeatures):
        raise ValueError("privacy-minimized metadata features are required")
    if (
        isinstance(review_threshold, bool)
        or not isinstance(review_threshold, (int, float))
        or not math.isfinite(review_threshold)
        or not 0.0 <= review_threshold <= 1.0
    ):
        raise ValueError("review_threshold must be finite and between 0 and 1")

    raw = (
        float(features.deviation_score),
        float(features.corroborating_signal_count),
        float(features.repeated_observations),
        float(features.baseline_sample_count),
    )
    transformed = tuple(
        (value - model.means[index]) / model.scales[index]
        for index, value in enumerate(raw)
    )
    contributions = tuple(
        (FEATURE_NAMES[index], round(model.weights[index] * transformed[index], 8))
        for index in range(len(FEATURE_NAMES))
    )
    bias_contribution = round(model.bias, 8)
    logit = sum(value for _, value in contributions) + bias_contribution
    score = round(_sigmoid(logit), 8)
    return OfflineResearchScore(
        research_score=score,
        review_recommended=score >= review_threshold,
        threshold=float(review_threshold),
        feature_contributions=contributions,
        bias_contribution=bias_contribution,
    )


__all__ = ["OfflineResearchScore", "score_metadata_features"]
