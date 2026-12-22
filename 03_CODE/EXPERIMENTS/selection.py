#!/usr/bin/env python3
"""
selection.py - V5.0 Model-Selection Policies, Algebraic Regret Decomposition,
Equal-Condition vs Equal-Family Aggregation, and Joint Regret-Floor Evaluation.

Preserves original 4 policies (PC, PM, AC, AM) and adds prospective validation-only policies:
  - P_MEAN          : max mean validation probe MCC
  - P_Q25           : max 25th-percentile validation probe MCC
  - P_WORST         : max worst-case validation probe MCC across entire pool
  - P_CLEAN_CONSTR  : max worst-case probe MCC among candidates within 0.02 of best clean val MCC
  - P_CAL_AWARE     : max (mean validation probe MCC - 0.5 * val_clean_ece)
  - P_MISS_AWARE    : max mean validation probe MCC including missingness/outage probes
  - P_PARETO        : Pareto-optimal frontier over (val_clean_mcc, val_worst_probe_mcc, -val_clean_ece)

All selection rules are strictly validation-only and deterministic (lexicographic tie-break).
"""
from __future__ import annotations

from typing import Any

import numpy as np
import pandas as pd


def select_policies(
    val_summary_df: pd.DataFrame,
    probe_df: pd.DataFrame,
    outage_probe_df: pd.DataFrame | None = None,
    pool_candidates: list[str] | None = None,
) -> dict[str, str]:
    """
    Evaluate all prospective selection policies strictly on validation tables.
    val_summary_df: one row per candidate with columns ['candidate', 'regime', 'mcc', 'ap', 'ece']
    probe_df: rows with ['candidate', 'family', 'mcc'] for the 5 standard probes
    outage_probe_df: optional rows with ['candidate', 'family', 'channel', 'mcc'] for single-channel outage probes
    """
    vdf = val_summary_df.copy()
    pdf = probe_df.copy()
    if pool_candidates is not None:
        vdf = vdf[vdf["candidate"].isin(pool_candidates)].copy()
        pdf = pdf[pdf["candidate"].isin(pool_candidates)].copy()
        if outage_probe_df is not None:
            outage_probe_df = outage_probe_df[outage_probe_df["candidate"].isin(pool_candidates)].copy()

    vdf = vdf.set_index("candidate")
    p_agg = pdf.groupby("candidate")["mcc"].agg(
        min_mcc="min",
        mean_mcc="mean",
        q25_mcc=lambda s: float(np.quantile(s, 0.25)),
    )
    tbl = vdf.join(p_agg, how="inner")

    picks: dict[str, str] = {}

    # 1-4: Original V4 policies (PC, PM, AC, AM) restricted by regime when both regimes exist
    for regime, short in [("plain", "P"), ("aug", "A")]:
        sub = tbl[tbl["regime"] == regime]
        if len(sub) == 0:
            continue
        clean_pick = (
            sub.assign(_m=sub["mcc"].round(12), _ap=sub["ap"].round(12), _c=sub.index)
            .sort_values(["_m", "_ap", "_c"], ascending=[False, False, True], kind="mergesort")
            .index[0]
        )
        mm_pick = (
            sub.assign(_min=sub["min_mcc"].round(12), _mean=sub["mean_mcc"].round(12), _c=sub.index)
            .sort_values(["_min", "_mean", "_c"], ascending=[False, False, True], kind="mergesort")
            .index[0]
        )
        picks[f"{regime}_clean"] = str(clean_pick)
        picks[f"{regime}_minimax"] = str(mm_pick)

    # 5: P_MEAN (full pool)
    picks["P_MEAN"] = str(
        tbl.assign(_x=tbl["mean_mcc"].round(12), _c=tbl.index)
        .sort_values(["_x", "_c"], ascending=[False, True], kind="mergesort")
        .index[0]
    )

    # 6: P_Q25 (full pool)
    picks["P_Q25"] = str(
        tbl.assign(_x=tbl["q25_mcc"].round(12), _m=tbl["mean_mcc"].round(12), _c=tbl.index)
        .sort_values(["_x", "_m", "_c"], ascending=[False, False, True], kind="mergesort")
        .index[0]
    )

    # 7: P_WORST (full pool minimax across plain + aug)
    picks["P_WORST"] = str(
        tbl.assign(_min=tbl["min_mcc"].round(12), _mean=tbl["mean_mcc"].round(12), _c=tbl.index)
        .sort_values(["_min", "_mean", "_c"], ascending=[False, False, True], kind="mergesort")
        .index[0]
    )

    # 8: P_CLEAN_CONSTR (within 0.02 of best validation clean MCC, then maximize worst-case probe)
    best_clean = float(tbl["mcc"].max())
    feas = tbl[tbl["mcc"] >= best_clean - 0.02 - 1e-12]
    picks["P_CLEAN_CONSTR"] = str(
        feas.assign(_min=feas["min_mcc"].round(12), _mean=feas["mean_mcc"].round(12), _c=feas.index)
        .sort_values(["_min", "_mean", "_c"], ascending=[False, False, True], kind="mergesort")
        .index[0]
    )

    # 9: P_CAL_AWARE (mean probe MCC - 0.5 * clean validation ECE)
    cal_score = tbl["mean_mcc"] - 0.5 * tbl["ece"]
    picks["P_CAL_AWARE"] = str(
        tbl.assign(_s=cal_score.round(12), _c=tbl.index)
        .sort_values(["_s", "_c"], ascending=[False, True], kind="mergesort")
        .index[0]
    )

    # 10: P_MISS_AWARE (include single-channel outage probes if available, else standard + mcar double weight)
    if outage_probe_df is not None and len(outage_probe_df) > 0:
        out_agg = outage_probe_df.groupby("candidate")["mcc"].agg(out_mean="mean", out_min="min")
        mtbl = tbl.join(out_agg, how="inner")
        miss_score = 0.5 * mtbl["mean_mcc"] + 0.5 * mtbl["out_mean"]
        picks["P_MISS_AWARE"] = str(
            mtbl.assign(_s=miss_score.round(12), _om=mtbl["out_min"].round(12), _c=mtbl.index)
            .sort_values(["_s", "_om", "_c"], ascending=[False, False, True], kind="mergesort")
            .index[0]
        )
    else:
        mcar_val = pdf[pdf["family"] == "mcar"].set_index("candidate")["mcc"]
        miss_score = 0.5 * tbl["mean_mcc"] + 0.5 * mcar_val.reindex(tbl.index).fillna(0.0)
        picks["P_MISS_AWARE"] = str(
            tbl.assign(_s=miss_score.round(12), _c=tbl.index)
            .sort_values(["_s", "_c"], ascending=[False, True], kind="mergesort")
            .index[0]
        )

    # 11: P_PARETO - Pareto non-dominated over (clean_mcc, worst_probe_mcc, -ece); tie-break closest normalized L2 to utopia
    objs = np.column_stack([
        tbl["mcc"].to_numpy(float),
        tbl["min_mcc"].to_numpy(float),
        -tbl["ece"].to_numpy(float),
    ])
    n_c = len(objs)
    nd = np.ones(n_c, dtype=bool)
    for i in range(n_c):
        for j in range(n_c):
            if i == j:
                continue
            if np.all(objs[j] >= objs[i] - 1e-12) and np.any(objs[j] > objs[i] + 1e-12):
                nd[i] = False
                break
    # Normalize objectives on [0, 1] across the pool to select deterministic knee on Pareto front
    mins = objs.min(axis=0)
    spans = np.where((objs.max(axis=0) - mins) > 1e-12, objs.max(axis=0) - mins, 1.0)
    norm = (objs - mins) / spans
    dist = np.sqrt(np.sum((1.0 - norm) ** 2, axis=1))
    front = tbl.iloc[np.flatnonzero(nd)].copy()
    front["_dist"] = dist[nd]
    picks["P_PARETO"] = str(
        front.assign(_d=front["_dist"].round(12), _c=front.index)
        .sort_values(["_d", "_c"], ascending=[True, True], kind="mergesort")
        .index[0]
    )
    return picks


