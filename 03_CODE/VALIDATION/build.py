#!/usr/bin/env python3
"""
build.py - Single-Command V5.0 Full Reproduction, Reports-Only, and Verification Driver.

Usage:
  python 03_CODE/VALIDATION/build.py --full --workers 4
  python 03_CODE/VALIDATION/build.py --reports-only
  python 03_CODE/VALIDATION/build.py --verify
"""
from __future__ import annotations

import argparse
import os
import subprocess
import sys
from pathlib import Path

V5_ROOT = Path(__file__).resolve().parents[2]
CODE = V5_ROOT / "03_CODE"


def run_step(script_rel: str, args: list[str] | None = None) -> None:
    env = os.environ.copy()
    env.update(
        OPENBLAS_NUM_THREADS="1",
        MKL_NUM_THREADS="1",
        OMP_NUM_THREADS="1",
        NUMEXPR_NUM_THREADS="1",
    )
    cmd = [sys.executable, str(CODE / script_rel), *(args or [])]
    print(f"[BUILD] Running: {' '.join(cmd)}", flush=True)
    subprocess.run(cmd, check=True, env=env, cwd=str(V5_ROOT))


def main() -> None:
    p = argparse.ArgumentParser(description="V5.0 Reproducible Scientific Build Pipeline")
    p.add_argument("--full", action="store_true", help="Run full data preparation, all experiments, analyses, figures, and verification")
    p.add_argument("--reports-only", action="store_true", help="Re-run aggregation, statistics, figures, graphical abstract, and claim checks from existing results")
    p.add_argument("--verify", action="store_true", help="Run automated verification and pytest suite")
    p.add_argument("--workers", type=int, default=4, help="Parallel worker count for multi-seed and cross-system experiments")
    p.add_argument("--skip-data", action="store_true", help="Skip raw data download when processed files already exist")
    args = p.parse_args()

    if not (args.full or args.reports_only or args.verify):
        p.print_help()
        sys.exit(1)

    if args.full:
        if not args.skip_data:
            run_step("DATA_PREPARATION/prepare.py")
            run_step("DATA_PREPARATION/prepare_skab.py")
        run_step("EXPERIMENTS/exp_primary_pipelines.py", ["3"])
        run_step("EXPERIMENTS/exp_primary_pipelines.py", ["4"])
        run_step("EXPERIMENTS/exp_primary_pipelines.py", ["--summarize"])
        run_step("ANALYSIS/physical_sensor_analysis.py")
        run_step("ANALYSIS/temporal_analysis.py")
        run_step("EXPERIMENTS/exp_calibration_thresholds.py")
        run_step("EXPERIMENTS/exp_multiseed_stability.py", [str(args.workers)])
        run_step("EXPERIMENTS/exp_secondary_systems.py", [str(args.workers)])
        run_step("ANALYSIS/exp_revision_supplements.py")

    if args.full or args.reports_only:
        run_step("ANALYSIS/statistics.py")
        run_step("ANALYSIS/analyze.py")
        if (CODE / "VISUALIZATION" / "figures.py").exists():
            run_step("VISUALIZATION/figures.py")
        if (CODE / "VISUALIZATION" / "graphical.py").exists():
            run_step("VISUALIZATION/graphical.py")

    if args.full or args.reports_only or args.verify:
        run_step("VALIDATION/verify.py")
        if (V5_ROOT / "01_MANUSCRIPT" / "LATEX_SOURCE").exists():
            run_step("VALIDATION/check_claims.py")
        test_file = CODE / "TESTS" / "test_v5_suite.py"
        if test_file.exists():
            pytest_args = [sys.executable, "-m", "pytest", "-v", str(test_file)]
            if not (V5_ROOT / "01_MANUSCRIPT" / "LATEX_SOURCE").exists():
                pytest_args.extend(["-m", "not release_acceptance"])
            subprocess.run(pytest_args, check=True, cwd=str(V5_ROOT))

    print("[BUILD] Completed successfully.", flush=True)


if __name__ == "__main__":
    main()
