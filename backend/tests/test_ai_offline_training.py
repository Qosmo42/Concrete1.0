from dataclasses import replace

import pytest

from app.ai_dataset_contract import GovernedDatasetRecord
from app.ai_dataset_loader import LoadedGovernedDataset
from app.ai_offline_training import run_offline_training
from app.ai_report_export import verify_research_report_export


def governed_dataset(*, count=120, unreviewed_at=None):
    rows = []
    for index in range(count):
        incident = index % 2 == 1
        rows.append(
            GovernedDatasetRecord.model_validate(
                {
                    "schema_version": "1.0",
                    "sample_id": f"sample-{index:04d}",
                    "dataset_version": "authorized-fixture-v1",
                    "scenario": "arp_identity_change",
                    "label": "confirmed_incident" if incident else "confirmed_benign",
                    "label_evidence_ref": f"evidence-{index:04d}",
                    "authorization_record_ref": "reviewed-fixture-authorization",
                    "environment_ref": f"environment-{index:04d}",
                    "time_window_ref": f"window-{index:04d}",
                    "independently_reviewed": index != unreviewed_at,
                    "features": {
                        "deviation_score": 0.9 if incident else 0.1,
                        "corroborating_signal_count": 6 if incident else 0,
                        "repeated_observations": 8 if incident else 1,
                        "baseline_sample_count": 60,
                    },
                }
            )
        )
    return LoadedGovernedDataset(
        records=tuple(rows),
        source_format="jsonl",
        source_sha256="a" * 64,
        dataset_version="authorized-fixture-v1",
    )


def test_offline_training_pipeline_is_deterministic_and_exports_verified_report():
    dataset = governed_dataset()
    first = run_offline_training(dataset, dataset_id="fixture-dataset")
    second = run_offline_training(dataset, dataset_id="fixture-dataset")

    assert first.model == second.model
    assert first.manifest == second.manifest
    assert first.exported_report.json_text == second.exported_report.json_text
    assert first.model.training_sample_count == len(first.split.train)
    assert first.report.operationally_validated is False
    assert first.report.evaluation_scope == "authorized_metadata_research_only"

    verified = verify_research_report_export(first.exported_report.json_text)
    assert verified["dataset_id"] == "fixture-dataset"
    assert verified["operationally_validated"] is False
    assert "sample-0001" not in first.exported_report.json_text


def test_offline_training_rejects_unreviewed_records():
    with pytest.raises(ValueError, match="without independent review"):
        run_offline_training(
            governed_dataset(unreviewed_at=0),
            dataset_id="fixture-dataset",
        )


def test_offline_training_requires_dataset_identity():
    with pytest.raises(ValueError, match="dataset_id"):
        run_offline_training(governed_dataset(), dataset_id=" ")


def test_offline_training_rejects_dataset_without_confirmed_class_balance():
    dataset = governed_dataset(count=120)
    benign_only = tuple(
        record.model_copy(update={"label": "confirmed_benign"})
        for record in dataset.records
    )
    invalid = replace(dataset, records=benign_only)
    with pytest.raises(ValueError, match="both confirmed classes"):
        run_offline_training(invalid, dataset_id="fixture-dataset")



def test_run_fingerprint_changes_when_exact_dataset_source_changes():
    dataset = governed_dataset()
    original = run_offline_training(dataset, dataset_id="fixture-dataset")
    changed_source = replace(dataset, source_sha256="b" * 64)
    changed = run_offline_training(changed_source, dataset_id="fixture-dataset")

    assert original.manifest.split_fingerprint == changed.manifest.split_fingerprint
    assert original.manifest.configuration_fingerprint != changed.manifest.configuration_fingerprint
    assert original.manifest.run_fingerprint != changed.manifest.run_fingerprint


@pytest.mark.parametrize("digest", ["", "not-a-digest", "A" * 64, "a" * 63])
def test_offline_training_rejects_invalid_source_digest(digest):
    dataset = replace(governed_dataset(), source_sha256=digest)
    with pytest.raises(ValueError, match="source SHA-256"):
        run_offline_training(dataset, dataset_id="fixture-dataset")
