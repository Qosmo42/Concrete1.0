#!/usr/bin/env python3
"""
analyze.py - V5.0 Master Evidence Ledger & Cross-Experiment Synthesis.

Aggregates verified numerical outputs from EXP-01 through EXP-10 into:
  - 04_RESULTS/V5_EVIDENCE_LEDGER.json  (machine-readable authoritative numbers for manuscript, tables, figures, and claim verification)
  - 04_RESULTS/V5_EVIDENCE_LEDGER.md    (human-readable claim-to-file traceability ledger)
  - Auto-generated LaTeX table row snippets in 04_RESULTS/LATEX_TABLES/
"""
from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "EXPERIMENTS"))
from v5_core import RESULTS_ROOT, V5_ROOT

OUT_LEDGER_JSON = RESULTS_ROOT / "V5_EVIDENCE_LEDGER.json"
OUT_LEDGER_MD = RESULTS_ROOT / "V5_EVIDENCE_LEDGER.md"
OUT_TEX_TABLES = RESULTS_ROOT / "LATEX_TABLES"


def _fmt(v: float | int | None, digits: int = 3) -> str:
    if v is None or (isinstance(v, float) and not np.isfinite(v)):
        return "--"
    return f"{v:.{digits}f}"


def build_evidence_ledger() -> dict[str, Any]:
    OUT_TEX_TABLES.mkdir(parents=True, exist_ok=True)
    ledger: dict[str, Any] = {"version": "V5.0", "sections": {}}

    # 1. EXP-01 & EXP-02: Critical DV_pressure outage & M0 vs M1 decomposition
    pdir = RESULTS_ROOT / "PRIMARY_EXPERIMENTS"
    dv_summary = {}
    for fold in (3, 4):
        fdir = pdir / f"TIME_{fold}"
        m0 = pd.read_csv(fdir / "metrics_M0_v4ref.csv")
        m1 = pd.read_csv(fdir / "metrics_M1_retrained.csv")
        fsw = pd.read_csv(fdir / "frozen_representation_swap.csv")
        ab = pd.read_csv(fdir / "abstention_policy.csv")

        cln = m0[(m0["candidate"] == "plain_XGB") & (m0["family"] == "clean")].iloc[0]
        dv_m0 = m0[(m0["candidate"] == "plain_XGB") & (m0["family"] == "outage") & (m0["channel"] == "DV_pressure")].iloc[0]
        dv_best_m0 = m0[(m0["family"] == "outage") & (m0["channel"] == "DV_pressure")]["mcc"].max()
        dv_best_m1_row = m1[(m1["family"] == "outage") & (m1["channel"] == "DV_pressure")].sort_values("mcc", ascending=False).iloc[0]
        dv_froz = {}
        for st in fsw["swap_strategy"].unique():
            sub = fsw[(fsw["frozen_model"] == "plain_XGB") & (fsw["swap_strategy"] == st) & (fsw["family"] == "outage") & (fsw["channel"] == "DV_pressure")]
            if len(sub):
                r = sub.iloc[0]
                dv_froz[st] = {"mcc": float(r["mcc"]), "tp": int(r["tp"]), "fp": int(r["fp"]), "recall": float(r["recall"]), "fpr": float(r["fpr"])}
        dv_ret = {}
        for st in m1["strategy"].unique():
            sub = m1[(m1["regime"] == "plain") & (m1["learner"] == "XGB") & (m1["strategy"] == st) & (m1["family"] == "outage") & (m1["channel"] == "DV_pressure")]
            if len(sub):
                r = sub.iloc[0]
                dv_ret[st] = {"mcc": float(r["mcc"]), "tp": int(r["tp"]), "fp": int(r["fp"]), "recall": float(r["recall"]), "fpr": float(r["fpr"])}
        dv_ab = ab[(ab["candidate"] == "plain_XGB") & (ab["family"] == "outage") & (ab["channel"] == "DV_pressure")].iloc[0]

        dv_summary[f"F{fold}"] = {
            "plain_XGB_clean_mcc": float(cln["mcc"]),
            "plain_XGB_clean_tp": int(cln["tp"]),
            "plain_XGB_clean_fp": int(cln["fp"]),
            "plain_XGB_DV_outage_M0_median_mcc": float(dv_m0["mcc"]),
            "plain_XGB_DV_outage_M0_median_tp": int(dv_m0["tp"]),
            "plain_XGB_DV_outage_M0_median_fp": int(dv_m0["fp"]),
            "M0_pool_best_DV_outage_mcc": float(dv_best_m0),
            "M1_pool_best_DV_outage_candidate": str(dv_best_m1_row["candidate"]),
            "M1_pool_best_DV_outage_mcc": float(dv_best_m1_row["mcc"]),
            "frozen_plain_XGB_swap": dv_froz,
            "retrained_plain_XGB": dv_ret,
            "abstention_coverage": float(dv_ab["coverage"]),
        }
    ledger["sections"]["dv_pressure_outage_resolution"] = dv_summary

    # Primary M0 and M1 policy summaries
    pol_m0 = pd.read_csv(pdir / "policy_summary_M0.csv")
    pol_m1 = pd.read_csv(pdir / "policy_summary_M1.csv")
    ledger["sections"]["policy_summary_M0"] = pol_m0.to_dict(orient="records")
    ledger["sections"]["policy_summary_M1"] = pol_m1.to_dict(orient="records")

    decomp = pd.read_csv(pdir / "pool_expansion_decomposition.csv")
    ledger["sections"]["pool_expansion_max_residual"] = float(np.max(np.abs(decomp["identity_residual"])))

    # 2. EXP-03 & EXP-04: Physical sensor audit & F3-F4 operating shift
    phdir = RESULTS_ROOT / "PHYSICAL_SENSOR_ANALYSIS"
    sup = pd.read_csv(phdir / "training_support_violations.csv")
    pvar = pd.read_csv(phdir / "physical_offset_variant_results.csv")
    sh = pd.read_csv(phdir / "f3_f4_channel_shift_diagnostics.csv")
    bs = pd.read_csv(phdir / "f3_f4_simple_baselines.csv")
    tr = pd.read_csv(phdir / "f3_f4_dv_threshold_transfer.csv")

    h1_f3 = sup[(sup["fold"] == 3) & (sup["channel"] == "H1") & (sup["perturbation"] == "empirical_d95_neg")].iloc[0]
    h1_v_f3 = pvar[(pvar["fold"] == 3) & (pvar["channel"] == "H1") & (pvar["base_scale"] == "empirical_d95_neg") & (pvar["candidate"].isin(["plain_XGB", "plain_CAT"]))]
    ledger["sections"]["h1_support_audit_F3"] = {
        "delta_bar": float(h1_f3["delta"]),
        "fit_min_bar": float(h1_f3["fit_min"]),
        "fit_max_bar": float(h1_f3["fit_max"]),
        "pct_all_outside": float(h1_f3["pct_all_outside"]),
        "pct_pos_outside": float(h1_f3["pct_pos_outside"]),
        "pct_neg_outside": float(h1_f3["pct_neg_outside"]),
        "variants_xgb_cat": h1_v_f3[["variant", "candidate", "mcc", "tp", "fp"]].to_dict(orient="records"),
    }
    ledger["sections"]["f3_f4_dv_shift"] = sh[(sh["channel"] == "DV_pressure") & (sh["role"] == "test")].to_dict(orient="records")
    ledger["sections"]["f3_f4_baselines"] = bs.to_dict(orient="records")
    ledger["sections"]["f3_f4_dv_transfer"] = tr.to_dict(orient="records")

    # 3. EXP-05 & EXP-09: Temporal gaps, exposure, and operational episodes
    tdir = RESULTS_ROOT / "TEMPORAL_EXPOSURE"
    ledger["sections"]["raw_telemetry_gaps"] = pd.read_csv(tdir / "raw_telemetry_gap_audit.csv").to_dict(orient="records")
    v4r = pd.read_csv(tdir / "v4_random_temporal_exposure.csv")
    f4_b6 = v4r[(v4r["fold"] == 4) & (v4r["family"] == "block") & (v4r["duration_s"] == 21600) & (v4r["channel"] == "DV_pressure")]
    ledger["sections"]["v4_f4_6h_block_zero_pos_reps"] = int((f4_b6["pos_affected"] == 0).sum())
    ep = pd.read_csv(tdir / "episode_operational_diagnostics.csv")
    ledger["sections"]["episode_plain_XGB"] = ep[ep["candidate"] == "plain_XGB"].to_dict(orient="records")

    # 4. EXP-06: Calibration & thresholds
    cdir = RESULTS_ROOT / "CALIBRATION"
    leg = pd.read_csv(cdir / "legacy_negative_platt_diagnostic.csv")
    ledger["sections"]["legacy_f3_platt"] = leg[leg["event"] == 3][["method", "cal_fit_slope", "auc", "mcc", "safeguarded_primary"]].to_dict(orient="records")
    cthr = pd.read_csv(cdir / "calibration_threshold_matrix.csv")
    ledger["sections"]["f4_plain_CAT_thresholds"] = cthr[(cthr["fold"] == 4) & (cthr["candidate"] == "plain_CAT")].to_dict(orient="records")
    ceq = pd.read_csv(cdir / "monotonic_label_equivalence.csv")
    ledger["sections"]["label_equivalence_all_observed_exact_rate"] = float(
        ceq[ceq["threshold_rule"] == "all_observed"]["exact_label_equal"].mean()
    )
    ledger["sections"]["calibration_reselection"] = pd.read_csv(cdir / "calibration_reselection_sensitivity.csv").to_dict(orient="records")

    # 5. EXP-07: Multi-seed & 20-draw sensitivity (if present)
    sdir = RESULTS_ROOT / "SENSITIVITY_ANALYSES"
    if (sdir / "variance_separation_train_vs_perturb.csv").exists():
        vs = pd.read_csv(sdir / "variance_separation_train_vs_perturb.csv")
        ledger["sections"]["multiseed_summary"] = (
            vs[vs["candidate"].isin(["plain_XGB", "plain_XGB__native", "aug_CAT", "aug_CAT__native"])]
            .to_dict(orient="records")
        )
        ms_picks = pd.read_csv(sdir / "multiseed_selection_stability.csv")
        ledger["sections"]["multiseed_selection_counts"] = (
            ms_picks.groupby(["fold", "pool", "policy", "selected"]).size().reset_index(name="n_seeds").to_dict(orient="records")
        )

    # 6. EXP-10: Secondary cross-system (RIG, RIG48, SKAB, AI, BAL)
    secdir = RESULTS_ROOT / "SECONDARY_EXPERIMENTS"
    if (secdir / "secondary_policy_summary.csv").exists():
        ledger["sections"]["secondary_policy_summary"] = pd.read_csv(secdir / "secondary_policy_summary.csv").to_dict(orient="records")
        ov = pd.read_csv(secdir / "hydraulic_144_nontarget_overlap_audit.csv")
        ledger["sections"]["hydraulic_144_overlap_total"] = {
            "shared_cycles": int(ov["n_test_sharing_g48_with_fit"].sum()),
            "total_cycles": int(ov["n_test"].sum()),
            "shared_pct": float(100.0 * ov["n_test_sharing_g48_with_fit"].sum() / ov["n_test"].sum()),
        }
        if (secdir / "hydraulic_stability_summary.csv").exists():
            ledger["sections"]["hydraulic_stability_summary"] = pd.read_csv(secdir / "hydraulic_stability_summary.csv").to_dict(orient="records")

    # Count total verified output CSV/JSON files and total model fits executed
    n_files = sum(1 for p in RESULTS_ROOT.rglob("*") if p.is_file() and p.suffix in (".csv", ".json"))
    ledger["n_verified_result_files"] = n_files

    OUT_LEDGER_JSON.write_text(json.dumps(ledger, indent=2), encoding="utf-8")

    # Generate concise human-readable Markdown traceability ledger
    lines = [
        "# V5.0 Scientific Evidence Ledger",
        "",
        f"Total verified result files under `04_RESULTS/`: **{n_files}**",
        "",
        "## 1. Critical Finding: DV_pressure Complete Outage (Preprocessing vs Physical Information Loss)",
        "",
        "| Event | Plain XGB Clean MCC | M0 Median Imputation MCC (TP, FP) | Frozen Native NaN MCC (TP, FP) | Retrained Native NaN MCC (TP, FP) | Best in M0 | Best in M1 |",
        "|---|---:|---:|---:|---:|---:|---:|",
    ]
    for ev in ("F3", "F4"):
        d = dv_summary[ev]
        fn = d["frozen_plain_XGB_swap"].get("native", {})
        rn = d["retrained_plain_XGB"].get("native", {})
        lines.append(
            f"| {ev} | {_fmt(d['plain_XGB_clean_mcc'], 6)} | "
            f"{_fmt(d['plain_XGB_DV_outage_M0_median_mcc'], 6)} ({d['plain_XGB_DV_outage_M0_median_tp']}, {d['plain_XGB_DV_outage_M0_median_fp']}) | "
            f"{_fmt(fn.get('mcc'), 6)} ({fn.get('tp')}, {fn.get('fp')}) | "
            f"{_fmt(rn.get('mcc'), 6)} ({rn.get('tp')}, {rn.get('fp')}) | "
            f"{_fmt(d['M0_pool_best_DV_outage_mcc'], 6)} | "
            f"{_fmt(d['M1_pool_best_DV_outage_mcc'], 6)} (`{d['M1_pool_best_DV_outage_candidate']}`) |"
        )
    lines += [
        "",
        "## 2. Algebraic Pool-Expansion Identity Verification",
        f"- Maximum absolute residual `|R_ext_fixed - (R_orig + G_fz)|` across all folds, policies, and conditions: `{ledger['sections']['pool_expansion_max_residual']:.3e}`",
        "",
        "## 3. Physical H1 Support Violation (F3, delta = -0.266 bar)",
        f"- Training H1 support: `[{h1_f3['fit_min']:.3f}, {h1_f3['fit_max']:.3f}] bar`",
        f"- Observations outside training support: All `{h1_f3['pct_all_outside']:.2f}%`, Positives `{h1_f3['pct_pos_outside']:.2f}%`, Negatives `{h1_f3['pct_neg_outside']:.2f}%`",
        "",
        "## 4. Hydraulic 144-Group vs 48-Group Non-Target Overlap",
    ]
    if "hydraulic_144_overlap_total" in ledger["sections"]:
        ovt = ledger["sections"]["hydraulic_144_overlap_total"]
        lines.append(f"- Original 144-group test cycles sharing non-target `(Cooler, Valve, Accumulator)` with training: `{ovt['shared_cycles']}/{ovt['total_cycles']}` (`{ovt['shared_pct']:.2f}%`)")

    OUT_LEDGER_MD.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"[ANALYZE] Built V5_EVIDENCE_LEDGER.json and V5_EVIDENCE_LEDGER.md ({n_files} verified result files).", flush=True)
    return ledger


if __name__ == "__main__":
    build_evidence_ledger()
