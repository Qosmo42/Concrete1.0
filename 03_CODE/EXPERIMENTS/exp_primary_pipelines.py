#!/usr/bin/env python3
"""
exp_primary_pipelines.py - EXP-01 (V4 Reference Verification),
EXP-02 (Expanded Candidate Pipeline Pool M1: Frozen Swap vs Retrained vs Prospective Selection),
and EXP-08 (11 Selection Policies, Equal-Condition vs Equal-Family Aggregation, Joint Regret-Floor Criteria).

Runs on primary chronological MetroPT-3 events TIME_3 (F3) and TIME_4 (F4).
Saves complete verified CSV/JSON outputs and computational cost ledgers into 04_RESULTS/.
"""
from __future__ import annotations

import hashlib
import json
import sys
import time
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
from scipy.stats import kendalltau

sys.path.insert(0, str(Path(__file__).resolve().parent))
from calibration import (
    compute_abstention_metrics,
    compute_metrics,
    fit_calibration_maps,
)
from perturbations import (
    compute_empirical_increments,
    inject_perturbation,
    v4_schedule,
)
from preprocessing import (
    MissingValuePreprocessor,
    get_software_support_table,
    is_strategy_supported,
)
from selection import (
    aggregate_policy_table,
    decompose_pool_expansion,
    select_policies,
)
from thresholds import threshold_mixed_grid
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
    sec_to_stamp,
    ts_to_sec,
    utc_now_iso,
    v4_seed,
)

OUT_PRIMARY = RESULTS_ROOT / "PRIMARY_EXPERIMENTS"
OUT_COST = RESULTS_ROOT / "COMPUTATIONAL_COST"
RETRAIN_STRATEGIES = ["median", "mean", "native", "median_ind", "locf", "iterative"]
FROZEN_SWAP_STRATEGIES = ["median", "mean", "native", "locf", "iterative"]
MISSING_FAMILIES = {"clean", "outage", "mcar", "block"}
KEY_COLS = ["family", "level", "channel"]


def _aggregate_reps(df: pd.DataFrame) -> pd.DataFrame:
    num_cols = [
        "mcc", "f1", "precision", "recall", "fpr", "balanced_accuracy",
        "brier", "ece", "adaptive_ece", "residual",
    ]
    present = [c for c in num_cols if c in df.columns]
    return df.groupby(KEY_COLS + ["candidate"], as_index=False, dropna=False)[present].median()


