"""Leakage-resistant splitting for governed dataset records.

Records sharing an environment OR a time window are kept in the same
partition. Connected components are assigned as indivisible groups so that
neither grouping key can cross train/validation/holdout boundaries.
"""
from __future__ import annotations

from dataclasses import dataclass
from hashlib import sha256
import math
from typing import Literal, Sequence

from .ai_dataset_contract import GovernedDatasetRecord


PartitionName = Literal["train", "validation", "holdout"]


@dataclass(frozen=True)
class DatasetSplit:
    train: tuple[GovernedDatasetRecord, ...]
    validation: tuple[GovernedDatasetRecord, ...]
    holdout: tuple[GovernedDatasetRecord, ...]

    def as_dict(self) -> dict[str, tuple[GovernedDatasetRecord, ...]]:
        return {
            "train": self.train,
            "validation": self.validation,
            "holdout": self.holdout,
        }


def split_governed_dataset(
    records: Sequence[GovernedDatasetRecord],
    *,
    train_ratio: float = 0.70,
    validation_ratio: float = 0.15,
    holdout_ratio: float = 0.15,
) -> DatasetSplit:
    """Split by connected environment/time groups, never by individual row.

    Any records sharing an environment_ref or time_window_ref are joined into
    one component. Components are deterministically assigned, largest first,
    to the partition with the greatest remaining target capacity.

    This is a conservative leakage guard, not a substitute for dataset review.
    """
    if not records:
        raise ValueError("at least one record is required")
    ratios = (train_ratio, validation_ratio, holdout_ratio)
    if any(
        isinstance(ratio, bool)
        or not isinstance(ratio, (int, float))
        or not math.isfinite(ratio)
        or ratio <= 0.0
        or ratio >= 1.0
        for ratio in ratios
    ):
        raise ValueError("each split ratio must be a finite number between 0 and 1")
    if abs(sum(ratios) - 1.0) > 1e-9:
        raise ValueError("split ratios must sum to 1.0")

    sample_ids = [record.sample_id for record in records]
    if len(sample_ids) != len(set(sample_ids)):
        raise ValueError("sample_id values must be unique")

    parent = list(range(len(records)))

    def find(index: int) -> int:
        while parent[index] != index:
            parent[index] = parent[parent[index]]
            index = parent[index]
        return index

    def union(left: int, right: int) -> None:
        left_root, right_root = find(left), find(right)
        if left_root != right_root:
            parent[right_root] = left_root

    first_by_environment: dict[str, int] = {}
    first_by_window: dict[str, int] = {}
    for index, record in enumerate(records):
        if record.environment_ref in first_by_environment:
            union(index, first_by_environment[record.environment_ref])
        else:
            first_by_environment[record.environment_ref] = index
        if record.time_window_ref in first_by_window:
            union(index, first_by_window[record.time_window_ref])
        else:
            first_by_window[record.time_window_ref] = index

    components: dict[int, list[GovernedDatasetRecord]] = {}
    for index, record in enumerate(records):
        components.setdefault(find(index), []).append(record)

    # Canonicalize row order inside each connected component so the returned
    # partitions are reproducible even when the input records are reordered.
    groups = [
        sorted(group, key=lambda record: record.sample_id)
        for group in components.values()
    ]
    if len(groups) < 3:
        raise ValueError(
            "at least three independent environment/time groups are required"
        )

    def stable_key(group: list[GovernedDatasetRecord]) -> str:
        identity = "|".join(sorted(record.sample_id for record in group))
        return sha256(identity.encode("utf-8")).hexdigest()

    groups.sort(key=lambda group: (-len(group), stable_key(group)))
    names: tuple[PartitionName, ...] = ("train", "validation", "holdout")
    targets = {
        "train": len(records) * train_ratio,
        "validation": len(records) * validation_ratio,
        "holdout": len(records) * holdout_ratio,
    }
    assigned: dict[PartitionName, list[GovernedDatasetRecord]] = {
        name: [] for name in names
    }

    # Seed one independent component into each partition, then balance sizes.
    for name, group in zip(names, groups[:3]):
        assigned[name].extend(group)
    for group in groups[3:]:
        name = max(
            names,
            key=lambda candidate: (
                targets[candidate] - len(assigned[candidate]),
                -names.index(candidate),
            ),
        )
        assigned[name].extend(group)

    return DatasetSplit(
        train=tuple(assigned["train"]),
        validation=tuple(assigned["validation"]),
        holdout=tuple(assigned["holdout"]),
    )


__all__ = ["DatasetSplit", "split_governed_dataset"]
