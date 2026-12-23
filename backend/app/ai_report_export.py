"""Deterministic JSON export and integrity verification for research reports.

Exports aggregate research results only. The digest detects accidental or
unauthorized modification; it is not a digital signature or proof of origin.
"""
from __future__ import annotations

from dataclasses import dataclass
from hashlib import sha256
import json
from typing import Any

from .ai_research_report import AIResearchEvaluationReport


EXPORT_SCHEMA_VERSION = "1.0"
MAX_EXPORT_BYTES = 2 * 1024 * 1024


@dataclass(frozen=True)
class ExportedResearchReport:
    json_text: str
    report_sha256: str
    schema_version: str = EXPORT_SCHEMA_VERSION


def _canonical_json(value: Any) -> str:
    try:
        return json.dumps(
            value,
            sort_keys=True,
            separators=(",", ":"),
            ensure_ascii=True,
            allow_nan=False,
        )
    except (TypeError, ValueError) as exc:
        raise ValueError("report contains values that are not strict JSON") from exc


def export_research_report(
    report: AIResearchEvaluationReport,
) -> ExportedResearchReport:
    """Serialize an aggregate report and attach a SHA-256 integrity digest."""
    if not isinstance(report, AIResearchEvaluationReport):
        raise ValueError("a validated AI research evaluation report is required")
    payload = report.to_dict()
    canonical_payload = _canonical_json(payload)
    digest = sha256(canonical_payload.encode("utf-8")).hexdigest()
    envelope = {
        "schema_version": EXPORT_SCHEMA_VERSION,
        "report_sha256": digest,
        "report": payload,
    }
    json_text = _canonical_json(envelope)
    if len(json_text.encode("utf-8")) > MAX_EXPORT_BYTES:
        raise ValueError("report export exceeds the maximum size")
    return ExportedResearchReport(json_text=json_text, report_sha256=digest)


def _reject_duplicate_keys(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
    result: dict[str, Any] = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("duplicate JSON keys are not allowed")
        result[key] = value
    return result


def verify_research_report_export(json_text: str) -> dict[str, Any]:
    """Verify export structure and digest, returning its aggregate report."""
    if not isinstance(json_text, str):
        raise ValueError("export must be supplied as text")
    if len(json_text.encode("utf-8")) > MAX_EXPORT_BYTES:
        raise ValueError("report export exceeds the maximum size")
    try:
        envelope = json.loads(
            json_text,
            object_pairs_hook=_reject_duplicate_keys,
            parse_constant=lambda _value: (_ for _ in ()).throw(
                ValueError("export is not valid strict JSON: non-finite numbers are not allowed")
            ),
        )
    except (json.JSONDecodeError, UnicodeEncodeError) as exc:
        raise ValueError("export is not valid strict JSON") from exc
    if not isinstance(envelope, dict) or set(envelope) != {
        "schema_version", "report_sha256", "report"
    }:
        raise ValueError("export envelope has an invalid structure")
    if envelope["schema_version"] != EXPORT_SCHEMA_VERSION:
        raise ValueError("unsupported export schema version")
    digest = envelope["report_sha256"]
    if (
        not isinstance(digest, str)
        or len(digest) != 64
        or any(char not in "0123456789abcdef" for char in digest)
    ):
        raise ValueError("report digest is malformed")
    report = envelope["report"]
    required_report_keys = {
        "algorithm_id", "configuration_fingerprint", "dataset_id",
        "dataset_version", "evaluation_scope", "holdout_comparison",
        "holdout_logistic", "holdout_sample_count", "operationally_validated",
        "review_threshold", "run_fingerprint", "split_fingerprint",
        "train_sample_count", "validation_logistic", "validation_sample_count",
        "limitations",
    }
    if not isinstance(report, dict) or set(report) != required_report_keys:
        raise ValueError("exported report has an invalid research-report schema")
    if (
        report["evaluation_scope"] != "authorized_metadata_research_only"
        or report["operationally_validated"] is not False
        or not isinstance(report["limitations"], list)
        or "not_real_world_detection_accuracy" not in report["limitations"]
    ):
        raise ValueError("exported report research-scope safeguards are invalid")
    actual_digest = sha256(_canonical_json(report).encode("utf-8")).hexdigest()
    if actual_digest != digest:
        raise ValueError("report integrity check failed")
    return report


__all__ = [
    "EXPORT_SCHEMA_VERSION",
    "MAX_EXPORT_BYTES",
    "ExportedResearchReport",
    "export_research_report",
    "verify_research_report_export",
]
