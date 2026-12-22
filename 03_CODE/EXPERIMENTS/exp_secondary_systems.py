#!/usr/bin/env python3
"""
exp_secondary_systems.py - EXP-10: Cross-System Evaluation Across:
  1. UCI Hydraulic Systems 144-group reference (`RIG`, 5 folds)
  2. UCI Hydraulic Systems 48-group strictly non-target operating setting (`RIG48`: Cooler+Valve+Accumulator, 5 folds)
     + Stability-flag audit (stable_flag==0 vs transition==1) + exact overlap audit (1,983 / 2,205 cycles)
  3. SKAB Real Measured Water-Circulation Loop (`SKAB`, 34 independent physical runs, 5 disjoint run-grouped folds,
     including causal within-run LOCF, native NaN, median_ind, and within-run temporal block/stuck/ramp)
  4. AI4I 2020 Synthetic Benchmark (`AI`, 5 folds, fixed 8-feature diagnostics)
  5. Balanced MetroPT-3 Contrast (`BAL`, 5 folds, temporal-proximity leakage contrast)

Evaluates both M0 (10 median-imputed candidates) AND key expanded missing-value strategies
(native NaN for RF/XGB/LGBM/CAT, median_ind, and within-run LOCF for SKAB) across clean & degraded regimes.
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
from scipy.stats import kendalltau

sys.path.insert(0, str(Path(__file__).resolve().parent))
from calibration import compute_metrics, fit_calibration_maps
from perturbations import inject_perturbation, v4_schedule
from preprocessing import MissingValuePreprocessor, is_strategy_supported
from selection import aggregate_policy_table, select_policies
from thresholds import threshold_mixed_grid
from v5_core import (
    MODELS,
    RESULTS_ROOT,
    SEED,
    get_roles,
    load_dataset,
    log_experiment_status,
    make_model,
    predict_proba_positive,
    utc_now_iso,
    v4_seed,
    v5_seed,
)

OUT_SEC = RESULTS_ROOT / "SECONDARY_EXPERIMENTS"
KEY_COLS = ["family", "level", "channel"]


def audit_hydraulic_overlap_and_stability() -> None:
    """Verify exact non-target operating setting overlap in 144-group splits and group prevalence variation."""
    OUT_SEC.mkdir(parents=True, exist_ok=True)
    d144 = load_dataset("RIG")
    df = d144["meta_df"]
    g48 = df["group_48"].to_numpy()
    stab = df["stable_flag"].to_numpy()
    y = df["leak"].to_numpy()

    overlap_rows = []
    total_test_shared = 0
    total_test_rows = 0
    for f in range(1, 6):
        fit, cal, va, te = get_roles("RIG", f, d144)
        train_g48 = set(np.unique(g48[fit]))
        all_non_test_g48 = set(np.unique(g48[np.r_[fit, cal, va]]))
        in_fit = np.isin(g48[te], list(train_g48))
        in_any_nontest = np.isin(g48[te], list(all_non_test_g48))
        total_test_shared += int(in_fit.sum())
        total_test_rows += int(len(te))
        overlap_rows.append(
            {
                "fold": f,
                "n_test": int(len(te)),
                "n_test_sharing_g48_with_fit": int(in_fit.sum()),
                "frac_sharing_g48_with_fit": float(in_fit.mean()),
                "n_test_sharing_g48_with_fit_cal_val": int(in_any_nontest.sum()),
                "frac_sharing_g48_with_any_nontest": float(in_any_nontest.mean()),
                "n_test_stable": int((stab[te] == 0).sum()),
                "n_test_transition": int((stab[te] == 1).sum()),
                "test_pos_rate": float(y[te].mean()),
            }
        )
    # Also audit 48-group strict zero-overlap verification & group prevalence summary
    d48 = load_dataset("RIG48")
    g48_rows = []
    for f in range(1, 6):
        fit, cal, va, te = get_roles("RIG48", f, d48)
        assert len(set(g48[fit]).intersection(set(g48[te]))) == 0, "RIG48 leakage!"
        g48_rows.append(
            {
                "fold": f,
                "n_fit": int(len(fit)),
                "n_cal": int(len(cal)),
                "n_val": int(len(va)),
                "n_test": int(len(te)),
                "fit_pos_rate": float(y[fit].mean()),
                "test_pos_rate": float(y[te].mean()),
                "n_test_stable": int((stab[te] == 0).sum()),
                "n_test_transition": int((stab[te] == 1).sum()),
            }
        )
    pd.DataFrame(overlap_rows).to_csv(OUT_SEC / "hydraulic_144_nontarget_overlap_audit.csv", index=False)
    pd.DataFrame(g48_rows).to_csv(OUT_SEC / "hydraulic_48_group_partition_audit.csv", index=False)
    # Per-group prevalence distribution across the 48 non-target groups
    gprev = df.groupby("group_48", as_index=False).agg(
        n_cycles=("leak", "size"),
        n_pos=("leak", "sum"),
        pos_rate=("leak", "mean"),
        n_stable=("stable_flag", lambda s: int((s == 0).sum())),
        n_transition=("stable_flag", lambda s: int((s == 1).sum())),
    )
    gprev.to_csv(OUT_SEC / "hydraulic_48_group_prevalence.csv", index=False)
    print(
        f"[EXP-10] Hydraulic 144-group overlap check: {total_test_shared}/{total_test_rows} "
        f"({100*total_test_shared/total_test_rows:.2f}%) test cycles share non-target (Cooler,Valve,Acc) with fit!",
        flush=True,
    )


def _run_secondary_fold(args: tuple[str, int]) -> str:
    ds_name, fold = args
    out_dir = OUT_SEC / f"{ds_name}_{fold}"
    out_dir.mkdir(parents=True, exist_ok=True)
    if (out_dir / "metrics_all.csv").exists() and (out_dir / "picks_M0.json").exists():
        return f"CACHED {ds_name}_{fold}"

    t0 = time.perf_counter()
    data = load_dataset(ds_name)
    X, y, t = data["X"], data["y"], data["t"]
    cols, n_analog, n_pcols = data["cols"], data["n_analog"], data["n_perturb_cols"]
    run_ids = data["run_ids"]
    chron = data["chronological"]
    fit, cal, va, te = get_roles(ds_name, fold, data)

    X_fit, y_fit = X[fit], y[fit]
    X_cal, y_cal = X[cal], y[cal]
    X_va, y_va = X[va], y[va]
    X_te, y_te = X[te], y[te]
    t_te = t[te] if (t is not None and chron) else None
    r_fit = run_ids[fit] if run_ids is not None else None
    r_cal = run_ids[cal] if run_ids is not None else None
    r_va = run_ids[va] if run_ids is not None else None
    r_te = run_ids[te] if run_ids is not None else None

    sd = X_fit.std(axis=0)
    med = np.median(X_fit, axis=0)
    q90 = np.quantile(X_fit, 0.9, axis=0)
    inc = np.zeros(n_analog, dtype=np.float64)

    seed_fn = v4_seed if ds_name in ("RIG", "AI", "BAL") else v5_seed

    def perturb(X_in: np.ndarray, cs: tuple[str, float, str, int], phase: str, ts: np.ndarray | None = None, rids: np.ndarray | None = None) -> tuple[np.ndarray, int]:
        key = seed_fn(ds_name, fold, phase, *cs)
        u = inject_perturbation(
            X_in, cs, sd, med, q90, inc, cols, n_analog, n_pcols,
            np.random.default_rng(key), t=ts, run_ids=rids,
        )
        return u, key

    X_aug_raw = np.concatenate(
        [X_fit] + [perturb(X_fit, (fam, s, "GLOBAL", 0), "augment")[0] for fam, s in [("mcar", 0.1), ("noise", 0.15), ("mixed", 0.35)]],
        axis=0,
    )
    y_aug = np.tile(y_fit, 4)
    r_aug = np.tile(r_fit, 4) if r_fit is not None else None

    # Strategies per secondary system:
    # Always evaluate median (M0), native (RF/XGB/LGBM/CAT), median_ind, and causal LOCF on chronological SKAB
    strats = ["median", "native", "median_ind"] + (["locf"] if chron else [])

    preprocessors = {}
    for regime, X_tr_raw, r_tr in [("plain", X_fit, r_fit), ("aug", X_aug_raw, r_aug)]:
        for st in strats:
            for stdize in (False, True):
                if stdize and st == "native":
                    continue
                preprocessors[(regime, st, stdize)] = MissingValuePreprocessor(
                    strategy=st, standardize=stdize, n_perturb_cols=n_pcols, seed=SEED + fold
                ).fit(X_tr_raw, run_ids=r_tr)

    pipelines = {}
    val_rows = []
    feat_rows = []
    for regime, X_tr_raw, Y_tr, r_tr in [("plain", X_fit, y_fit, r_fit), ("aug", X_aug_raw, y_aug, r_aug)]:
        for st in strats:
            for m in MODELS:
                if not is_strategy_supported(m, st, chronological=chron):
                    continue
                cand = f"{regime}_{m}" if st == "median" else f"{regime}_{m}__{st}"
                pp = preprocessors[(regime, st, m == "LR")]
                Z_tr = pp.transform(X_tr_raw, run_ids=r_tr)
                Z_cal = pp.transform(X_cal, run_ids=r_cal)
                Z_va = pp.transform(X_va, run_ids=r_va)
                clf = make_model(m, Y_tr, random_seed=SEED).fit(Z_tr, Y_tr)

                # Fixed 8-feature AI4I diagnostics & full feature diagnostics for M0
                if st == "median":
                    if m == "LR":
                        w = clf.coef_.ravel()
                        for col, ww in zip(cols, w):
                            feat_rows.append({"candidate": cand, "channel": col, "coef": float(ww), "importance": np.nan})
                    else:
                        for col, ww in zip(cols, clf.feature_importances_):
                            feat_rows.append({"candidate": cand, "channel": col, "coef": np.nan, "importance": float(ww)})

                funs, params, prim = fit_calibration_maps(predict_proba_positive(m, clf, Z_cal), y_cal)
                pv = funs[prim](predict_proba_positive(m, clf, Z_va))
                th = threshold_mixed_grid(y_va, pv)
                vm = compute_metrics(y_va, pv, th, detail=True)
                val_rows.append(
                    {
                        "dataset": ds_name,
                        "fold": fold,
                        "candidate": cand,
                        "regime": regime,
                        "learner": m,
                        "strategy": st,
                        "in_M0": int(st == "median"),
                        "method": prim,
                        "threshold": th,
                        **vm,
                    }
                )
                pipelines[cand] = (m, regime, st, clf, pp, funs[prim], th)

    val_df = pd.DataFrame(val_rows)
    val_df.to_csv(out_dir / "validation.csv", index=False)
    pd.DataFrame(feat_rows).to_csv(out_dir / "feature_diagnostics_M0.csv", index=False)

    # Validation probes
    probe_rows = []
    outage_probe_rows = []
    for cs in v4_schedule(cols, n_analog, n_pcols, chron, probes=True, include_outage_probes=True):
        u_va, pkey = perturb(X_va, cs, "probe")
        fam, lvl, ch, _ = cs
        for cand, (m, regime, st, clf, pp, fn, th) in pipelines.items():
            p = fn(predict_proba_positive(m, clf, pp.transform(u_va, run_ids=r_va)))
            rec = {"candidate": cand, "family": fam, "level": lvl, "channel": ch, "mcc": compute_metrics(y_va, p, th)["mcc"]}
            if fam == "outage":
                outage_probe_rows.append(rec)
            else:
                probe_rows.append(rec)

    probe_df = pd.DataFrame(probe_rows)
    out_probe_df = pd.DataFrame(outage_probe_rows)
    m0_cands = [c for c in pipelines if "__" not in c]
    picks_m0 = select_policies(val_df[["candidate", "regime", "mcc", "ap", "ece"]], probe_df, out_probe_df, pool_candidates=m0_cands)
    picks_m1 = select_policies(val_df[["candidate", "regime", "mcc", "ap", "ece"]], probe_df, out_probe_df, pool_candidates=list(pipelines.keys()))
    (out_dir / "picks_M0.json").write_text(json.dumps(picks_m0, indent=2), encoding="utf-8")
    (out_dir / "picks_M1.json").write_text(json.dumps(picks_m1, indent=2), encoding="utf-8")

    # Test evaluation across full applicable schedule
    # For SKAB (1 Hz runs of ~745-1327 s), temporal block/stuck durations use within-run bounded durations in inject_perturbation
    sched = list(v4_schedule(cols, n_analog, n_pcols, chron, probes=False))
    if ds_name == "SKAB":
        # Replace 3600/21600 s with run-feasible 60/180/300 s for SKAB (~1000 s physical runs)
        sched = [cs for cs in sched if cs[0] not in ("block", "stuck")]
        for fam in ("block", "stuck"):
            for dur in (60, 180, 300):
                for rep in range(5):
                    sched.append((fam, dur, "GLOBAL", rep))

    rows = []
    stab_rows = []
    is_hyd = ds_name in ("RIG", "RIG48")
    stab_te = data["meta_df"]["stable_flag"].to_numpy()[te] if is_hyd else None

    for cs in sched:
        fam, lvl, ch, rep = cs
        u_te, tkey = perturb(X_te, cs, "test", ts=t_te, rids=r_te)
        is_clean = fam == "clean"
        t_cache = {}
        for regime in ("plain", "aug"):
            for st in strats:
                for stdize in (False, True):
                    if stdize and st == "native":
                        continue
                    t_cache[(regime, st, stdize)] = preprocessors[(regime, st, stdize)].transform(u_te, run_ids=r_te)

        for cand, (m, regime, st, clf, pp, fn, th) in pipelines.items():
            Z = t_cache[(regime, st, m == "LR")]
            p = fn(predict_proba_positive(m, clf, Z))
            mr = compute_metrics(y_te, p, th, detail=is_clean)
            rows.append(
                {
                    "dataset": ds_name,
                    "fold": fold,
                    "candidate": cand,
                    "regime": regime,
                    "learner": m,
                    "strategy": st,
                    "in_M0": int(st == "median"),
                    "family": fam,
                    "level": lvl,
                    "channel": ch,
                    "rep": rep,
                    "seed": tkey,
                    **mr,
                }
            )
            # Hydraulic Rig stability-flag stratification (stable==0 vs transition==1) on clean + key perturbations
            if is_hyd and st in ("median", "native") and fam in ("clean", "mcar", "noise", "positive", "negative", "outage"):
                for s_lbl, s_val in [("stable_only", 0), ("transition_only", 1)]:
                    sm = stab_te == s_val
                    if sm.sum() > 0 and len(np.unique(y_te[sm])) == 2:
                        smr = compute_metrics(y_te[sm], p[sm], th, detail=is_clean)
                        stab_rows.append(
                            {
                                "dataset": ds_name,
                                "fold": fold,
                                "stability_subset": s_lbl,
                                "n_sub": int(sm.sum()),
                                "pos_sub": int(y_te[sm].sum()),
                                "candidate": cand,
                                "strategy": st,
                                "family": fam,
                                "level": lvl,
                                "channel": ch,
                                "rep": rep,
                                "mcc": smr["mcc"],
                                "recall": smr["recall"],
                                "fpr": smr["fpr"],
                                "brier": smr["brier"],
                            }
                        )

    pd.DataFrame(rows).to_csv(out_dir / "metrics_all.csv", index=False)
    if stab_rows:
        pd.DataFrame(stab_rows).to_csv(out_dir / "hydraulic_stability_breakdown.csv", index=False)
    return f"DONE {ds_name}_{fold} in {time.perf_counter()-t0:.1f}s ({len(pipelines)} pipelines, {len(rows)} rows)"


def compile_secondary_summaries() -> None:
    all_dec = []
    all_stab = []
    all_rank = []
    for ds_name in ("RIG", "RIG48", "SKAB", "AI", "BAL"):
        for fold in range(1, 6):
            fdir = OUT_SEC / f"{ds_name}_{fold}"
            df = pd.read_csv(fdir / "metrics_all.csv")
            picks_m0 = json.loads((fdir / "picks_M0.json").read_text(encoding="utf-8"))
            picks_m1 = json.loads((fdir / "picks_M1.json").read_text(encoding="utf-8"))

            if (fdir / "hydraulic_stability_breakdown.csv").exists():
                all_stab.append(pd.read_csv(fdir / "hydraulic_stability_breakdown.csv"))

            for pool_name, sub_df, picks in [
                ("M0", df[df["in_M0"] == 1], picks_m0),
                ("M1", df, picks_m1),
            ]:
                agg = sub_df.groupby(KEY_COLS + ["candidate"], as_index=False, dropna=False)[
                    ["mcc", "recall", "fpr", "brier", "ece"]
                ].median()
                c0 = agg[agg["family"] == "clean"].set_index("candidate")
                for (fam, lvl, ch), g in agg.groupby(KEY_COLS, dropna=False):
                    g_idx = g.set_index("candidate")
                    best_mcc = float(g_idx["mcc"].max())
                    best_cand = str(g_idx["mcc"].idxmax())
                    if pool_name == "M0":
                        pl = [f"plain_{m}" for m in MODELS]
                        tau = kendalltau(c0.loc[pl, "mcc"], g_idx.loc[pl, "mcc"], variant="b").statistic
                        all_rank.append(
                            {"dataset": ds_name, "fold": fold, "family": fam, "level": lvl, "channel": ch,
                             "tau": float(tau) if np.isfinite(tau) else np.nan, "defined": int(np.isfinite(tau))}
                        )
                    for pol, win in picks.items():
                        z = g_idx.loc[win]
                        psr = best_mcc - float(z["mcc"])
                        c_psr = float(c0["mcc"].max() - c0.at[win, "mcc"])
                        all_dec.append(
                            {
                                "dataset": ds_name,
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
                                "loss": float(c0.at[win, "mcc"] - z["mcc"]),
                                "psr": psr,
                                "clean_psr": c_psr,
                                "excess": psr - c_psr,
                                "ece": float(z["ece"]),
                                "brier": float(z["brier"]),
                                "recall": float(z["recall"]),
                                "fpr": float(z["fpr"]),
                            }
                        )

    dec_df = pd.DataFrame(all_dec)
    dec_df.to_csv(OUT_SEC / "secondary_decisions_all.csv", index=False)
    pd.DataFrame(all_rank).to_csv(OUT_SEC / "secondary_rank_M0.csv", index=False)
    if all_stab:
        stab_df = pd.concat(all_stab, ignore_index=True)
        stab_df.to_csv(OUT_SEC / "hydraulic_stability_all.csv", index=False)
        stab_sum = (
            stab_df.groupby(["dataset", "stability_subset", "family", "strategy"], as_index=False)["mcc"]
            .agg(["median", "min", "max", "count"])
            .reset_index()
        )
        stab_sum.to_csv(OUT_SEC / "hydraulic_stability_summary.csv", index=False)

    # Aggregate equal-condition & equal-family per (dataset, pool, policy)
    eq_cond, eq_fam = aggregate_policy_table(dec_df, ["dataset", "pool"])
    clean_sum = (
        dec_df[dec_df["family"] == "clean"]
        .groupby(["dataset", "pool", "policy"], as_index=False)["clean_mcc"]
        .agg(clean_mcc_median="median", clean_mcc_min="min", clean_mcc_max="max")
    )
    summary = clean_sum.merge(eq_cond, on=["dataset", "pool", "policy"]).merge(eq_fam, on=["dataset", "pool", "policy"])
    summary.to_csv(OUT_SEC / "secondary_policy_summary.csv", index=False)
    print("[EXP-10] Compiled secondary cross-system summaries (RIG, RIG48, SKAB, AI, BAL).", flush=True)


def run_exp10(workers: int = 6) -> None:
    t0 = time.perf_counter()
    start_iso = utc_now_iso()
    audit_hydraulic_overlap_and_stability()
    jobs = [(ds, f) for ds in ("RIG", "RIG48", "SKAB", "AI", "BAL") for f in range(1, 6)]
    print(f"[EXP-10] Executing 25 secondary folds across RIG, RIG48, SKAB, AI, BAL with {workers} workers...", flush=True)
    with ProcessPoolExecutor(max_workers=workers) as pool:
        for msg in pool.map(_run_secondary_fold, jobs):
            print(f"  {msg}", flush=True)
    compile_secondary_summaries()
    elapsed = time.perf_counter() - t0
    log_experiment_status(
        exp_id="EXP-10_SECONDARY_CROSS_SYSTEM",
        configuration="RIG_144_RIG48_stability_SKAB_34runs_AI4I_BAL_M0_M1",
        train_seed=SEED,
        perturb_seed="v4_and_v5_sha256",
        start_time=start_iso,
        end_time=utc_now_iso(),
        runtime_sec=elapsed,
        exit_status="SUCCESS",
        output_path=str(OUT_SEC.relative_to(RESULTS_ROOT.parent)),
        verification_status="VERIFIED",
    )
    print(f"[EXP-10] COMPLETE in {elapsed:.1f}s.", flush=True)


if __name__ == "__main__":
    w = int(sys.argv[1]) if len(sys.argv) > 1 else 6
    run_exp10(workers=w)
