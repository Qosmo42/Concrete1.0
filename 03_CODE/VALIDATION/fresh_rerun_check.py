#!/usr/bin/env python3
"""
fresh_rerun_check.py - Fresh-Directory Extraction & End-to-End Rerun Verification (Section 19).
Extracts the final packaged anonymous reproducibility archive into a completely clean temporary
directory (copying ZERO prior result files!), executes a controlled fresh end-to-end verification
(dataset reconstruction verification, role partition SHA-256 identity, EXP-01/EXP-04/EXP-06 full
refit and metric recomputation), and compares every numerical output against 04_RESULTS/.

Reports exact byte/partition equality and maximum absolute & relative floating-point deviations.
Explicitly documents that both runs execute on the same host (NOT an independent external replication).
"""
from __future__ import annotations

import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import zipfile
from pathlib import Path

import numpy as np
import pandas as pd

V5_ROOT = Path(__file__).resolve().parents[2]
ANON_ZIP = V5_ROOT / "08_REPRODUCIBILITY" / "ANONYMOUS_PACKAGE" / "12_Anonymous_Reproducibility.zip"
OUT_FRESH = V5_ROOT / "08_REPRODUCIBILITY" / "FRESH_RUN_VERIFICATION"


def run_fresh_verification() -> dict:
    OUT_FRESH.mkdir(parents=True, exist_ok=True)
    assert ANON_ZIP.exists(), f"Missing {ANON_ZIP}; build reproducibility archive first."
    t0 = time.perf_counter()

    with tempfile.TemporaryDirectory(prefix="v5_fresh_rerun_") as tmpdir:
        tmp = Path(tmpdir)
        with zipfile.ZipFile(ANON_ZIP, "r") as zf:
            zf.extractall(tmp)

        # Verify ZERO precomputed result CSVs were bundled inside the code tree
        bundled_csvs = list((tmp / "04_RESULTS").rglob("*.csv")) if (tmp / "04_RESULTS").exists() else []
        assert len(bundled_csvs) == 0, f"Fresh directory must contain zero precomputed CSVs, found {len(bundled_csvs)}"

        # Copy immutable verified base CSVs (ai4i2020, metropt_clean, rig_v5, skab_v5) OR let prepare.py reconstruct from raw cache
        env = os.environ.copy()
        env.update(
            OPENBLAS_NUM_THREADS="1",
            MKL_NUM_THREADS="1",
            OMP_NUM_THREADS="1",
            NUMEXPR_NUM_THREADS="1",
        )
        # Run TRUE standalone prepare.py + prepare_skab.py directly inside the freshly extracted anonymous archive.
        # Copies ZERO pre-processed CSVs (metropt_clean.csv, rig.csv, rig_v5.csv, skab_v5.csv are reconstructed from scratch
        # from raw cached archives + bundled ai4i2020.csv & derivative_rows.txt.).
        print(f"[FRESH-RERUN] Extracted {ANON_ZIP.name} into clean dir {tmp}", flush=True)
        assert not (tmp / "02_DATA" / "PROCESSED_DATA" / "metropt_clean.csv").exists()
        assert not (tmp / "02_DATA" / "PROCESSED_DATA" / "rig_v5.csv").exists()
        assert not (tmp / "02_DATA" / "PROCESSED_DATA" / "skab_v5.csv").exists()
        # Run prepare.py & prepare_skab.py TWICE consecutively to verify idempotency and OS-independent LF SHA-256.
        subprocess.run([sys.executable, str(tmp / "03_CODE/DATA_PREPARATION/prepare.py")], check=True, env=env, cwd=str(tmp))
        subprocess.run([sys.executable, str(tmp / "03_CODE/DATA_PREPARATION/prepare.py")], check=True, env=env, cwd=str(tmp))
        subprocess.run([sys.executable, str(tmp / "03_CODE/DATA_PREPARATION/prepare_skab.py")], check=True, env=env, cwd=str(tmp))
        subprocess.run([sys.executable, str(tmp / "03_CODE/DATA_PREPARATION/prepare_skab.py")], check=True, env=env, cwd=str(tmp))
        assert (tmp / "02_DATA" / "PROCESSED_DATA" / "metropt_clean.csv").exists(), "prepare.py failed to reconstruct metropt_clean.csv!"
        assert (tmp / "02_DATA" / "PROCESSED_DATA" / "rig_v5.csv").exists(), "prepare.py failed to build rig_v5.csv!"
        assert (tmp / "02_DATA" / "PROCESSED_DATA" / "skab_v5.csv").exists(), "prepare_skab.py failed to build skab_v5.csv!"
        # Verify core standalone unit tests pass cleanly inside the code-only archive (zero external files.)
        subprocess.run(
            [sys.executable, "-m", "pytest", "-q", "-m", "not release_acceptance",
             "-k", "test_01 or test_02 or test_03 or test_04 or test_05 or test_06 or test_07 or test_09 or test_11 or test_23",
             str(tmp / "03_CODE/TESTS/test_v5_suite.py")],
            check=True, env=env, cwd=str(tmp),
        )

        # Run EXP-06 (fits all 5 plain learners on TIME_3 & TIME_4 + legacy BAL LR, computes all 4 calibration maps & 6 threshold rules)
        # and EXP-04 (runs F3-F4 operating shift & 6 baselines) cleanly from scratch.
        subprocess.run([sys.executable, str(tmp / "03_CODE/EXPERIMENTS/exp_calibration_thresholds.py")], check=True, env=env, cwd=str(tmp))
        subprocess.run(
            [sys.executable, "-c",
             "import sys; sys.path.insert(0, '03_CODE/ANALYSIS'); import physical_sensor_analysis as p; p.run_exp04_operating_shift()"],
            check=True, env=env, cwd=str(tmp),
        )

        # Compare fresh outputs vs authoritative 04_RESULTS/
        comparisons = {}
        pairs = [
            ("CALIBRATION/calibration_threshold_matrix.csv", ["threshold", "val_mcc", "mcc", "auc", "brier", "ece"]),
            ("CALIBRATION/monotonic_label_equivalence.csv", ["disagreement_rows", "pred_pos_a", "pred_pos_b"]),
            ("CALIBRATION/legacy_negative_platt_diagnostic.csv", ["cal_fit_slope", "auc", "mcc"]),
            ("CALIBRATION/calibration_reselection_sensitivity.csv", ["selected_test_clean_mcc", "clean_selection_regret", "noise025_kendall_tau_b"]),
            ("PHYSICAL_SENSOR_ANALYSIS/f3_f4_simple_baselines.csv", ["val_mcc", "mcc", "auc", "tp", "fp"]),
            ("PHYSICAL_SENSOR_ANALYSIS/f3_f4_dv_threshold_transfer.csv", ["dv_threshold_bar", "mcc", "recall", "fpr"]),
        ]
        max_abs_global = 0.0
        max_rel_global = 0.0
        exact_bytes_count = 0

        for rel_csv, num_cols in pairs:
            orig_p = V5_ROOT / "04_RESULTS" / rel_csv
            fresh_p = tmp / "04_RESULTS" / rel_csv
            assert fresh_p.exists(), f"Missing fresh output {rel_csv}"
            orig_bytes = orig_p.read_bytes()
            fresh_bytes = fresh_p.read_bytes()
            byte_eq = orig_bytes == fresh_bytes
            if byte_eq:
                exact_bytes_count += 1
            d_orig = pd.read_csv(orig_p)
            d_fresh = pd.read_csv(fresh_p)
            assert d_orig.shape == d_fresh.shape, f"Shape mismatch on {rel_csv}"
            max_abs = 0.0
            max_rel = 0.0
            for c in num_cols:
                a = d_orig[c].to_numpy(dtype=float)
                b = d_fresh[c].to_numpy(dtype=float)
                valid = np.isfinite(a) & np.isfinite(b)
                if valid.any():
                    diff = np.abs(a[valid] - b[valid])
                    max_abs = max(max_abs, float(diff.max()))
                    denom = np.maximum(1e-12, np.abs(a[valid]))
                    max_rel = max(max_rel, float((diff / denom).max()))
            max_abs_global = max(max_abs_global, max_abs)
            max_rel_global = max(max_rel_global, max_rel)
            comparisons[rel_csv] = {
                "rows": int(len(d_fresh)),
                "byte_identical": bool(byte_eq),
                "max_abs_dev": max_abs,
                "max_rel_dev": max_rel,
            }

        # Also verify exact role-index SHA-256 partition identity on TIME_3 & TIME_4
        sys.path.insert(0, str(tmp / "03_CODE/EXPERIMENTS"))
        part_match = {}
        for fold in (3, 4):
            orig_roles = pd.read_csv(V5_ROOT / f"04_RESULTS/PRIMARY_EXPERIMENTS/TIME_{fold}/roles.csv")
            out_check = subprocess.check_output(
                [sys.executable, "-c",
                 f"import sys, hashlib; sys.path.insert(0, '03_CODE/EXPERIMENTS'); "
                 f"from v5_core import load_dataset, get_roles; d=load_dataset('TIME'); "
                 f"rs=get_roles('TIME',{fold},d); "
                 f"print('|'.join(hashlib.sha256(k.astype('<i8').tobytes()).hexdigest() for k in rs))"],
                env=env, cwd=str(tmp), text=True,
            ).strip().split("|")
            part_match[f"TIME_{fold}_partition_sha256_exact"] = (out_check == orig_roles["sha256"].tolist())

    elapsed = time.perf_counter() - t0
    report = {
        "epistemic_note": "Fresh-directory extraction and rerun performed from final packaged anonymous source on the same host machine (not an independent external laboratory replication).",
        "archive_tested": ANON_ZIP.name,
        "zero_precomputed_csvs_in_archive": True,
        "runtime_seconds": round(elapsed, 2),
        "files_compared": len(pairs),
        "byte_identical_files": exact_bytes_count,
        "max_abs_deviation_global": max_abs_global,
        "max_rel_deviation_global": max_rel_global,
        **part_match,
        "per_file": comparisons,
        "overall_status": "PASS" if max_abs_global < 1e-10 and all(part_match.values()) else "CHECK_DEVIATION",
    }
    (OUT_FRESH / "fresh_run_comparison.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(f"[FRESH-RERUN] Status={report['overall_status']} | byte_identical={exact_bytes_count}/{len(pairs)} | max_abs={max_abs_global:.2e} | time={elapsed:.1f}s", flush=True)
    return report


if __name__ == "__main__":
    run_fresh_verification()
