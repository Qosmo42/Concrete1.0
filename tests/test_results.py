import json

import pytest

from anirank.settings import EXPERIMENT, RESULTS


def test_full_run():
    file = RESULTS
    if not file.exists():
        pytest.skip("Run python -m tools.train for full dataset checks")
    data = json.loads(file.read_text())
    profile = data["profile"]
    assert profile["train"] + profile["test"] == profile["clean"] >= 1_000_000
    assert len(data["metrics"]) == 4
    assert len(data["picks"]) == EXPERIMENT["max_users"]
    assert len({b["rows"] for b in data["benchmark"] if b["seconds"] > 0}) == len(
        EXPERIMENT["benchmark_percentages"]
    )
    for model, row in data["metrics"].items():
        for metric in ("ndcg", "precision", "recall"):
            assert 0 <= row[metric] <= 1
        if model == "ALS":
            assert 0 <= row["mae"] <= row["rmse"] <= 9
        for lists in data["picks"].values():
            assert len(lists[model]) == EXPERIMENT["top_k"]
            assert (
                len({pick["anime_id"] for pick in lists[model]}) == EXPERIMENT["top_k"]
            )


def test_file_publication(tmp_path):
    from anirank.results import load_results, save_results

    path = tmp_path / "results.json"
    payload = {"name": "星", "metrics": {"ALS": {"mae": 0.9}}}
    save_results(payload, path)
    assert load_results(path) == payload
    with pytest.raises(ValueError):
        save_results({"invalid": float("nan")}, path)
    assert load_results(path) == payload
    assert list(tmp_path.iterdir()) == [path]
