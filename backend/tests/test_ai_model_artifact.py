import json

import pytest

from app.ai_model_artifact import (
    export_model_artifact,
    load_model_artifact,
    save_model_artifact,
    load_model_artifact_file,
)
from app.ai_ml_training import predict_incident_score, train_logistic_baseline
from test_ai_ml_training import fixture


def trained_model():
    return train_logistic_baseline(fixture())


def test_model_artifact_round_trip_preserves_scores_and_is_deterministic(tmp_path):
    model = trained_model()
    first = export_model_artifact(model)
    second = export_model_artifact(model)
    assert first == second

    restored = load_model_artifact(first)
    assert restored == model
    assert predict_incident_score(restored, fixture().holdout[1]) == predict_incident_score(
        model, fixture().holdout[1]
    )


def test_model_artifact_file_round_trip(tmp_path):
    target = tmp_path / "research-model.json"
    digest = save_model_artifact(trained_model(), target)
    assert len(digest) == 64
    assert load_model_artifact_file(target) == trained_model()


def test_model_artifact_detects_tampering():
    envelope = json.loads(export_model_artifact(trained_model()))
    envelope["model"]["bias"] += 1
    with pytest.raises(ValueError, match="integrity"):
        load_model_artifact(json.dumps(envelope))


def test_model_artifact_rejects_operational_claim():
    envelope = json.loads(export_model_artifact(trained_model()))
    envelope["operationally_validated"] = True
    with pytest.raises(ValueError, match="operational validation"):
        load_model_artifact(json.dumps(envelope))


def test_model_artifact_rejects_wrong_feature_contract():
    envelope = json.loads(export_model_artifact(trained_model()))
    envelope["model"]["feature_names"] = ["untrusted_feature"]
    from hashlib import sha256
    canonical = json.dumps(
        envelope["model"], sort_keys=True, separators=(",", ":"),
        ensure_ascii=True, allow_nan=False,
    )
    envelope["model_sha256"] = sha256(canonical.encode()).hexdigest()
    with pytest.raises(ValueError, match="feature contract"):
        load_model_artifact(json.dumps(envelope))


def test_model_artifact_rejects_duplicate_keys_and_non_finite_values():
    with pytest.raises(ValueError, match="duplicate"):
        load_model_artifact('{"schema_version":"1.0","schema_version":"1.0"}')
    with pytest.raises(ValueError, match="non-finite"):
        load_model_artifact('{"value":NaN}')


def test_model_artifact_rejects_non_finite_parameters():
    envelope = json.loads(export_model_artifact(trained_model()))
    envelope["model"]["bias"] = float("inf")
    with pytest.raises(ValueError, match="strict finite JSON"):
        # Strict exporter rejects NaN/Infinity before producing an artifact.
        from app.ai_model_artifact import _canonical
        _canonical(envelope)


def test_model_artifact_rejects_invalid_unicode_text():
    with pytest.raises(ValueError):
        load_model_artifact('"' + chr(0xD800) + '"')


def test_model_artifact_file_rejects_invalid_utf8(tmp_path):
    target = tmp_path / "invalid-utf8.json"
    target.write_bytes(bytes([0xFF, 0xFE]))
    with pytest.raises(ValueError):
        load_model_artifact_file(target)
