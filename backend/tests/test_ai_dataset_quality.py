import pytest

from app.ai_dataset_contract import GovernedDatasetRecord
from app.ai_dataset_quality import audit_governed_dataset


def record(sample_id, label, *, evidence=None, reviewed=True, scenario="arp_identity_change"):
    return GovernedDatasetRecord.model_validate(
        {
            "schema_version": "1.0",
            "sample_id": sample_id,
            "dataset_version": "research-v1",
            "scenario": scenario,
            "label": label,
            "label_evidence_ref": evidence or f"evidence-{sample_id}",
            "authorization_record_ref": "authorization-reviewed",
            "environment_ref": f"env-{sample_id}",
            "time_window_ref": f"window-{sample_id}",
            "independently_reviewed": reviewed,
            "features": {
                "deviation_score": 0.2,
                "corroborating_signal_count": 1,
                "repeated_observations": 2,
                "baseline_sample_count": 25,
            },
        }
    )


def test_balanced_fully_reviewed_dataset_has_no_quality_warnings():
    report = audit_governed_dataset([
        record("a", "confirmed_benign"),
        record("b", "confirmed_incident", scenario="dns_resolver_change"),
    ])
    assert report.sample_count == 2
    assert report.class_imbalance_ratio == 1.0
    assert report.scenario_counts == {
        "arp_identity_change": 1,
        "dns_resolver_change": 1,
    }
    assert report.ready_for_human_review
    assert report.training_eligible is False
    assert report.warnings == ()


def test_audit_flags_uncertain_unreviewed_and_conflicting_labels():
    report = audit_governed_dataset([
        record("a", "confirmed_benign", evidence="same-evidence"),
        record("b", "confirmed_incident", evidence="same-evidence", reviewed=False),
        record("c", "uncertain"),
    ])
    assert report.unreviewed_count == 1
    assert report.uncertain_count == 1
    assert report.conflicting_evidence_refs == ("same-evidence",)
    assert not report.ready_for_human_review
    # Dataset diagnostics must never grant training eligibility, even on failure paths.
    assert report.training_eligible is False
    assert len(report.warnings) == 3


def test_audit_warns_when_confirmed_class_is_missing():
    report = audit_governed_dataset([
        record("a", "confirmed_benign"),
        record("b", "confirmed_benign"),
    ])
    assert report.class_imbalance_ratio is None
    assert any("both confirmed classes" in warning for warning in report.warnings)


def test_audit_warns_for_severe_class_imbalance():
    rows = [record(f"b{i}", "confirmed_benign") for i in range(6)]
    rows.append(record("incident", "confirmed_incident"))
    report = audit_governed_dataset(rows)
    assert report.class_imbalance_ratio == 6.0
    assert any("imbalanced" in warning for warning in report.warnings)


def test_audit_rejects_empty_or_duplicate_sample_ids():
    row = record("same", "confirmed_benign")
    with pytest.raises(ValueError, match="at least one"):
        audit_governed_dataset([])
    with pytest.raises(ValueError, match="unique"):
        audit_governed_dataset([row, row])
