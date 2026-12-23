import pytest

from app.ai_dataset_contract import GovernedDatasetRecord
from app.ai_dataset_split import split_governed_dataset


def record(sample_id, environment, window):
    return GovernedDatasetRecord.model_validate(
        {
            "schema_version": "1.0",
            "sample_id": sample_id,
            "dataset_version": "research-v1",
            "scenario": "arp_identity_change",
            "label": "confirmed_benign",
            "label_evidence_ref": f"annotation-{sample_id}",
            "authorization_record_ref": "permission-reviewed",
            "environment_ref": environment,
            "time_window_ref": window,
            "independently_reviewed": True,
            "features": {
                "deviation_score": 0.2,
                "corroborating_signal_count": 1,
                "repeated_observations": 2,
                "baseline_sample_count": 25,
            },
        }
    )


def test_split_is_deterministic_and_keeps_environment_and_time_groups_together():
    rows = [
        record("a", "env-a", "window-a"),
        record("b", "env-a", "window-b"),
        record("c", "env-c", "window-c"),
        record("d", "env-d", "window-d"),
        record("e", "env-e", "window-e"),
        record("f", "env-f", "window-f"),
    ]

    first = split_governed_dataset(rows)
    second = split_governed_dataset(rows)
    assert first == second

    partitions = first.as_dict()
    assert all(partitions.values())
    assert sum(map(len, partitions.values())) == len(rows)

    environment_partition = {}
    window_partition = {}
    for partition_name, partition_rows in partitions.items():
        for row in partition_rows:
            assert row.environment_ref not in environment_partition or (
                environment_partition[row.environment_ref] == partition_name
            )
            assert row.time_window_ref not in window_partition or (
                window_partition[row.time_window_ref] == partition_name
            )
            environment_partition[row.environment_ref] = partition_name
            window_partition[row.time_window_ref] = partition_name


def test_partition_output_is_stable_when_input_order_changes():
    rows = [
        record("b", "env-a", "window-a"),
        record("a", "env-a", "window-b"),
        record("c", "env-c", "window-c"),
        record("d", "env-d", "window-d"),
        record("e", "env-e", "window-e"),
        record("f", "env-f", "window-f"),
    ]

    forward = split_governed_dataset(rows)
    reversed_input = split_governed_dataset(list(reversed(rows)))

    assert forward == reversed_input


def test_shared_time_window_joins_different_environments_into_one_group():
    rows = [
        record("a", "env-a", "shared-window"),
        record("b", "env-b", "shared-window"),
        record("c", "env-c", "window-c"),
        record("d", "env-d", "window-d"),
    ]
    split = split_governed_dataset(rows)
    partition_of = {
        row.sample_id: name
        for name, partition in split.as_dict().items()
        for row in partition
    }
    assert partition_of["a"] == partition_of["b"]


def test_transitive_environment_time_links_stay_in_one_partition():
    # a and b share a time window; b and c share an environment.
    # Therefore all three must remain together even though a and c share no key.
    rows = [
        record("a", "env-a", "shared-window"),
        record("b", "env-b", "shared-window"),
        record("c", "env-b", "window-c"),
        record("d", "env-d", "window-d"),
        record("e", "env-e", "window-e"),
    ]

    split = split_governed_dataset(rows)
    partition_of = {
        row.sample_id: name
        for name, partition in split.as_dict().items()
        for row in partition
    }

    assert partition_of["a"] == partition_of["b"] == partition_of["c"]
    assert set(partition_of) == {"a", "b", "c", "d", "e"}


def test_split_rejects_too_few_independent_groups():
    rows = [
        record("a", "same-env", "window-a"),
        record("b", "same-env", "window-b"),
        record("c", "same-env", "window-c"),
    ]
    with pytest.raises(ValueError, match="three independent"):
        split_governed_dataset(rows)


def test_split_rejects_duplicate_sample_ids():
    row = record("a", "env-a", "window-a")
    with pytest.raises(ValueError, match="unique"):
        split_governed_dataset([row, row])


@pytest.mark.parametrize(
    "ratios",
    [
        (0.8, 0.1, 0.2),
        (1.0, 0.0, 0.0),
        (0.7, -0.1, 0.4),
    ],
)
def test_split_rejects_invalid_ratios(ratios):
    rows = [
        record("a", "env-a", "window-a"),
        record("b", "env-b", "window-b"),
        record("c", "env-c", "window-c"),
    ]
    with pytest.raises(ValueError):
        split_governed_dataset(
            rows,
            train_ratio=ratios[0],
            validation_ratio=ratios[1],
            holdout_ratio=ratios[2],
        )



@pytest.mark.parametrize(
    "ratio",
    [float("nan"), float("inf"), float("-inf"), True, "0.7"],
)
def test_split_rejects_non_finite_or_non_numeric_ratios(ratio):
    rows = [
        record("a", "env-a", "window-a"),
        record("b", "env-b", "window-b"),
        record("c", "env-c", "window-c"),
    ]
    with pytest.raises(ValueError, match="finite number"):
        split_governed_dataset(rows, train_ratio=ratio)
