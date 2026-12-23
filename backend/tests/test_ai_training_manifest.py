import pytest

from app.ai_dataset_contract import GovernedDatasetRecord
from app.ai_dataset_split import split_governed_dataset
from app.ai_training_manifest import create_training_run_manifest


def record(sample_id, environment, window):
    return GovernedDatasetRecord.model_validate({
        "schema_version": "1.0",
        "sample_id": sample_id,
        "dataset_version": "research-v1",
        "scenario": "arp_identity_change",
        "label": "confirmed_benign",
        "label_evidence_ref": f"evidence-{sample_id}",
        "authorization_record_ref": "authorization-reviewed",
        "environment_ref": environment,
        "time_window_ref": window,
        "independently_reviewed": True,
        "features": {
            "deviation_score": 0.2,
            "corroborating_signal_count": 1,
            "repeated_observations": 2,
            "baseline_sample_count": 25,
        },
    })


def fixture_split():
    return split_governed_dataset([
        record("a", "env-a", "window-a"),
        record("b", "env-b", "window-b"),
        record("c", "env-c", "window-c"),
        record("d", "env-d", "window-d"),
        record("e", "env-e", "window-e"),
        record("f", "env-f", "window-f"),
    ])


def build(split, config=None, seed=2026):
    return create_training_run_manifest(
        dataset_id="authorized-study",
        dataset_version="research-v1",
        feature_contract_version="1.0",
        algorithm_id="baseline-candidate",
        random_seed=seed,
        split=split,
        configuration=config or {"learning_rate": 0.01, "epochs": 20},
    )


def test_manifest_is_deterministic_and_contains_only_counts_and_fingerprints():
    split = fixture_split()
    first = build(split)
    second = build(split)
    assert first == second
    assert len(first.run_fingerprint) == 64
    assert first.train_sample_count + first.validation_sample_count + first.holdout_sample_count == 6
    assert not hasattr(first, "features")
    assert not hasattr(first, "sample_ids")


def test_manifest_changes_when_configuration_seed_or_split_changes():
    split = fixture_split()
    base = build(split)
    assert build(split, {"learning_rate": 0.02, "epochs": 20}).run_fingerprint != base.run_fingerprint
    assert build(split, seed=99).run_fingerprint != base.run_fingerprint


def test_manifest_rejects_bad_identifiers_seed_and_non_json_configuration():
    split = fixture_split()
    with pytest.raises(ValueError, match="identifiers"):
        create_training_run_manifest(
            dataset_id="", dataset_version="v1", feature_contract_version="1.0",
            algorithm_id="candidate", random_seed=1, split=split, configuration={},
        )
    with pytest.raises(ValueError, match="integer"):
        build(split, seed=True)
    with pytest.raises(ValueError, match="finite JSON"):
        build(split, {"threshold": float("nan")})


def test_manifest_rejects_empty_partition():
    split = fixture_split()
    from app.ai_dataset_split import DatasetSplit
    empty = DatasetSplit(train=(), validation=split.validation, holdout=split.holdout)
    with pytest.raises(ValueError, match="non-empty"):
        build(empty)


def test_manifest_rejects_records_from_another_dataset_version():
    split = fixture_split()
    with pytest.raises(ValueError, match="declared dataset_version"):
        create_training_run_manifest(
            dataset_id="authorized-study",
            dataset_version="different-version",
            feature_contract_version="1.0",
            algorithm_id="baseline-candidate",
            random_seed=1,
            split=split,
            configuration={},
        )
