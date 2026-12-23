import pytest

from app.ai_dataset_contract import PrivacyMinimizedFeatures
from app.ai_ml_training import train_logistic_baseline
from app.ai_offline_batch import summarize_metadata_batch
from test_ai_ml_training import fixture


def _features(deviation):
    return PrivacyMinimizedFeatures(
        deviation_score=deviation,
        corroborating_signal_count=2,
        repeated_observations=3,
        baseline_sample_count=20,
    )


def test_batch_summary_contains_aggregates_only():
    model = train_logistic_baseline(fixture())
    result = summarize_metadata_batch(model, [_features(0.1), _features(0.9)])
    assert result.sample_count == 2
    assert 0 <= result.review_fraction <= 1
    assert 0 <= result.mean_research_score <= 1
    assert 0 <= result.median_research_score <= 1
    assert 0 <= result.maximum_research_score <= 1
    assert result.operationally_validated is False
    assert not hasattr(result, "individual_scores")


def test_batch_summary_rejects_empty_or_oversized_batches():
    model = train_logistic_baseline(fixture())
    with pytest.raises(ValueError, match="at least one"):
        summarize_metadata_batch(model, [])
    with pytest.raises(ValueError, match="row limit"):
        summarize_metadata_batch(
            model, [_features(0.1), _features(0.2)], max_rows=1
        )


def test_batch_summary_rejects_invalid_rows():
    model = train_logistic_baseline(fixture())
    with pytest.raises(ValueError):
        summarize_metadata_batch(model, [{"deviation_score": 0.2}])
