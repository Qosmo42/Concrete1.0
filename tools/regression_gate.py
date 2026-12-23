"""Single-command OCCI performance regression gate.

Runs pytest, the static offline import scanner, real LLM evaluation on the
50-case suite, and the fixed WAV replay benchmark. Writes timestamped reports
to ``reports/perf/`` and prints a before-vs-after comparison table against
``reports/perf/baseline.json``.
"""

from __future__ import annotations

import argparse
import contextlib
import json
import os
import subprocess
import sys
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

APP_DIR = Path(__file__).resolve().parent.parent
if str(APP_DIR) not in sys.path:
    sys.path.insert(0, str(APP_DIR))

from occi.config import load_config  # noqa: E402

DEFAULT_PERF_DIR = APP_DIR / "reports" / "perf"
DEFAULT_BASELINE_PATH = DEFAULT_PERF_DIR / "baseline.json"
DEFAULT_SNIPPETS_50 = APP_DIR / "tests" / "fixtures" / "llm_snippets_50.json"
DEFAULT_REPLAY_YOU = APP_DIR / "tests" / "fixtures" / "replay_fixed_you.wav"
DEFAULT_REPLAY_OTHER = APP_DIR / "tests" / "fixtures" / "replay_fixed_other.wav"


def _run_cmd(args: list[str], cwd: Path = APP_DIR) -> subprocess.CompletedProcess[str]:
    """Run a child Python command in a clean offline environment and stream/capture output."""
    env = os.environ.copy()
    env.setdefault("HF_HUB_OFFLINE", "1")
    env.setdefault("TRANSFORMERS_OFFLINE", "1")
    print(f"$ {' '.join(args)}", flush=True)
    return subprocess.run(
        args,
        cwd=str(cwd),
        env=env,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        check=False,
    )


def _extract_profile_metrics(
    llm_summary: dict[str, Any],
    bench_report: dict[str, Any],
) -> dict[str, Any]:
    """Distill comparable metrics from ``llm_check`` and ``benchmark`` outputs."""
    llm_mem = llm_summary.get("memory", {})
    bench_mem = bench_report.get("memory", {})
    stages = bench_report.get("stage_timings_ms", {})
    replay = bench_report.get("replay", {})
    asr_metrics = replay.get("asr_metrics", {})

    def _stage(name: str, key: str) -> float:
        return round(float(stages.get(name, {}).get(key, 0.0)), 2)

    return {
        "model_file": llm_summary.get("model_file", ""),
        "n_ctx": int(llm_summary.get("n_ctx", 0)),
        "load_seconds": float(llm_summary.get("load_seconds", 0.0)),
        "total_snippets": int(llm_summary.get("total_snippets", 0)),
        "llm_called_count": int(llm_summary.get("llm_called_count", 0)),
        "llm_skipped_count": int(llm_summary.get("llm_skipped_count", 0)),
        "cache_hit_count": int(llm_summary.get("cache_hit_count", 0)),
        "valid_when_llm_called_pct": float(
            llm_summary.get("valid_when_llm_called_pct", 0.0)
        ),
        "fallback_count": int(llm_summary.get("fallback_count", 0)),
        "timeout_count": int(llm_summary.get("timeout_count", 0)),
        "intent_correct_count": int(llm_summary.get("intent_correct_count", 0)),
        "intent_correct_pct": float(llm_summary.get("intent_correct_pct", 0.0)),
        "unflagged_invented_numbers_count": int(
            llm_summary.get("unflagged_invented_numbers_count", 0)
        ),
        "invented_number_flagged_count": int(
            llm_summary.get("invented_number_flagged_count", 0)
        ),
        "banned_phrase_count": int(llm_summary.get("banned_phrase_count", 0)),
        "repetition_count": int(llm_summary.get("repetition_count", 0)),
        "multi_turn_total_count": int(llm_summary.get("multi_turn_total_count", 0)),
        "multi_turn_context_passed_count": int(
            llm_summary.get("multi_turn_context_passed_count", 0)
        ),
        "multi_turn_context_pct": float(llm_summary.get("multi_turn_context_pct", 0.0)),
        "ttft_p50_ms": float(
            llm_summary.get("p50_ttft_ms", llm_summary.get("avg_ttft_ms", 0.0))
        ),
        "ttft_p95_ms": float(llm_summary.get("p95_ttft_ms", 0.0)),
        "ttft_avg_ms": float(llm_summary.get("avg_ttft_ms", 0.0)),
        "gen_p50_ms": float(
            llm_summary.get("p50_gen_ms", llm_summary.get("avg_gen_ms", 0.0))
        ),
        "gen_p95_ms": float(llm_summary.get("p95_gen_ms", 0.0)),
        "gen_avg_ms": float(llm_summary.get("avg_gen_ms", 0.0)),
        "replay_transcript_count": int(replay.get("transcript_count", 0)),
        "replay_suggestion_count": int(replay.get("suggestion_count", 0)),
        "asr_overall_rtf": float(asr_metrics.get("overall_rtf", 0.0)),
        "card_shown_p50_ms": _stage("card_shown_ms", "p50_ms"),
        "card_shown_p95_ms": _stage("card_shown_ms", "p95_ms"),
        "refined_shown_p50_ms": _stage("refined_shown_ms", "p50_ms"),
        "refined_shown_p95_ms": _stage("refined_shown_ms", "p95_ms"),
        "total_eot_to_ui_p50_ms": _stage("total_eot_to_ui_ms", "p50_ms"),
        "total_eot_to_ui_p95_ms": _stage("total_eot_to_ui_ms", "p95_ms"),
        "peak_private_mb_llm": float(llm_mem.get("peak_private_mb", 0.0)),
        "peak_uss_mb_llm": float(llm_mem.get("peak_uss_mb", 0.0)),
        "peak_rss_mb_llm": float(llm_mem.get("peak_rss_mb", 0.0)),
        "peak_private_mb_all": float(bench_mem.get("peak_private_mb", 0.0)),
        "peak_uss_mb_all": float(bench_mem.get("peak_uss_mb", 0.0)),
        "peak_rss_mb_all": float(
            bench_mem.get("peak_rss_mb", bench_mem.get("peak_ram_mb", 0.0))
        ),
    }


