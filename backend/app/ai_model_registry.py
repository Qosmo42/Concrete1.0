"""Metadata-only registry for governed defensive ML model candidates.

This registry records immutable model-version metadata and human approval
references. It does not store model binaries, train models, load artifacts,
serve inference, or authorize production deployment.
"""
from __future__ import annotations

from dataclasses import dataclass, replace
import re
from typing import Literal

from .ai_dataset_release import ModelReleaseAssessment
from .ai_training_manifest import TrainingRunManifest


ModelStatus = Literal["candidate", "approved", "deprecated", "revoked"]


@dataclass(frozen=True)
class ModelRegistryEntry:
    model_id: str
    version: str
    status: ModelStatus
    dataset_id: str
    dataset_version: str
    feature_contract_version: str
    algorithm_id: str
    training_run_fingerprint: str
    artifact_sha256: str
    release_assessment_ref: str
    created_by_ref: str
    approver_ref: str | None = None
    approval_evidence_ref: str | None = None


@dataclass(frozen=True)
class ModelRegistry:
    entries: tuple[ModelRegistryEntry, ...] = ()


def _required(value: str, field: str) -> None:
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"{field} is required")


def register_candidate(
    registry: ModelRegistry,
    *,
    model_id: str,
    version: str,
    manifest: TrainingRunManifest,
    assessment: ModelReleaseAssessment,
    artifact_sha256: str,
    release_assessment_ref: str,
    created_by_ref: str,
) -> tuple[ModelRegistry, ModelRegistryEntry]:
    """Append a candidate only when the separate evidence gate is eligible."""
    for value, field in (
        (model_id, "model_id"),
        (version, "version"),
        (release_assessment_ref, "release_assessment_ref"),
        (created_by_ref, "created_by_ref"),
    ):
        _required(value, field)
    if not isinstance(registry, ModelRegistry):
        raise ValueError("registry must be a ModelRegistry")
    if not isinstance(assessment, ModelReleaseAssessment) or not assessment.eligible:
        raise ValueError("candidate requires an eligible model release assessment")
    if assessment.blockers:
        raise ValueError("eligible release assessment cannot contain blockers")
    if not re.fullmatch(r"[a-fA-F0-9]{64}", artifact_sha256):
        raise ValueError("artifact_sha256 must be a 64-character SHA-256 digest")
    if not re.fullmatch(r"[a-fA-F0-9]{64}", manifest.run_fingerprint):
        raise ValueError("training manifest must contain a valid run fingerprint")
    if any(entry.model_id == model_id and entry.version == version for entry in registry.entries):
        raise ValueError("model_id and version must be unique in the registry")
    if any(entry.model_id == model_id and entry.artifact_sha256 == artifact_sha256
           and entry.version != version for entry in registry.entries):
        raise ValueError("artifact digest is already registered under another version")

    entry = ModelRegistryEntry(
        model_id=model_id,
        version=version,
        status="candidate",
        dataset_id=manifest.dataset_id,
        dataset_version=manifest.dataset_version,
        feature_contract_version=manifest.feature_contract_version,
        algorithm_id=manifest.algorithm_id,
        training_run_fingerprint=manifest.run_fingerprint,
        artifact_sha256=artifact_sha256.lower(),
        release_assessment_ref=release_assessment_ref,
        created_by_ref=created_by_ref,
    )
    return replace(registry, entries=registry.entries + (entry,)), entry


def approve_candidate(
    registry: ModelRegistry,
    *,
    model_id: str,
    version: str,
    approver_ref: str,
    approval_evidence_ref: str,
) -> ModelRegistry:
    """Approve a candidate with a distinct reviewer identity and evidence ref."""
    _required(approver_ref, "approver_ref")
    _required(approval_evidence_ref, "approval_evidence_ref")
    matches = [
        (index, entry) for index, entry in enumerate(registry.entries)
        if entry.model_id == model_id and entry.version == version
    ]
    if len(matches) != 1:
        raise ValueError("exactly one registered model version must exist")
    index, entry = matches[0]
    if entry.status != "candidate":
        raise ValueError("only candidate versions can be approved")
    if approver_ref == entry.created_by_ref:
        raise ValueError("the approver must be independent from the candidate creator")
    approved = replace(
        entry,
        status="approved",
        approver_ref=approver_ref,
        approval_evidence_ref=approval_evidence_ref,
    )
    updated = list(registry.entries)
    updated[index] = approved
    return replace(registry, entries=tuple(updated))


def change_model_status(
    registry: ModelRegistry,
    *,
    model_id: str,
    version: str,
    new_status: Literal["deprecated", "revoked"],
    reason_ref: str,
) -> ModelRegistry:
    """Allow only controlled retirement/revocation of approved versions."""
    _required(reason_ref, "reason_ref")
    if new_status not in ("deprecated", "revoked"):
        raise ValueError("new_status must be deprecated or revoked")
    matches = [
        (index, entry) for index, entry in enumerate(registry.entries)
        if entry.model_id == model_id and entry.version == version
    ]
    if len(matches) != 1:
        raise ValueError("exactly one registered model version must exist")
    index, entry = matches[0]
    if entry.status != "approved":
        raise ValueError("only approved versions can be deprecated or revoked")
    updated = list(registry.entries)
    updated[index] = replace(
        entry,
        status=new_status,
        approval_evidence_ref=f"{entry.approval_evidence_ref};status-change:{reason_ref}",
    )
    return replace(registry, entries=tuple(updated))


__all__ = [
    "ModelStatus",
    "ModelRegistryEntry",
    "ModelRegistry",
    "register_candidate",
    "approve_candidate",
    "change_model_status",
]
