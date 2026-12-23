"""Offline, privacy-minimized loader for explicitly authorized research datasets.

Accepts JSONL records or CSV metadata with a JSON-encoded features_json column.
No networking, packet capture, payload ingestion, or secret extraction is performed.
"""
from __future__ import annotations

import csv
from dataclasses import dataclass
from hashlib import sha256
from io import StringIO
import json
from typing import Literal

from pydantic import ValidationError

from .ai_dataset_contract import GovernedDatasetRecord, validate_governed_records
from .ai_dataset_quality import DatasetQualityReport, audit_governed_dataset


MAX_SOURCE_BYTES = 5 * 1024 * 1024
MAX_RECORDS = 10_000
CSV_COLUMNS = (
    "schema_version",
    "sample_id",
    "dataset_version",
    "scenario",
    "label",
    "label_evidence_ref",
    "authorization_record_ref",
    "environment_ref",
    "time_window_ref",
    "independently_reviewed",
    "features_json",
)


@dataclass(frozen=True)
class LoadedGovernedDataset:
    """Validated records plus non-sensitive import provenance only."""

    records: tuple[GovernedDatasetRecord, ...]
    source_format: Literal["jsonl", "csv"]
    source_sha256: str
    dataset_version: str

    @property
    def record_count(self) -> int:
        return len(self.records)


def _check_source(source_text: str) -> bytes:
    if not isinstance(source_text, str):
        raise ValueError("source must be UTF-8 text")
    encoded = source_text.encode("utf-8")
    if not encoded:
        raise ValueError("dataset source is empty")
    if len(encoded) > MAX_SOURCE_BYTES:
        raise ValueError("dataset source exceeds the 5 MiB import limit")
    return encoded


