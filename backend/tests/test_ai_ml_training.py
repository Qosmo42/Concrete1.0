from dataclasses import replace

import pytest

from app.ai_dataset_contract import GovernedDatasetRecord
from app.ai_dataset_split import DatasetSplit
from app.ai_ml_training import (
    LogisticModel,
    evaluate_logistic_baseline,
    evaluate_weighted_rule_baseline,
    compare_baselines_on_holdout,
    evaluate_validation_and_holdout,
    predict_incident_score,
    train_logistic_baseline,
)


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


def test_trains_deterministic_logistic_model_from_train_only():
    split = fixture()
    first = train_logistic_baseline(split)
    second = train_logistic_baseline(split)
    assert first == second
    assert first.training_sample_count == 4
    assert first.excluded_uncertain_count == 1
    assert len(first.weights) == 4


def test_scores_are_bounded_and_separate_classes_on_simple_fixture():
    split = fixture()
    model = train_logistic_baseline(split)
    benign = predict_incident_score(model, split.holdout[0])
    incident = predict_incident_score(model, split.holdout[1])
    assert 0.0 <= benign <= 1.0
    assert 0.0 <= incident <= 1.0
    assert incident > benign


def test_validation_and_holdout_are_evaluated_without_refitting():
    split = fixture()
    model = train_logistic_baseline(split)
    before = model
    validation, holdout = evaluate_validation_and_holdout(model, split)
    assert model == before
    assert validation.sample_count == 2
    assert holdout.sample_count == 2
    assert validation.true_positive + validation.false_positive + validation.true_negative + validation.false_negative == 2
    assert holdout.true_positive + holdout.false_positive + holdout.true_negative + holdout.false_negative == 2


def test_evaluation_excludes_uncertain_labels_and_reports_count():
    split = fixture()
    model = train_logistic_baseline(split)
    metrics = evaluate_logistic_baseline(model, split.train)
    assert metrics.sample_count == 4
    assert metrics.excluded_uncertain_count == 1


def test_training_rejects_single_class_and_bad_hyperparameters():
    split = fixture()
    one_class = DatasetSplit(
        train=split.train[:2], validation=split.validation, holdout=split.holdout
    )
    with pytest.raises(ValueError, match="both confirmed classes"):
        train_logistic_baseline(one_class)
    with pytest.raises(ValueError, match="learning_rate"):
        train_logistic_baseline(split, learning_rate=0)
    with pytest.raises(ValueError, match="learning_rate"):
        train_logistic_baseline(split, learning_rate=True)
    with pytest.raises(ValueError, match="iterations"):
        train_logistic_baseline(split, iterations=2)
    with pytest.raises(ValueError, match="l2_penalty"):
        train_logistic_baseline(split, l2_penalty=float("nan"))
    with pytest.raises(ValueError, match="l2_penalty"):
        train_logistic_baseline(split, l2_penalty=False)


def test_evaluation_rejects_invalid_threshold_and_empty_partition():
    split = fixture()
    model = train_logistic_baseline(split)
    with pytest.raises(ValueError, match="threshold"):
        evaluate_logistic_baseline(model, split.holdout, review_threshold=2)
    with pytest.raises(ValueError, match="threshold"):
        evaluate_logistic_baseline(model, split.holdout, review_threshold=True)
    with pytest.raises(ValueError, match="confirmed label"):
        evaluate_logistic_baseline(model, ())



def test_weighted_rule_and_logistic_are_compared_on_identical_holdout():
    split = fixture()
    model = train_logistic_baseline(split)
    report = compare_baselines_on_holdout(model, split, review_threshold=0.5)
    assert report.holdout_is_independent
    assert report.review_threshold == 0.5
    assert report.logistic.sample_count == report.weighted_rule.sample_count == 2
    assert report.logistic.excluded_uncertain_count == 0
    assert report.weighted_rule.excluded_uncertain_count == 0
    assert (
        report.logistic.true_positive
        + report.logistic.false_positive
        + report.logistic.true_negative
        + report.logistic.false_negative
        == 2
    )
    assert (
        report.weighted_rule.true_positive
        + report.weighted_rule.false_positive
        + report.weighted_rule.true_negative
        + report.weighted_rule.false_negative
        == 2
    )


def test_weighted_rule_baseline_excludes_uncertain_and_validates_threshold():
    split = fixture()
    metrics = evaluate_weighted_rule_baseline(split.train)
    assert metrics.sample_count == 4
    assert metrics.excluded_uncertain_count == 1
    with pytest.raises(ValueError, match="threshold"):
        evaluate_weighted_rule_baseline(split.holdout, review_threshold=float("nan"))
    with pytest.raises(ValueError, match="threshold"):
        evaluate_weighted_rule_baseline(split.holdout, review_threshold=False)


def test_holdout_comparison_rejects_environment_leakage_between_partitions():
    split = fixture()
    leaking_holdout = (
        row("h1", "confirmed_benign", "train-a", 0.06, 0, 1),
        split.holdout[1],
    )
    leaking = DatasetSplit(
        train=split.train,
        validation=split.validation,
        holdout=leaking_holdout,
    )
    model = train_logistic_baseline(split)
    with pytest.raises(ValueError, match="environment groups"):
        compare_baselines_on_holdout(model, leaking)


def test_validation_evaluation_rejects_reused_sample_ids_across_partitions():
    split = fixture()
    duplicated_validation = (split.train[0], split.validation[1])
    leaking = DatasetSplit(
        train=split.train,
        validation=duplicated_validation,
        holdout=split.holdout,
    )
    model = train_logistic_baseline(split)
    with pytest.raises(ValueError, match="sample IDs"):
        evaluate_validation_and_holdout(model, leaking)



def test_prediction_rejects_malformed_model_dimensions_and_nonfinite_parameters():
    split = fixture()
    model = train_logistic_baseline(split)
    short_weights = replace(model, weights=model.weights[:-1])
    with pytest.raises(ValueError, match="dimensions"):
        predict_incident_score(short_weights, split.holdout[0])

    nonfinite_scale = replace(model, scales=(float("nan"), *model.scales[1:]))
    with pytest.raises(ValueError, match="finite numeric"):
        predict_incident_score(nonfinite_scale, split.holdout[0])

    zero_scale = replace(model, scales=(0.0, *model.scales[1:]))
    with pytest.raises(ValueError, match="greater than zero"):
        predict_incident_score(zero_scale, split.holdout[0])


def test_training_rejects_environment_leakage_before_fitting():
    split = fixture()
    leaking = DatasetSplit(
        train=split.train,
        validation=(row("v3", "confirmed_benign", "train-a", 0.08, 0, 1),),
        holdout=split.holdout,
    )
    with pytest.raises(ValueError, match="environment groups"):
        train_logistic_baseline(leaking)
