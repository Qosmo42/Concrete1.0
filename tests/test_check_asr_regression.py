"""Unit tests for Phase 6.1 CI ASR regression threshold enforcement."""

from __future__ import annotations

import json
from pathlib import Path

from tools.check_asr_regression import check_asr_regression


def _write_report(
    path: Path,
    *,
    wer: float,
    ent_recall: float,
    ent_f1: float,
    rtf: float,
) -> None:
    path.write_text(
        json.dumps(
            {
                "overall": {
                    "wer_after_normalizer": wer,
                    "rtf": rtf,
                    "entity_metrics": {
                        "recall": ent_recall,
                        "f1": ent_f1,
                    },
                }
            }
        ),
        encoding="utf-8",
    )


def test_asr_regression_gate_passes_within_tolerances(tmp_path: Path) -> None:
    base = tmp_path / "base.json"
    latest = tmp_path / "latest.json"
    _write_report(base, wer=0.40, ent_recall=0.60, ent_f1=0.65, rtf=0.14)
    _write_report(latest, wer=0.405, ent_recall=0.59, ent_f1=0.64, rtf=0.15)
    res = check_asr_regression(latest, base, commit_message="feat: audio tweak")
    assert res.passed is True
    assert res.failures == []


def test_asr_regression_gate_rejects_wer_entity_and_rtf_regressions(
    tmp_path: Path,
) -> None:
    base = tmp_path / "base.json"
    latest = tmp_path / "latest.json"
    _write_report(base, wer=0.40, ent_recall=0.60, ent_f1=0.65, rtf=0.10)
    _write_report(latest, wer=0.42, ent_recall=0.55, ent_f1=0.60, rtf=0.13)
    res = check_asr_regression(latest, base, commit_message="refactor: minor")
    assert res.passed is False
    assert len(res.failures) == 4


def test_asr_regression_gate_allows_explicit_baseline_commit(tmp_path: Path) -> None:
    base = tmp_path / "base.json"
    latest = tmp_path / "latest.json"
    _write_report(base, wer=0.40, ent_recall=0.60, ent_f1=0.65, rtf=0.10)
    _write_report(latest, wer=0.55, ent_recall=0.40, ent_f1=0.40, rtf=0.30)
    res = check_asr_regression(
        latest,
        base,
        commit_message="asr-baseline: update after dictionary change",
    )
    assert res.passed is True
    assert res.baseline_bypassed is True


def test_asr_regression_gate_supports_ci_absolute_rtf_ceiling(
    tmp_path: Path,
) -> None:
    base = tmp_path / "base.json"
    latest = tmp_path / "latest.json"
    _write_report(base, wer=0.4375, ent_recall=0.5714, ent_f1=0.6486, rtf=0.1363)
    _write_report(latest, wer=0.4375, ent_recall=0.5714, ent_f1=0.6486, rtf=0.28)
    res_ok = check_asr_regression(
        latest, base, commit_message="feat: test", max_abs_rtf=0.50
    )
    assert res_ok.passed is True

    _write_report(latest, wer=0.4375, ent_recall=0.5714, ent_f1=0.6486, rtf=0.55)
    res_bad = check_asr_regression(
        latest, base, commit_message="feat: test", max_abs_rtf=0.50
    )
    assert res_bad.passed is False
    assert any("ceiling 0.50" in f for f in res_bad.failures)
