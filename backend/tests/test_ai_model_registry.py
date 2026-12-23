import pytest

from app.ai_dataset_release import ModelReleaseAssessment
from app.ai_dataset_split import split_governed_dataset
from app.ai_dataset_contract import GovernedDatasetRecord
from app.ai_training_manifest import create_training_run_manifest
from app.ai_model_registry import (
    ModelRegistry,
    approve_candidate,
    change_model_status,
    register_candidate,
)


def _record(sample_id, environment):
    return GovernedDatasetRecord.model_validate({
        "schema_version": "1.0",
        "sample_id": sample_id,
        "dataset_version": "registry-fixture-v1",
        "scenario": "arp_identity_change",
        "label": "confirmed_benign",
        "label_evidence_ref": f"evidence-{sample_id}",
        "authorization_record_ref": "authorization-reviewed",
        "environment_ref": environment,
        "time_window_ref": f"window-{sample_id}",
        "independently_reviewed": True,
        "features": {
            "deviation_score": 0.2,
            "corroborating_signal_count": 1,
            "repeated_observations": 2,
            "baseline_sample_count": 25,
        },
    })


def _manifest():
    split = split_governed_dataset([
        _record("a", "env-a"), _record("b", "env-b"),
        _record("c", "env-c"), _record("d", "env-d"),
        _record("e", "env-e"), _record("f", "env-f"),
    ])
    return create_training_run_manifest(
        dataset_id="authorized-study",
        dataset_version="registry-fixture-v1",
        feature_contract_version="1.0",
        algorithm_id="candidate-baseline",
        random_seed=2026,
        split=split,
        configuration={"seed": 2026},
    )


def _assessment(eligible=True, blockers=()):
    return ModelReleaseAssessment(eligible=eligible, blockers=blockers)


def _register(registry=None):
    return register_candidate(
        registry or ModelRegistry(),
        model_id="mitm-anomaly",
        version="0.1.0",
        manifest=_manifest(),
        assessment=_assessment(),
        artifact_sha256="a" * 64,
        release_assessment_ref="release-assessment-001",
        created_by_ref="researcher-001",
    )


def test_registry_registers_candidate_with_provenance_only():
    registry, entry = _register()
    assert entry.status == "candidate"
    assert entry.dataset_id == "authorized-study"
    assert entry.training_run_fingerprint == _manifest().run_fingerprint
    assert entry.artifact_sha256 == "a" * 64
    assert len(registry.entries) == 1
    assert not hasattr(entry, "artifact_bytes")


def test_registry_rejects_ineligible_assessment_and_invalid_digest():
    with pytest.raises(ValueError, match="eligible"):
        register_candidate(
            ModelRegistry(), model_id="m", version="1.0",
            manifest=_manifest(), assessment=_assessment(False, ("missing",)),
            artifact_sha256="a" * 64, release_assessment_ref="assessment",
            created_by_ref="creator",
        )
    with pytest.raises(ValueError, match="SHA-256"):
        register_candidate(
            ModelRegistry(), model_id="m", version="1.0",
            manifest=_manifest(), assessment=_assessment(),
            artifact_sha256="bad", release_assessment_ref="assessment",
            created_by_ref="creator",
        )


def test_registry_rejects_duplicate_versions_and_reused_digest():
    registry, _ = _register()
    with pytest.raises(ValueError, match="unique"):
        _register(registry)
    with pytest.raises(ValueError, match="another version"):
        register_candidate(
            registry, model_id="mitm-anomaly", version="0.2.0",
            manifest=_manifest(), assessment=_assessment(),
            artifact_sha256="a" * 64, release_assessment_ref="assessment-2",
            created_by_ref="researcher-002",
        )


def test_only_independent_reviewer_can_approve_candidate():
    registry, _ = _register()
    with pytest.raises(ValueError, match="independent"):
        approve_candidate(
            registry, model_id="mitm-anomaly", version="0.1.0",
            approver_ref="researcher-001", approval_evidence_ref="review-1",
        )
    approved = approve_candidate(
        registry, model_id="mitm-anomaly", version="0.1.0",
        approver_ref="reviewer-002", approval_evidence_ref="review-approval-1",
    )
    assert approved.entries[0].status == "approved"
    assert approved.entries[0].approver_ref == "reviewer-002"


def test_status_transitions_are_restricted_and_immutable():
    registry, _ = _register()
    with pytest.raises(ValueError, match="only approved"):
        change_model_status(
            registry, model_id="mitm-anomaly", version="0.1.0",
            new_status="revoked", reason_ref="incident-1",
        )
    approved = approve_candidate(
        registry, model_id="mitm-anomaly", version="0.1.0",
        approver_ref="reviewer-002", approval_evidence_ref="review-1",
    )
    revoked = change_model_status(
        approved, model_id="mitm-anomaly", version="0.1.0",
        new_status="revoked", reason_ref="security-review-2",
    )
    assert approved.entries[0].status == "approved"
    assert revoked.entries[0].status == "revoked"
    with pytest.raises(ValueError, match="only candidate"):
        approve_candidate(
            revoked, model_id="mitm-anomaly", version="0.1.0",
            approver_ref="reviewer-003", approval_evidence_ref="review-3",
        )