def decompose_pool_expansion(
    df_m0: pd.DataFrame,
    df_m1: pd.DataFrame,
    fixed_winner: str,
    extended_winner: str | None = None,
) -> pd.DataFrame:
    """
    Verify algebraic pool-expansion decomposition for every condition z = (family, level, channel):
      B0_fz = max_{m in M0} S_fz(m)
      B1_fz = max_{m in M1} S_fz(m)
      G_fz  = B1_fz - B0_fz
      R_orig_fz = B0_fz - S_fz(w_f)
      R_ext_fixed_fz = B1_fz - S_fz(w_f) == R_orig_fz + G_fz (exact algebraic identity)
    When extended_winner is provided and differs from fixed_winner, also report R_ext_new_winner separately.
    """
    key = ["family", "level", "channel"]
    g0 = df_m0.groupby(key, as_index=False, dropna=False).agg(
        B0=("mcc", "max"),
        best_m0=("mcc", lambda s: df_m0.loc[s.idxmax(), "candidate"]),
    )
    g1 = df_m1.groupby(key, as_index=False, dropna=False).agg(
        B1=("mcc", "max"),
        best_m1=("mcc", lambda s: df_m1.loc[s.idxmax(), "candidate"]),
    )
    w0 = df_m0[df_m0["candidate"] == fixed_winner][key + ["mcc"]].rename(columns={"mcc": "S_fixed"})
    m = g0.merge(g1, on=key, validate="one_to_one").merge(w0, on=key, validate="one_to_one")
    m["G_expansion_gain"] = m["B1"] - m["B0"]
    m["R_orig"] = m["B0"] - m["S_fixed"]
    m["R_ext_fixed"] = m["B1"] - m["S_fixed"]
    m["identity_residual"] = m["R_ext_fixed"] - (m["R_orig"] + m["G_expansion_gain"])
    assert np.allclose(m["identity_residual"], 0.0, atol=1e-12), "Algebraic decomposition identity violated!"

    if extended_winner is not None:
        w1 = df_m1[df_m1["candidate"] == extended_winner][key + ["mcc"]].rename(columns={"mcc": "S_ext_winner"})
        m = m.merge(w1, on=key, validate="one_to_one")
        m["R_ext_reselected"] = m["B1"] - m["S_ext_winner"]
        m["reselection_gain"] = m["S_ext_winner"] - m["S_fixed"]
    return m


