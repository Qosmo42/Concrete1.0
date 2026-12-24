"""End-to-end smoke test on a tiny random model built locally. Needs torch/transformers/peft."""
import json
import subprocess
import sys
from pathlib import Path

import pytest

pytest.importorskip("torch")
pytest.importorskip("peft")


def test_train_merge(tmp_path):
    model = tmp_path / "tiny"
    subprocess.run([sys.executable, str(Path(__file__).parent / "make_tiny_model.py"), str(model)], check=True)
    data = tmp_path / "d.jsonl"
    data.write_text("\n".join(json.dumps({"instruction": "reverse", "input": w, "output": w[::-1]})
                              for w in [f"word{i}" for i in range(40)]))
    from specforge.train import run

    meta = run(str(model), str(data), str(tmp_path / "run"), overrides={"epochs": 1}, n_samples=1, merge=True)
    assert meta["verdict"] in {"improved", "no-gain"}
    assert (tmp_path / "run" / "adapter" / "adapter_config.json").exists()
    assert (tmp_path / "run" / "merged" / "config.json").exists()
    assert (tmp_path / "run" / "report.md").exists()
