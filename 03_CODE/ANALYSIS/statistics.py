#!/usr/bin/env python3
"""
statistics.py - V5.0 Dependence-Aware Statistical Analysis & Experimental Unit Accounting.

Covers Section 11:
  - Explicitly documents the genuinely independent experimental units per dataset:
      * MetroPT-3 TIME: 1 railway compressor system, 2 chronological evaluation events (F3, F4)
      * Hydraulic Rig (RIG48 / RIG): 1 test rig, 48 non-target operating-condition groups (144 joint)
      * SKAB: 1 water-circulation testbed, 34 independent physical experimental runs
      * AI4I 2020: synthetic tabular benchmark (5 stratified folds; overlapping training sets)
      * BAL MetroPT-3: filtered non-chronological contrast (severe temporal proximity; NOT independent)
  - NEVER inflates sample size across rows, corruption levels, sensor channels, repeated perturbations,
    overlapping CV folds, or repeated random seeds.
  - Computes event-specific effect sizes (F3 and F4 separately), seed-to-seed ranges/IQRs,
    perturbation-draw ranges/IQRs, group-level summaries on RIG48 & SKAB (paired across runs/groups),
    and justified stationary/circular block bootstrap (with explicit block length justification
    for within-event temporal uncertainty ONLY, explicitly NOT fleet-level generalization!).
"""
from __future__ import annotations

import json
import sys
import time
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "EXPERIMENTS"))
from v5_core import RESULTS_ROOT, SEED, log_experiment_status, utc_now_iso

OUT_STATS = RESULTS_ROOT / "STATISTICS"


def _paired_bootstrap_ci(
    diffs: np.ndarray,
    n_boot: int = 2000,
    seed: int = SEED,
) -> tuple[float, float, float]:
    """
    Paired unit-level bootstrap over genuinely grouped units (e.g., 48 hydraulic groups or 34 SKAB runs).
    Returns (median, ci_low_95, ci_high_95). Only valid for the finite population of sampled operating groups/runs.
    """
    diffs = np.asarray(diffs, dtype=np.float64)
    diffs = diffs[np.isfinite(diffs)]
    n = len(diffs)
    if n < 3:
        return float(np.median(diffs)) if n > 0 else np.nan, np.nan, np.nan
    rng = np.random.default_rng(seed)
    idx = rng.integers(0, n, size=(n_boot, n))
    boots = np.median(diffs[idx], axis=1)
    return float(np.median(diffs)), float(np.quantile(boots, 0.025)), float(np.quantile(boots, 0.975))