def aggregate_policy_table(
    decisions_df: pd.DataFrame,
    group_cols: list[str],
) -> tuple[pd.DataFrame, pd.DataFrame]:
    """
    Compute BOTH:
      1. Equal-condition aggregation (every perturbed condition z weighted equally)
      2. Equal-family aggregation (median/mean within each family first, then across families)
    Includes regret tolerances {0.01, 0.02, 0.05, 0.10} and joint regret-floor criteria
    {R<0.02 & MCC>=0.50, R<0.02 & MCC>=0.70, R<0.02 & MCC>=0.80}.
    """
    d = decisions_df[decisions_df["family"] != "clean"].copy()
    d["joint_50"] = ((d["psr"] < 0.02) & (d["mcc"] >= 0.50)).astype(float)
    d["joint_70"] = ((d["psr"] < 0.02) & (d["mcc"] >= 0.70)).astype(float)
    d["joint_80"] = ((d["psr"] < 0.02) & (d["mcc"] >= 0.80)).astype(float)
    d["w01"] = (d["psr"] < 0.01).astype(float)
    d["w02"] = (d["psr"] < 0.02).astype(float)
    d["w05"] = (d["psr"] < 0.05).astype(float)
    d["w10"] = (d["psr"] < 0.10).astype(float)

    eq_cond = (
        d.groupby(group_cols + ["policy"], as_index=False)
        .agg(
            n_conditions=("psr", "size"),
            median_mcc=("mcc", "median"),
            min_mcc=("mcc", "min"),
            median_loss=("loss", "median"),
            median_psr=("psr", "median"),
            max_psr=("psr", "max"),
            median_excess=("excess", "median"),
            frac_w01=("w01", "mean"),
            frac_w02=("w02", "mean"),
            frac_w05=("w05", "mean"),
            frac_w10=("w10", "mean"),
            frac_joint50=("joint_50", "mean"),
            frac_joint70=("joint_70", "mean"),
            frac_joint80=("joint_80", "mean"),
            median_ece=("ece", "median"),
            median_brier=("brier", "median"),
            median_recall=("recall", "median"),
            median_fpr=("fpr", "median"),
        )
    )

    fam_first = (
        d.groupby(group_cols + ["policy", "family"], as_index=False)
        .agg(
            fam_mcc=("mcc", "median"),
            fam_min_mcc=("mcc", "min"),
            fam_loss=("loss", "median"),
            fam_psr=("psr", "median"),
            fam_excess=("excess", "median"),
            fam_w02=("w02", "mean"),
            fam_joint50=("joint_50", "mean"),
            fam_joint70=("joint_70", "mean"),
            fam_joint80=("joint_80", "mean"),
            fam_ece=("ece", "median"),
        )
    )
    eq_fam = (
        fam_first.groupby(group_cols + ["policy"], as_index=False)
        .agg(
            n_families=("family", "nunique"),
            eqfam_median_mcc=("fam_mcc", "median"),
            eqfam_mean_mcc=("fam_mcc", "mean"),
            eqfam_min_mcc=("fam_min_mcc", "min"),
            eqfam_median_loss=("fam_loss", "median"),
            eqfam_median_psr=("fam_psr", "median"),
            eqfam_mean_psr=("fam_psr", "mean"),
            eqfam_median_excess=("fam_excess", "median"),
            eqfam_mean_w02=("fam_w02", "mean"),
            eqfam_mean_joint50=("fam_joint50", "mean"),
            eqfam_mean_joint70=("fam_joint70", "mean"),
            eqfam_mean_joint80=("fam_joint80", "mean"),
            eqfam_median_ece=("fam_ece", "median"),
        )
    )
    return eq_cond, eq_fam
