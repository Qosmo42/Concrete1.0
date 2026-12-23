"""Reproducible, privacy-minimized metadata for future training runs.

This module creates a deterministic run manifest only. It does not train,
serialize, or deploy a model and must never receive raw network payloads.
"""
from __future__ import annotations

from dataclasses import dataclass
from hashlib import sha256
import json
import math
from typing import Any

from .ai_dataset_split import DatasetSplit


@dataclass(frozen=True)
class TrainingRunManifest:
    dataset_id: str
    dataset_version: str
    feature_contract_version: str
    algorithm_id: str
    random_seed: int
    train_sample_count: int
    validation_sample_count: int
    holdout_sample_count: int
    split_fingerprint: str
    configuration_fingerprint: str
    run_fingerprint: str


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
        raise ValueError("configuration must contain finite JSON-compatible values") from exc


def create_training_run_manifest(
    *,
    dataset_id: str,
    dataset_version: str,
    feature_contract_version: str,
    algorithm_id: str,
    random_seed: int,
    split: DatasetSplit,
    configuration: dict[str, Any],
) -> TrainingRunManifest:
    """Fingerprint immutable run inputs without storing sample feature values."""
    required = {
        "dataset_id": dataset_id,
        "dataset_version": dataset_version,
        "feature_contract_version": feature_contract_version,
        "algorithm_id": algorithm_id,
    }
    if any(not isinstance(value, str) or not value.strip() for value in required.values()):
        raise ValueError("dataset, contract, and algorithm identifiers are required")
    if isinstance(random_seed, bool) or not isinstance(random_seed, int):
        raise ValueError("random_seed must be an integer")
    if not isinstance(configuration, dict):
        raise ValueError("configuration must be a JSON object")

    partitions = split.as_dict()
    if any(not partitions[name] for name in ("train", "validation", "holdout")):
        raise ValueError("train, validation, and holdout partitions must be non-empty")

    if any(
        record.dataset_version != dataset_version
        for records in partitions.values()
        for record in records
    ):
        raise ValueError("all split records must match the declared dataset_version")

    partition_ids = {
        name: sorted(record.sample_id for record in records)
        for name, records in partitions.items()
    }
    all_ids = [sample_id for ids in partition_ids.values() for sample_id in ids]
    if len(all_ids) != len(set(all_ids)):
        raise ValueError("sample IDs must be unique across all partitions")

    config_json = _canonical_json(configuration)
    split_json = _canonical_json(partition_ids)
    config_fingerprint = sha256(config_json.encode("utf-8")).hexdigest()
    split_fingerprint = sha256(split_json.encode("utf-8")).hexdigest()

    identity = {
        **required,
        "random_seed": random_seed,
        "split_fingerprint": split_fingerprint,
        "configuration_fingerprint": config_fingerprint,
    }
    run_fingerprint = sha256(_canonical_json(identity).encode("utf-8")).hexdigest()

    return TrainingRunManifest(
        dataset_id=dataset_id,
        dataset_version=dataset_version,
        feature_contract_version=feature_contract_version,
        algorithm_id=algorithm_id,
        random_seed=random_seed,
        train_sample_count=len(partition_ids["train"]),
        validation_sample_count=len(partition_ids["validation"]),
        holdout_sample_count=len(partition_ids["holdout"]),
        split_fingerprint=split_fingerprint,
        configuration_fingerprint=config_fingerprint,
        run_fingerprint=run_fingerprint,
    )


__all__ = ["TrainingRunManifest", "create_training_run_manifest"]
