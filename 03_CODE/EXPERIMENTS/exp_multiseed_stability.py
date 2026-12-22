#!/usr/bin/env python3
"""
exp_multiseed_stability.py - EXP-07: Training-Seed Sensitivity (10 Independent Seeds)
and Perturbation-Draw Sensitivity (20 Stochastic Draws with Common Random Numbers).

Covers Section 11:
  - 10 independent training seeds (MULTI_TRAIN_SEEDS) across all 10 M0 candidates
    + native-NaN XGB/LGBM/CAT/RF plain & aug on TIME_3 and TIME_4 (18 pipelines x 10 seeds x 2 folds = 360 fits!).
  - Evaluates clean + key deterministic degradations (DV_pressure outage, H1 -d_j, positive/negative/gain/ramp)
    AND 20 independent stochastic perturbation draws (common random numbers across all models & seeds)
    on core stochastic families: noise 0.25, mcar 0.20, mixed 1.0, bitflip 0.10, block 3600, stuck 3600.
  - Explicitly separates training-seed variance from perturbation-draw variance.
  - Records selection stability across all 10 training seeds.
  - Saves resumable per-(fold, seed) checkpoints.
"""
from __future__ import annotations

import json
import sys
import time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
from calibration import compute_metrics, fit_calibration_maps
from perturbations import compute_empirical_increments, inject_perturbation
from preprocessing import MissingValuePreprocessor
from selection import select_policies
from thresholds import threshold_mixed_grid
from v5_core import (
    MODELS,
    MULTI_TRAIN_SEEDS,
    RESULTS_ROOT,
    get_roles,
    load_dataset,
    log_experiment_status,
    make_model,
    predict_proba_positive,
    utc_now_iso,
    v4_seed,
    v5_seed,
)

OUT_SENS = RESULTS_ROOT / "SENSITIVITY_ANALYSES"
N_STOCH_DRAWS = 20

# Core evaluation conditions for multi-seed & 20-draw separation
DET_CONDS = [
    ("clean", 0, "GLOBAL"),
    ("outage", 1, "DV_pressure"),
    ("outage", 1, "H1"),
    ("outage", 1, "TP2"),
    ("increment", -1, "H1"),
    ("increment", 1, "H1"),
    ("positive", 1, "GLOBAL"),
    ("negative", 1, "GLOBAL"),
    ("gain", 0.25, "GLOBAL"),
    ("ramp", 1, "GLOBAL"),
]
STOCH_CONDS = [
    ("noise", 0.25, "GLOBAL"),
    ("mcar", 0.2, "GLOBAL"),
    ("mixed", 1, "GLOBAL"),
    ("bitflip", 0.1, "GLOBAL"),
    ("block", 3600, "GLOBAL"),
    ("stuck", 3600, "GLOBAL"),
]


