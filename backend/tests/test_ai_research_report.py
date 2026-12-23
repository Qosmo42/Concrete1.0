from dataclasses import replace

import pytest

from app.ai_dataset_contract import GovernedDatasetRecord
from app.ai_dataset_split import DatasetSplit
from app.ai_ml_training import train_logistic_baseline
from app.ai_research_report import build_ai_research_evaluation_report
from app.ai_training_manifest import create_training_run_manifest


def row(sample_id, label, env, deviation, corroboration, repeated, baseline=50):
    return GovernedDatasetRecord.model_validate({
        "schema_version": "1.0",
        "sample_id": sample_id,
        "dataset_version": "ml-fixture-v1",
        "scenario": "arp_identity_change",
        "label": label,
        "label_evidence_ref": f"evidence-{sample_id}",
        "authorization_record_ref": "authorized-fixture",
        "environment_ref": env,
        "time_window_ref": f"window-{sample_id}",
        "independently_reviewed": True,
        "features": {
            "deviation_score": deviation,
            "corroborating_signal_count": corroboration,
            "repeated_observations": repeated,
            "baseline_sample_count": baseline,
        },
    })


def fixture():
    train = (
        row("t1", "confirmed_benign", "train-a", 0.05, 0, 1),
        row("t2", "confirmed_benign", "train-b", 0.10, 1, 2),
        row("t3", "confirmed_incident", "train-c", 0.90, 8, 30),
        row("t4", "confirmed_incident", "train-d", 0.80, 6, 25),
        row("t5", "uncertain", "train-e", 0.50, 2, 5),
    )
    validation = (
        row("v1", "confirmed_benign", "val-a", 0.08, 0, 1),
        row("v2", "confirmed_incident", "val-b", 0.85, 7, 28),
    )
    holdout = (
        row("h1", "confirmed_benign", "hold-a", 0.06, 0, 1),
        row("h2", "confirmed_incident", "hold-b", 0.88, 8, 32),
    )
    return DatasetSplit(train=train, validation=validation, holdout=holdout)


def manifest_for(split):
    return create_training_run_manifest(
        dataset_id="offline-fixture",
        dataset_version="ml-fixture-v1",
        feature_contract_version="1.0",
        algorithm_id="logistic-baseline-v1",
        random_seed=17,
        split=split,
        configuration={"learning_rate": 0.05, "iterations": 1200},
    )


def test_unified_report_contains_paired_metrics_and_no_raw_records():
    split = fixture()
    model = train_logistic_baseline(split)
    report = build_ai_research_evaluation_report(
        model=model, split=split, manifest=manifest_for(split), review_threshold=0.5
    )
    payload = report.to_dict()
    assert payload["dataset_id"] == "offline-fixture"
    assert payload["holdout_comparison"]["holdout_is_independent"] is True
    assert payload["holdout_comparison"]["logistic"]["sample_count"] == 2
    assert payload["holdout_comparison"]["weighted_rule"]["sample_count"] == 2
    assert payload["validation_logistic"]["sample_count"] == 2
    assert payload["operationally_validated"] is False
    assert payload["evaluation_scope"] == "authorized_metadata_research_only"
    assert "h1" not in str(payload)
    assert "features" not in payload


def test_unified_report_rejects_manifest_partition_count_mismatch():
    split = fixture()
    model = train_logistic_baseline(split)
    original = manifest_for(split)
    wrong = original.__class__(
        **{**original.__dict__, "holdout_sample_count": original.holdout_sample_count + 1}
    )
    with pytest.raises(ValueError, match="partition counts"):
        build_ai_research_evaluation_report(model=model, split=split, manifest=wrong)


def test_unified_report_rejects_invalid_threshold():
    split = fixture()
    model = train_logistic_baseline(split)
    with pytest.raises(ValueError, match="review_threshold"):
        build_ai_research_evaluation_report(
            model=model, split=split, manifest=manifest_for(split), review_threshold=float("nan")
        )



def test_unified_report_rejects_split_fingerprint_mismatch():
    split = fixture()
    model = train_logistic_baseline(split)
    manifest = manifest_for(split)
    changed_train = (split.train[0].model_copy(update={"sample_id": "changed-id"}),) + split.train[1:]
    changed = DatasetSplit(
        train=changed_train,
        validation=split.validation,
        holdout=split.holdout,
    )
    with pytest.raises(ValueError, match="split fingerprint"):
        build_ai_research_evaluation_report(model=model, split=changed, manifest=manifest)


def test_unified_report_rejects_model_training_count_mismatch():
    split = fixture()
    model = train_logistic_baseline(split)
    inconsistent_model = replace(model, training_sample_count=model.training_sample_count + 1)
    with pytest.raises(ValueError, match="model training counts"):
        build_ai_research_evaluation_report(
            model=inconsistent_model, split=split, manifest=manifest_for(split)
        )


def test_unified_report_rejects_dataset_version_mismatch():
    split = fixture()
    model = train_logistic_baseline(split)
    manifest = manifest_for(split)
    changed_train = (
        split.train[0].model_copy(update={"dataset_version": "different-version"}),
    ) + split.train[1:]
    changed = DatasetSplit(
        train=changed_train,
        validation=split.validation,
        holdout=split.holdout,
    )
    with pytest.raises(ValueError, match="dataset version"):
        build_ai_research_evaluation_report(model=model, split=changed, manifest=manifest)



def test_unified_report_rejects_non_finite_model_parameters():
    split = fixture()
    model = train_logistic_baseline(split)
    malformed = replace(model, weights=(float("nan"),) + model.weights[1:])
    with pytest.raises(ValueError, match="model parameters"):
        build_ai_research_evaluation_report(
            model=malformed, split=split, manifest=manifest_for(split)
        )


def test_unified_report_rejects_model_feature_shape_mismatch():
    split = fixture()
    model = train_logistic_baseline(split)
    malformed = replace(model, weights=model.weights[:-1])
    with pytest.raises(ValueError, match="model parameters"):
        build_ai_research_evaluation_report(
            model=malformed, split=split, manifest=manifest_for(split)
        )
