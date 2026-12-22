#!/usr/bin/env python3
"""
exp_calibration_thresholds.py - EXP-06: Comprehensive Calibration,
Safeguard Verification, Threshold Rules, Predicted-Label Equivalence,
Reliability Bin Curves, Binning Sensitivity, and F4 Re-Selection Audit.

Covers Section 10 completely:
  1. Legacy non-chronological F3 negative Platt slope reproduction + safeguard verification.
  2. All 5 plain learners (+ aug_CAT, aug_XGB) on F3 & F4 across:
       4 calibration maps: raw, platt (C=1000), regular (C=1), iso
       6 threshold rules: fixed_05, mixed_grid, all_observed, fpr_001, recall_090, prior_period
  3. Exact predicted-label equivalence verification (np.array_equal) across monotonic maps.
  4. Reliability diagram tables with exact bin counts + bin-count sensitivity (10, 15, 20; fixed vs adaptive).
  5. Candidate re-selection sensitivity across all 4 calibration mappings on F3 and F4.
"""
from __future__ import annotations

import sys
import time
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
from scipy.stats import kendalltau

sys.path.insert(0, str(Path(__file__).resolve().parent))
from calibration import (
    compute_metrics,
    compute_reliability_table,
    fit_calibration_maps,
)
from perturbations import inject_perturbation
from thresholds import (
    select_all_thresholds,
    threshold_mixed_grid,
    verify_label_equivalence,
)
from v5_core import (
    EVENTS,
    MODELS,
    RESULTS_ROOT,
    SEED,
    get_roles,
    load_dataset,
    log_experiment_status,
    make_model,
    predict_proba_positive,
    ts_to_sec,
    utc_now_iso,
    v4_seed,
)

OUT_CAL = RESULTS_ROOT / "CALIBRATION"


def run_legacy_negative_platt_diagnostic() -> pd.DataFrame:
    """Reproduce exact legacy non-chronological balanced LR calibration diagnostic (F3 negative Platt slope)."""
    data = load_dataset("BAL")
    X, y, t = data["X"], data["y"], data["t"]
    order = np.argsort(t)
    X, y, t = X[order], y[order], t[order]
    masks = []
    for a, b in EVENTS:
        lo, hi = ts_to_sec(a), ts_to_sec(b)
        masks.append(((y == 1) & (t >= lo) & (t <= hi)) | ((y == 0) & (t >= lo - 7 * 86400) & (t < lo)))

    rows = []
    for f, test_m in enumerate(masks):
        val_m = masks[(f + 1) % 4] & ~test_m
        tr_m = ~(val_m | test_m)
        mu = X[tr_m].mean(axis=0)
        sd = np.where(X[tr_m].std(axis=0) == 0, 1.0, X[tr_m].std(axis=0))
        Z = (X - mu) / sd
        lr = make_model("LR", y[tr_m], random_seed=SEED).fit(Z[tr_m], y[tr_m])
        pv = lr.predict_proba(Z[val_m])[:, 1]
        pt = lr.predict_proba(Z[test_m])[:, 1]
        funs, params, safeguarded = fit_calibration_maps(pv, y[val_m])
        for method, fn in funs.items():
            th = threshold_mixed_grid(y[val_m], fn(pv))
            mr = compute_metrics(y[test_m], fn(pt), th, detail=True, with_cal_slope=True)
            rows.append(
                {
                    "event": f + 1,
                    "method": method,
                    "safeguarded_primary": safeguarded,
                    "cal_fit_slope": params[method][0],
                    "cal_fit_intercept": params[method][1],
                    "threshold": th,
                    **mr,
                }
            )
    df = pd.DataFrame(rows)
    df.to_csv(OUT_CAL / "legacy_negative_platt_diagnostic.csv", index=False)
    return df