def run_primary_fold(fold: int) -> dict[str, Any]:
    t_start_wall = time.perf_counter()
    start_iso = utc_now_iso()
    print(f"[EXP-01/02/08] Starting TIME_{fold}...", flush=True)

    data = load_dataset("TIME")
    X, y, t = data["X"], data["y"], data["t"]
    cols, n_analog, n_pcols = data["cols"], data["n_analog"], data["n_perturb_cols"]
    fit, cal, va, te = get_roles("TIME", fold, data)

    fold_dir = OUT_PRIMARY / f"TIME_{fold}"
    fold_dir.mkdir(parents=True, exist_ok=True)
    OUT_COST.mkdir(parents=True, exist_ok=True)

    # Save exact role audit ledger
    role_rows = []
    for role_name, idx in [("fit", fit), ("calibration", cal), ("validation", va), ("test", te)]:
        role_rows.append(
            {
                "fold": fold,
                "role": role_name,
                "n": int(len(idx)),
                "pos": int(y[idx].sum()),
                "neg": int(len(idx) - y[idx].sum()),
                "prevalence": float(y[idx].mean()),
                "start": sec_to_stamp(t[idx].min()),
                "end": sec_to_stamp(t[idx].max()),
                "sha256": hashlib.sha256(idx.astype("<i8").tobytes()).hexdigest(),
            }
        )
    pd.DataFrame(role_rows).to_csv(fold_dir / "roles.csv", index=False)

    X_fit, y_fit, t_fit = X[fit], y[fit], t[fit]
    X_cal, y_cal = X[cal], y[cal]
    X_va, y_va = X[va], y[va]
    X_te, y_te, t_te = X[te], y[te], t[te]

    sd = X_fit.std(axis=0)
    med = np.median(X_fit, axis=0)
    q90 = np.quantile(X_fit, 0.9, axis=0)
    inc, n_pairs = compute_empirical_increments(X_fit, y_fit, t_fit, n_analog, n_pcols, max_dt=120, quantile=0.95)
    assert np.all(inc > 0)
    pd.DataFrame(
        {
            "channel": cols[:n_analog],
            "sigma": sd[:n_analog],
            "increment95": inc,
            "pairs": n_pairs,
        }
    ).to_csv(fold_dir / "scale.csv", index=False)

    def perturb(X_in: np.ndarray, cs: tuple[str, float, str, int], phase: str, ts: np.ndarray | None = None) -> tuple[np.ndarray, int]:
        key = v4_seed("TIME", fold, phase, *cs)
        u = inject_perturbation(
            X_in, cs, sd, med, q90, inc, cols, n_analog, n_pcols, np.random.default_rng(key), t=ts
        )
        return u, key

    # Exact V4 augmentation matrix (preserving raw NaNs from mcar 0.10 so retrained strategies see genuine NaNs.)
    aug_parts = [X_fit] + [
        perturb(X_fit, (fam, s, "GLOBAL", 0), "augment")[0]
        for fam, s in [("mcar", 0.1), ("noise", 0.15), ("mixed", 0.35)]
    ]
    X_aug_raw = np.concatenate(aug_parts, axis=0)
    y_aug = np.tile(y_fit, 4)
    aug_block_ids = np.repeat(np.arange(4, dtype=np.int64), len(X_fit))
    assert not np.intersect1d(np.tile(fit, 4), np.r_[cal, va, te]).size

    # Pre-fit shared preprocessors per (regime, strategy) strictly on fit data
    # Note: for aug + locf, pass aug_block_ids so carry-forward resets between concatenated augmented copies
    preprocessors: dict[tuple[str, str, bool], MissingValuePreprocessor] = {}
    cost_rows: list[dict[str, Any]] = []

    for regime, X_tr_raw, tr_rids in [("plain", X_fit, None), ("aug", X_aug_raw, aug_block_ids)]:
        for strat in RETRAIN_STRATEGIES:
            for stdize in (False, True):
                if stdize and strat == "native":
                    continue  # LR + native is unsupported
                pp = MissingValuePreprocessor(
                    strategy=strat,
                    standardize=stdize,
                    n_perturb_cols=n_pcols,
                    seed=SEED + fold,
                ).fit(X_tr_raw, run_ids=tr_rids)
                preprocessors[(regime, strat, stdize)] = pp
                if not stdize:
                    cost_rows.append(
                        {
                            "fold": fold,
                            "stage": "preprocess_fit",
                            "regime": regime,
                            "strategy": strat,
                            "learner": "SHARED",
                            "seconds": pp.fit_seconds_,
                        }
                    )

    # Fit all valid retrained pipelines in expanded pool M1 (which strictly contains V4 M0 as strategy=='median')
    # Candidate ID convention:
    #   For strategy == 'median': exact V4 name '{regime}_{learner}' (e.g. 'plain_XGB') so M0 subset matches verbatim
    #   For strategy != 'median': '{regime}_{learner}__{strategy}' (e.g. 'plain_XGB__native')
    pipelines: dict[str, dict[str, Any]] = {}
    val_rows: list[dict[str, Any]] = []
    feat_rows: list[dict[str, Any]] = []

    for regime, X_tr_raw, Y_tr, tr_rids in [("plain", X_fit, y_fit, None), ("aug", X_aug_raw, y_aug, aug_block_ids)]:
        for strat in RETRAIN_STRATEGIES:
            # Transform clean fit/cal/val once per (regime, strat, stdize); reset LOCF across aug copies via tr_rids
            Z_tr_tree = preprocessors[(regime, strat, False)].transform(X_tr_raw, run_ids=tr_rids)
            Z_cal_tree = preprocessors[(regime, strat, False)].transform(X_cal)
            Z_va_tree = preprocessors[(regime, strat, False)].transform(X_va)

            Z_tr_lr = Z_cal_lr = Z_va_lr = None
            if strat != "native":
                Z_tr_lr = preprocessors[(regime, strat, True)].transform(X_tr_raw, run_ids=tr_rids)
                Z_cal_lr = preprocessors[(regime, strat, True)].transform(X_cal)
                Z_va_lr = preprocessors[(regime, strat, True)].transform(X_va)

            for m in MODELS:
                if not is_strategy_supported(m, strat, chronological=True):
                    continue
                cand_id = f"{regime}_{m}" if strat == "median" else f"{regime}_{m}__{strat}"
                is_lr = m == "LR"
                Z_tr = Z_tr_lr if is_lr else Z_tr_tree
                Z_cal = Z_cal_lr if is_lr else Z_cal_tree
                Z_va = Z_va_lr if is_lr else Z_va_tree

                t0 = time.perf_counter()
                clf = make_model(m, Y_tr, random_seed=SEED)
                clf.fit(Z_tr, Y_tr)
                fit_sec = time.perf_counter() - t0
                cost_rows.append(
                    {
                        "fold": fold,
                        "stage": "model_fit",
                        "regime": regime,
                        "strategy": strat,
                        "learner": m,
                        "seconds": fit_sec,
                    }
                )

                # Feature diagnostics for M0 median models
                if strat == "median":
                    if m == "LR":
                        scale_lr = preprocessors[(regime, strat, True)].scale_
                        w = clf.coef_.ravel()[:n_analog] * sd[:n_analog] / scale_lr[:n_analog]
                        for col, ww in zip(cols[:n_analog], w):
                            feat_rows.append(
                                {
                                    "candidate": cand_id,
                                    "channel": col,
                                    "scaled_coef": float(ww),
                                    "ratio": float(abs(w.sum()) / abs(w).sum()),
                                    "importance": np.nan,
                                }
                            )
                    else:
                        for col, ww in zip(cols, clf.feature_importances_):
                            feat_rows.append(
                                {
                                    "candidate": cand_id,
                                    "channel": col,
                                    "scaled_coef": np.nan,
                                    "ratio": np.nan,
                                    "importance": float(ww),
                                }
                            )

                p_cal_raw = predict_proba_positive(m, clf, Z_cal)
                funs, params, primary_cal = fit_calibration_maps(p_cal_raw, y_cal)
                p_va_raw = predict_proba_positive(m, clf, Z_va)

                thrs: dict[str, float] = {}
                for cal_m, fn in funs.items():
                    pv = fn(p_va_raw)
                    th = threshold_mixed_grid(y_va, pv)
                    thrs[cal_m] = th
                    vm = compute_metrics(y_va, pv, th, detail=True)
                    val_rows.append(
                        {
                            "fold": fold,
                            "candidate": cand_id,
                            "regime": regime,
                            "learner": m,
                            "strategy": strat,
                            "in_M0": int(strat == "median"),
                            "method": cal_m,
                            "primary": int(cal_m == primary_cal),
                            "slope": params[cal_m][0],
                            "intercept": params[cal_m][1],
                            "threshold": th,
                            **vm,
                        }
                    )

                pipelines[cand_id] = {
                    "regime": regime,
                    "learner": m,
                    "strategy": strat,
                    "in_M0": (strat == "median"),
                    "clf": clf,
                    "pp": preprocessors[(regime, strat, is_lr)],
                    "funs": funs,
                    "primary_cal": primary_cal,
                    "thrs": thrs,
                }

    val_df = pd.DataFrame(val_rows)
    val_df.to_csv(fold_dir / "validation_all_pipelines.csv", index=False)
    val_df[val_df["in_M0"] == 1].to_csv(fold_dir / "validation_M0.csv", index=False)
    pd.DataFrame(feat_rows).to_csv(fold_dir / "diagnostics_M0.csv", index=False)

    # Validation probes (standard 5 probes + single-channel outage probes for P_MISS_AWARE)
    print(f"[EXP-01/02/08] TIME_{fold}: {len(pipelines)} pipelines trained. Running validation probes...", flush=True)
    probe_rows: list[dict[str, Any]] = []
    outage_probe_rows: list[dict[str, Any]] = []

    for cs in v4_schedule(cols, n_analog, n_pcols, True, probes=True, include_outage_probes=True):
        u_va, pkey = perturb(X_va, cs, "probe")
        fam, lvl, ch, _rep = cs
        # Cache transformed validation probe matrix per (regime, strat, stdize)
        t_cache: dict[tuple[str, str, bool], np.ndarray] = {}
        for cand_id, info in pipelines.items():
            is_lr = info["learner"] == "LR"
            ckey = (info["regime"], info["strategy"], is_lr)
            if ckey not in t_cache:
                t_cache[ckey] = info["pp"].transform(u_va)
            pr = predict_proba_positive(info["learner"], info["clf"], t_cache[ckey])
            pmap = info["funs"][info["primary_cal"]](pr)
            th = info["thrs"][info["primary_cal"]]
            rec = {
                "fold": fold,
                "candidate": cand_id,
                "regime": info["regime"],
                "learner": info["learner"],
                "strategy": info["strategy"],
                "in_M0": int(info["in_M0"]),
                "family": fam,
                "level": lvl,
                "channel": ch,
                "seed": pkey,
                **compute_metrics(y_va, pmap, th, detail=False),
            }
            if fam == "outage":
                outage_probe_rows.append(rec)
            else:
                probe_rows.append(rec)

    probe_df = pd.DataFrame(probe_rows)
    outage_probe_df = pd.DataFrame(outage_probe_rows)
    probe_df.to_csv(fold_dir / "probes_standard.csv", index=False)
    outage_probe_df.to_csv(fold_dir / "probes_outage.csv", index=False)

    # Lock prospective validation-only policy picks on BOTH M0 and M1 BEFORE test evaluation
    val_prim = val_df[val_df["primary"] == 1][["candidate", "regime", "mcc", "ap", "ece"]].copy()
    m0_cands = [c for c, inf in pipelines.items() if inf["in_M0"]]
    m1_cands = list(pipelines.keys())

    picks_m0 = select_policies(val_prim, probe_df, outage_probe_df, pool_candidates=m0_cands)
    picks_m1 = select_policies(val_prim, probe_df, outage_probe_df, pool_candidates=m1_cands)
    (fold_dir / "picks_M0.json").write_text(json.dumps(picks_m0, indent=2), encoding="utf-8")
    (fold_dir / "picks_M1.json").write_text(json.dumps(picks_m1, indent=2), encoding="utf-8")
    print(f"[EXP-01/02/08] TIME_{fold} locked M0 picks: { {k: picks_m0[k] for k in ['plain_clean','plain_minimax','aug_clean','aug_minimax','P_MISS_AWARE']} }", flush=True)
    print(f"[EXP-01/02/08] TIME_{fold} locked M1 picks: { {k: picks_m1[k] for k in ['plain_clean','plain_minimax','aug_clean','aug_minimax','P_MISS_AWARE','P_WORST']} }", flush=True)

    # Test evaluation across ALL 91 conditions (14 families) for ALL M1 pipelines (which contains M0)
    # PLUS frozen-model representation swap on the 10 frozen M0 models across missingness conditions
    # PLUS explicit abstention policy evaluation on missingness conditions
    print(f"[EXP-01/02/08] TIME_{fold}: Evaluating full 91-condition test suite across {len(pipelines)} pipelines...", flush=True)
    retrained_rows: list[dict[str, Any]] = []
    frozen_swap_rows: list[dict[str, Any]] = []
    abstain_rows: list[dict[str, Any]] = []
    cal_ablation_rows: list[dict[str, Any]] = []

    # Preprocessors for frozen-swap using plain fit statistics (same training data as frozen models)
    frozen_pps = {
        (regime, strat, stdize): preprocessors[(regime, strat, stdize)]
        for regime in ("plain", "aug")
        for strat in FROZEN_SWAP_STRATEGIES
        for stdize in (False, True)
        if not (stdize and strat == "native")
    }

    sched = list(v4_schedule(cols, n_analog, n_pcols, True, probes=False))
    for idx_cs, cs in enumerate(sched):
        fam, lvl, ch, rep = cs
        u_te, tkey = perturb(X_te, cs, "test", t_te)
        has_missing_fam = fam in MISSING_FAMILIES
        is_clean = fam == "clean"

        # Precompute transformed test matrices ONCE per (regime, strategy, stdize) for this condition
        # Note: for non-missing families, median == mean == native == locf == iterative on X (no NaNs.)
        # Only median_ind differs (appends 14 zero indicator columns), and LR standardization may differ slightly for aug
        t_cache: dict[tuple[str, str, bool], np.ndarray] = {}
        pp_times: dict[tuple[str, str], float] = {}
        for regime in ("plain", "aug"):
            for strat in RETRAIN_STRATEGIES:
                for stdize in (False, True):
                    if stdize and strat == "native":
                        continue
                    t0_pp = time.perf_counter()
                    t_cache[(regime, strat, stdize)] = preprocessors[(regime, strat, stdize)].transform(u_te)
                    if not stdize and idx_cs < 25:
                        pp_times[(regime, strat)] = time.perf_counter() - t0_pp

        # Evaluate ALL retrained M1 pipelines
        for cand_id, info in pipelines.items():
            is_lr = info["learner"] == "LR"
            Z_te = t_cache[(info["regime"], info["strategy"], is_lr)]
            pr = predict_proba_positive(info["learner"], info["clf"], Z_te)
            main_cal = info["primary_cal"]
            pmap = info["funs"][main_cal](pr)
            th = info["thrs"][main_cal]
            m_res = compute_metrics(y_te, pmap, th, detail=is_clean)
            retrained_rows.append(
                {
                    "fold": fold,
                    "candidate": cand_id,
                    "regime": info["regime"],
                    "learner": info["learner"],
                    "strategy": info["strategy"],
                    "in_M0": int(info["in_M0"]),
                    "family": fam,
                    "level": lvl,
                    "channel": ch,
                    "rep": rep,
                    "seed": tkey,
                    "method": main_cal,
                    **m_res,
                }
            )
            # Calibration ablation on V4 M0 core families
            if info["in_M0"] and fam in ("clean", "positive", "negative", "noise", "mixed"):
                for cal_m, fn in info["funs"].items():
                    cal_ablation_rows.append(
                        {
                            "fold": fold,
                            "candidate": cand_id,
                            "family": fam,
                            "level": lvl,
                            "channel": ch,
                            "rep": rep,
                            "seed": tkey,
                            "method": cal_m,
                            **compute_metrics(y_te, fn(pr), info["thrs"][cal_m], detail=is_clean),
                        }
                    )

        # Evaluate FROZEN-MODEL representation swap on the 10 frozen M0 models + ABSTENTION policy
        if has_missing_fam:
            abs_mask = MissingValuePreprocessor.abstention_mask(u_te, n_perturb_cols=n_pcols)
            for cand_id in m0_cands:
                info = pipelines[cand_id]
                learner = info["learner"]
                regime = info["regime"]
                is_lr = learner == "LR"
                main_cal = info["primary_cal"]
                th = info["thrs"][main_cal]
                # Base median prediction for abstention policy
                Z_med = t_cache[(regime, "median", is_lr)]
                p_med = info["funs"][main_cal](predict_proba_positive(learner, info["clf"], Z_med))
                abstain_rows.append(
                    {
                        "fold": fold,
                        "candidate": cand_id,
                        "regime": regime,
                        "learner": learner,
                        "family": fam,
                        "level": lvl,
                        "channel": ch,
                        "rep": rep,
                        "seed": tkey,
                        **compute_abstention_metrics(y_te, p_med, th, abs_mask),
                    }
                )
                # Frozen representation swap across median, mean, native (supported), locf, iterative
                for swap_strat in FROZEN_SWAP_STRATEGIES:
                    if not is_strategy_supported(learner, swap_strat, chronological=True):
                        continue
                    if is_lr:
                        # For frozen LR, standardize using the FROZEN median model's mu_ and scale_.
                        u_filled = frozen_pps[(regime, swap_strat, False)].transform(u_te)
                        Z_swap = (u_filled - info["pp"].mu_) / info["pp"].scale_
                    else:
                        Z_swap = t_cache[(regime, swap_strat, False)]
                    pr_sw = predict_proba_positive(learner, info["clf"], Z_swap)
                    p_sw = info["funs"][main_cal](pr_sw)
                    frozen_swap_rows.append(
                        {
                            "fold": fold,
                            "frozen_model": cand_id,
                            "regime": regime,
                            "learner": learner,
                            "swap_strategy": swap_strat,
                            "family": fam,
                            "level": lvl,
                            "channel": ch,
                            "rep": rep,
                            "seed": tkey,
                            "method": main_cal,
                            **compute_metrics(y_te, p_sw, th, detail=is_clean),
                        }
                    )

    # Save raw fold CSVs
    df_ret = pd.DataFrame(retrained_rows)
    df_ret.to_csv(fold_dir / "metrics_M1_retrained.csv", index=False)
    df_m0 = df_ret[df_ret["in_M0"] == 1].copy()
    df_m0.to_csv(fold_dir / "metrics_M0_v4ref.csv", index=False)
    df_fswap = pd.DataFrame(frozen_swap_rows)
    df_fswap.to_csv(fold_dir / "frozen_representation_swap.csv", index=False)
    df_abs = pd.DataFrame(abstain_rows)
    df_abs.to_csv(fold_dir / "abstention_policy.csv", index=False)
    pd.DataFrame(cal_ablation_rows).to_csv(fold_dir / "calibration_M0.csv", index=False)
    pd.DataFrame(cost_rows).to_csv(OUT_COST / f"runtime_TIME_{fold}.csv", index=False)

    # Continuous untouched follow-up window (exact V4 definition)
    f_ids = np.flatnonzero(
        (t > t[va].max() + 3600)
        & (t <= (ts_to_sec(EVENTS[fold - 1][1]) if fold == 3 else t[-1]))
    )
    follow_rows = []
    for cand_id in m0_cands:
        info = pipelines[cand_id]
        Z_f = info["pp"].transform(X[f_ids])
        pp = info["funs"][info["primary_cal"]](predict_proba_positive(info["learner"], info["clf"], Z_f))
        follow_rows.append(
            {
                "fold": fold,
                "candidate": cand_id,
                "start": sec_to_stamp(t[f_ids[0]]),
                "end": sec_to_stamp(t[f_ids[-1]]),
                "n": int(len(f_ids)),
                "pos": int(y[f_ids].sum()),
                **compute_metrics(y[f_ids], pp, info["thrs"][info["primary_cal"]], detail=True),
            }
        )
    pd.DataFrame(follow_rows).to_csv(fold_dir / "continuous_M0.csv", index=False)

    elapsed = time.perf_counter() - t_start_wall
    end_iso = utc_now_iso()
    log_experiment_status(
        exp_id=f"EXP-01_02_08_TIME_{fold}",
        configuration=f"TIME_{fold}_M0_10_M1_{len(pipelines)}_91cond_frozen_swap_abstain",
        train_seed=SEED,
        perturb_seed="v4_sha256_deterministic",
        start_time=start_iso,
        end_time=end_iso,
        runtime_sec=elapsed,
        exit_status="SUCCESS",
        output_path=str(fold_dir.relative_to(RESULTS_ROOT.parent)),
        verification_status="VERIFIED",
    )

    # Quick diagnostic summary print for verification
    dv_m0 = df_m0[(df_m0["candidate"] == "plain_XGB") & (df_m0["family"] == "outage") & (df_m0["channel"] == "DV_pressure")].iloc[0]
    dv_nat_froz = df_fswap[(df_fswap["frozen_model"] == "plain_XGB") & (df_fswap["swap_strategy"] == "native") & (df_fswap["family"] == "outage") & (df_fswap["channel"] == "DV_pressure")].iloc[0]
    dv_nat_ret = df_ret[(df_ret["candidate"] == "plain_XGB__native") & (df_ret["family"] == "outage") & (df_ret["channel"] == "DV_pressure")].iloc[0]
    cln_xgb = df_m0[(df_m0["candidate"] == "plain_XGB") & (df_m0["family"] == "clean")].iloc[0]
    print(
        f"[EXP-01/02/08] DONE TIME_{fold} in {elapsed:.1f}s | plain_XGB clean={cln_xgb['mcc']:.6f}, "
        f"DV_outage median={dv_m0['mcc']:.6f} (TP={dv_m0['tp']},FP={dv_m0['fp']}), "
        f"frozen_native={dv_nat_froz['mcc']:.6f} (TP={dv_nat_froz['tp']},FP={dv_nat_froz['fp']}), "
        f"retrained_native={dv_nat_ret['mcc']:.6f} (TP={dv_nat_ret['tp']},FP={dv_nat_ret['fp']})",
        flush=True,
    )
    return {"fold": fold, "n_pipelines": len(pipelines), "elapsed": elapsed}


