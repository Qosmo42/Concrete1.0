#!/usr/bin/env python3
"""
exp_revision_supplements.py - Targeted empirical verification updates:
  1. Re-runs EXP-09 causal gap-resetting online alarm confirmation & pre-onset separation
     (updating 04_RESULTS/TEMPORAL_EXPOSURE/episode_operational_diagnostics.csv).
  2. Evaluates LOCF measurement staleness limits (max_age_s in {60, 300, 3600, unlimited})
     comparing carry-forward, median-fallback, and explicit abstention on onset-aligned
     6 h single-channel (DV_pressure) and 14-channel (multi_ALL) missing blocks.
  3. Verifies 10-seed FROZEN-MODEL representation swap (plain_XGB median vs native NaN on
     F3 & F4 DV_pressure outage) separately from 10-seed retrained pipelines.
  4. Audits cross-host / threading / discrete-grid sensitivity for plain_XGB on F3 & F4
     (raw scores, Platt map, mixed_grid notch cliff near 0.025-0.030, and IterativeImputer convergence).
"""
from __future__ import annotations

import platform
import sys
import time
import warnings
from pathlib import Path

import numpy as np
import pandas as pd
import scipy
import sklearn
import xgboost

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "EXPERIMENTS"))
sys.path.insert(0, str(Path(__file__).resolve().parent))

from calibration import compute_metrics, fit_calibration_maps
from perturbations import compute_temporal_window_spec
from preprocessing import MissingValuePreprocessor, causal_locf
from temporal_analysis import _causal_online_alarm_mask, _extract_runs
from thresholds import threshold_mixed_grid
from v5_core import (
    EVENTS,
    MODELS,
    MULTI_TRAIN_SEEDS,
    RESULTS_ROOT,
    SEED,
    get_roles,
    load_dataset,
    make_model,
    predict_proba_positive,
    ts_to_sec,
)

OUT_TEMP = RESULTS_ROOT / "TEMPORAL_EXPOSURE"
OUT_SENS = RESULTS_ROOT / "SENSITIVITY_ANALYSES"


