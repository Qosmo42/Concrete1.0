from types import SimpleNamespace

from score_ai import _result_payload


def test_cli_output_includes_bounded_explanation_and_limitations():
    result = SimpleNamespace(
        research_score=0.73,
        review_recommended=True,
        threshold=0.5,
        feature_contributions=(
            ("deviation_score", 0.4),
            ("corroborating_signal_count", 0.2),
            ("repeated_observations", -0.1),
            ("baseline_sample_count", 0.05),
        ),
        bias_contribution=0.12,
    )

    payload = _result_payload(result)

    assert payload["research_score"] == 0.73
    assert payload["operationally_validated"] is False
    explanation = payload["explanation"]
    assert explanation["space"] == "standardized_logit"
    assert explanation["feature_contributions"] == [
        {"feature": "deviation_score", "contribution": 0.4},
        {"feature": "corroborating_signal_count", "contribution": 0.2},
        {"feature": "repeated_observations", "contribution": -0.1},
        {"feature": "baseline_sample_count", "contribution": 0.05},
    ]
    assert explanation["bias_contribution"] == 0.12
    assert "not probability points" in explanation["note"]
    assert "causal explanations" in explanation["note"]