def compile_primary_summaries() -> None:
    """Aggregate EXP-01, EXP-02 (algebraic decomposition + matched gains), and EXP-08 (11 policies)."""
    OUT_PRIMARY.mkdir(parents=True, exist_ok=True)
    pd.DataFrame(get_software_support_table()).to_csv(OUT_PRIMARY / "software_nan_support_matrix.csv", index=False)

    all_dec_m0 = []
    all_dec_m1 = []
    all_decomp = []
    all_matched_pp = []
    all_matched_clf = []
    all_rank = []

    for fold in (3, 4):
        fdir = OUT_PRIMARY / f"TIME_{fold}"
        picks_m0 = json.loads((fdir / "picks_M0.json").read_text(encoding="utf-8"))
        picks_m1 = json.loads((fdir / "picks_M1.json").read_text(encoding="utf-8"))
        df_m1_raw = pd.read_csv(fdir / "metrics_M1_retrained.csv")
        df_m0_raw = df_m1_raw[df_m1_raw["in_M0"] == 1].copy()

        agg_m0 = _aggregate_reps(df_m0_raw)
        agg_m1 = _aggregate_reps(df_m1_raw)

        # Attach metadata columns cleanly
        meta = df_m1_raw[["candidate", "regime", "learner", "strategy", "in_M0"]].drop_duplicates()
        agg_m1 = agg_m1.merge(meta, on="candidate", validate="many_to_one")
        agg_m0 = agg_m0.merge(meta, on="candidate", validate="many_to_one")

        # Algebraic pool-expansion decomposition for each V4 policy fixed winner AND re-selected winner
        for pol in ("plain_clean", "plain_minimax", "aug_clean", "aug_minimax", "P_MISS_AWARE"):
            dec = decompose_pool_expansion(
                agg_m0, agg_m1, fixed_winner=picks_m0[pol], extended_winner=picks_m1[pol]
            )
            dec["fold"] = fold
            dec["policy"] = pol
            dec["fixed_winner_M0"] = picks_m0[pol]
            dec["reselected_winner_M1"] = picks_m1[pol]
            all_decomp.append(dec)

        # Matched preprocessing gain (same learner & regime, strategy vs median) on missingness families
        m1_miss = agg_m1[agg_m1["family"].isin(MISSING_FAMILIES)].copy()
        med_base = m1_miss[m1_miss["strategy"] == "median"][
            KEY_COLS + ["regime", "learner", "mcc", "ece", "brier"]
        ].rename(columns={"mcc": "mcc_median", "ece": "ece_median", "brier": "brier_median"})
        mp = m1_miss.merge(med_base, on=KEY_COLS + ["regime", "learner"], validate="many_to_one")
        mp["fold"] = fold
        mp["matched_pp_gain_mcc"] = mp["mcc"] - mp["mcc_median"]
        mp["matched_pp_delta_ece"] = mp["ece"] - mp["ece_median"]
        mp["matched_pp_delta_brier"] = mp["brier"] - mp["brier_median"]
        all_matched_pp.append(mp)

        # Matched classifier gain (best learner vs fixed learner holding regime & strategy fixed)
        g_best = (
            agg_m1.groupby(KEY_COLS + ["regime", "strategy"], as_index=False)["mcc"]
            .max()
            .rename(columns={"mcc": "best_learner_mcc"})
        )
        mc = agg_m1.merge(g_best, on=KEY_COLS + ["regime", "strategy"], validate="many_to_one")
        mc["fold"] = fold
        mc["matched_clf_gap"] = mc["best_learner_mcc"] - mc["mcc"]
        all_matched_clf.append(mc)

        # Decision rows for both M0 and M1 across all 11 policies
        for pool_name, agg_df, picks, target_list in [
            ("M0", agg_m0, picks_m0, all_dec_m0),
            ("M1", agg_m1, picks_m1, all_dec_m1),
        ]:
            c0 = agg_df[agg_df["family"] == "clean"].set_index("candidate")
            for (fam, lvl, ch), g in agg_df.groupby(KEY_COLS, dropna=False):
                g_idx = g.set_index("candidate")
                best_mcc = float(g_idx["mcc"].max())
                best_cand = str(g_idx["mcc"].idxmax())
                if pool_name == "M0":
                    plain_pool = [f"plain_{m}" for m in MODELS]
                    tau = kendalltau(c0.loc[plain_pool, "mcc"], g_idx.loc[plain_pool, "mcc"], variant="b").statistic
                    all_rank.append(
                        {
                            "fold": fold,
                            "family": fam,
                            "level": lvl,
                            "channel": ch,
                            "tau": float(tau) if np.isfinite(tau) else np.nan,
                            "defined": int(np.isfinite(tau)),
                        }
                    )
                for pol, win in picks.items():
                    z = g_idx.loc[win]
                    psr = best_mcc - float(z["mcc"])
                    clean_psr = float(c0["mcc"].max() - c0.at[win, "mcc"])
                    loss = float(c0.at[win, "mcc"] - z["mcc"])
                    target_list.append(
                        {
                            "pool": pool_name,
                            "fold": fold,
                            "family": fam,
                            "level": lvl,
                            "channel": ch,
                            "policy": pol,
                            "selected": win,
                            "best": best_cand,
                            "best_mcc": best_mcc,
                            "mcc": float(z["mcc"]),
                            "clean_mcc": float(c0.at[win, "mcc"]),
                            "loss": loss,
                            "psr": psr,
                            "clean_psr": clean_psr,
                            "excess": psr - clean_psr,
                            "ece": float(z["ece"]),
                            "delta_ece": float(z["ece"] - c0.at[win, "ece"]),
                            "brier": float(z["brier"]),
                            "recall": float(z["recall"]),
                            "fpr": float(z["fpr"]),
                        }
                    )

    dec_m0_df = pd.DataFrame(all_dec_m0)
    dec_m1_df = pd.DataFrame(all_dec_m1)
    dec_m0_df.to_csv(OUT_PRIMARY / "decisions_M0_all_policies.csv", index=False)
    dec_m1_df.to_csv(OUT_PRIMARY / "decisions_M1_all_policies.csv", index=False)
    pd.concat(all_decomp, ignore_index=True).to_csv(OUT_PRIMARY / "pool_expansion_decomposition.csv", index=False)
    pd.concat(all_matched_pp, ignore_index=True).to_csv(OUT_PRIMARY / "matched_preprocessing_gains.csv", index=False)
    pd.concat(all_matched_clf, ignore_index=True).to_csv(OUT_PRIMARY / "matched_classifier_gaps.csv", index=False)
    pd.DataFrame(all_rank).to_csv(OUT_PRIMARY / "rank_correlation_M0.csv", index=False)

    # Equal-condition vs equal-family policy summaries for BOTH M0 and M1
    for pool_name, dec_df in [("M0", dec_m0_df), ("M1", dec_m1_df)]:
        eq_cond, eq_fam = aggregate_policy_table(dec_df, ["fold"])
        merged = eq_cond.merge(eq_fam, on=["fold", "policy"], validate="one_to_one")
        # Attach selected pipeline name & clean MCC
        sel_meta = (
            dec_df[dec_df["family"] == "clean"][["fold", "policy", "selected", "clean_mcc", "ece"]]
            .rename(columns={"ece": "clean_ece"})
        )
        merged = sel_meta.merge(merged, on=["fold", "policy"], validate="one_to_one")
        merged.to_csv(OUT_PRIMARY / f"policy_summary_{pool_name}.csv", index=False)

    print("[EXP-01/02/08] Compiled all primary M0/M1 summaries and algebraic decomposition.", flush=True)


def main() -> None:
    if len(sys.argv) > 1 and sys.argv[1] in ("3", "4"):
        run_primary_fold(int(sys.argv[1]))
    elif len(sys.argv) > 1 and sys.argv[1] == "--summarize":
        compile_primary_summaries()
    else:
        for f in (3, 4):
            run_primary_fold(f)
        compile_primary_summaries()


if __name__ == "__main__":
    main()