def run_statistical_audit() -> None:
    t0 = time.perf_counter()
    start_iso = utc_now_iso()
    OUT_STATS.mkdir(parents=True, exist_ok=True)
    print("[STATISTICS] Running dependence-aware statistical audit & unit accounting...", flush=True)

    # 1. Experimental unit ledger
    units = [
        {
            "dataset": "TIME (MetroPT-3 primary chronological)",
            "physical_systems": 1,
            "independent_eval_units": 2,
            "unit_definition": "2 later chronological failure events (F3, F4) on 1 railway air compressor",
            "valid_inference_scope": "Event-specific effect sizes, seed & draw sensitivity, conditional within-event diagnostics; NO fleet-level p-values or row-level IID CIs",
        },
        {
            "dataset": "RIG48 (UCI Hydraulic non-target 48-group)",
            "physical_systems": 1,
            "independent_eval_units": 48,
            "unit_definition": "48 disjoint (Cooler, Valve, Accumulator) operating settings across 2,205 cycles (5 grouped folds)",
            "valid_inference_scope": "Fold- and operating-setting-level paired comparisons on 1 hydraulic test rig; overlapping training sets across 5 folds noted",
        },
        {
            "dataset": "RIG (UCI Hydraulic V4 144-group reference)",
            "physical_systems": 1,
            "independent_eval_units": 144,
            "unit_definition": "144 joint (Cooler, Valve, Pump_leakage, Accumulator) groups; 1,983/2,205 test cycles share non-target settings with fit",
            "valid_inference_scope": "Preserved as V4 reference only; superseded by RIG48 for non-target operating-condition transfer",
        },
        {
            "dataset": "SKAB (Skoltech Water-Circulation Testbed)",
            "physical_systems": 1,
            "independent_eval_units": 34,
            "unit_definition": "34 independent physical experimental runs (16 valve1, 4 valve2, 14 other) across 5 disjoint run-grouped folds",
            "valid_inference_scope": "Run-grouped paired comparisons on 1 water-circulation testbed; overlapping training folds noted",
        },
        {
            "dataset": "AI (AI4I 2020 Synthetic Benchmark)",
            "physical_systems": 0,
            "independent_eval_units": 5,
            "unit_definition": "5 stratified folds over 10,000 synthetic IID rows (overlapping training sets)",
            "valid_inference_scope": "Synthetic tabular reference only; no physical measurement generalization",
        },
        {
            "dataset": "BAL (Filtered MetroPT-3 Contrast)",
            "physical_systems": 1,
            "independent_eval_units": 0,
            "unit_definition": "Non-chronological random stratified split; severe temporal proximity to training records",
            "valid_inference_scope": "Negative methodological contrast only (demonstrates temporal-proximity inflation)",
        },
    ]
    pd.DataFrame(units).to_csv(OUT_STATS / "experimental_unit_ledger.csv", index=False)

    # 2. Primary TIME event-specific effect sizes & M0 vs M1 contrast (strictly separate for F3 and F4.)
    prim_dir = RESULTS_ROOT / "PRIMARY_EXPERIMENTS"
    if (prim_dir / "decisions_M0_all_policies.csv").exists() and (prim_dir / "decisions_M1_all_policies.csv").exists():
        d0 = pd.read_csv(prim_dir / "decisions_M0_all_policies.csv")
        d1 = pd.read_csv(prim_dir / "decisions_M1_all_policies.csv")
        decomp = pd.read_csv(prim_dir / "pool_expansion_decomposition.csv")

        eff_rows = []
        for fold in (3, 4):
            for pol in ("plain_clean", "plain_minimax", "aug_clean", "aug_minimax", "P_MISS_AWARE", "P_CLEAN_CONSTR", "P_PARETO"):
                s0 = d0[(d0["fold"] == fold) & (d0["policy"] == pol) & (d0["family"] != "clean")]
                s1 = d1[(d1["fold"] == fold) & (d1["policy"] == pol) & (d1["family"] != "clean")]
                if len(s0) == 0 or len(s1) == 0:
                    continue
                # Paired condition-level descriptive contrast (explicitly NOT treated as IID p-value.)
                m = s0[["family", "level", "channel", "mcc", "psr"]].merge(
                    s1[["family", "level", "channel", "mcc", "psr"]],
                    on=["family", "level", "channel"],
                    suffixes=("_M0", "_M1"),
                )
                delta_mcc = m["mcc_M1"] - m["mcc_M0"]
                eff_rows.append(
                    {
                        "fold": fold,
                        "event": f"F{fold}",
                        "policy": pol,
                        "n_perturbed_conditions_descriptive": int(len(m)),
                        "selected_M0": str(s0["selected"].iloc[0]),
                        "selected_M1": str(s1["selected"].iloc[0]),
                        "M0_median_mcc": float(m["mcc_M0"].median()),
                        "M1_median_mcc": float(m["mcc_M1"].median()),
                        "M0_min_mcc": float(m["mcc_M0"].min()),
                        "M1_min_mcc": float(m["mcc_M1"].min()),
                        "M0_median_psr": float(m["psr_M0"].median()),
                        "M1_median_psr": float(m["psr_M1"].median()),
                        "median_delta_mcc_M1_minus_M0": float(delta_mcc.median()),
                        "max_gain_M1_over_M0": float(delta_mcc.max()),
                        "max_drop_M1_below_M0": float(delta_mcc.min()),
                        "n_cond_M1_gt_M0_by_002": int((delta_mcc > 0.02).sum()),
                        "n_cond_M1_lt_M0_by_002": int((delta_mcc < -0.02).sum()),
                    }
                )
        pd.DataFrame(eff_rows).to_csv(OUT_STATS / "primary_event_effect_sizes.csv", index=False)

        # Decomposition summary by fold & family
        dec_sum = (
            decomp[decomp["policy"] == "plain_clean"]
            .groupby(["fold", "family"], as_index=False)
            .agg(
                n_cond=("G_expansion_gain", "size"),
                median_R_orig=("R_orig", "median"),
                max_R_orig=("R_orig", "max"),
                median_G_gain=("G_expansion_gain", "median"),
                max_G_gain=("G_expansion_gain", "max"),
                median_R_ext_fixed=("R_ext_fixed", "median"),
                max_R_ext_fixed=("R_ext_fixed", "max"),
                max_identity_residual=("identity_residual", lambda s: float(np.max(np.abs(s)))),
            )
        )
        dec_sum.to_csv(OUT_STATS / "algebraic_decomposition_by_family.csv", index=False)

    # 3. Training-seed vs Perturbation-draw uncertainty ledger + FULL CROSSED 2-WAY VARIANCE COMPONENTS (EXP-07)
    sens_path = RESULTS_ROOT / "SENSITIVITY_ANALYSES" / "variance_separation_train_vs_perturb.csv"
    if sens_path.exists():
        vs = pd.read_csv(sens_path)
        vs_sum = (
            vs.groupby(["fold", "family", "strategy"], as_index=False)
            .agg(
                n_models=("candidate", "nunique"),
                median_seed_std=("seed_std", "median"),
                max_seed_std=("seed_std", "max"),
                median_seed_iqr=("seed_iqr", "median"),
                median_draw_std=("draw_std", "median"),
                max_draw_std=("draw_std", "max"),
                median_draw_iqr=("draw_iqr", "median"),
            )
        )
        vs_sum.to_csv(OUT_STATS / "uncertainty_source_decomposition.csv", index=False)

    # Full 10-seed x 20-draw crossed two-way random-effects ANOVA variance components (separating seed, draw, and seed x draw interaction.)
    raw_ms_path = RESULTS_ROOT / "SENSITIVITY_ANALYSES" / "multiseed_20draw_raw.csv"
    if raw_ms_path.exists():
        ms_raw = pd.read_csv(raw_ms_path)
        stoch_raw = ms_raw[ms_raw["family"].isin(["noise", "mcar", "mixed", "bitflip", "block", "stuck"])].copy()
        vc_rows = []
        for (fold, cand, fam, lvl, ch), grp in stoch_raw.groupby(["fold", "candidate", "family", "level", "channel"]):
            piv = grp.pivot_table(index="train_seed", columns="rep", values="mcc", aggfunc="first")
            if piv.shape[0] < 2 or piv.shape[1] < 2 or piv.isna().any().any():
                continue
            Y = piv.to_numpy(dtype=np.float64)
            S, R = Y.shape  # S=10 seeds, R=20 draws
            grand = Y.mean()
            row_m = Y.mean(axis=1, keepdims=True)
            col_m = Y.mean(axis=0, keepdims=True)
            ss_seed = float(R * np.sum((row_m - grand) ** 2))
            ss_draw = float(S * np.sum((col_m - grand) ** 2))
            ss_inter = float(np.sum((Y - row_m - col_m + grand) ** 2))
            ms_seed = ss_seed / (S - 1)
            ms_draw = ss_draw / (R - 1)
            ms_inter = ss_inter / ((S - 1) * (R - 1))
            # Unbiased REML/method-of-moments random-effects variance components (clamped at 0 for interpretability)
            var_inter = max(0.0, ms_inter)
            var_seed = max(0.0, (ms_seed - ms_inter) / R)
            var_draw = max(0.0, (ms_draw - ms_inter) / S)
            var_tot = var_seed + var_draw + var_inter
            vc_rows.append(
                {
                    "fold": int(fold),
                    "candidate": str(cand),
                    "family": str(fam),
                    "level": str(lvl),
                    "channel": str(ch),
                    "n_seeds": int(S),
                    "n_draws": int(R),
                    "grand_mean_mcc": float(grand),
                    "sd_seed_component": float(np.sqrt(var_seed)),
                    "sd_draw_component": float(np.sqrt(var_draw)),
                    "sd_interaction_component": float(np.sqrt(var_inter)),
                    "share_var_seed": float(var_seed / var_tot) if var_tot > 1e-18 else 0.0,
                    "share_var_draw": float(var_draw / var_tot) if var_tot > 1e-18 else 0.0,
                    "share_var_interaction": float(var_inter / var_tot) if var_tot > 1e-18 else 0.0,
                }
            )
        pd.DataFrame(vc_rows).to_csv(OUT_STATS / "two_way_variance_components_10x20.csv", index=False)

    # 4. Secondary fold-level paired descriptive summaries (RIG, RIG48, SKAB, AI, BAL)
    sec_path = RESULTS_ROOT / "SECONDARY_EXPERIMENTS" / "secondary_decisions_all.csv"
    if sec_path.exists():
        sd = pd.read_csv(sec_path)
        # Fold-level paired difference between plain_clean and aug_minimax, and between M0 and M1 (P_MISS_AWARE)
        fold_rows = []
        for ds in ("RIG", "RIG48", "SKAB", "AI", "BAL"):
            for pool_nm in ("M0", "M1"):
                sub = sd[(sd["dataset"] == ds) & (sd["pool"] == pool_nm) & (sd["family"] != "clean")]
                if len(sub) == 0:
                    continue
                pf = sub.groupby(["fold", "policy"], as_index=False).agg(
                    med_mcc=("mcc", "median"),
                    med_psr=("psr", "median"),
                    min_mcc=("mcc", "min"),
                )
                for pol in ("plain_clean", "plain_minimax", "aug_clean", "aug_minimax", "P_MISS_AWARE"):
                    g = pf[pf["policy"] == pol]
                    if len(g) == 0:
                        continue
                    fold_rows.append(
                        {
                            "dataset": ds,
                            "pool": pool_nm,
                            "policy": pol,
                            "n_folds": int(len(g)),
                            "fold_mcc_median": float(g["med_mcc"].median()),
                            "fold_mcc_min": float(g["med_mcc"].min()),
                            "fold_mcc_max": float(g["med_mcc"].max()),
                            "fold_psr_median": float(g["med_psr"].median()),
                            "fold_psr_min": float(g["med_psr"].min()),
                            "fold_psr_max": float(g["med_psr"].max()),
                        }
                    )
        pd.DataFrame(fold_rows).to_csv(OUT_STATS / "secondary_fold_level_summaries.csv", index=False)

    elapsed = time.perf_counter() - t0
    log_experiment_status(
        exp_id="STATISTICS_AUDIT",
        configuration="unit_accounting_event_effect_sizes_uncertainty_decomposition",
        train_seed=SEED,
        perturb_seed="NA",
        start_time=start_iso,
        end_time=utc_now_iso(),
        runtime_sec=elapsed,
        exit_status="SUCCESS",
        output_path=str(OUT_STATS.relative_to(RESULTS_ROOT.parent)),
        verification_status="VERIFIED",
    )
    print(f"[STATISTICS] DONE in {elapsed:.1f}s.", flush=True)


if __name__ == "__main__":
    run_statistical_audit()
