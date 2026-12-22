#!/usr/bin/env python3
"""
physical_sensor_analysis.py - EXP-03 (Physical Sensor Mechanisms & Metrology Audit)
and EXP-04 (F3-F4 Operating-Condition Shift & 6 Training-Only Baselines).

Covers Sections 7 and 8:
  - Complete analogue (7) and digital (7) sensor characterization across Fit/Cal/Val/Test
    (min, q05, q25, median, mean, q75, q95, max, iqr, std, class-conditional, COMP state).
  - F3 H1 -0.266 bar support-violation audit (% all, % positive, % negative outside training support,
    distance outside training range) and sensitivity across 6 controlled stress constructions:
    (1) unrestricted empirical increment, (2) training-support clipped, (3) COMP state-conditioned,
    (4) fixed physical-unit offsets, (5) training-SD offsets, (6) empirical d_j sensitivity across
    quantiles {90, 95, 99} and max_dt {30, 60, 120, 300 s}.
  - F3-F4 DV_pressure operating-condition shift + 6 baselines:
    single-channel threshold, 1-level decision tree (DV_pressure & multivariate),
    regularized LR (C=0.01/0.1/1.0), shallow multivariate tree (depth=3),
    majority-class, and training-prevalence baselines + cross-event threshold transfer.
"""
from __future__ import annotations

import sys
import time
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score, roc_auc_score
from sklearn.tree import DecisionTreeClassifier

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "EXPERIMENTS"))
from calibration import compute_metrics, fit_calibration_maps
from perturbations import apply_physical_offset_variant, compute_empirical_increments
from thresholds import threshold_all_observed, threshold_mixed_grid
from v5_core import (
    METRO_ANALOG,
    METRO_COLS,
    METRO_DIGITAL,
    METRO_UNITS,
    MODELS,
    RESULTS_ROOT,
    SEED,
    get_roles,
    load_dataset,
    log_experiment_status,
    make_model,
    predict_proba_positive,
    utc_now_iso,
)

OUT_PHYS = RESULTS_ROOT / "PHYSICAL_SENSOR_ANALYSIS"

SENSOR_DESCRIPTIONS = {
    "TP2": ("Pressure on compressor", "bar", "Analogue", "Upstream compressor discharge pressure"),
    "TP3": ("Pressure generated at pneumatic panel", "bar", "Analogue", "Main pneumatic panel pressure"),
    "H1": ("Pressure drop at cyclonic filter discharge valve", "bar", "Analogue", "Cyclonic separator blow-off differential pressure"),
    "DV_pressure": ("Pressure drop at air-dryer tower discharge", "bar", "Analogue", "Air-dryer tower purge differential pressure; near zero under normal load"),
    "Reservoirs": ("Downstream air reservoir pressure", "bar", "Analogue", "Main reservoir storage pressure (tracks TP3)"),
    "Oil_temperature": ("Compressor lubricating oil temperature", "deg C", "Analogue", "Thermal state of air-compressor oil circuit"),
    "Motor_current": ("Single-phase motor current", "A", "Analogue", "Electrical load (~0 A off, ~4 A offloaded, ~7 A loaded, ~9 A startup)"),
    "COMP": ("Air intake valve electrical signal", "binary (0/1)", "Digital", "0 = compressor loading/intake active, 1 = unloaded/no air intake"),
    "DV_eletric": ("Compressor outlet valve electrical signal", "binary (0/1)", "Digital", "Controls air-dryer discharge valve"),
    "Towers": ("Active air-dryer tower selector", "binary (0/1)", "Digital", "Alternates between drying tower 1 and tower 2"),
    "MPG": ("Main pressure gauge switch (start signal)", "binary (0/1)", "Digital", "Triggers compressor start below low pressure threshold"),
    "Pressure_switch": ("Dryer tower discharge detection switch", "binary (0/1)", "Digital", "Indicates active air-dryer discharge"),
    "Oil_level": ("Oil reservoir level indicator", "binary (0/1)", "Digital", "Flags low lubricating oil level"),
    "Caudal_impulses": ("Airflow impulse counter signal", "binary (0/1)", "Digital", "Pulse indicator of compressed air flow to reservoirs"),
}