def evaluate_gate_checks(
    current_report: dict[str, Any],
    baseline_report: dict[str, Any] | None = None,
    previous_report: dict[str, Any] | None = None,
    allow_tradeoff: bool = False,
) -> tuple[bool, list[dict[str, Any]]]:
    """Validate P0 gate thresholds against fixed limits, baseline, and previous step."""
    checks: list[dict[str, Any]] = []

    def _add(name: str, passed: bool, detail: str) -> None:
        checks.append({"name": name, "passed": passed, "detail": detail})

    _add(
        "pytest",
        bool(current_report.get("pytest", {}).get("passed", False)),
        str(current_report.get("pytest", {}).get("summary", "")),
    )
    off_violations = int(current_report.get("offline_scan", {}).get("violations", -1))
    _add(
        "offline_scan",
        off_violations == 0
        and bool(current_report.get("offline_scan", {}).get("passed", False)),
        f"violations={off_violations}",
    )

    ref_prev = previous_report if previous_report is not None else baseline_report
    cur_profiles = current_report.get("profiles", {})
    base_profiles = (baseline_report or {}).get("profiles", {})
    prev_profiles = (ref_prev or {}).get("profiles", {})

    for prof, m in cur_profiles.items():
        if m.get("llm_called_count", 0) > 0:
            _add(
                f"{prof}.valid_json_when_llm_called",
                m.get("valid_when_llm_called_pct", 0.0) == 100.0
                and m.get("fallback_count", 0) == 0,
                f"{m.get('valid_when_llm_called_pct')}% (fallback={m.get('fallback_count')})",
            )

        base_m = base_profiles.get(prof)
        base_intent = base_m.get("intent_correct_pct", 0.0) if base_m else 0.0
        _add(
            f"{prof}.intent_accuracy",
            m.get("intent_correct_pct", 0.0) >= 93.0
            and (base_m is None or m.get("intent_correct_pct", 0.0) >= base_intent),
            f"{m.get('intent_correct_pct')}% (min 93.0%, baseline={base_intent if base_m else 'N/A'})",
        )
        _add(
            f"{prof}.unflagged_invented_numbers",
            m.get("unflagged_invented_numbers_count", -1) == 0,
            f"count={m.get('unflagged_invented_numbers_count')}",
        )

        cur_ctx = m.get("multi_turn_context_passed_count", 0)
        base_ctx = base_m.get("multi_turn_context_passed_count", 0) if base_m else 0
        _add(
            f"{prof}.multi_turn_context",
            base_m is None or cur_ctx >= base_ctx,
            f"{cur_ctx}/{m.get('multi_turn_total_count', 0)} "
            f"(baseline={base_ctx if base_m else 'N/A'})",
        )

        prev_m = prev_profiles.get(prof)
        if prev_m is not None and not allow_tradeoff:
            # Allow tiny 3% / 30 MB measurement noise margin while catching real regressions.
            prev_ram = prev_m.get("peak_private_mb_all", 0.0)
            cur_ram = m.get("peak_private_mb_all", 0.0)
            _add(
                f"{prof}.peak_private_mb_non_regression",
                prev_ram <= 0.0 or cur_ram <= prev_ram * 1.03 + 30.0,
                f"{cur_ram:.1f} MB vs prev {prev_ram:.1f} MB",
            )
            prev_p50 = prev_m.get("gen_p50_ms", 0.0)
            cur_p50 = m.get("gen_p50_ms", 0.0)
            _add(
                f"{prof}.gen_p50_non_regression",
                prev_p50 <= 0.0 or cur_p50 <= prev_p50 * 1.05 + 150.0,
                f"{cur_p50:.1f} ms vs prev {prev_p50:.1f} ms",
            )
            prev_p95 = prev_m.get("gen_p95_ms", 0.0)
            cur_p95 = m.get("gen_p95_ms", 0.0)
            _add(
                f"{prof}.gen_p95_non_regression",
                prev_p95 <= 0.0 or cur_p95 <= prev_p95 * 1.05 + 250.0,
                f"{cur_p95:.1f} ms vs prev {prev_p95:.1f} ms",
            )

    all_passed = all(c["passed"] for c in checks)
    return all_passed, checks