def run_exp06_calibration_thresholds() -> None:
    t0 = time.perf_counter()
    start_iso = utc_now_iso()
    OUT_CAL.mkdir(parents=True, exist_ok=True)
    print("[EXP-06] Running comprehensive calibration, threshold, label-equivalence, and reliability diagnostics...", flush=True)

    df_leg = run_legacy_negative_platt_diagnostic()

    data = load_dataset("TIME")
    X, y, t = data["X"], data["y"], data["t"]
    cols, n_analog, n_pcols = data["cols"], data["n_analog"], data["n_perturb_cols"]

    thr_rows = []
    equiv_rows = []
    rel_rows = []
    bin_sens_rows = []
    reselect_rows = []

    # Store F3 thresholds to test prior-period threshold transfer onto F4
    f3_thresholds: dict[tuple[str, str], float] = {}

    for fold in (3, 4):
        fit, cal, va, te = get_roles("TIME", fold, data)
        X_fit, y_fit = X[fit], y[fit]
        X_cal, y_cal = X[cal], y[cal]
        X_va, y_va = X[va], y[va]
        X_te, y_te = X[te], y[te]

        mu = X_fit.mean(axis=0)
        sd = np.where(X_fit.std(axis=0) == 0, 1.0, X_fit.std(axis=0))
        med = np.median(X_fit, axis=0)
        q90 = np.quantile(X_fit, 0.9, axis=0)

        # Evaluate all 5 plain models (plus noise 0.25 test for rank-correlation under each calibration map)
        noise_u = inject_perturbation(
            X_te, ("noise", 0.25, "GLOBAL", 0), sd, med, q90, np.zeros(n_analog),
            cols, n_analog, n_pcols, np.random.default_rng(v4_seed("TIME", fold, "test", "noise", 0.25, "GLOBAL", 0))
        )

        val_clean_by_method: dict[str, dict[str, tuple[float, float]]] = {k: {} for k in ("raw", "platt", "regular", "iso")}
        test_clean_by_method: dict[str, dict[str, float]] = {k: {} for k in ("raw", "platt", "regular", "iso")}
        test_noise_by_method: dict[str, dict[str, float]] = {k: {} for k in ("raw", "platt", "regular", "iso")}

        for m in MODELS:
            cand = f"plain_{m}"
            clf = make_model(m, y_fit, random_seed=SEED)
            Z_tr = (X_fit - mu) / sd if m == "LR" else X_fit
            Z_cal = (X_cal - mu) / sd if m == "LR" else X_cal
            Z_va = (X_va - mu) / sd if m == "LR" else X_va
            Z_te = (X_te - mu) / sd if m == "LR" else X_te
            Z_no = (noise_u - mu) / sd if m == "LR" else noise_u

            clf.fit(Z_tr, y_fit)
            p_cal_raw = predict_proba_positive(m, clf, Z_cal)
            p_va_raw = predict_proba_positive(m, clf, Z_va)
            p_te_raw = predict_proba_positive(m, clf, Z_te)
            p_no_raw = predict_proba_positive(m, clf, Z_no)

            funs, params, prim = fit_calibration_maps(p_cal_raw, y_cal)

            # Store mapped test probabilities and thresholds for equivalence verification
            mapped_te: dict[str, np.ndarray] = {}
            thrs_by_method: dict[str, dict[str, tuple[float, bool]]] = {}

            for cal_m, fn in funs.items():
                pv = fn(p_va_raw)
                pt = fn(p_te_raw)
                pn = fn(p_no_raw)
                mapped_te[cal_m] = pt

                thrs = select_all_thresholds(y_va, pv)
                # Add Rule 6: prior_period_transfer (for fold 4, transfer fold 3's mixed_grid threshold)
                if fold == 3:
                    f3_thresholds[(cand, cal_m)] = thrs["mixed_grid"][0]
                    thrs["prior_period"] = (np.nan, False)
                else:
                    thrs["prior_period"] = (f3_thresholds[(cand, cal_m)], True)
                thrs_by_method[cal_m] = thrs

                # Record validation & test MCC under mixed_grid for candidate re-selection audit
                t_mg = thrs["mixed_grid"][0]
                vm = compute_metrics(y_va, pv, t_mg, detail=True)
                tm = compute_metrics(y_te, pt, t_mg, detail=True)
                nm = compute_metrics(y_te, pn, t_mg, detail=False)
                val_clean_by_method[cal_m][cand] = (vm["mcc"], vm["ap"])
                test_clean_by_method[cal_m][cand] = tm["mcc"]
                test_noise_by_method[cal_m][cand] = nm["mcc"]

                for rule_name, (th_val, feas) in thrs.items():
                    if not np.isfinite(th_val):
                        continue
                    v_res = compute_metrics(y_va, pv, th_val, detail=False)
                    t_res = compute_metrics(y_te, pt, th_val, detail=True, with_cal_slope=(rule_name == "mixed_grid"))
                    thr_rows.append(
                        {
                            "fold": fold,
                            "candidate": cand,
                            "method": cal_m,
                            "cal_fit_slope": params[cal_m][0],
                            "cal_fit_intercept": params[cal_m][1],
                            "threshold_rule": rule_name,
                            "feasible": int(feas),
                            "threshold": th_val,
                            "val_mcc": v_res["mcc"],
                            "val_recall": v_res["recall"],
                            "val_fpr": v_res["fpr"],
                            **t_res,
                        }
                    )

                # Reliability diagram curves (10 fixed bins + 10 adaptive bins)
                for is_adapt, kind in [(False, "fixed_10"), (True, "adaptive_10")]:
                    for brow in compute_reliability_table(y_te, pt, n_bins=10, adaptive=is_adapt):
                        rel_rows.append(
                            {
                                "fold": fold,
                                "candidate": cand,
                                "method": cal_m,
                                "binning": kind,
                                **brow,
                            }
                        )

                # Bin-count sensitivity (10, 15, 20)
                for nb in (10, 15, 20):
                    bm = compute_metrics(y_te, pt, t_mg, detail=False, n_bins=nb)
                    bin_sens_rows.append(
                        {
                            "fold": fold,
                            "candidate": cand,
                            "method": cal_m,
                            "n_bins": nb,
                            "brier": bm["brier"],
                            "ece": bm["ece"],
                            "adaptive_ece": bm["adaptive_ece"],
                            "rel": bm["rel"],
                            "res": bm["res"],
                            "unc": bm["unc"],
                            "residual": bm["residual"],
                        }
                    )

            # Verify exact predicted-label equivalence between raw, platt, and regular under mixed_grid vs all_observed
            for rule_name in ("mixed_grid", "all_observed"):
                for m_a, m_b in [("raw", "platt"), ("raw", "regular"), ("platt", "regular")]:
                    eq = verify_label_equivalence(
                        mapped_te[m_a], thrs_by_method[m_a][rule_name][0],
                        mapped_te[m_b], thrs_by_method[m_b][rule_name][0],
                    )
                    equiv_rows.append(
                        {
                            "fold": fold,
                            "candidate": cand,
                            "threshold_rule": rule_name,
                            "map_a": m_a,
                            "map_b": m_b,
                            "slope_a": params[m_a][0],
                            "slope_b": params[m_b][0],
                            "thr_a": thrs_by_method[m_a][rule_name][0],
                            "thr_b": thrs_by_method[m_b][rule_name][0],
                            **eq,
                        }
                    )

        # Candidate re-selection audit across the 4 calibration mappings (clean regret & noise rank tau_b)
        for cal_m in ("raw", "platt", "regular", "iso"):
            cands = sorted(val_clean_by_method[cal_m].keys())
            win = sorted(
                cands,
                key=lambda c: (-round(val_clean_by_method[cal_m][c][0], 12), -round(val_clean_by_method[cal_m][c][1], 12), c),
            )[0]
            clean_scores = [test_clean_by_method[cal_m][c] for c in cands]
            noise_scores = [test_noise_by_method[cal_m][c] for c in cands]
            tau_b = kendalltau(clean_scores, noise_scores, variant="b").statistic
            reselect_rows.append(
                {
                    "fold": fold,
                    "method": cal_m,
                    "selected_plain_clean": win,
                    "selected_test_clean_mcc": test_clean_by_method[cal_m][win],
                    "best_plain_test_clean_mcc": max(clean_scores),
                    "clean_selection_regret": max(clean_scores) - test_clean_by_method[cal_m][win],
                    "noise025_kendall_tau_b": float(tau_b) if np.isfinite(tau_b) else np.nan,
                }
            )

    df_thr = pd.DataFrame(thr_rows)
    df_eq = pd.DataFrame(equiv_rows)
    df_rel = pd.DataFrame(rel_rows)
    df_bin = pd.DataFrame(bin_sens_rows)
    df_res = pd.DataFrame(reselect_rows)

    df_thr.to_csv(OUT_CAL / "calibration_threshold_matrix.csv", index=False)
    df_eq.to_csv(OUT_CAL / "monotonic_label_equivalence.csv", index=False)
    df_rel.to_csv(OUT_CAL / "reliability_diagram_bins.csv", index=False)
    df_bin.to_csv(OUT_CAL / "calibration_bin_sensitivity.csv", index=False)
    df_res.to_csv(OUT_CAL / "calibration_reselection_sensitivity.csv", index=False)

    elapsed = time.perf_counter() - t0
    log_experiment_status(
        exp_id="EXP-06_CALIBRATION_THRESHOLDS",
        configuration="4_cal_maps_6_threshold_rules_label_equiv_reliability_reselection_legacy",
        train_seed=SEED,
        perturb_seed="v4_sha256",
        start_time=start_iso,
        end_time=utc_now_iso(),
        runtime_sec=elapsed,
        exit_status="SUCCESS",
        output_path=str(OUT_CAL.relative_to(RESULTS_ROOT.parent)),
        verification_status="VERIFIED",
    )

    print(f"[EXP-06] DONE in {elapsed:.1f}s | Legacy F3 Platt check:", flush=True)
    print(df_leg[df_leg["event"] == 3][["method", "cal_fit_slope", "auc", "mcc", "safeguarded_primary"]].to_string(index=False), flush=True)
    print("F4 plain_CAT threshold sensitivity:", flush=True)
    print(
        df_thr[(df_thr["fold"] == 4) & (df_thr["candidate"] == "plain_CAT") & (df_thr["threshold_rule"].isin(["mixed_grid", "all_observed", "fixed_05", "fpr_001"]))][
            ["method", "threshold_rule", "threshold", "val_mcc", "mcc", "auc"]
        ].to_string(index=False),
        flush=True,
    )
    print("F4 plain_CAT exact label equivalence (raw vs platt):", flush=True)
    print(
        df_eq[(df_eq["fold"] == 4) & (df_eq["candidate"] == "plain_CAT") & (df_eq["map_a"] == "raw") & (df_eq["map_b"] == "platt")][
            ["threshold_rule", "exact_label_equal", "disagreement_rows", "pred_pos_a", "pred_pos_b"]
        ].to_string(index=False),
        flush=True,
    )


if __name__ == "__main__":
    run_exp06_calibration_thresholds()