def _run_one_seed(args: tuple[int, int]) -> str:
    fold, tr_seed = args
    ckpt_dir = OUT_SENS / "multiseed_checkpoints"
    ckpt_dir.mkdir(parents=True, exist_ok=True)
    ckpt_metrics = ckpt_dir / f"TIME_{fold}_seed_{tr_seed}_metrics.csv"
    ckpt_picks = ckpt_dir / f"TIME_{fold}_seed_{tr_seed}_picks.json"
    if ckpt_metrics.exists() and ckpt_picks.exists():
        return f"CACHED TIME_{fold} seed={tr_seed}"

    t0 = time.perf_counter()
    data = load_dataset("TIME")
    X, y, t = data["X"], data["y"], data["t"]
    cols, n_analog, n_pcols = data["cols"], data["n_analog"], data["n_perturb_cols"]
    fit, cal, va, te = get_roles("TIME", fold, data)

    X_fit, y_fit, t_fit = X[fit], y[fit], t[fit]
    X_cal, y_cal = X[cal], y[cal]
    X_va, y_va = X[va], y[va]
    X_te, y_te, t_te = X[te], y[te], t[te]

    sd = X_fit.std(axis=0)
    med = np.median(X_fit, axis=0)
    q90 = np.quantile(X_fit, 0.9, axis=0)
    inc, _ = compute_empirical_increments(X_fit, y_fit, t_fit, n_analog, n_pcols, max_dt=120, quantile=0.95)

    # Augmentation draws tied to training seed (seed 0 reproduces exact V4 augmentation)
    def aug_perturb(fam: str, lvl: float) -> np.ndarray:
        key = v4_seed("TIME", fold, "augment", fam, lvl, "GLOBAL", 0) if tr_seed == MULTI_TRAIN_SEEDS[0] else v5_seed("TIME", fold, "augment", tr_seed, fam, lvl)
        return inject_perturbation(X_fit, (fam, lvl, "GLOBAL", 0), sd, med, q90, inc, cols, n_analog, n_pcols, np.random.default_rng(key))

    X_aug_raw = np.concatenate(
        [X_fit, aug_perturb("mcar", 0.1), aug_perturb("noise", 0.15), aug_perturb("mixed", 0.35)],
        axis=0,
    )
    y_aug = np.tile(y_fit, 4)

    pp_plain_med = MissingValuePreprocessor("median", False).fit(X_fit)
    pp_plain_lr = MissingValuePreprocessor("median", True).fit(X_fit)
    pp_aug_med = MissingValuePreprocessor("median", False).fit(X_aug_raw)
    pp_aug_lr = MissingValuePreprocessor("median", True).fit(X_aug_raw)
    pp_plain_nat = MissingValuePreprocessor("native", False).fit(X_fit)
    pp_aug_nat = MissingValuePreprocessor("native", False).fit(X_aug_raw)

    # Fit 10 M0 pipelines + 8 retrained native pipelines (RF, XGB, LGBM, CAT x plain/aug) = 18 models per seed
    fitted = {}
    val_rows = []
    for regime, X_tr_raw, Y_tr, pp_m, pp_l, pp_n in [
        ("plain", X_fit, y_fit, pp_plain_med, pp_plain_lr, pp_plain_nat),
        ("aug", X_aug_raw, y_aug, pp_aug_med, pp_aug_lr, pp_aug_nat),
    ]:
        for strat in ("median", "native"):
            for m in MODELS:
                if strat == "native" and m == "LR":
                    continue
                cand = f"{regime}_{m}" if strat == "median" else f"{regime}_{m}__native"
                pp = pp_l if m == "LR" else (pp_m if strat == "median" else pp_n)
                Z_tr = pp.transform(X_tr_raw)
                Z_cal = pp.transform(X_cal)
                Z_va = pp.transform(X_va)
                clf = make_model(m, Y_tr, random_seed=tr_seed).fit(Z_tr, Y_tr)
                funs, _, prim = fit_calibration_maps(predict_proba_positive(m, clf, Z_cal), y_cal)
                pv = funs[prim](predict_proba_positive(m, clf, Z_va))
                th = threshold_mixed_grid(y_va, pv)
                vm = compute_metrics(y_va, pv, th, detail=True)
                val_rows.append(
                    {"candidate": cand, "regime": regime, "mcc": vm["mcc"], "ap": vm["ap"], "ece": vm["ece"]}
                )
                fitted[cand] = (m, regime, strat, clf, pp, funs[prim], th)

    # Validation probes (shared deterministic validation draws across seeds)
    probe_rows = []
    for fam, lvl in [("clean", 0), ("noise", 0.15), ("positive", 0.5), ("negative", 0.5), ("mcar", 0.15)]:
        pkey = v4_seed("TIME", fold, "probe", fam, lvl, "GLOBAL", 0)
        u_va = inject_perturbation(X_va, (fam, lvl, "GLOBAL", 0), sd, med, q90, inc, cols, n_analog, n_pcols, np.random.default_rng(pkey))
        for cand, (m, regime, strat, clf, pp, fn, th) in fitted.items():
            p = fn(predict_proba_positive(m, clf, pp.transform(u_va)))
            probe_rows.append({"candidate": cand, "family": fam, "mcc": compute_metrics(y_va, p, th)["mcc"]})

    val_df = pd.DataFrame(val_rows)
    probe_df = pd.DataFrame(probe_rows)
    m0_cands = [c for c in fitted if "__" not in c]
    picks_m0 = select_policies(val_df, probe_df, pool_candidates=m0_cands)
    picks_m1 = select_policies(val_df, probe_df, pool_candidates=list(fitted.keys()))
    ckpt_picks.write_text(json.dumps({"fold": fold, "train_seed": tr_seed, "M0": picks_m0, "M1": picks_m1}, indent=2), encoding="utf-8")

    # Test evaluation using COMMON RANDOM NUMBERS across all training seeds (exact same 20 draws.)
    rows = []
    # Deterministic conditions (rep=0)
    for fam, lvl, ch in DET_CONDS:
        tkey = v4_seed("TIME", fold, "test", fam, lvl, ch, 0)
        u_te = inject_perturbation(X_te, (fam, lvl, ch, 0), sd, med, q90, inc, cols, n_analog, n_pcols, np.random.default_rng(tkey), t=t_te)
        t_cache = {
            ("plain", "median", False): pp_plain_med.transform(u_te),
            ("plain", "median", True): pp_plain_lr.transform(u_te),
            ("aug", "median", False): pp_aug_med.transform(u_te),
            ("aug", "median", True): pp_aug_lr.transform(u_te),
            ("plain", "native", False): u_te,
            ("aug", "native", False): u_te,
        }
        for cand, (m, regime, strat, clf, pp, fn, th) in fitted.items():
            Z = t_cache[(regime, strat, m == "LR")]
            p = fn(predict_proba_positive(m, clf, Z))
            mr = compute_metrics(y_te, p, th, detail=(fam == "clean"))
            rows.append(
                {
                    "fold": fold,
                    "train_seed": tr_seed,
                    "candidate": cand,
                    "regime": regime,
                    "learner": m,
                    "strategy": strat,
                    "family": fam,
                    "level": lvl,
                    "channel": ch,
                    "rep": 0,
                    "perturb_seed": tkey,
                    "mcc": mr["mcc"],
                    "recall": mr["recall"],
                    "fpr": mr["fpr"],
                    "brier": mr["brier"],
                    "ece": mr["ece"],
                }
            )

    # 20 stochastic perturbation draws (common random numbers: reps 0..4 match V4, 5..19 extend with v5_seed)
    for fam, lvl, ch in STOCH_CONDS:
        for rep in range(N_STOCH_DRAWS):
            tkey = v4_seed("TIME", fold, "test", fam, lvl, ch, rep) if rep < 5 else v5_seed("TIME", fold, "test_ext20", fam, lvl, ch, rep)
            u_te = inject_perturbation(X_te, (fam, lvl, ch, rep), sd, med, q90, inc, cols, n_analog, n_pcols, np.random.default_rng(tkey), t=t_te)
            t_cache = {
                ("plain", "median", False): pp_plain_med.transform(u_te),
                ("plain", "median", True): pp_plain_lr.transform(u_te),
                ("aug", "median", False): pp_aug_med.transform(u_te),
                ("aug", "median", True): pp_aug_lr.transform(u_te),
                ("plain", "native", False): u_te,
                ("aug", "native", False): u_te,
            }
            for cand, (m, regime, strat, clf, pp, fn, th) in fitted.items():
                Z = t_cache[(regime, strat, m == "LR")]
                p = fn(predict_proba_positive(m, clf, Z))
                mr = compute_metrics(y_te, p, th, detail=False)
                rows.append(
                    {
                        "fold": fold,
                        "train_seed": tr_seed,
                        "candidate": cand,
                        "regime": regime,
                        "learner": m,
                        "strategy": strat,
                        "family": fam,
                        "level": lvl,
                        "channel": ch,
                        "rep": rep,
                        "perturb_seed": tkey,
                        "mcc": mr["mcc"],
                        "recall": mr["recall"],
                        "fpr": mr["fpr"],
                        "brier": mr["brier"],
                        "ece": mr["ece"],
                    }
                )

    pd.DataFrame(rows).to_csv(ckpt_metrics, index=False)
    return f"DONE TIME_{fold} seed={tr_seed} in {time.perf_counter()-t0:.1f}s ({len(rows)} rows)"