def format_comparison_table(
    current_report: dict[str, Any],
    baseline_report: dict[str, Any] | None = None,
) -> str:
    """Format a human-readable before-vs-after metric table."""
    lines: list[str] = []
    cur_profiles = current_report.get("profiles", {})
    base_profiles = (baseline_report or {}).get("profiles", {})

    header = f"{'Profile':<11} | {'Metric':<28} | {'Current':<14} | {'Baseline':<14} | {'Delta':<12}"
    rows_spec: list[tuple[str, str, str, str]] = [
        ("valid_when_llm_called_pct", "Valid JSON (LLM called)", "%", ".1f"),
        ("intent_correct_pct", "Intent accuracy (50 cases)", "%", ".1f"),
        ("multi_turn_context_pct", "Multi-turn context (10)", "%", ".1f"),
        ("unflagged_invented_numbers_count", "Unflagged invented nums", "", "d"),
        ("llm_called_count", "LLM calls / 50", "", "d"),
        ("llm_skipped_count", "LLM skipped / 50", "", "d"),
        ("cache_hit_count", "Cache hits / 50", "", "d"),
        ("timeout_count", "LLM timeouts / 50", "", "d"),
        ("ttft_p50_ms", "TTFT P50", " ms", ".1f"),
        ("gen_p50_ms", "LLM gen P50", " ms", ".1f"),
        ("gen_p95_ms", "LLM gen P95", " ms", ".1f"),
        ("card_shown_p50_ms", "Card shown P50 (replay)", " ms", ".1f"),
        ("refined_shown_p50_ms", "Refined shown P50 (replay)", " ms", ".1f"),
        ("peak_private_mb_llm", "Peak private MB (LLM)", " MB", ".1f"),
        ("peak_private_mb_all", "Peak private MB (all)", " MB", ".1f"),
        ("peak_uss_mb_all", "Peak USS MB (all)", " MB", ".1f"),
    ]

    lines.append(header)
    lines.append("-" * len(header))
    for prof, m in cur_profiles.items():
        base_m = base_profiles.get(prof, {})
        for key, label, suffix, fmt in rows_spec:
            cur_val = m.get(key, 0)
            cur_str = f"{format(cur_val, fmt)}{suffix}"
            if base_m and key in base_m:
                base_val = base_m[key]
                base_str = f"{format(base_val, fmt)}{suffix}"
                diff = cur_val - base_val
                delta_str = f"{diff:+d}" if fmt == "d" else f"{diff:+.1f}{suffix}"
            else:
                base_str = "—"
                delta_str = "—"
            lines.append(
                f"{prof:<11} | {label:<28} | {cur_str:<14} | {base_str:<14} | {delta_str:<12}"
            )
    return "\n".join(lines)