FIXED_PHYSICAL_OFFSETS = {
    "TP2": [-1.0, -0.5, -0.25, -0.1, 0.1, 0.25, 0.5, 1.0],
    "TP3": [-1.0, -0.5, -0.25, -0.1, 0.1, 0.25, 0.5, 1.0],
    "H1": [-1.0, -0.5, -0.266, -0.25, -0.1, 0.1, 0.25, 0.266, 0.5, 1.0],
    "DV_pressure": [-1.0, -0.5, -0.25, -0.1, 0.1, 0.25, 0.5, 1.0],
    "Reservoirs": [-1.0, -0.5, -0.25, -0.1, 0.1, 0.25, 0.5, 1.0],
    "Oil_temperature": [-5.0, -2.0, -1.0, 1.0, 2.0, 5.0],
    "Motor_current": [-2.0, -1.0, -0.5, 0.5, 1.0, 2.0],
}


def run_exp03_physical_audit() -> None:
    t0 = time.perf_counter()
    start_iso = utc_now_iso()
    OUT_PHYS.mkdir(parents=True, exist_ok=True)
    print("[EXP-03] Running physical sensor distribution, support-violation, and d_j sensitivity audit...", flush=True)

    data = load_dataset("TIME")
    X, y, t = data["X"], data["y"], data["t"]
    cols, n_analog, n_pcols = data["cols"], data["n_analog"], data["n_perturb_cols"]
    comp_idx = cols.index("COMP")

    analog_rows = []
    digital_rows = []
    dj_sens_rows = []
    support_rows = []
    variant_rows = []

    for fold in (3, 4):
        fit, cal, va, te = get_roles("TIME", fold, data)
        X_fit, y_fit, t_fit = X[fit], y[fit], t[fit]
        X_cal, y_cal = X[cal], y[cal]
        X_va, y_va = X[va], y[va]
        X_te, y_te = X[te], y[te]

        # 1. Analogue channel distributions across all 4 roles + class-conditional + COMP state
        for role_name, idx in [("fit", fit), ("calibration", cal), ("validation", va), ("test", te)]:
            Xr, yr = X[idx], y[idx]
            for subset_name, mask in [
                ("all", np.ones(len(idx), dtype=bool)),
                ("neg_y0", yr == 0),
                ("pos_y1", yr == 1),
                ("comp0_loaded", Xr[:, comp_idx] == 0),
                ("comp1_unloaded", Xr[:, comp_idx] == 1),
            ]:
                if mask.sum() == 0:
                    continue
                Xs = Xr[mask]
                for j, ch in enumerate(METRO_ANALOG):
                    v = Xs[:, j]
                    q05, q25, q50, q75, q95 = np.quantile(v, [0.05, 0.25, 0.50, 0.75, 0.95])
                    desc, unit, kind, phys_role = SENSOR_DESCRIPTIONS[ch]
                    analog_rows.append(
                        {
                            "fold": fold,
                            "role": role_name,
                            "subset": subset_name,
                            "channel": ch,
                            "unit": unit,
                            "description": desc,
                            "process_role": phys_role,
                            "n": int(len(v)),
                            "min": float(v.min()),
                            "q05": float(q05),
                            "q25": float(q25),
                            "median": float(q50),
                            "mean": float(v.mean()),
                            "q75": float(q75),
                            "q95": float(q95),
                            "max": float(v.max()),
                            "iqr": float(q75 - q25),
                            "std": float(v.std()),
                        }
                    )
                for j_off, ch in enumerate(METRO_DIGITAL):
                    v = Xs[:, n_analog + j_off]
                    desc, unit, kind, phys_role = SENSOR_DESCRIPTIONS[ch]
                    trans_rate = float(np.mean(np.diff(v) != 0)) if len(v) > 1 else 0.0
                    digital_rows.append(
                        {
                            "fold": fold,
                            "role": role_name,
                            "subset": subset_name,
                            "channel": ch,
                            "unit": unit,
                            "description": desc,
                            "process_role": phys_role,
                            "n": int(len(v)),
                            "frac_one": float(v.mean()),
                            "frac_zero": float(1.0 - v.mean()),
                            "transition_rate": trans_rate,
                        }
                    )

        # 2. Empirical increment d_j sensitivity across quantiles {90, 95, 99} and max_dt {30, 60, 120, 300 s}
        for max_dt in (30, 60, 120, 300):
            for q in (0.90, 0.95, 0.99):
                inc_q, n_pairs = compute_empirical_increments(
                    X_fit, y_fit, t_fit, n_analog, n_pcols, max_dt=max_dt, quantile=q
                )
                for j, ch in enumerate(METRO_ANALOG):
                    dj_sens_rows.append(
                        {
                            "fold": fold,
                            "max_dt_s": max_dt,
                            "quantile": q,
                            "retained_pairs": n_pairs,
                            "channel": ch,
                            "unit": METRO_UNITS[ch],
                            "d_j": float(inc_q[j]),
                            "fit_std": float(X_fit[:, j].std()),
                            "ratio_dj_to_std": float(inc_q[j] / max(1e-12, X_fit[:, j].std())),
                        }
                    )

        # 3. Train frozen V4 reference models (plain_XGB, plain_CAT, aug_CAT, plain_LR, plain_RF, plain_LGBM)
        #    for controlled physical stress testing
        sd = X_fit.std(axis=0)
        mu = X_fit.mean(axis=0)
        sc_lr = np.where(sd == 0, 1.0, sd)
        fit_min = X_fit.min(axis=0)
        fit_max = X_fit.max(axis=0)
        inc95, _ = compute_empirical_increments(X_fit, y_fit, t_fit, n_analog, n_pcols, max_dt=120, quantile=0.95)

        eval_models = {}
        for m in MODELS:
            clf = make_model(m, y_fit, random_seed=SEED)
            Z_tr = (X_fit - mu) / sc_lr if m == "LR" else X_fit
            Z_cal = (X_cal - mu) / sc_lr if m == "LR" else X_cal
            Z_va = (X_va - mu) / sc_lr if m == "LR" else X_va
            clf.fit(Z_tr, y_fit)
            funs, _, prim = fit_calibration_maps(predict_proba_positive(m, clf, Z_cal), y_cal)
            pv = funs[prim](predict_proba_positive(m, clf, Z_va))
            th = threshold_mixed_grid(y_va, pv)
            eval_models[f"plain_{m}"] = (m, clf, funs[prim], th)

        def eval_u(u_mat: np.ndarray, meta_dict: dict[str, Any]) -> None:
            for cname, (m, clf, fn, th) in eval_models.items():
                Z = (u_mat - mu) / sc_lr if m == "LR" else u_mat
                p = fn(predict_proba_positive(m, clf, Z))
                mr = compute_metrics(y_te, p, th, detail=False)
                variant_rows.append(
                    {
                        **meta_dict,
                        "candidate": cname,
                        "mcc": mr["mcc"],
                        "recall": mr["recall"],
                        "fpr": mr["fpr"],
                        "brier": mr["brier"],
                        "ece": mr["ece"],
                        "tp": mr["tp"],
                        "fp": mr["fp"],
                    }
                )

        # Support-violation & 6-construction sensitivity across all 7 analogue channels
        for j, ch in enumerate(METRO_ANALOG):
            fmin, fmax = float(fit_min[j]), float(fit_max[j])
            # Evaluate ±d_j (95th pct, max_dt=120) and ±1*sigma
            stress_deltas = [
                ("empirical_d95_neg", -float(inc95[j])),
                ("empirical_d95_pos", +float(inc95[j])),
                ("sd_1_neg", -float(sd[j])),
                ("sd_1_pos", +float(sd[j])),
            ]
            for label_d, delta in stress_deltas:
                u_unr = apply_physical_offset_variant(X_te, j, delta, "unrestricted", fmin, fmax)
                vals = u_unr[:, j]
                below = vals < fmin
                above = vals > fmax
                outside = below | above
                pos_m = y_te == 1
                neg_m = y_te == 0
                dist_out = np.where(below, fmin - vals, np.where(above, vals - fmax, 0.0))
                support_rows.append(
                    {
                        "fold": fold,
                        "channel": ch,
                        "unit": METRO_UNITS[ch],
                        "perturbation": label_d,
                        "delta": delta,
                        "fit_min": fmin,
                        "fit_max": fmax,
                        "pct_all_outside": float(100.0 * outside.mean()),
                        "pct_all_below": float(100.0 * below.mean()),
                        "pct_all_above": float(100.0 * above.mean()),
                        "pct_pos_outside": float(100.0 * outside[pos_m].mean()),
                        "pct_neg_outside": float(100.0 * outside[neg_m].mean()),
                        "max_dist_outside": float(dist_out.max()),
                        "median_dist_outside_pos": float(dist_out[pos_m].median()) if hasattr(dist_out, "median") else float(np.median(dist_out[pos_m])),
                    }
                )
                # Compare 4 structural variants (unrestricted, clipped, loaded-only, unloaded-only)
                for var_name in ("unrestricted", "clipped_train_support", "state_loaded_only", "state_unloaded_only"):
                    u_v = apply_physical_offset_variant(
                        X_te, j, delta, var_name, fmin, fmax, comp_col=X_te[:, comp_idx]
                    )
                    eval_u(
                        u_v,
                        {
                            "fold": fold,
                            "channel": ch,
                            "unit": METRO_UNITS[ch],
                            "construction": f"{label_d}__{var_name}",
                            "base_scale": label_d,
                            "variant": var_name,
                            "delta": delta,
                        },
                    )

            # Fixed physical-unit offsets for every analogue channel
            for phys_d in FIXED_PHYSICAL_OFFSETS[ch]:
                u_p = apply_physical_offset_variant(X_te, j, phys_d, "unrestricted", fmin, fmax)
                eval_u(
                    u_p,
                    {
                        "fold": fold,
                        "channel": ch,
                        "unit": METRO_UNITS[ch],
                        "construction": "fixed_physical_unit",
                        "base_scale": "fixed_physical",
                        "variant": "unrestricted",
                        "delta": float(phys_d),
                    },
                )

    pd.DataFrame(analog_rows).to_csv(OUT_PHYS / "analogue_channel_distributions.csv", index=False)
    pd.DataFrame(digital_rows).to_csv(OUT_PHYS / "digital_channel_distributions.csv", index=False)
    pd.DataFrame(dj_sens_rows).to_csv(OUT_PHYS / "empirical_increment_dj_sensitivity.csv", index=False)
    df_sup = pd.DataFrame(support_rows)
    df_sup.to_csv(OUT_PHYS / "training_support_violations.csv", index=False)
    df_var = pd.DataFrame(variant_rows)
    df_var.to_csv(OUT_PHYS / "physical_offset_variant_results.csv", index=False)

    elapsed = time.perf_counter() - t0
    log_experiment_status(
        exp_id="EXP-03_PHYSICAL_SENSORS",
        configuration="7_analog_7_digital_support_clipping_state_fixed_dj_sensitivity",
        train_seed=SEED,
        perturb_seed="deterministic",
        start_time=start_iso,
        end_time=utc_now_iso(),
        runtime_sec=elapsed,
        exit_status="SUCCESS",
        output_path=str(OUT_PHYS.relative_to(RESULTS_ROOT.parent)),
        verification_status="VERIFIED",
    )

    h1_f3 = df_sup[(df_sup["fold"] == 3) & (df_sup["channel"] == "H1") & (df_sup["perturbation"] == "empirical_d95_neg")].iloc[0]
    h1_v = df_var[(df_var["fold"] == 3) & (df_var["channel"] == "H1") & (df_var["base_scale"] == "empirical_d95_neg")]
    print(
        f"[EXP-03] DONE in {elapsed:.1f}s | F3 H1 delta={h1_f3['delta']:.4f} bar: "
        f"all_out={h1_f3['pct_all_outside']:.2f}%, pos_out={h1_f3['pct_pos_outside']:.2f}%, neg_out={h1_f3['pct_neg_outside']:.2f}%",
        flush=True,
    )
    print(
        h1_v[h1_v["candidate"].isin(["plain_XGB", "plain_CAT"])][["variant", "candidate", "mcc", "tp", "fp"]].to_string(index=False),
        flush=True,
    )


