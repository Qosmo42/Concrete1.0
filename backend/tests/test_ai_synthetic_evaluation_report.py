from app.ai_synthetic_evaluation_report import build_synthetic_evaluation_report


def test_synthetic_report_is_reproducible_and_explicitly_limited():
    first = build_synthetic_evaluation_report(
        benign_count=20, anomalous_count=20, seed=123, review_threshold=0.35
    )
    second = build_synthetic_evaluation_report(
        benign_count=20, anomalous_count=20, seed=123, review_threshold=0.35
    )

    assert first == second
    assert first["report_type"] == "synthetic_fixture_engineering_evaluation"
    assert first["report_schema_version"] == 1
    assert first["generator"]["scope"] == "deterministic_defensive_software_test_fixtures"
    assert first["reproducibility"]["fingerprint_algorithm"] == "sha256"
    assert first["reproducibility"]["fingerprint_covers"] == [
        "id",
        "label",
        "scenario",
        "baseline_sample_count",
        "deviation_score",
        "corroborating_signal_count",
        "repeated_observations",
    ]
    assert first["dataset"]["sample_count"] == 40
    assert len(first["dataset"]["sha256"]) == 64
    assert first["decision"]["metrics"]["sample_count"] == 40
    assert first["threshold_sweep"]
    assert first["by_scenario"]
    assert first["operationally_validated"] is False
    assert "not_real_world_detection_accuracy" in first["limitations"]


def test_synthetic_report_rejects_invalid_fixture_counts():
    import pytest

    with pytest.raises(ValueError):
        build_synthetic_evaluation_report(benign_count=0, anomalous_count=5)