def run_exp07(workers: int = 4) -> None:
    t0 = time.perf_counter()
    start_iso = utc_now_iso()
    OUT_SENS.mkdir(parents=True, exist_ok=True)
    jobs = [(fold, s) for fold in (3, 4) for s in MULTI_TRAIN_SEEDS]
    print(f"[EXP-07] Running 10 training seeds x 2 folds x 18 pipelines (360 model fits) + 20 stochastic draws with {workers} workers...", flush=True)

    with ProcessPoolExecutor(max_workers=workers) as pool:
        for msg in pool.map(_run_one_seed, jobs):
            print(f"  {msg}", flush=True)

    # Combine checkpoints & separate training-seed variance vs perturbation-draw variance
    ckpt_dir = OUT_SENS / "multiseed_checkpoints"
    dfs = [pd.read_csv(ckpt_dir / f"TIME_{f}_seed_{s}_metrics.csv") for f, s in jobs]
    full = pd.concat(dfs, ignore_index=True)
    full.to_csv(OUT_SENS / "multiseed_20draw_raw.csv", index=False)

    # Selection stability across 10 training seeds
    pick_rows = []
    for f, s in jobs:
        d = json.loads((ckpt_dir / f"TIME_{f}_seed_{s}_picks.json").read_text(encoding="utf-8"))
        for pool_nm in ("M0", "M1"):
            for pol, sel in d[pool_nm].items():
                pick_rows.append({"fold": f, "train_seed": s, "pool": pool_nm, "policy": pol, "selected": sel})
    df_picks = pd.DataFrame(pick_rows)
    df_picks.to_csv(OUT_SENS / "multiseed_selection_stability.csv", index=False)

    # Variance separation:
    # 1. Training-seed variability (median across reps per seed, then std/IQR/range across 10 seeds)
    per_seed = (
        full.groupby(["fold", "candidate", "regime", "learner", "strategy", "family", "level", "channel", "train_seed"], as_index=False)["mcc"]
        .median()
    )
    train_var = (
        per_seed.groupby(["fold", "candidate", "regime", "learner", "strategy", "family", "level", "channel"], as_index=False)["mcc"]
        .agg(
            n_seeds="count",
            seed_median="median",
            seed_mean="mean",
            seed_std="std",
            seed_min="min",
            seed_max="max",
            seed_iqr=lambda s: float(np.quantile(s, 0.75) - np.quantile(s, 0.25)),
        )
    )
    # 2. Perturbation-draw variability (fixed canonical seed 0 across 20 stochastic draws)
    s0 = full[full["train_seed"] == MULTI_TRAIN_SEEDS[0]]
    pert_var = (
        s0.groupby(["fold", "candidate", "family", "level", "channel"], as_index=False)["mcc"]
        .agg(
            n_draws="count",
            draw_median="median",
            draw_std="std",
            draw_min="min",
            draw_max="max",
            draw_iqr=lambda s: float(np.quantile(s, 0.75) - np.quantile(s, 0.25)),
        )
    )
    sep = train_var.merge(pert_var, on=["fold", "candidate", "family", "level", "channel"], validate="one_to_one")
    sep.to_csv(OUT_SENS / "variance_separation_train_vs_perturb.csv", index=False)

    elapsed = time.perf_counter() - t0
    log_experiment_status(
        exp_id="EXP-07_MULTISEED_20DRAWS",
        configuration="10_train_seeds_18_pipelines_20_stochastic_draws_CRN",
        train_seed="20260727..20260805",
        perturb_seed="20_CRN_draws",
        start_time=start_iso,
        end_time=utc_now_iso(),
        runtime_sec=elapsed,
        exit_status="SUCCESS",
        output_path=str(OUT_SENS.relative_to(RESULTS_ROOT.parent)),
        verification_status="VERIFIED",
    )
    print(f"[EXP-07] DONE in {elapsed:.1f}s | Saved {len(full)} evaluations & variance separation table.", flush=True)


if __name__ == "__main__":
    w = int(sys.argv[1]) if len(sys.argv) > 1 else 4
    run_exp07(workers=w)
