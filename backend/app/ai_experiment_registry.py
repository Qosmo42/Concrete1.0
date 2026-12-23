"""Append-only metadata registry for comparable offline research experiments.

Only verified aggregate JSON reports are recorded. No samples, feature values,
network payloads, or model binaries are stored here.
"""
from __future__ import annotations

from dataclasses import dataclass
import json
import math
import re
from typing import Any

from .ai_report_export import ExportedResearchReport, verify_research_report_export


@dataclass(frozen=True)
class ExperimentRecord:
    experiment_id: str
    report_sha256: str
    report_json: str
    recorded_by_ref: str


@dataclass(frozen=True)
class ExperimentRegistry:
    records: tuple[ExperimentRecord, ...] = ()


@dataclass(frozen=True)
class ExperimentComparison:
    first_experiment_id: str
    second_experiment_id: str
    dataset_id: str
    dataset_version: str
    shared_split_fingerprint: str
    review_threshold: float
    metric_deltas: tuple[tuple[str, float], ...]


def _required(value: str, field: str) -> None:
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"{field} is required")


def record_experiment(
    registry: ExperimentRegistry,
    *,
    experiment_id: str,
    exported_report: ExportedResearchReport,
    recorded_by_ref: str,
) -> tuple[ExperimentRegistry, ExperimentRecord]:
    """Append one verified, immutable aggregate report to the registry."""
    _required(experiment_id, "experiment_id")
    _required(recorded_by_ref, "recorded_by_ref")
    if not isinstance(registry, ExperimentRegistry):
        raise ValueError("registry must be an ExperimentRegistry")
    if not isinstance(exported_report, ExportedResearchReport):
        raise ValueError("a validated exported research report is required")
    report = verify_research_report_export(exported_report.json_text)
    envelope = json.loads(exported_report.json_text)
    if envelope["report_sha256"] != exported_report.report_sha256:
        raise ValueError("export object digest does not match its verified envelope")
    if any(item.experiment_id == experiment_id for item in registry.records):
        raise ValueError("experiment_id must be unique")
    if any(item.report_sha256 == exported_report.report_sha256 for item in registry.records):
        raise ValueError("this report is already registered")
    record = ExperimentRecord(
        experiment_id=experiment_id,
        report_sha256=exported_report.report_sha256,
        report_json=exported_report.json_text,
        recorded_by_ref=recorded_by_ref,
    )
    return ExperimentRegistry(records=registry.records + (record,)), record


def _load_record(registry: ExperimentRegistry, experiment_id: str) -> dict[str, Any]:
    matches = [item for item in registry.records if item.experiment_id == experiment_id]
    if len(matches) != 1:
        raise ValueError("exactly one registered experiment must exist")
    item = matches[0]
    report = verify_research_report_export(item.report_json)
    if not re.fullmatch(r"[0-9a-f]{64}", item.report_sha256):
        raise ValueError("registered report digest is malformed")
    envelope = json.loads(item.report_json)
    if envelope.get("report_sha256") != item.report_sha256:
        raise ValueError("registered report digest does not match its envelope")
    return report


def compare_experiments(
    registry: ExperimentRegistry,
    *,
    first_experiment_id: str,
    second_experiment_id: str,
) -> ExperimentComparison:
    """Compare aggregate metrics only when both runs share the exact holdout."""
    if not isinstance(registry, ExperimentRegistry):
        raise ValueError("registry must be an ExperimentRegistry")
    if first_experiment_id == second_experiment_id:
        raise ValueError("two distinct experiment IDs are required")
    first = _load_record(registry, first_experiment_id)
    second = _load_record(registry, second_experiment_id)
    shared_fields = (
        "dataset_id", "dataset_version", "split_fingerprint",
        "holdout_sample_count", "review_threshold",
    )
    if any(first[field] != second[field] for field in shared_fields):
        raise ValueError("experiments are not comparable: holdout context differs")

    deltas: list[tuple[str, float]] = []
    for model_key in ("logistic", "weighted_rule"):
        left = (
            first["holdout_logistic"]
            if model_key == "logistic"
            else first["holdout_comparison"]["weighted_rule"]
        )
        right = (
            second["holdout_logistic"]
            if model_key == "logistic"
            else second["holdout_comparison"]["weighted_rule"]
        )
        for metric in ("accuracy", "precision", "recall", "specificity", "f1_score"):
            a, b = left[metric], right[metric]
            if (
                isinstance(a, bool) or isinstance(b, bool)
                or not isinstance(a, (int, float))
                or not isinstance(b, (int, float))
                or not math.isfinite(a) or not math.isfinite(b)
                or not 0.0 <= a <= 1.0 or not 0.0 <= b <= 1.0
            ):
                raise ValueError("registered report contains invalid metric values")
            deltas.append((f"{model_key}.{metric}", round(b - a, 10)))

    return ExperimentComparison(
        first_experiment_id=first_experiment_id,
        second_experiment_id=second_experiment_id,
        dataset_id=first["dataset_id"],
        dataset_version=first["dataset_version"],
        shared_split_fingerprint=first["split_fingerprint"],
        review_threshold=first["review_threshold"],
        metric_deltas=tuple(deltas),
    )


__all__ = [
    "ExperimentRecord",
    "ExperimentRegistry",
    "ExperimentComparison",
    "record_experiment",
    "compare_experiments",
]
