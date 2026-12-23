"""CI ASR regression gate comparing latest metrics against ``asr_regression_baseline.json``."""

from __future__ import annotations

import argparse
import json
import subprocess
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

APP_DIR = Path(__file__).resolve().parent.parent

MAX_WER_ABS_RISE = 0.01  # +1.0 absolute percentage point
MAX_ENTITY_ABS_DROP = 0.02  # -2.0 absolute percentage points
MAX_RTF_REL_RISE = 0.20  # +20% relative rise


@dataclass
class AsrRegressionCheckResult:
    """Comparison summary between latest regression run and committed baseline."""

    passed: bool
    baseline_bypassed: bool
    failures: list[str] = field(default_factory=list)
    metrics: dict[str, Any] = field(default_factory=dict)


def _current_commit_subject() -> str:
    try:
        out = subprocess.run(
            ["git", "log", "-1", "--pretty=%s"],
            cwd=APP_DIR,
            capture_output=True,
            text=True,
            check=False,
        )
        return out.stdout.strip()
    except OSError:
        return ""


def check_asr_regression(
    latest_path: Path,
    baseline_path: Path,
    *,
    commit_message: str | None = None,
    max_wer_rise: float = MAX_WER_ABS_RISE,
    max_entity_drop: float = MAX_ENTITY_ABS_DROP,
    max_rtf_rel_rise: float = MAX_RTF_REL_RISE,
    max_abs_rtf: float | None = None,
) -> AsrRegressionCheckResult:
    """Fail if WER rises >1 pt, entity recall/F1 drops >2 pts, or RTF rises >20%."""
    latest = json.loads(latest_path.read_text(encoding="utf-8"))
    baseline = json.loads(baseline_path.read_text(encoding="utf-8"))

    msg = commit_message if commit_message is not None else _current_commit_subject()
    if msg.lower().startswith("asr-baseline:"):
        return AsrRegressionCheckResult(
            passed=True,
            baseline_bypassed=True,
            metrics={"commit_message": msg},
        )

    l_ov = latest.get("overall", {})
    b_ov = baseline.get("overall", {})
    failures: list[str] = []

    l_wer = l_ov.get("wer_after_normalizer")
    b_wer = b_ov.get("wer_after_normalizer")
    if (
        l_wer is not None
        and b_wer is not None
        and (float(l_wer) - float(b_wer)) > max_wer_rise + 1e-9
    ):
        failures.append(
            f"WER rose by {(float(l_wer) - float(b_wer)) * 100:.2f} pts "
            f"({float(b_wer)*100:.2f}% -> {float(l_wer)*100:.2f}%, limit +{max_wer_rise*100:.1f} pts)"
        )

    l_ent = (l_ov.get("entity_metrics") or {}).get("recall")
    b_ent = (b_ov.get("entity_metrics") or {}).get("recall")
    if (
        l_ent is not None
        and b_ent is not None
        and (float(b_ent) - float(l_ent)) > max_entity_drop + 1e-9
    ):
        failures.append(
            f"Entity recall dropped by {(float(b_ent) - float(l_ent)) * 100:.2f} pts "
            f"({float(b_ent)*100:.2f}% -> {float(l_ent)*100:.2f}%, limit -{max_entity_drop*100:.1f} pts)"
        )

    l_f1 = (l_ov.get("entity_metrics") or {}).get("f1")
    b_f1 = (b_ov.get("entity_metrics") or {}).get("f1")
    if (
        l_f1 is not None
        and b_f1 is not None
        and (float(b_f1) - float(l_f1)) > max_entity_drop + 1e-9
    ):
        failures.append(
            f"Entity F1 dropped by {(float(b_f1) - float(l_f1)) * 100:.2f} pts "
            f"({float(b_f1)*100:.2f}% -> {float(l_f1)*100:.2f}%, limit -{max_entity_drop*100:.1f} pts)"
        )

    l_rtf = l_ov.get("rtf")
    b_rtf = b_ov.get("rtf")
    if l_rtf is not None and max_abs_rtf is not None:
        if float(l_rtf) > max_abs_rtf + 1e-9:
            failures.append(
                f"RTF {float(l_rtf):.4f} exceeds CI absolute ceiling {max_abs_rtf:.2f}"
            )
    elif l_rtf is not None and b_rtf is not None and float(b_rtf) > 0:
        rel_rise = (float(l_rtf) - float(b_rtf)) / float(b_rtf)
        if rel_rise > max_rtf_rel_rise + 1e-9:
            failures.append(
                f"RTF rose by {rel_rise * 100:.1f}% "
                f"({float(b_rtf):.4f} -> {float(l_rtf):.4f}, limit +{max_rtf_rel_rise*100:.0f}%)"
            )

    return AsrRegressionCheckResult(
        passed=not failures,
        baseline_bypassed=False,
        failures=failures,
        metrics={
            "wer_latest": l_wer,
            "wer_baseline": b_wer,
            "entity_recall_latest": l_ent,
            "entity_recall_baseline": b_ent,
            "entity_f1_latest": l_f1,
            "entity_f1_baseline": b_f1,
            "rtf_latest": l_rtf,
            "rtf_baseline": b_rtf,
        },
    )


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Enforce Phase 6.1 ASR regression gates."
    )
    parser.add_argument(
        "--latest",
        type=Path,
        default=APP_DIR / "reports" / "asr_regression_latest.json",
    )
    parser.add_argument(
        "--baseline",
        type=Path,
        default=APP_DIR / "reports" / "asr_regression_baseline.json",
    )
    parser.add_argument(
        "--commit-message",
        type=str,
        default=None,
        help="Optional commit message override (for testing asr-baseline: bypass).",
    )
    parser.add_argument(
        "--max-abs-rtf",
        type=float,
        default=None,
        help="Optional absolute RTF ceiling (for shared CI VMs with slower vCPUs).",
    )
    args = parser.parse_args()

    res = check_asr_regression(
        args.latest,
        args.baseline,
        commit_message=args.commit_message,
        max_abs_rtf=args.max_abs_rtf,
    )
    if res.baseline_bypassed:
        print("ASR baseline check bypassed (commit starts with 'asr-baseline:').")
        return 0
    if not res.passed:
        print("ASR REGRESSION GATE FAILED:")
        for err in res.failures:
            print(f"  - {err}")
        return 1
    print(f"ASR REGRESSION GATE PASSED: {json.dumps(res.metrics)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
