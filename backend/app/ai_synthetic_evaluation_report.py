"""Deterministic evaluation report for toy synthetic defensive fixtures only."""
from __future__ import annotations

from dataclasses import asdict
from hashlib import sha256
import json

from .ai_evaluation import (
    evaluate_synthetic_dataset,
    evaluate_synthetic_dataset_by_scenario,
    evaluate_threshold_sweep,
)
from .ai_synthetic_dataset import build_synthetic_dataset


def build_synthetic_evaluation_report(
    *, benign_count: int = 100, anomalous_count: int = 100,
    seed: int = 20261221, review_threshold: float = 0.35,
) -> dict:
    """Build aggregate-only metrics; never evidence of real-world performance."""
    samples = build_synthetic_dataset(
        benign_count=benign_count, anomalous_count=anomalous_count, seed=seed
    )
    fingerprint_rows = [
        {
            "id": row.sample_id,
            "label": "anomaly" if row.expected_anomaly else "benign",
            "scenario": row.telemetry.scenario,
            "baseline_sample_count": row.telemetry.baseline_sample_count,
            "deviation_score": row.telemetry.deviation_score,
            "corroborating_signal_count": row.telemetry.corroborating_signal_count,
            "repeated_observations": row.telemetry.repeated_observations,
        }
        for row in sorted(samples, key=lambda item: item.sample_id)
    ]
    canonical = json.dumps(
        fingerprint_rows, sort_keys=True, separators=(",", ":"), allow_nan=False
    )
    scenario_metrics = evaluate_synthetic_dataset_by_scenario(
        samples, review_threshold=review_threshold
    )
    threshold_metrics = evaluate_threshold_sweep(samples)
    return {
        "report_type": "synthetic_fixture_engineering_evaluation",
        "report_schema_version": 1,
        "generator": {
            "name": "mitm_lab_dz.synthetic_fixture_builder",
            "scope": "deterministic_defensive_software_test_fixtures",
        },
        "reproducibility": {
            "fingerprint_algorithm": "sha256",
            "canonicalization": "sorted_sample_id_json_sorted_keys_compact_separators_utf8",
            "fingerprint_covers": [
                "id",
                "label",
                "scenario",
                "baseline_sample_count",
                "deviation_score",
                "corroborating_signal_count",
                "repeated_observations",
            ],
        },
        "dataset": {
            "kind": "generated_synthetic_only",
            "seed": seed,
            "benign_count": benign_count,
            "anomalous_count": anomalous_count,
            "sample_count": len(samples),
            "sha256": sha256(canonical.encode("utf-8")).hexdigest(),
        },
        "decision": {
            "review_threshold": review_threshold,
            "metrics": asdict(evaluate_synthetic_dataset(
                samples, review_threshold=review_threshold
            )),
        },
        "threshold_sweep": {
            str(threshold): asdict(metrics)
            for threshold, metrics in threshold_metrics.items()
        },
        "by_scenario": {
            scenario: asdict(metrics)
            for scenario, metrics in sorted(scenario_metrics.items())
        },
        "limitations": [
            "synthetic_fixture_metrics_only",
            "not_real_world_detection_accuracy",
            "not_an_attack_probability",
            "not_operationally_validated",
            "generated labels reflect fixture design, not verified incidents",
        ],
        "operationally_validated": False,
    }


__all__ = ["build_synthetic_evaluation_report"]