def run_all_supplements() -> None:
    t0 = time.perf_counter()
    OUT_TEMP.mkdir(parents=True, exist_ok=True)
    OUT_SENS.mkdir(parents=True, exist_ok=True)
    data = load_dataset("TIME")
    X, y, t = data["X"], data["y"], data["t"]
    cols = data["cols"]
    dv_idx = cols.index("DV_pressure")

    # 1. Causal Online Gap-Resetting EXP-09 Operational Diagnostics
    print("[SUPP-1] Recomputing causal online gap-resetting EXP-09 operational diagnostics...", flush=True)
    ep_rows = []
    locf_rows = []

    for fold in (3, 4):
        fit, cal, va, te = get_roles("TIME", fold, data)
        X_fit, y_fit = X[fit], y[fit]
        X_cal, y_cal = X[cal], y[cal]
        X_va, y_va = X[va], y[va]
        X_te, y_te, t_te = X[te], y[te], t[te]

        pp_med = MissingValuePreprocessor("median", False).fit(X_fit)
        pp_lr = MissingValuePreprocessor("median", True).fit(X_fit)

        fitted = {}
        for m in MODELS:
            Z_tr = pp_lr.transform(X_fit) if m == "LR" else X_fit
            Z_cal = pp_lr.transform(X_cal) if m == "LR" else X_cal
            Z_va = pp_lr.transform(X_va) if m == "LR" else X_va
            clf = make_model(m, y_fit, random_seed=SEED)
            clf.fit(Z_tr, y_fit)
            funs, _, prim = fit_calibration_maps(predict_proba_positive(m, clf, Z_cal), y_cal)
            fn = funs[prim]
            th = threshold_mixed_grid(y_va, fn(predict_proba_positive(m, clf, Z_va)))
            fitted[m] = (clf, fn, th)

        # Continuous untouched follow-up stream
        f_ids = np.flatnonzero(
            (t > t[va].max() + 3600)
            & (t <= (ts_to_sec(EVENTS[fold - 1][1]) if fold == 3 else t[-1]))
        )
        X_fu, y_fu, t_fu = X[f_ids], y[f_ids], t[f_ids]
        diffs_fu = np.diff(t_fu)
        wall_hours_fu = float((t_fu[-1] - t_fu[0]) / 3600.0)
        obs_hours_gap60 = float(diffs_fu[diffs_fu <= 60].sum() / 3600.0)
        neg_step = (y_fu[:-1] == 0) & (y_fu[1:] == 0) & (diffs_fu <= 60)
        obs_normal_hours_gap60 = float(diffs_fu[neg_step].sum() / 3600.0)
        pos_fu = y_fu == 1
        neg_fu = y_fu == 0
        t_onset_fu = int(t_fu[np.flatnonzero(pos_fu)[0]])
        ev_start_fu = ts_to_sec(EVENTS[fold - 1][0])
        pre_onset_idx = np.flatnonzero(t_fu < ev_start_fu)
        first_pos_idx = int(np.flatnonzero(pos_fu)[0])

        for m in MODELS:
            clf, fn, th = fitted[m]
            Z_fu = pp_lr.transform(X_fu) if m == "LR" else X_fu
            p_fu = fn(predict_proba_positive(m, clf, Z_fu))
            yhat = p_fu >= th

            for min_c in (1, 3, 5):
                online_mask = _causal_online_alarm_mask(yhat, t_fu, min_consec=min_c, max_gap_s=60)
                alarm_active_pre_onset = bool(online_mask[pre_onset_idx[-1]]) if len(pre_onset_idx) > 0 else False
                tp_online = np.flatnonzero(online_mask & pos_fu)
                if len(tp_online) > 0:
                    ttd_online_confirm_s = float(int(t_fu[tp_online[0]]) - ev_start_fu)
                    cov_online_confirm = float(len(tp_online) / max(1, int(pos_fu.sum())))
                    onset_alarm_status = (
                        "already_active_pre_onset"
                        if (alarm_active_pre_onset and int(tp_online[0]) == first_pos_idx)
                        else "new_post_onset_trigger"
                    )
                else:
                    ttd_online_confirm_s = np.nan
                    cov_online_confirm = 0.0
                    onset_alarm_status = "missed_event"

                for merge_s in (0, 20, 60, 300):
                    all_runs = _extract_runs(yhat, t_fu, min_consec=min_c, merge_s=merge_s, max_gap_s=None)
                    raw_persist_runs = _extract_runs(yhat, t_fu, min_consec=min_c, merge_s=0, max_gap_s=None)
                    alarm_mask = np.zeros(len(y_fu), dtype=bool)
                    for s_i, e_i, _ in raw_persist_runs:
                        alarm_mask[s_i : e_i + 1] = True
                    tp_indices = np.flatnonzero(alarm_mask & pos_fu)
                    if len(tp_indices) > 0:
                        first_tp_t = int(t_fu[tp_indices[0]])
                        ttd_from_first_pos_s = float(first_tp_t - t_onset_fu)
                        ttd_from_label_start_s = float(first_tp_t - ev_start_fu)
                        det_cov = float(len(tp_indices) / max(1, int(pos_fu.sum())))
                    else:
                        ttd_from_first_pos_s = np.nan
                        ttd_from_label_start_s = np.nan
                        det_cov = 0.0

                    fp_runs_gap = _extract_runs(yhat & neg_fu, t_fu, min_consec=min_c, merge_s=merge_s, max_gap_s=60)
                    fp_runs_legacy = _extract_runs(yhat & neg_fu, t_fu, min_consec=min_c, merge_s=merge_s, max_gap_s=None)
                    fp_rows_online = int((online_mask & neg_fu).sum())
                    fp_rows_persist = int((alarm_mask & neg_fu).sum())
                    isolated_single_fps = sum(
                        1 for _, _, cnt in _extract_runs(yhat & neg_fu, t_fu, min_consec=1, merge_s=0, max_gap_s=60) if cnt == 1
                    )
                    ep_rows.append(
                        {
                            "fold": fold,
                            "candidate": f"plain_{m}",
                            "n_followup_rows": int(len(y_fu)),
                            "n_pos_rows": int(pos_fu.sum()),
                            "wall_hours": wall_hours_fu,
                            "obs_hours_gap60": obs_hours_gap60,
                            "obs_normal_hours_gap60": obs_normal_hours_gap60,
                            "min_consec": min_c,
                            "merge_window_s": merge_s,
                            "alarm_active_pre_onset": int(alarm_active_pre_onset),
                            "onset_alarm_status": onset_alarm_status,
                            "ttd_online_confirm_s": ttd_online_confirm_s,
                            "cov_online_confirm": cov_online_confirm,
                            "ttd_from_label_start_s": ttd_from_label_start_s,
                            "ttd_from_first_pos_row_s": ttd_from_first_pos_s,
                            "fault_detection_coverage": det_cov,
                            "missed_fault_frac": 1.0 - det_cov,
                            "fp_rows_online": fp_rows_online,
                            "fp_rows_after_persist": fp_rows_persist,
                            "isolated_single_row_fps": isolated_single_fps,
                            "n_fp_runs": len(fp_runs_gap),
                            "n_fp_runs_legacy_nogap": len(fp_runs_legacy),
                            "fp_runs_per_obs_normal_hour": float(len(fp_runs_gap) / max(1e-6, obs_normal_hours_gap60)),
                            "fp_runs_per_wall_hour": float(len(fp_runs_gap) / max(1e-6, wall_hours_fu)),
                            "n_total_alarm_episodes": len(all_runs),
                        }
                    )

        # 2. LOCF Staleness Age-Limit Sensitivity & All-14-Channel Abstention
        clf_xgb, fn_xgb, th_xgb = fitted["XGB"]
        dur_use = 21600 if fold == 3 else 3600  # 6h on F3, 1h on F4 (feasible onset-aligned)
        spec = compute_temporal_window_spec(t_te, y_te, "onset_aligned", dur_use, rng=None)
        if spec["feasible"]:
            mask_blk = spec["mask"]
            for scope_nm, ch_idx in [("single_DV_pressure", [dv_idx]), ("multi_ALL", list(range(len(cols))))]:
                u = X_te.copy()
                u[np.ix_(mask_blk, ch_idx)] = np.nan
                for max_age, act_lbl, act in [
                    (None, "locf_unlimited", "median"),
                    (60.0, "locf_age60s_to_median", "median"),
                    (300.0, "locf_age300s_to_median", "median"),
                    (3600.0, "locf_age3600s_to_median", "median"),
                    (60.0, "locf_age60s_abstain", "abstain"),
                    (300.0, "locf_age300s_abstain", "abstain"),
                    (0.0, "immediate_abstain", "abstain"),
                ]:
                    if act_lbl == "immediate_abstain":
                        Z_out = u.copy()
                        ab_mask = np.isnan(Z_out).any(axis=1)
                    else:
                        Z_out = causal_locf(u, pp_med.median_, timestamps=t_te, max_age_s=max_age, stale_action=act)
                        ab_mask = np.isnan(Z_out).any(axis=1)
                    cov = float((~ab_mask).mean())
                    ab_pos_frac = float(ab_mask[y_te == 1].mean()) if (y_te == 1).any() else 0.0
                    if (~ab_mask).any():
                        p_cov = fn_xgb(predict_proba_positive("XGB", clf_xgb, Z_out[~ab_mask]))
                        mr = compute_metrics(y_te[~ab_mask], p_cov, th_xgb, detail=False)
                        cmcc, crec = mr["mcc"], mr["recall"]
                    else:
                        cmcc, crec = np.nan, np.nan
                    locf_rows.append(
                        {
                            "fold": fold,
                            "duration_s": dur_use,
                            "scope": scope_nm,
                            "policy": act_lbl,
                            "max_age_s": -1 if max_age is None else max_age,
                            "threshold": float(th_xgb),
                            "coverage": cov,
                            "abstained_rows": int(ab_mask.sum()),
                            "abstained_pos_frac": ab_pos_frac,
                            "cond_mcc": cmcc,
                            "cond_recall": crec,
                        }
                    )

    df_ep = pd.DataFrame(ep_rows)
    df_ep.to_csv(OUT_TEMP / "episode_operational_diagnostics.csv", index=False)
    df_locf = pd.DataFrame(locf_rows)
    df_locf.to_csv(OUT_TEMP / "locf_staleness_and_multich_abstain.csv", index=False)

    print("[SUPP-1] Causal online F3 plain_XGB & F4 plain_CAT (merge=0):")
    print(
        df_ep[((df_ep["fold"] == 3) & (df_ep["candidate"] == "plain_XGB")) | ((df_ep["fold"] == 4) & (df_ep["candidate"] == "plain_CAT"))]
        .query("merge_window_s == 0")[
            ["fold", "candidate", "min_consec", "onset_alarm_status", "ttd_from_label_start_s", "ttd_online_confirm_s", "fault_detection_coverage", "cov_online_confirm", "n_fp_runs", "n_fp_runs_legacy_nogap"]
        ]
        .to_string(index=False)
    )
    print("\n[SUPP-2] LOCF staleness & all-14 abstention:")
    print(df_locf.round(4).to_string(index=False))

    # 3. 10-Seed FROZEN-MODEL Representation Swap (plain_XGB median vs native NaN)
    print("\n[SUPP-3] Verifying 10-seed FROZEN-MODEL swap (plain_XGB median vs native NaN)...", flush=True)
    frz_rows = []
    for fold in (3, 4):
        fit, cal, va, te = get_roles("TIME", fold, data)
        X_fit, y_fit = X[fit], y[fit]
        X_cal, y_cal = X[cal], y[cal]
        X_va, y_va = X[va], y[va]
        X_te, y_te = X[te], y[te]
        pp_med = MissingValuePreprocessor("median", False).fit(X_fit)
        X_dv_nan = X_te.copy()
        X_dv_nan[:, dv_idx] = np.nan
        X_dv_med = pp_med.transform(X_dv_nan)

        for tr_seed in MULTI_TRAIN_SEEDS:
            clf = make_model("XGB", y_fit, random_seed=tr_seed)
            clf.fit(X_fit, y_fit)
            funs, params, prim = fit_calibration_maps(predict_proba_positive("XGB", clf, X_cal), y_cal)
            fn = funs[prim]
            p_va_cal = fn(predict_proba_positive("XGB", clf, X_va))
            th = threshold_mixed_grid(y_va, p_va_cal)
            val_mcc_s = compute_metrics(y_va, p_va_cal, th, detail=False)["mcc"]
            raw_te = predict_proba_positive("XGB", clf, X_te)
            m_clean = compute_metrics(y_te, fn(raw_te), th, detail=False)
            m_med = compute_metrics(y_te, fn(predict_proba_positive("XGB", clf, X_dv_med)), th, detail=False)
            m_nat = compute_metrics(y_te, fn(predict_proba_positive("XGB", clf, X_dv_nan)), th, detail=False)
            frz_rows.append(
                {
                    "fold": fold,
                    "train_seed": tr_seed,
                    "primary_cal": prim,
                    "platt_slope": float(params["platt"][0]),
                    "platt_intercept": float(params["platt"][1]),
                    "threshold": float(th),
                    "val_mcc": float(val_mcc_s),
                    "test_raw_q50": float(np.median(raw_te)),
                    "test_raw_q95": float(np.quantile(raw_te, 0.95)),
                    "clean_mcc": m_clean["mcc"],
                    "frozen_median_mcc": m_med["mcc"],
                    "frozen_native_mcc": m_nat["mcc"],
                    "frozen_native_tp": m_nat["tp"],
                    "frozen_native_fp": m_nat["fp"],
                    "delta_native_minus_median": m_nat["mcc"] - m_med["mcc"],
                }
            )
    df_frz = pd.DataFrame(frz_rows)
    df_frz.to_csv(OUT_SENS / "multiseed_frozen_swap_dv_outage.csv", index=False)
    print(df_frz.groupby("fold")[["clean_mcc", "frozen_median_mcc", "frozen_native_mcc"]].agg(["median", "std", "min", "max"]).round(4).to_string())

    # 4. Cross-Host / Threading / Validation Grid Cliff Diagnostic (XGBoost F3 & F4)
    print("\n[SUPP-4] Auditing XGBoost hist vs exact & F4 mixed_grid threshold cliff...", flush=True)
    from xgboost import XGBClassifier
    cliff_rows = []
    for fold in (3, 4):
        fit, cal, va, te = get_roles("TIME", fold, data)
        X_fit, y_fit = X[fit], y[fit]
        X_cal, y_cal = X[cal], y[cal]
        X_va, y_va = X[va], y[va]
        X_te, y_te = X[te], y[te]
        pw = float((y_fit == 0).sum() / max(1, int(y_fit.sum())))
        X_dv_nan = X_te.copy()
        X_dv_nan[:, dv_idx] = np.nan

        for tm, nj in [("hist", 1), ("hist", 4), ("exact", 1)]:
            clf = XGBClassifier(
                n_estimators=250, max_depth=4, learning_rate=0.05, subsample=0.9, colsample_bytree=0.9,
                min_child_weight=1, reg_lambda=1.0, scale_pos_weight=pw, n_jobs=nj, random_state=SEED,
                eval_metric="logloss", tree_method=tm,
            )
            clf.fit(X_fit, y_fit)
            funs, params, prim = fit_calibration_maps(clf.predict_proba(X_cal)[:, 1], y_cal)
            fn = funs[prim]
            raw_va = clf.predict_proba(X_va)[:, 1]
            p_va = fn(raw_va)
            th = threshold_mixed_grid(y_va, p_va)
            raw_te = clf.predict_proba(X_te)[:, 1]
            p_te = fn(raw_te)
            m_cl = compute_metrics(y_te, p_te, th, detail=False)
            m_na = compute_metrics(y_te, fn(clf.predict_proba(X_dv_nan)[:, 1]), th, detail=False)
            # Also check sensitivity at adjacent uniform-grid notch (th +/- 0.005)
            m_notch_lo = compute_metrics(y_te, p_te, max(1e-6, th - 0.00495), detail=False)["mcc"]
            m_notch_hi = compute_metrics(y_te, p_te, min(1.0 - 1e-6, th + 0.00495), detail=False)["mcc"]
            cliff_rows.append(
                {
                    "fold": fold,
                    "os_platform": platform.platform(),
                    "python_ver": platform.python_version(),
                    "xgboost_ver": xgboost.__version__,
                    "numpy_ver": np.__version__,
                    "scipy_ver": scipy.__version__,
                    "sklearn_ver": sklearn.__version__,
                    "tree_method": tm,
                    "n_jobs": nj,
                    "platt_slope": params["platt"][0],
                    "platt_intercept": params["platt"][1],
                    "val_raw_q50": float(np.median(raw_va)),
                    "val_raw_q95": float(np.quantile(raw_va, 0.95)),
                    "test_raw_q50": float(np.median(raw_te)),
                    "test_raw_q95": float(np.quantile(raw_te, 0.95)),
                    "val_threshold": th,
                    "val_mcc_at_thr": compute_metrics(y_va, p_va, th, detail=False)["mcc"],
                    "val_mcc_at_thr_minus_1notch": compute_metrics(y_va, p_va, max(1e-6, th - 0.00495), detail=False)["mcc"],
                    "test_clean_mcc": m_cl["mcc"],
                    "test_clean_mcc_minus_1notch": m_notch_lo,
                    "test_clean_mcc_plus_1notch": m_notch_hi,
                    "test_dv_native_mcc": m_na["mcc"],
                }
            )
    df_cl = pd.DataFrame(cliff_rows)
    df_cl.to_csv(OUT_SENS / "xgb_environment_cliff_diagnostic.csv", index=False)
    print(df_cl[["fold", "tree_method", "n_jobs", "val_threshold", "test_clean_mcc", "test_clean_mcc_minus_1notch", "test_dv_native_mcc"]].round(5).to_string(index=False))

    # 5. Event F4 Constant Digital Channel Control (Caudal_impulses)
    #    Separates classification MCC change from physical signal reconstruction
    print("\n[SUPP-5] Running F4 Caudal_impulses constant binary channel control...", flush=True)
    ci_idx = cols.index("Caudal_impulses")
    fit4, cal4, va4, te4 = get_roles("TIME", 4, data)
    X_fit4, y_fit4 = X[fit4], y[fit4]
    X_cal4, y_cal4 = X[cal4], y[cal4]
    X_va4, y_va4 = X[va4], y[va4]
    X_te4, y_te4 = X[te4], y[te4]
    clf_cat4 = make_model("CAT", y_fit4, random_seed=SEED)
    clf_cat4.fit(X_fit4, y_fit4)
    funs4, params4, prim4 = fit_calibration_maps(predict_proba_positive("CAT", clf_cat4, X_cal4), y_cal4)
    fn4 = funs4[prim4]
    th4 = threshold_mixed_grid(y_va4, fn4(predict_proba_positive("CAT", clf_cat4, X_va4)))

    pp_iter4 = MissingValuePreprocessor("iterative", False).fit(X_fit4)
    X_ci_nan = X_te4.copy()
    X_ci_nan[:, ci_idx] = np.nan
    X_ci_iter = pp_iter4.transform(X_ci_nan)
    imp_vals = X_ci_iter[:, ci_idx]
    X_ci_bin = X_ci_iter.copy()
    X_ci_bin[:, ci_idx] = (imp_vals >= 0.5).astype(float)
    X_ci_zero = X_te4.copy()
    X_ci_zero[:, ci_idx] = 0.0

    caudal_rows = []
    for lbl, Z_in in [
        ("original_all_1", X_te4),
        ("iterative_raw", X_ci_iter),
        ("iterative_binarized_0.5", X_ci_bin),
        ("constant_0", X_ci_zero),
        ("native_NaN", X_ci_nan),
    ]:
        mr = compute_metrics(y_te4, fn4(predict_proba_positive("CAT", clf_cat4, Z_in)), th4, detail=False)
        caudal_rows.append(
            {
                "fold": 4,
                "model": "plain_CAT",
                "channel": "Caudal_impulses",
                "intervention": lbl,
                "threshold": float(th4),
                "platt_slope": float(params4["platt"][0]),
                "platt_intercept": float(params4["platt"][1]),
                "mcc": mr["mcc"],
                "tp": mr["tp"],
                "fp": mr["fp"],
                "fn": mr["fn"],
                "tn": mr["tn"],
                "imputed_min": float(imp_vals.min()) if "iterative" in lbl else np.nan,
                "imputed_max": float(imp_vals.max()) if "iterative" in lbl else np.nan,
                "n_outside_0_1": int(((imp_vals < 0.0) | (imp_vals > 1.0)).sum()) if "iterative" in lbl else 0,
                "n_lt_0.5_total": int((imp_vals < 0.5).sum()) if "iterative" in lbl else 0,
                "n_lt_0.5_pos": int(((imp_vals < 0.5) & (y_te4 == 1)).sum()) if "iterative" in lbl else 0,
                "n_lt_0.5_neg": int(((imp_vals < 0.5) & (y_te4 == 0)).sum()) if "iterative" in lbl else 0,
            }
        )
    df_caud = pd.DataFrame(caudal_rows)
    df_caud.to_csv(OUT_SENS / "f4_caudal_impulses_control.csv", index=False)
    print(df_caud[["intervention", "threshold", "mcc", "tp", "fp", "n_outside_0_1", "n_lt_0.5_pos", "n_lt_0.5_neg"]].round(6).to_string(index=False))

    print(f"\n[SUPP] ALL supplementary audits DONE in {time.perf_counter() - t0:.1f}s.", flush=True)


if __name__ == "__main__":
    run_all_supplements()
