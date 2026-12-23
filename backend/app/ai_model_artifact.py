"""Strict JSON serialization for offline research model artifacts.

Artifacts contain only the four allow-listed model coefficients and aggregate
training metadata. JSON is used instead of pickle to avoid executable
deserialization. The SHA-256 digest detects accidental modification; it is not
a signature or proof of trusted origin.
"""
from __future__ import annotations

from hashlib import sha256
import json
import math
from pathlib import Path
from typing import Any

from .ai_ml_training import FEATURE_NAMES, LogisticModel

ARTIFACT_SCHEMA_VERSION = "1.0"
MAX_ARTIFACT_BYTES = 64 * 1024


def _canonical(value: Any) -> str:
    try:
        return json.dumps(
            value, sort_keys=True, separators=(",", ":"),
            ensure_ascii=True, allow_nan=False,
        )
    except (TypeError, ValueError) as exc:
        raise ValueError("model artifact must contain strict finite JSON") from exc


def _model_payload(model: LogisticModel) -> dict[str, Any]:
    if not isinstance(model, LogisticModel):
        raise ValueError("a validated logistic model is required")
    if model.feature_names != FEATURE_NAMES:
        raise ValueError("model feature contract does not match this implementation")
    if not (
        len(model.means) == len(model.scales) == len(model.weights) == len(FEATURE_NAMES)
    ):
        raise ValueError("model parameter dimensions are invalid")
    numeric = (*model.means, *model.scales, *model.weights, model.bias)
    if any(isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value) for value in numeric):
        raise ValueError("model parameters must be finite")
    if any(value <= 0 for value in model.scales):
        raise ValueError("model scales must be positive")
    for name, value in (
        ("training_sample_count", model.training_sample_count),
        ("excluded_uncertain_count", model.excluded_uncertain_count),
        ("iterations", model.iterations),
    ):
        if isinstance(value, bool) or not isinstance(value, int) or value < 0:
            raise ValueError(f"{name} must be a non-negative integer")
    if model.training_sample_count < 2 or model.iterations < 10:
        raise ValueError("model training metadata is outside supported bounds")
    return {
        "feature_names": list(model.feature_names),
        "means": list(model.means),
        "scales": list(model.scales),
        "weights": list(model.weights),
        "bias": model.bias,
        "training_sample_count": model.training_sample_count,
        "excluded_uncertain_count": model.excluded_uncertain_count,
        "iterations": model.iterations,
    }


def export_model_artifact(model: LogisticModel) -> str:
    """Return a deterministic, integrity-checked JSON model artifact."""
    payload = _model_payload(model)
    digest = sha256(_canonical(payload).encode("utf-8")).hexdigest()
    artifact = {
        "schema_version": ARTIFACT_SCHEMA_VERSION,
        "artifact_type": "research_only_logistic_metadata_baseline",
        "operationally_validated": False,
        "model_sha256": digest,
        "model": payload,
    }
    encoded = _canonical(artifact)
    if len(encoded.encode("utf-8")) > MAX_ARTIFACT_BYTES:
        raise ValueError("model artifact exceeds the maximum size")
    return encoded


def load_model_artifact(json_text: str) -> LogisticModel:
    """Validate a JSON artifact and reconstruct its non-executable model data."""
    if not isinstance(json_text, str):
        raise ValueError("model artifact must be supplied as text")
    try:
        encoded_text = json_text.encode("utf-8")
    except UnicodeEncodeError as exc:
        raise ValueError("model artifact must contain valid UTF-8 text") from exc
    if len(encoded_text) > MAX_ARTIFACT_BYTES:
        raise ValueError("model artifact exceeds the maximum size")

    def reject_duplicates(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
        result: dict[str, Any] = {}
        for key, value in pairs:
            if key in result:
                raise ValueError("duplicate JSON keys are not allowed")
            result[key] = value
        return result

    try:
        envelope = json.loads(
            json_text,
            object_pairs_hook=reject_duplicates,
            parse_constant=lambda value: (_ for _ in ()).throw(
                ValueError("non-finite JSON values are not allowed")
            ),
        )
    except (json.JSONDecodeError, UnicodeEncodeError) as exc:
        raise ValueError("model artifact is not valid JSON") from exc

    if not isinstance(envelope, dict) or set(envelope) != {
        "schema_version", "artifact_type", "operationally_validated",
        "model_sha256", "model",
    }:
        raise ValueError("model artifact envelope is invalid")
    if envelope["schema_version"] != ARTIFACT_SCHEMA_VERSION:
        raise ValueError("unsupported model artifact schema")
    if envelope["artifact_type"] != "research_only_logistic_metadata_baseline":
        raise ValueError("unsupported model artifact type")
    if envelope["operationally_validated"] is not False:
        raise ValueError("research artifact cannot claim operational validation")

    payload = envelope["model"]
    required = {
        "feature_names", "means", "scales", "weights", "bias",
        "training_sample_count", "excluded_uncertain_count", "iterations",
    }
    if not isinstance(payload, dict) or set(payload) != required:
        raise ValueError("model parameter schema is invalid")
    digest = envelope["model_sha256"]
    if (
        not isinstance(digest, str) or len(digest) != 64
        or any(char not in "0123456789abcdef" for char in digest)
    ):
        raise ValueError("model digest is malformed")
    if sha256(_canonical(payload).encode("utf-8")).hexdigest() != digest:
        raise ValueError("model artifact integrity check failed")

    try:
        model = LogisticModel(
            feature_names=tuple(payload["feature_names"]),
            means=tuple(payload["means"]),
            scales=tuple(payload["scales"]),
            weights=tuple(payload["weights"]),
            bias=payload["bias"],
            training_sample_count=payload["training_sample_count"],
            excluded_uncertain_count=payload["excluded_uncertain_count"],
            iterations=payload["iterations"],
        )
    except (TypeError, ValueError) as exc:
        raise ValueError("model parameters are malformed") from exc
    _model_payload(model)
    return model


def save_model_artifact(model: LogisticModel, path: str | Path) -> str:
    """Write a validated artifact to a caller-selected local path."""
    target = Path(path)
    encoded = export_model_artifact(model)
    target.write_text(encoded + "\n", encoding="utf-8")
    return sha256(encoded.encode("utf-8")).hexdigest()


def load_model_artifact_file(path: str | Path) -> LogisticModel:
    """Read a local JSON model artifact with strict schema and digest checks."""
    target = Path(path)
    if target.stat().st_size > MAX_ARTIFACT_BYTES + 1:
        raise ValueError("model artifact exceeds the maximum size")
    try:
        content = target.read_text(encoding="utf-8")
    except UnicodeDecodeError as exc:
        raise ValueError("model artifact file must contain valid UTF-8 text") from exc
    return load_model_artifact(content)


__all__ = [
    "ARTIFACT_SCHEMA_VERSION", "MAX_ARTIFACT_BYTES",
    "export_model_artifact", "load_model_artifact",
    "save_model_artifact", "load_model_artifact_file",
]
