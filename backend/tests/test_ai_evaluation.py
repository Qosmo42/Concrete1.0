import pytest

from app.ai_evaluation import evaluate_synthetic_dataset
from app.ai_synthetic_dataset import build_synthetic_dataset


def test_synthetic_dataset_is_reproducible_and_balanced():
    first = build_synthetic_dataset(benign_count=20, anomalous_count=20, seed=17)
    second = build_synthetic_dataset(benign_count=20, anomalous_count=20, seed=17)

    assert [row.sample_id for row in first] == [row.sample_id for row in second]
    assert sum(row.expected_anomaly for row in first) == 20
    assert len(first) == 40


def test_evaluation_reports_confusion_matrix_and_bounded_metrics():
    samples = build_synthetic_dataset(benign_count=50, anomalous_count=50)
    result = evaluate_synthetic_dataset(samples)

    assert result.sample_count == 100
    assert (
        result.true_positive
        + result.false_positive
        + result.true_negative
        + result.false_negative
    ) == 100
    for metric in (
        result.accuracy,
        result.precision,
        result.recall,
        result.specificity,
        result.f1_score,
    ):
        assert 0.0 <= metric <= 1.0


def test_evaluation_rejects_empty_data_and_invalid_threshold():
    with pytest.raises(ValueError, match="at least one"):
        evaluate_synthetic_dataset([])

    samples = build_synthetic_dataset(benign_count=1, anomalous_count=1)
    with pytest.raises(ValueError, match="review_threshold"):
        evaluate_synthetic_dataset(samples, review_threshold=1.1)
    with pytest.raises(ValueError, match="review_threshold"):
        evaluate_synthetic_dataset(samples, review_threshold=True)


def test_evaluation_is_deterministic():
    samples = build_synthetic_dataset(benign_count=30, anomalous_count=30, seed=9)

    assert evaluate_synthetic_dataset(samples) == evaluate_synthetic_dataset(samples)


def test_scenario_metrics_cover_all_synthetic_scenarios_and_reconcile():
    from app.ai_evaluation import evaluate_synthetic_dataset_by_scenario

    samples = build_synthetic_dataset(benign_count=50, anomalous_count=50)
    grouped = evaluate_synthetic_dataset_by_scenario(samples)

    assert set(grouped) == {
        "arp_identity_change",
        "unexpected_dhcp_server",
        "dns_resolver_change",
        "unknown_wifi_access_point",
        "certificate_validation_failure",
        "llmnr_nbns_mdns_anomaly",
        "smb_relay_indicator",
        "bgp_route_anomaly",
        "unauthorized_traffic_exposure",
        "session_integrity_anomaly",
    }
    assert sum(item.sample_count for item in grouped.values()) == len(samples)
    assert sum(item.true_positive for item in grouped.values()) == (
        evaluate_synthetic_dataset(samples).true_positive
    )
    assert sum(item.false_positive for item in grouped.values()) == (
        evaluate_synthetic_dataset(samples).false_positive
    )
    assert sum(item.true_negative for item in grouped.values()) == (
        evaluate_synthetic_dataset(samples).true_negative
    )
    assert sum(item.false_negative for item in grouped.values()) == (
        evaluate_synthetic_dataset(samples).false_negative
    )
    assert sum(item.actual_positive_count for item in grouped.values()) == (
        evaluate_synthetic_dataset(samples).actual_positive_count
    )
    assert sum(item.actual_negative_count for item in grouped.values()) == (
        evaluate_synthetic_dataset(samples).actual_negative_count
    )


def test_scenario_metrics_reject_empty_dataset():
    from app.ai_evaluation import evaluate_synthetic_dataset_by_scenario

    with pytest.raises(ValueError, match="at least one"):
        evaluate_synthetic_dataset_by_scenario([])


def test_threshold_sweep_is_ordered_bounded_and_reconciles():
    from app.ai_evaluation import evaluate_threshold_sweep

    samples = build_synthetic_dataset(benign_count=25, anomalous_count=25, seed=31)
    sweep = evaluate_threshold_sweep(samples)

    assert list(sweep) == [0.20, 0.35, 0.45, 0.55, 0.65, 0.75]
    for metrics in sweep.values():
        assert metrics.sample_count == 50
        assert (
            metrics.true_positive + metrics.false_positive
            + metrics.true_negative + metrics.false_negative
        ) == 50
        assert 0.0 <= metrics.precision <= 1.0
        assert 0.0 <= metrics.recall <= 1.0


def test_threshold_sweep_rejects_invalid_or_duplicate_thresholds():
    from app.ai_evaluation import evaluate_threshold_sweep

    samples = build_synthetic_dataset(benign_count=1, anomalous_count=1)
    with pytest.raises(ValueError, match="between"):
        evaluate_threshold_sweep(samples, thresholds=(0.2, 1.1))
    with pytest.raises(ValueError, match="unique"):
        evaluate_threshold_sweep(samples, thresholds=(0.2, 0.2))
    with pytest.raises(ValueError, match="at least one threshold"):
        evaluate_threshold_sweep(samples, thresholds=())
    with pytest.raises(ValueError, match="finite numbers"):
        evaluate_threshold_sweep(samples, thresholds=(0.2, True))

def test_metrics_expose_support_and_mark_undefined_precision_and_f1():
    from app.ai_evaluation import evaluate_synthetic_dataset

    samples = build_synthetic_dataset(benign_count=8, anomalous_count=8, seed=41)
    result = evaluate_synthetic_dataset(samples, review_threshold=1.0)

    assert result.actual_positive_count == 8
    assert result.actual_negative_count == 8
    assert result.predicted_positive_count == 0
    assert result.predicted_negative_count == 16
    assert result.precision == 0.0
    assert result.precision_defined is False
    assert result.recall_defined is True
    assert result.specificity_defined is True
    assert result.f1_defined is False
    assert result.actual_positive_count + result.actual_negative_count == result.sample_count
    assert result.predicted_positive_count + result.predicted_negative_count == result.sample_count

