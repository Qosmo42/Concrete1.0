"""End-to-end offline training pipeline for governed defensive metadata.

This pipeline accepts validated metadata records only. It never connects to a
network, captures packets, reads payloads, or collects credentials. Training
outputs are research artifacts and are not approved for operational detection.
"""
from __future__ import annotations

from dataclasses import dataclass
import re

from .ai_dataset_loader import LoadedGovernedDataset, build_dataset_admission_report
from .ai_dataset_split import DatasetSplit, split_governed_dataset
from .ai_ml_training import LogisticModel, train_logistic_baseline
from .ai_research_report import (
    AIResearchEvaluationReport,
    build_ai_research_evaluation_report,
)
from .ai_report_export import ExportedResearchReport, export_research_report
from .ai_training_manifest import TrainingRunManifest, create_training_run_manifest


@dataclass(frozen=True)
class OfflineTrainingResult:
    """In-memory model plus aggregate, privacy-minimized research evidence."""

    model: LogisticModel
    split: DatasetSplit
    manifest: TrainingRunManifest
    report: AIResearchEvaluationReport
    exported_report: ExportedResearchReport


def _require_both_confirmed_classes(records, partition_name: str) -> None:
    labels = {record.label for record in records}
    if not {"confirmed_benign", "confirmed_incident"}.issubset(labels):
        raise ValueError(
            f"{partition_name} partition must contain both confirmed classes"
        )


def run_offline_training(
    dataset: LoadedGovernedDataset,
    *,
    dataset_id: str,
    random_seed: int = 20261221,
    review_threshold: float = 0.5,
    learning_rate: float = 0.05,
    iterations: int = 1200,
    l2_penalty: float = 0.01,
) -> OfflineTrainingResult:
    """Train and evaluate one deterministic model from a governed local dataset.

    Uncertain labels are retained for provenance but excluded by the trainer.
    Unreviewed records, conflicting evidence, severe class imbalance, missing
    classes, and partition class gaps fail closed.
    """
    if not isinstance(dataset, LoadedGovernedDataset):
        raise ValueError("a validated governed dataset is required")
    if not isinstance(dataset_id, str) or not dataset_id.strip():
        raise ValueError("dataset_id is required")
    if (
        not isinstance(dataset.source_sha256, str)
        or re.fullmatch(r"[0-9a-f]{64}", dataset.source_sha256) is None
    ):
        raise ValueError("dataset source SHA-256 must be a 64-character lowercase hexadecimal digest")

    admission = build_dataset_admission_report(dataset)
    quality = admission.quality
    if quality.unreviewed_count:
        raise ValueError("dataset contains records without independent review")
    if quality.conflicting_evidence_refs:
        raise ValueError("dataset contains conflicting label evidence")
    if quality.class_imbalance_ratio is None:
        raise ValueError("dataset must contain both confirmed classes")
    if quality.class_imbalance_ratio > 5.0:
        raise ValueError("dataset confirmed classes exceed the 5:1 imbalance limit")

    split = split_governed_dataset(dataset.records)
    for name, rows in split.as_dict().items():
        _require_both_confirmed_classes(rows, name)

    model = train_logistic_baseline(
        split,
        learning_rate=learning_rate,
        iterations=iterations,
        l2_penalty=l2_penalty,
    )
    configuration = {
        "learning_rate": learning_rate,
        "iterations": iterations,
        "l2_penalty": l2_penalty,
        "review_threshold": review_threshold,
        "split_strategy": "connected_environment_time_components",
        # Bind run identity to the exact imported source bytes, not only IDs.
        "dataset_source_sha256": dataset.source_sha256,
    }
    manifest = create_training_run_manifest(
        dataset_id=dataset_id,
        dataset_version=dataset.dataset_version,
        feature_contract_version="1.0",
        algorithm_id="logistic-regression-metadata-baseline-v1",
        random_seed=random_seed,
        split=split,
        configuration=configuration,
    )
    report = build_ai_research_evaluation_report(
        model=model,
        split=split,
        manifest=manifest,
        review_threshold=review_threshold,
    )
    exported = export_research_report(report)
    return OfflineTrainingResult(
        model=model,
        split=split,
        manifest=manifest,
        report=report,
        exported_report=exported,
    )


__all__ = ["OfflineTrainingResult", "run_offline_training"]
