"""End-to-end tests for the 16-task benchmark suite, CLI, and Lean 4 AxiomAudit."""

from __future__ import annotations

import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

from compositional_grid_synth import get_benchmark_suite, run_benchmark
from compositional_grid_synth.cli import main


def test_benchmark_suite_structure() -> None:
    suite = get_benchmark_suite()
    assert len(suite) == 16
    depths = {t.target_depth for t in suite}
    assert depths == {2, 3, 4}
    for task in suite:
        assert len(task.train_demos) >= 3
        assert len(task.test_pairs) >= 2
        assert "\u2014" not in task.description


def test_16_of_16_heldout_recovery_and_15x_pruning_reduction() -> None:
    report = run_benchmark(mode="pruned_mdl", include_unpruned_baseline=True)
    assert report.total_tasks == 16
    assert report.train_solved_count == 16
    assert report.test_exact_count == 16
    assert report.overall_reduction_factor is not None
    assert report.overall_reduction_factor >= 15.0

    # Also verify PUCB/MCTS recovers 16/16 held-out test tasks with >= 15x reduction
    mcts_report = run_benchmark(mode="pucb_mcts", include_unpruned_baseline=False)
    assert mcts_report.train_solved_count == 16
    assert mcts_report.test_exact_count == 16
    assert report.total_unpruned_evaluations is not None
    mcts_reduction = report.total_unpruned_evaluations / max(
        1, mcts_report.total_pruned_evaluations
    )
    assert mcts_reduction >= 15.0


def test_cli_json_and_text_modes(capsys: pytest.CaptureFixture[str]) -> None:
    rc_json = main(["--benchmark", "bbox_extract_and_rotate", "--json"])
    assert rc_json == 0
    captured_json = capsys.readouterr().out
    payload = json.loads(captured_json)
    assert payload["test_exact_count"] == 1
    assert payload["total_tasks"] == 1

    rc_text = main(
        ["--benchmark", "color_isolate_and_tile", "--mode", "pucb_mcts", "--no-baseline"]
    )
    assert rc_text == 0
    captured_text = capsys.readouterr().out
    assert "PASS" in captured_text
    assert "color_isolate_and_tile" in captured_text


def test_no_em_dashes_across_repository() -> None:
    repo_root = Path(__file__).resolve().parents[1]
    checked_suffixes = {".py", ".lean", ".md", ".toml", ".yml", ".yaml", ".cff"}
    for path in repo_root.rglob("*"):
        if any(
            part in {".venv", ".lake", ".git", ".mypy_cache", ".pytest_cache", ".ruff_cache"}
            for part in path.parts
        ):
            continue
        if path.is_file() and path.suffix in checked_suffixes:
            text = path.read_text(encoding="utf-8")
            assert "\u2014" not in text, f"Forbidden em-dash found in {path}"


def test_lean4_proof_kernel_and_zero_classical_axioms() -> None:
    lake_exe = shutil.which("lake")
    if lake_exe is None:
        elan_lake = Path.home() / ".elan" / "bin" / "lake"
        elan_lake_exe = Path.home() / ".elan" / "bin" / "lake.exe"
        if elan_lake_exe.exists():
            lake_exe = str(elan_lake_exe)
        elif elan_lake.exists():
            lake_exe = str(elan_lake)
    if lake_exe is None:
        pytest.skip("Lean 4 lake toolchain not found on PATH")

    repo_root = Path(__file__).resolve().parents[1]
    proc = subprocess.run(
        [lake_exe, "env", "lean", "CompositionalGridSynth/AxiomAudit.lean"],
        cwd=repo_root,
        capture_output=True,
        text=True,
        check=False,
    )
    output = proc.stdout + "\n" + proc.stderr
    assert proc.returncode == 0, f"AxiomAudit failed:\n{output}"
    assert "sorryAx" not in output
    assert "Classical.choice" not in output
    theorem_lines = re.findall(r"^'CompositionalGridSynth\.", output, flags=re.MULTILINE)
    assert len(theorem_lines) == 158
