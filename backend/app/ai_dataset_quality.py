"""Auditable quality diagnostics for governed AI dataset records."""
from __future__ import annotations

from collections import Counter, defaultdict
from dataclasses import dataclass
from typing import Sequence

from .ai_dataset_contract import GovernedDatasetRecord


@dataclass(frozen=True)
class DatasetQualityReport:
    sample_count: int
    label_counts: dict[str, int]
    scenario_counts: dict[str, int]
    unreviewed_count: int
    uncertain_count: int
    conflicting_evidence_refs: tuple[str, ...]
    class_imbalance_ratio: float | None
    warnings: tuple[str, ...]

    @property
    def ready_for_human_review(self) -> bool:
        """True means structurally reviewable, never automatic training approval."""
        return not self.warnings

    @property
    def training_eligible(self) -> bool:
        """Quality diagnostics never grant training or release approval."""
        return False


def audit_governed_dataset(
    records: Sequence[GovernedDatasetRecord],
) -> DatasetQualityReport:
    """Summarize label coverage and flag review issues without altering records."""
    if not records:
        raise ValueError("at least one governed record is required")

    ids = [record.sample_id for record in records]
    if len(ids) != len(set(ids)):
        raise ValueError("sample_id values must be unique")

    labels = Counter(record.label for record in records)
    scenarios = Counter(record.scenario for record in records)
    unreviewed = sum(not record.independently_reviewed for record in records)
    uncertain = labels.get("uncertain", 0)

    evidence_labels: dict[str, set[str]] = defaultdict(set)
    for record in records:
        evidence_labels[record.label_evidence_ref].add(record.label)
    conflicts = tuple(sorted(
        reference
        for reference, observed_labels in evidence_labels.items()
        if len(observed_labels) > 1
    ))

    confirmed_counts = [
        labels.get("confirmed_benign", 0),
        labels.get("confirmed_incident", 0),
    ]
    nonzero = [count for count in confirmed_counts if count > 0]
    imbalance = (
        round(max(nonzero) / min(nonzero), 4)
        if len(nonzero) == 2
        else None
    )

    warnings: list[str] = []
    if unreviewed:
        warnings.append(f"{unreviewed} record(s) have not been independently reviewed")
    if uncertain:
        warnings.append(f"{uncertain} record(s) have uncertain labels")
    if conflicts:
        warnings.append("label evidence references have conflicting labels")
    if not labels.get("confirmed_benign") or not labels.get("confirmed_incident"):
        warnings.append("both confirmed classes are not represented")
    if imbalance is not None and imbalance > 5.0:
        warnings.append("confirmed classes are imbalanced by more than 5:1")

    return DatasetQualityReport(
        sample_count=len(records),
        label_counts=dict(sorted(labels.items())),
        scenario_counts=dict(sorted(scenarios.items())),
        unreviewed_count=unreviewed,
        uncertain_count=uncertain,
        conflicting_evidence_refs=conflicts,
        class_imbalance_ratio=imbalance,
        warnings=tuple(warnings),
    )


__all__ = ["DatasetQualityReport", "audit_governed_dataset"]