def _reject_duplicate_json_keys(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("duplicate JSON object key")
        result[key] = value
    return result


def _validate_rows(rows: list[dict], source_format: Literal["jsonl", "csv"], digest: str):
    if not rows:
        raise ValueError("dataset must contain at least one record")
    if len(rows) > MAX_RECORDS:
        raise ValueError("dataset exceeds the 10000-record import limit")

    validated: list[GovernedDatasetRecord] = []
    for index, row in enumerate(rows, start=1):
        try:
            validated.append(GovernedDatasetRecord.model_validate(row))
        except (ValidationError, ValueError, TypeError) as exc:
            raise ValueError(f"invalid governed record at row {index}") from exc

    try:
        records = validate_governed_records(validated)
    except ValueError as exc:
        raise ValueError("dataset validation failed: sample IDs must be unique") from exc

    versions = {record.dataset_version for record in records}
    if len(versions) != 1:
        raise ValueError("all records must use one dataset_version")

    return LoadedGovernedDataset(
        records=tuple(records),
        source_format=source_format,
        source_sha256=digest,
        dataset_version=next(iter(versions)),
    )


def load_governed_jsonl(source_text: str) -> LoadedGovernedDataset:
    """Load newline-delimited JSON objects; blank lines are ignored."""
    encoded = _check_source(source_text)
    rows = []
    for line_number, line in enumerate(source_text.splitlines(), start=1):
        if not line.strip():
            continue
        try:
            value = json.loads(
                line,
                object_pairs_hook=_reject_duplicate_json_keys,
                parse_constant=lambda _value: (_ for _ in ()).throw(ValueError("invalid JSON constant")),
            )
        except (json.JSONDecodeError, ValueError) as exc:
            raise ValueError(f"invalid JSONL syntax at line {line_number}") from exc
        if not isinstance(value, dict):
            raise ValueError(f"JSONL line {line_number} must be an object")
        rows.append(value)
        if len(rows) > MAX_RECORDS:
            raise ValueError("dataset exceeds the 10000-record import limit")
    return _validate_rows(rows, "jsonl", sha256(encoded).hexdigest())


def load_governed_csv(source_text: str) -> LoadedGovernedDataset:
    """Load strict CSV metadata; nested allow-listed features use features_json."""
    encoded = _check_source(source_text)
    try:
        reader = csv.DictReader(StringIO(source_text, newline=""), strict=True)
        headers = reader.fieldnames
        if headers is None or len(headers) != len(set(headers)):
            raise ValueError("CSV must have one unique header row")
        if tuple(headers) != CSV_COLUMNS:
            raise ValueError("CSV header does not match the exact governed allowlist")
        rows = []
        for row_number, row in enumerate(reader, start=2):
            if None in row or any(value is None for value in row.values()):
                raise ValueError(f"CSV row {row_number} has an invalid column count")
            try:
                features = json.loads(
                    row.pop("features_json"),
                    object_pairs_hook=_reject_duplicate_json_keys,
                    parse_constant=lambda _value: (_ for _ in ()).throw(ValueError("invalid JSON constant")),
                )
            except (json.JSONDecodeError, ValueError) as exc:
                raise ValueError(f"invalid features_json at CSV row {row_number}") from exc
            if not isinstance(features, dict):
                raise ValueError(f"features_json at CSV row {row_number} must be an object")
            if row["independently_reviewed"] not in ("true", "false"):
                raise ValueError(f"independently_reviewed at CSV row {row_number} must be true or false")
            row["independently_reviewed"] = row["independently_reviewed"] == "true"
            row["features"] = features
            rows.append(row)
            if len(rows) > MAX_RECORDS:
                raise ValueError("dataset exceeds the 10000-record import limit")
    except csv.Error as exc:
        raise ValueError("malformed CSV source") from exc
    return _validate_rows(rows, "csv", sha256(encoded).hexdigest())


@dataclass(frozen=True)
class DatasetAdmissionReport:
    """Combined import provenance and quality findings for human triage."""

    dataset_version: str
    source_format: Literal["jsonl", "csv"]
    source_sha256: str
    record_count: int
    quality: DatasetQualityReport

    @property
    def ready_for_human_review(self) -> bool:
        """Structural readiness only; never an automatic training approval."""
        return self.quality.ready_for_human_review

    def to_dict(self) -> dict:
        """Return a JSON-compatible, deterministic report representation."""
        return {
            "dataset_version": self.dataset_version,
            "source_format": self.source_format,
            "source_sha256": self.source_sha256,
            "record_count": self.record_count,
            "ready_for_human_review": self.ready_for_human_review,
            "quality": {
                "sample_count": self.quality.sample_count,
                "label_counts": dict(sorted(self.quality.label_counts.items())),
                "scenario_counts": dict(sorted(self.quality.scenario_counts.items())),
                "unreviewed_count": self.quality.unreviewed_count,
                "uncertain_count": self.quality.uncertain_count,
                "conflicting_evidence_refs": list(self.quality.conflicting_evidence_refs),
                "class_imbalance_ratio": self.quality.class_imbalance_ratio,
                "warnings": list(self.quality.warnings),
            },
        }


def build_dataset_admission_report(
    dataset: LoadedGovernedDataset,
) -> DatasetAdmissionReport:
    """Audit an imported dataset without modifying or silently dropping rows."""
    if not isinstance(dataset, LoadedGovernedDataset):
        raise ValueError("a validated LoadedGovernedDataset is required")
    quality = audit_governed_dataset(dataset.records)
    return DatasetAdmissionReport(
        dataset_version=dataset.dataset_version,
        source_format=dataset.source_format,
        source_sha256=dataset.source_sha256,
        record_count=dataset.record_count,
        quality=quality,
    )


__all__ = [
    "LoadedGovernedDataset",
    "DatasetAdmissionReport",
    "build_dataset_admission_report",
    "load_governed_jsonl",
    "load_governed_csv",
    "MAX_SOURCE_BYTES",
    "MAX_RECORDS",
    "CSV_COLUMNS",
]
