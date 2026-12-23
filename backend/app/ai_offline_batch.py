"""Aggregate-only batch scoring for local, privacy-minimized metadata JSONL."""
from __future__ import annotations

from dataclasses import dataclass
import math
from statistics import fmean, median
from typing import Iterable

from .ai_dataset_contract import PrivacyMinimizedFeatures
from .ai_ml_training import LogisticModel
from .ai_offline_inference import score_metadata_features


@dataclass(frozen=True)
class OfflineBatchSummary:
    sample_count: int
    review_recommended_count: int
    review_fraction: float
    mean_research_score: float
    median_research_score: float
    maximum_research_score: float
    threshold: float
    operationally_validated: bool = False


def summarize_metadata_batch(
    model: LogisticModel,
    rows: Iterable[PrivacyMinimizedFeatures],
    *,
    review_threshold: float = 0.5,
    max_rows: int = 10_000,
) -> OfflineBatchSummary:
    """Score a bounded batch and return aggregates only, never per-row results."""
    if isinstance(max_rows, bool) or not isinstance(max_rows, int) or not 1 <= max_rows <= 10_000:
        raise ValueError("max_rows must be an integer between 1 and 10000")
    scores: list[float] = []
    review_count = 0
    for row in rows:
        if len(scores) >= max_rows:
            raise ValueError("batch exceeds the configured row limit")
        result = score_metadata_features(
            model, row, review_threshold=review_threshold
        )
        scores.append(result.research_score)
        review_count += int(result.review_recommended)
    if not scores:
        raise ValueError("at least one metadata row is required")
    return OfflineBatchSummary(
        sample_count=len(scores),
        review_recommended_count=review_count,
        review_fraction=round(review_count / len(scores), 8),
        mean_research_score=round(fmean(scores), 8),
        median_research_score=round(median(scores), 8),
        maximum_research_score=round(max(scores), 8),
        threshold=float(review_threshold),
    )


__all__ = ["OfflineBatchSummary", "summarize_metadata_batch"]