def _find_previous_report(perf_dir: Path, step: str) -> dict[str, Any] | None:
    """Load the latest prior gate snapshot (excluding baseline.json) if present."""
    if not perf_dir.is_dir():
        return None
    candidates = sorted(
        (
            p
            for p in perf_dir.glob("*.json")
            if p.name != "baseline.json" and not p.name.startswith(f"{step}_")
        ),
        key=lambda p: p.stat().st_mtime,
        reverse=True,
    )
    if not candidates:
        candidates = sorted(
            (p for p in perf_dir.glob("*.json") if p.name != "baseline.json"),
            key=lambda p: p.stat().st_mtime,
            reverse=True,
        )
    if not candidates:
        return None
    try:
        return json.loads(candidates[0].read_text(encoding="utf-8"))
    except Exception:
        return None


def main() -> int:
    """Execute the full regression gate and persist structured results."""
    parser = argparse.ArgumentParser(description="OCCI Performance Regression Gate")
    parser.add_argument(
        "--step",
        type=str,
        default="gate",
        help="Short identifier for this step (e.g. baseline, p1, p2)",
    )
    parser.add_argument(
        "--profile",
        choices=["active", "normal", "low_memory", "both"],
        default="active",
        help="Profile(s) to evaluate ('active' reads config/default.yaml)",
    )
    parser.add_argument(
        "--snippets",
        type=Path,
        default=DEFAULT_SNIPPETS_50,
        help="Scripted LLM evaluation fixture path",
    )
    parser.add_argument(
        "--replay-you",
        type=Path,
        default=DEFAULT_REPLAY_YOU,
        help="Fixed operator WAV fixture path",
    )
    parser.add_argument(
        "--replay-other",
        type=Path,
        default=DEFAULT_REPLAY_OTHER,
        help="Fixed other-party WAV fixture path",
    )
    parser.add_argument(
        "--save-baseline",
        action="store_true",
        help="Also overwrite reports/perf/baseline.json with this run",
    )
    parser.add_argument(
        "--baseline",
        type=Path,
        default=DEFAULT_BASELINE_PATH,
        help="Path to baseline comparison JSON",
    )
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=DEFAULT_PERF_DIR,
        help="Directory for timestamped gate reports",
    )
    parser.add_argument(
        "--allow-tradeoff",
        action="store_true",
        help="Allow non-baseline RAM/latency increases when intentionally trading off",
    )
    parser.add_argument(
        "--skip-pytest",
        action="store_true",
        help="Skip pytest (diagnostic only; fails strict gate pass check)",
    )
    args = parser.parse_args()

    cfg = load_config()
    if args.profile == "active":
        profiles = [cfg.llm.resolved_profile_name(low_memory_mode=cfg.low_memory_mode)]
    elif args.profile == "both":
        profiles = ["normal", "low_memory"]
    else:
        profiles = [args.profile]

    args.output_dir.mkdir(parents=True, exist_ok=True)
    scratch_dir = args.output_dir / "_tmp"
    scratch_dir.mkdir(parents=True, exist_ok=True)

    # 1. Run pytest
    if args.skip_pytest:
        pytest_info = {"passed": False, "returncode": 1, "summary": "skipped"}
    else:
        pt_proc = _run_cmd([sys.executable, "-m", "pytest", "-q"])
        lines = [ln.strip() for ln in pt_proc.stdout.splitlines() if ln.strip()]
        summary_line = lines[-1] if lines else (pt_proc.stderr.strip() or "unknown")
        print(summary_line, flush=True)
        pytest_info = {
            "passed": pt_proc.returncode == 0,
            "returncode": pt_proc.returncode,
            "summary": summary_line,
        }

    # 2. Run offline import scanner
    off_proc = _run_cmd([sys.executable, str(APP_DIR / "tools" / "verify_offline.py")])
    off_out = (off_proc.stdout + "\n" + off_proc.stderr).strip()
    print(off_out, flush=True)
    offline_info = {
        "passed": off_proc.returncode == 0,
        "returncode": off_proc.returncode,
        "violations": 0 if off_proc.returncode == 0 else -1,
        "output": off_out,
    }

    # 3 & 4. Run real LLM check + fixed replay benchmark per profile in clean child processes
    profile_metrics: dict[str, Any] = {}
    llm_details: dict[str, Any] = {}
    bench_details: dict[str, Any] = {}
    subprocess_errors: list[str] = []

    for prof in profiles:
        llm_out_path = scratch_dir / f"{args.step}_{prof}_llm.json"
        llm_cmd = [
            sys.executable,
            str(APP_DIR / "tools" / "llm_check.py"),
            "--require-llm",
            "--profile",
            prof,
            "--snippets",
            str(args.snippets),
            "--output",
            str(llm_out_path),
        ]
        llm_proc = _run_cmd(llm_cmd)
        if llm_proc.returncode != 0 or not llm_out_path.is_file():
            err_msg = f"llm_check failed for {prof} (rc={llm_proc.returncode}): {llm_proc.stderr.strip()}"
            subprocess_errors.append(err_msg)
            print(err_msg, file=sys.stderr, flush=True)
            continue
        llm_json = json.loads(llm_out_path.read_text(encoding="utf-8"))
        llm_prof_data = llm_json.get("profiles", {}).get(prof, {})
        llm_summary = llm_prof_data.get("summary", {})
        llm_details[prof] = llm_summary

        bench_out_path = scratch_dir / f"{args.step}_{prof}_bench.json"
        bench_cmd = [
            sys.executable,
            str(APP_DIR / "tools" / "benchmark.py"),
            "--profile",
            prof,
            "--replay-only",
            "--replay-you",
            str(args.replay_you),
            "--replay-other",
            str(args.replay_other),
            "--replay-pack",
            "sales",
            "--replay-language",
            "english",
            "--output",
            str(bench_out_path),
        ]
        bench_proc = _run_cmd(bench_cmd)
        if bench_proc.returncode != 0 or not bench_out_path.is_file():
            err_msg = f"benchmark failed for {prof} (rc={bench_proc.returncode}): {bench_proc.stderr.strip()}"
            subprocess_errors.append(err_msg)
            print(err_msg, file=sys.stderr, flush=True)
            continue
        bench_json = json.loads(bench_out_path.read_text(encoding="utf-8"))
        bench_details[prof] = {
            "memory": bench_json.get("memory", {}),
            "stage_timings_ms": bench_json.get("stage_timings_ms", {}),
            "asr_metrics": bench_json.get("replay", {}).get("asr_metrics", {}),
        }
        profile_metrics[prof] = _extract_profile_metrics(llm_summary, bench_json)

    baseline_report: dict[str, Any] | None = None
    if not args.save_baseline and args.baseline.is_file():
        baseline_report = json.loads(args.baseline.read_text(encoding="utf-8"))
    previous_report = (
        None
        if args.save_baseline
        else _find_previous_report(args.output_dir, args.step)
    )

    stamp = datetime.now(UTC).strftime("%Y%m%dT%H%M%SZ")
    report: dict[str, Any] = {
        "step": args.step,
        "timestamp_utc": stamp,
        "snippets_file": (
            str(args.snippets.relative_to(APP_DIR))
            if args.snippets.is_relative_to(APP_DIR)
            else str(args.snippets)
        ),
        "replay_files": {
            "you": str(args.replay_you.name),
            "other": str(args.replay_other.name),
        },
        "pytest": pytest_info,
        "offline_scan": offline_info,
        "subprocess_errors": subprocess_errors,
        "profiles": profile_metrics,
        "llm_summaries": llm_details,
        "benchmark_details": bench_details,
    }

    gate_passed, gate_checks = evaluate_gate_checks(
        report,
        baseline_report=baseline_report,
        previous_report=previous_report,
        allow_tradeoff=args.allow_tradeoff,
    )
    if subprocess_errors:
        gate_passed = False
    report["gate_passed"] = gate_passed
    report["gate_checks"] = gate_checks

    out_path = args.output_dir / f"{args.step}_{stamp}.json"
    out_path.write_text(
        json.dumps(report, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    if args.save_baseline:
        args.baseline.parent.mkdir(parents=True, exist_ok=True)
        args.baseline.write_text(
            json.dumps(report, indent=2, ensure_ascii=False) + "\n",
            encoding="utf-8",
        )

    print("\n" + format_comparison_table(report, baseline_report=baseline_report))
    print("\nGate checks:")
    for chk in gate_checks:
        mark = "PASS" if chk["passed"] else "FAIL"
        print(f"  [{mark}] {chk['name']}: {chk['detail']}")
    print(f"\nSaved gate report to {out_path}")
    if args.save_baseline:
        print(f"Saved baseline report to {args.baseline}")

    # Clean temporary scratch JSONs so reports/perf stays tidy.
    for tmp_file in scratch_dir.glob("*.json"):
        tmp_file.unlink(missing_ok=True)
    if scratch_dir.is_dir():
        with contextlib.suppress(OSError):
            scratch_dir.rmdir()

    if args.save_baseline:
        # In P0 baseline capture, still fail only on subprocess/infra crashes; log gate status clearly.
        return (
            1
            if (
                not pytest_info["passed"]
                or not offline_info["passed"]
                or subprocess_errors
            )
            else 0
        )
    return 0 if gate_passed else 1


if __name__ == "__main__":
    raise SystemExit(main())