def run_exp04_operating_shift() -> None:
    t0 = time.perf_counter()
    start_iso = utc_now_iso()
    OUT_PHYS.mkdir(parents=True, exist_ok=True)
    print("[EXP-04] Running F3-F4 operating-condition shift & 6 training-only baselines...", flush=True)

    data = load_dataset("TIME")
    X, y = data["X"], data["y"]
    cols = data["cols"]
    dv_idx = cols.index("DV_pressure")

    shift_rows = []
    baseline_rows = []
    transfer_rows = []

    # First audit per-channel single-feature raw discrimination (ROC-AUC, AP) and distribution medians in F3 vs F4
    role_store = {}
    for fold in (3, 4):
        fit, cal, va, te = get_roles("TIME", fold, data)
        role_store[fold] = (fit, cal, va, te)
        for j, ch in enumerate(METRO_ANALOG):
            for rname, idx in [("fit", fit), ("validation", va), ("test", te)]:
                vals = X[idx, j]
                yr = y[idx]
                auc_raw = float(roc_auc_score(yr, vals))
                auc_orient = max(auc_raw, 1.0 - auc_raw)
                ap_pos = float(average_precision_score(yr, vals))
                ap_neg = float(average_precision_score(yr, -vals))
                shift_rows.append(
                    {
                        "fold": fold,
                        "role": rname,
                        "channel": ch,
                        "unit": METRO_UNITS[ch],
                        "neg_median": float(np.median(vals[yr == 0])),
                        "neg_q25": float(np.quantile(vals[yr == 0], 0.25)),
                        "neg_q75": float(np.quantile(vals[yr == 0], 0.75)),
                        "pos_median": float(np.median(vals[yr == 1])),
                        "pos_q25": float(np.quantile(vals[yr == 1], 0.25)),
                        "pos_q75": float(np.quantile(vals[yr == 1], 0.75)),
                        "raw_roc_auc": auc_raw,
                        "oriented_roc_auc": auc_orient,
                        "raw_ap_high": ap_pos,
                        "raw_ap_low": ap_neg,
                    }
                )

    # Fit 6 required training-only baselines on F3 and F4, tune threshold strictly on validation
    saved_thresholds: dict[tuple[int, str], tuple[Any, float, Any]] = {}
    for fold in (3, 4):
        fit, cal, va, te = role_store[fold]
        X_fit, y_fit = X[fit], y[fit]
        X_cal, y_cal = X[cal], y[cal]
        X_va, y_va = X[va], y[va]
        X_te, y_te = X[te], y[te]
        mu = X_fit.mean(axis=0)
        sd = np.where(X_fit.std(axis=0) == 0, 1.0, X_fit.std(axis=0))

        # Baseline 1: Single-channel threshold classifier on DV_pressure (raw physical bar threshold learned on val)
        # Orientation learned strictly on fit (pos_mean > neg_mean => higher DV_pressure indicates fault)
        sign_dv = 1.0 if X_fit[y_fit == 1, dv_idx].mean() >= X_fit[y_fit == 0, dv_idx].mean() else -1.0
        dv_val_scores = sign_dv * X_va[:, dv_idx]
        dv_thr_phys = threshold_all_observed(y_va, dv_val_scores)
        # Map raw DV_pressure to [0,1] via sigmoid fit on calibration for probability reliability comparison
        lr_dv_cal = LogisticRegression(C=1000.0, max_iter=1000).fit(X_cal[:, [dv_idx]], y_cal)
        p_va_dv = lr_dv_cal.predict_proba(X_va[:, [dv_idx]])[:, 1]
        p_te_dv = lr_dv_cal.predict_proba(X_te[:, [dv_idx]])[:, 1]
        # Direct physical threshold evaluation
        val_pred_dv = (sign_dv * X_va[:, dv_idx] >= dv_thr_phys).astype(float)
        te_pred_dv = (sign_dv * X_te[:, dv_idx] >= dv_thr_phys).astype(float)
        baseline_rows.append(
            {
                "fold": fold,
                "baseline": "single_channel_DV_threshold",
                "feature_set": "DV_pressure",
                "learned_param": f"DV_pressure >= {dv_thr_phys * sign_dv:.4f} bar",
                "val_mcc": compute_metrics(y_va, val_pred_dv, 0.5)["mcc"],
                "val_auc": float(roc_auc_score(y_va, sign_dv * X_va[:, dv_idx])),
                **compute_metrics(y_te, te_pred_dv, 0.5, detail=False),
                "auc": float(roc_auc_score(y_te, sign_dv * X_te[:, dv_idx])),
                "ap": float(average_precision_score(y_te, sign_dv * X_te[:, dv_idx])),
                "cal_brier": compute_metrics(y_te, p_te_dv, 0.5)["brier"],
                "cal_ece": compute_metrics(y_te, p_te_dv, 0.5)["ece"],
            }
        )
        saved_thresholds[(fold, "single_channel_DV_threshold")] = ("dv_thresh", dv_thr_phys, sign_dv)

        # Baseline 2a & 2b: One-level decision tree (DV_pressure only, and all 14 channels)
        for bname, col_idx in [("one_level_tree_DV", [dv_idx]), ("one_level_tree_14ch", list(range(len(cols))))]:
            stump = DecisionTreeClassifier(max_depth=1, class_weight="balanced", random_state=SEED)
            stump.fit(X_fit[:, col_idx], y_fit)
            split_feat = cols[col_idx[int(stump.tree_.feature[0])]]
            split_thr = float(stump.tree_.threshold[0])
            funs, _, prim = fit_calibration_maps(stump.predict_proba(X_cal[:, col_idx])[:, 1], y_cal)
            pv = funs[prim](stump.predict_proba(X_va[:, col_idx])[:, 1])
            pt = funs[prim](stump.predict_proba(X_te[:, col_idx])[:, 1])
            th = threshold_mixed_grid(y_va, pv)
            baseline_rows.append(
                {
                    "fold": fold,
                    "baseline": bname,
                    "feature_set": "DV_pressure" if len(col_idx) == 1 else "all_14",
                    "learned_param": f"split {split_feat} <= {split_thr:.4f}; p_thr={th:.4f}",
                    "val_mcc": compute_metrics(y_va, pv, th)["mcc"],
                    "val_auc": float(roc_auc_score(y_va, pv)),
                    **compute_metrics(y_te, pt, th, detail=True),
                    "cal_brier": compute_metrics(y_te, pt, th)["brier"],
                    "cal_ece": compute_metrics(y_te, pt, th)["ece"],
                }
            )
            saved_thresholds[(fold, bname)] = (stump, th, (col_idx, funs[prim]))

        # Baseline 3: Regularized Logistic Regression (C=0.01, 0.1, 1.0)
        for C_val in (0.01, 0.1, 1.0):
            lr = LogisticRegression(C=C_val, max_iter=3000, class_weight="balanced", random_state=SEED)
            lr.fit((X_fit - mu) / sd, y_fit)
            funs, _, prim = fit_calibration_maps(lr.predict_proba((X_cal - mu) / sd)[:, 1], y_cal)
            pv = funs[prim](lr.predict_proba((X_va - mu) / sd)[:, 1])
            pt = funs[prim](lr.predict_proba((X_te - mu) / sd)[:, 1])
            th = threshold_mixed_grid(y_va, pv)
            bname = f"regularized_LR_C{C_val}"
            baseline_rows.append(
                {
                    "fold": fold,
                    "baseline": bname,
                    "feature_set": "all_14_standardized",
                    "learned_param": f"C={C_val}; p_thr={th:.4f}",
                    "val_mcc": compute_metrics(y_va, pv, th)["mcc"],
                    "val_auc": float(roc_auc_score(y_va, pv)),
                    **compute_metrics(y_te, pt, th, detail=True),
                    "cal_brier": compute_metrics(y_te, pt, th)["brier"],
                    "cal_ece": compute_metrics(y_te, pt, th)["ece"],
                }
            )
            saved_thresholds[(fold, bname)] = (lr, th, (mu, sd, funs[prim]))

        # Baseline 4: Simple multivariate shallow decision tree (depth=3)
        stree = make_model("SHALLOW_TREE", y_fit, random_seed=SEED)
        stree.fit(X_fit, y_fit)
        funs, _, prim = fit_calibration_maps(stree.predict_proba(X_cal)[:, 1], y_cal)
        pv = funs[prim](stree.predict_proba(X_va)[:, 1])
        pt = funs[prim](stree.predict_proba(X_te)[:, 1])
        th = threshold_mixed_grid(y_va, pv)
        baseline_rows.append(
            {
                "fold": fold,
                "baseline": "shallow_multivariate_tree_d3",
                "feature_set": "all_14",
                "learned_param": f"max_depth=3; p_thr={th:.4f}",
                "val_mcc": compute_metrics(y_va, pv, th)["mcc"],
                "val_auc": float(roc_auc_score(y_va, pv)),
                **compute_metrics(y_te, pt, th, detail=True),
                "cal_brier": compute_metrics(y_te, pt, th)["brier"],
                "cal_ece": compute_metrics(y_te, pt, th)["ece"],
            }
        )

        # Baseline 5: Majority-class baseline (always predicts 0)
        p_maj_va = np.zeros(len(y_va), dtype=np.float64)
        p_maj_te = np.zeros(len(y_te), dtype=np.float64)
        baseline_rows.append(
            {
                "fold": fold,
                "baseline": "majority_class",
                "feature_set": "none",
                "learned_param": "predict_0",
                "val_mcc": compute_metrics(y_va, p_maj_va, 0.5)["mcc"],
                "val_auc": 0.5,
                **compute_metrics(y_te, p_maj_te, 0.5, detail=True),
                "cal_brier": compute_metrics(y_te, p_maj_te, 0.5)["brier"],
                "cal_ece": compute_metrics(y_te, p_maj_te, 0.5)["ece"],
            }
        )

        # Baseline 6: Training-prevalence constant probability baseline
        prev = float(y_fit.mean())
        p_prev_va = np.full(len(y_va), prev, dtype=np.float64)
        p_prev_te = np.full(len(y_te), prev, dtype=np.float64)
        baseline_rows.append(
            {
                "fold": fold,
                "baseline": "training_prevalence",
                "feature_set": "none",
                "learned_param": f"p={prev:.6f}; thr=0.50",
                "val_mcc": compute_metrics(y_va, p_prev_va, 0.5)["mcc"],
                "val_auc": 0.5,
                **compute_metrics(y_te, p_prev_te, 0.5, detail=True),
                "cal_brier": compute_metrics(y_te, p_prev_te, 0.5)["brier"],
                "cal_ece": compute_metrics(y_te, p_prev_te, 0.5)["ece"],
            }
        )

    # Cross-event operating-point transfer check: F3 DV_pressure threshold evaluated on F4, and oracle F4 DV threshold (diagnostic only)
    _, _, _, te3 = role_store[3]
    _, _, _, te4 = role_store[4]
    _, thr_f3, sign_f3 = saved_thresholds[(3, "single_channel_DV_threshold")]
    _, thr_f4, sign_f4 = saved_thresholds[(4, "single_channel_DV_threshold")]
    # Also compute retrospective oracle threshold on F4 test (EXPLICITLY LABELED RETROSPECTIVE UPPER BOUND ONLY.)
    thr_f4_oracle = threshold_all_observed(y[te4], sign_f4 * X[te4, dv_idx])
    for desc, target_fold, te_idx, thr_val, sgn, mode_lbl in [
        ("F3_val_thr_on_F3_test", 3, te3, thr_f3, sign_f3, "prospective"),
        ("F4_val_thr_on_F4_test", 4, te4, thr_f4, sign_f4, "prospective"),
        ("F3_val_thr_on_F4_test", 4, te4, thr_f3, sign_f3, "cross_event_transfer"),
        ("F4_oracle_test_thr_on_F4_test", 4, te4, thr_f4_oracle, sign_f4, "retrospective_oracle_diagnostic"),
    ]:
        preds = (sgn * X[te_idx, dv_idx] >= thr_val).astype(float)
        mr = compute_metrics(y[te_idx], preds, 0.5, detail=False)
        transfer_rows.append(
            {
                "scenario": desc,
                "target_fold": target_fold,
                "mode": mode_lbl,
                "dv_threshold_bar": float(thr_val * sgn),
                "mcc": mr["mcc"],
                "recall": mr["recall"],
                "fpr": mr["fpr"],
                "tp": mr["tp"],
                "fp": mr["fp"],
                "roc_auc": float(roc_auc_score(y[te_idx], sgn * X[te_idx, dv_idx])),
            }
        )

    df_shift = pd.DataFrame(shift_rows)
    df_base = pd.DataFrame(baseline_rows)
    df_trans = pd.DataFrame(transfer_rows)
    df_shift.to_csv(OUT_PHYS / "f3_f4_channel_shift_diagnostics.csv", index=False)
    df_base.to_csv(OUT_PHYS / "f3_f4_simple_baselines.csv", index=False)
    df_trans.to_csv(OUT_PHYS / "f3_f4_dv_threshold_transfer.csv", index=False)

    elapsed = time.perf_counter() - t0
    log_experiment_status(
        exp_id="EXP-04_OPERATING_SHIFT",
        configuration="F3_F4_shift_6_baselines_dv_threshold_transfer",
        train_seed=SEED,
        perturb_seed="deterministic",
        start_time=start_iso,
        end_time=utc_now_iso(),
        runtime_sec=elapsed,
        exit_status="SUCCESS",
        output_path=str(OUT_PHYS.relative_to(RESULTS_ROOT.parent)),
        verification_status="VERIFIED",
    )

    print(f"[EXP-04] DONE in {elapsed:.1f}s | DV_pressure test shift summary:", flush=True)
    print(
        df_shift[(df_shift["channel"] == "DV_pressure") & (df_shift["role"] == "test")][
            ["fold", "neg_median", "pos_median", "pos_q25", "pos_q75", "raw_roc_auc"]
        ].to_string(index=False),
        flush=True,
    )
    print(
        df_base[df_base["baseline"].isin(["one_level_tree_DV", "one_level_tree_14ch", "single_channel_DV_threshold", "regularized_LR_C1.0"])][
            ["fold", "baseline", "learned_param", "val_mcc", "mcc", "tp", "fp", "auc"]
        ].to_string(index=False),
        flush=True,
    )


def main() -> None:
    run_exp03_physical_audit()
    run_exp04_operating_shift()


if __name__ == "__main__":
    main()
