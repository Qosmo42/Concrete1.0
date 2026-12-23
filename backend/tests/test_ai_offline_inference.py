import pytest

from app.ai_dataset_contract import PrivacyMinimizedFeatures
from app.ai_ml_training import train_logistic_baseline
from app.ai_offline_inference import score_metadata_features
from test_ai_ml_training import fixture


def test_offline_scoring_returns_bounded_research_score():
    model = train_logistic_baseline(fixture())
    features = PrivacyMinimizedFeatures(
        deviation_score=0.9,
        corroborating_signal_count=8,
        repeated_observations=30,
        baseline_sample_count=50,
    )
    result = score_metadata_features(model, features)
    assert 0.0 <= result.research_score <= 1.0
    assert result.threshold == 0.5
    assert result.operationally_validated is False
    assert result.review_recommended is True
    assert len(result.feature_contributions) == 4
    assert {name for name, _ in result.feature_contributions} == {
        "deviation_score",
        "corroborating_signal_count",
        "repeated_observations",
        "baseline_sample_count",
    }
    assert all(isinstance(value, float) for _, value in result.feature_contributions)
    assert isinstance(result.bias_contribution, float)
    raw_values = (
        features.deviation_score,
        features.corroborating_signal_count,
        features.repeated_observations,
        features.baseline_sample_count,
    )
    expected_logit = sum(
        model.weights[index] * (
            raw_values[index] - model.means[index]
        ) / model.scales[index]
        for index in range(4)
    ) + model.bias
    reconstructed_logit = (
        sum(value for _, value in result.feature_contributions)
        + result.bias_contribution
    )
    assert reconstructed_logit == pytest.approx(expected_logit, abs=1e-7)




def test_offline_scoring_uses_configured_review_threshold():
    model = train_logistic_baseline(fixture())
    features = PrivacyMinimizedFeatures(
        deviation_score=0.1,
        corroborating_signal_count=0,
        repeated_observations=1,
        baseline_sample_count=50,
    )
    result = score_metadata_features(model, features, review_threshold=1.0)
    assert result.review_recommended is False


def test_offline_scoring_rejects_unbounded_or_extra_features():
    model = train_logistic_baseline(fixture())
    with pytest.raises(ValueError):
        PrivacyMinimizedFeatures(
            deviation_score=1.1,
            corroborating_signal_count=1,
            repeated_observations=1,
            baseline_sample_count=10,
        )
    with pytest.raises(ValueError):
        PrivacyMinimizedFeatures.model_validate({
            "deviation_score": 0.1,
            "corroborating_signal_count": 1,
            "repeated_observations": 1,
            "baseline_sample_count": 10,
            "payload": "must-not-be-accepted",
        })
    valid = PrivacyMinimizedFeatures(
        deviation_score=0.1,
        corroborating_signal_count=1,
        repeated_observations=1,
        baseline_sample_count=10,
    )
    with pytest.raises(ValueError, match="threshold"):
        score_metadata_features(model, valid, review_threshold=2.0)
