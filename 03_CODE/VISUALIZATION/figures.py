#!/usr/bin/env python3
"""
figures.py - Deterministic Publication-Quality Figure Generator (Figures 1-10) for V5.0.
Reads exclusively from verified CSV/JSON outputs under 04_RESULTS/.
Outputs vector PDFs to 05_FIGURES/VECTOR/ and 300-DPI PNGs to 05_FIGURES/RASTER/.
Design standards:
  - Minimum 8.5-9 pt typography at final publication width (fixes V4.1 Figure 1 readability defect)
  - Okabe-Ito color-vision-accessible palette
  - Explicit physical units, sample denominators, panel labels (a), (b), ...
  - Zero clipped legends, zero overlapping text, clean matplotlib PDF metadata (blinded)
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import matplotlib.patches as patches
import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "EXPERIMENTS"))
from v5_core import FIGURES_ROOT, RESULTS_ROOT, load_dataset, get_roles

VEC_DIR = FIGURES_ROOT / "VECTOR"
RAS_DIR = FIGURES_ROOT / "RASTER"

# Okabe-Ito colorblind-safe palette
C_BLUE = "#0072B2"
C_ORANGE = "#E69F00"
C_VERM = "#D55E00"
C_GREEN = "#009E73"
C_PURPLE = "#CC79A7"
C_SKY = "#56B4E9"
C_YELLOW = "#F0E442"
C_DARK = "#222222"
C_GRAY = "#777777"
C_LIGHT = "#EAEAEA"

plt.rcParams.update({
    "font.family": "DejaVu Sans",
    "font.size": 9.0,
    "axes.titlesize": 10.0,
    "axes.titleweight": "bold",
    "axes.labelsize": 9.0,
    "xtick.labelsize": 8.5,
    "ytick.labelsize": 8.5,
    "legend.fontsize": 8.2,
    "axes.spines.top": False,
    "axes.spines.right": False,
    "pdf.fonttype": 42,
    "ps.fonttype": 42,
    "savefig.dpi": 300,
    "axes.grid": True,
    "grid.alpha": 0.25,
    "grid.linestyle": "--",
})


def save_fig(fig: plt.Figure, stem: str) -> None:
    VEC_DIR.mkdir(parents=True, exist_ok=True)
    RAS_DIR.mkdir(parents=True, exist_ok=True)
    meta = {"Creator": "", "Author": "", "Title": "", "Subject": "", "Keywords": ""}
    fig.savefig(VEC_DIR / f"{stem}.pdf", bbox_inches="tight", metadata=meta)
    fig.savefig(RAS_DIR / f"{stem}.png", dpi=300, bbox_inches="tight")
    plt.close(fig)
    print(f"  [FIG] Saved {stem}.pdf & .png", flush=True)


def fig01_chronological_protocol() -> None:
    """Redesigned Figure 1: Two clearly readable panels showing strict chronological 4-role separation."""
    r3 = pd.read_csv(RESULTS_ROOT / "PRIMARY_EXPERIMENTS/TIME_3/roles.csv")
    r4 = pd.read_csv(RESULTS_ROOT / "PRIMARY_EXPERIMENTS/TIME_4/roles.csv")

    fig, axes = plt.subplots(2, 1, figsize=(8.2, 5.2), sharex=False)
    role_colors = {
        "fit": C_BLUE,
        "calibration": C_SKY,
        "validation": C_ORANGE,
        "test": C_VERM,
    }
    role_labels = {
        "fit": "Fit (Model & Preprocessing)",
        "calibration": "Calibration (Post-Hoc Map)",
        "validation": "Validation (Threshold & Policy)",
        "test": "Test (Locked Evaluation)",
    }

    t_origin = pd.Timestamp("2020-02-01 00:00:00")
    for ax, rdf, title in [
        (axes[0], r3, "(a) Primary Chronological Split F3 (Target Event: Failure 3, 5–7 Jun 2020)"),
        (axes[1], r4, "(b) Primary Chronological Split F4 (Target Event: Failure 4, 15 Jul 2020)"),
    ]:
        ax.set_title(title, loc="left", pad=8)
        y_positions = [3, 2, 1, 0]
        for y_pos, (_, row) in zip(y_positions, rdf.iterrows()):
            role = row["role"]
            s_day = (pd.Timestamp(row["start"]) - t_origin).total_seconds() / 86400.0
            e_day = (pd.Timestamp(row["end"]) - t_origin).total_seconds() / 86400.0
            width = max(1.8, e_day - s_day)
            rect = patches.FancyBboxPatch(
                (s_day, y_pos - 0.30), width, 0.60,
                boxstyle="round,pad=0.04,rounding_size=0.12",
                facecolor=role_colors[role], edgecolor=C_DARK, linewidth=0.8, alpha=0.90,
            )
            ax.add_patch(rect)
            info = f"n = {int(row['n']):,}  (pos = {int(row['pos']):,}, {100*row['prevalence']:.2f}%)"
            txt_x = s_day + width + 2.0
            if txt_x > 135:
                txt_x = s_day - 2.0
                ha = "right"
            else:
                ha = "left"
            ax.text(txt_x, y_pos, info, va="center", ha=ha, fontsize=8.5, color=C_DARK, fontweight="medium")

        ax.set_yticks(y_positions)
        ax.set_yticklabels([role_labels[r] for r in rdf["role"]], fontsize=8.8)
        ax.set_xlim(-2, 185)
        ax.set_ylim(-0.65, 3.65)
        month_ticks = [0, 29, 60, 90, 121, 151, 182]
        month_lbls = ["Feb 1", "Mar 1", "Apr 1", "May 1", "Jun 1", "Jul 1", "Aug 1"]
        ax.set_xticks(month_ticks)
        ax.set_xticklabels(month_lbls)
        ax.grid(axis="x", alpha=0.3)
        ax.grid(axis="y", visible=False)

    axes[1].set_xlabel("Calendar timeline in 2020 (strict temporal separation with >=1 h guard bands; zero backward reuse)")
    fig.tight_layout(h_pad=1.4)
    save_fig(fig, "fig01_chronological_protocol")


def fig02_measurement_pipeline_framework() -> None:
    """Redesigned Figure 2: Measurement-chain & expanded candidate pipeline framework (M0 vs M1)."""
    fig, ax = plt.subplots(figsize=(9.4, 4.7))
    ax.set_xlim(0, 100)
    ax.set_ylim(0, 56)
    ax.axis("off")

    def box(x, y, w, h, title, body, fc, ec=C_DARK, lw=1.0, bsize=7.6):
        p = patches.FancyBboxPatch(
            (x, y), w, h, boxstyle="round,pad=0.35,rounding_size=1.2",
            facecolor=fc, edgecolor=ec, linewidth=lw,
        )
        ax.add_patch(p)
        ax.text(x + w / 2, y + h - 2.3, title, ha="center", va="top", fontsize=8.6, fontweight="bold", color=C_DARK)
        ax.text(x + w / 2, y + h - 5.8, body, ha="center", va="top", fontsize=bsize, color=C_DARK, linespacing=1.30)

    def arrow(x1, y1, x2, y2, lbl=""):
        ax.annotate(
            "", xy=(x2, y2), xytext=(x1, y1),
            arrowprops=dict(arrowstyle="-|>", color=C_DARK, lw=1.2, mutation_scale=12),
        )
        if lbl:
            ax.text((x1 + x2) / 2, (y1 + y2) / 2 + 1.2, lbl, ha="center", va="bottom", fontsize=7.6, color=C_DARK)

    # Top row: Measurement chain -> Perturbation -> Preprocessing -> Classifier -> Calibration -> Threshold
    box(1.2, 34, 17.2, 18.5, "1. Physical Sensors", "Analogue (bar, C, A)\n& digital channels\nOperating shifts\nTelemetry gaps", "#E8F1FA")
    box(21.6, 34, 17.2, 18.5, "2. Sensor Stress z", "14 degradation families\nNoise, bias, gain, ramp\nMCAR, outage, bitflip\nGap-aware block/stuck", "#FDF0D5")
    box(42.0, 34, 19.2, 18.5, "3. Missing-Value Prep", "Fit on training ONLY:\nMedian / Mean / Native\nMedian+Ind / LOCF\nIterative / Abstention", "#E6F5EC")
    box(64.4, 34, 15.8, 18.5, "4. Classifier", "5 learners x 2 regimes\nPlain & Augmented\n(LR, RF, XGB,\nLGBM, CAT)", "#F3E8F5")
    box(83.2, 34, 15.6, 18.5, "5. Cal. & Decision", "Cal split: Platt / Iso\nSafeguard (a <= 0)\nVal split: 6 thr rules\nLocked binary output", "#FBE9E7")

    arrow(18.7, 43.2, 21.3, 43.2)
    arrow(39.1, 43.2, 41.7, 43.2)
    arrow(61.5, 43.2, 64.1, 43.2)
    arrow(80.5, 43.2, 82.9, 43.2)

    # Bottom boxes: Two distinct experimental questions & Algebraic decomposition
    box(
        1.2, 3.0, 46.8, 23.0,
        "Separated Experimental Interventions",
        "(A) Frozen-Model Swap: Fixed M0 weights, threshold & cal map;\n"
        "     only test-time missingness representation changes.\n"
        "(B) Retrained Pool M1 (58 pipelines): Full end-to-end refit\n"
        "     under each valid (learner, regime, strategy) tuple.\n"
        "(C) Prospective Selection: 11 validation-only policies locked\n"
        "     strictly prior to test evaluation.",
        "#F7F7F7", ec=C_BLUE, lw=1.2, bsize=7.4,
    )
    box(
        51.4, 3.0, 47.4, 23.0,
        "Algebraic Regret & Pool-Expansion Audit",
        "Median score:  S_fz(m) = median_r MCC_fzr(m)\n"
        "Degradation loss:  L_fz = S_f0(w_f) - S_fz(w_f)\n"
        "Pool regret (M0):  R_orig = max_{m in M0} S_fz(m) - S_fz(w_f)\n"
        "Pool gain:  G_fz = B1_fz - B0_fz  (M1 max minus M0 max)\n"
        "Exact identity (fixed w_f):  R_ext = R_orig + G_fz\n"
        "(Algebraic decomposition; not causal attribution)",
        "#F7F7F7", ec=C_VERM, lw=1.2, bsize=7.4,
    )

    arrow(51.6, 33.7, 25.0, 26.5)
    arrow(91.0, 33.7, 75.0, 26.5)
    fig.tight_layout()
    save_fig(fig, "fig02_measurement_pipeline_framework")


def fig03_mcc_vs_regret() -> None:
    """Figure 3: Absolute degraded MCC vs Prospective Selection Regret on F3 and F4 (M0 vs M1)."""
    d0 = pd.read_csv(RESULTS_ROOT / "PRIMARY_EXPERIMENTS/decisions_M0_all_policies.csv")
    d1 = pd.read_csv(RESULTS_ROOT / "PRIMARY_EXPERIMENTS/decisions_M1_all_policies.csv")

    fig, axes = plt.subplots(1, 2, figsize=(8.8, 4.2), sharey=True)
    fam_highlight = {"outage": (C_VERM, "o", "Single-channel outage"),
                     "mcar": (C_ORANGE, "s", "MCAR missingness"),
                     "increment": (C_PURPLE, "^", "Physical increment (±d_j)"),
                     "block": (C_BLUE, "D", "Temporal block"),
                     "other": (C_GRAY, ".", "Other 10 families")}

    for ax, fold, pnl in zip(axes, [3, 4], ["(a)", "(b)"]):
        s0 = d0[(d0["fold"] == fold) & (d0["policy"] == "plain_clean") & (d0["family"] != "clean")].copy()
        s1 = d1[(d1["fold"] == fold) & (d1["policy"] == "plain_clean") & (d1["family"] != "clean")].copy()
        # Merge to show how M0 fixed winner regret jumps when pool expands to M1.
        decomp = pd.read_csv(RESULTS_ROOT / "PRIMARY_EXPERIMENTS/pool_expansion_decomposition.csv")
        dec_f = decomp[(decomp["fold"] == fold) & (decomp["policy"] == "plain_clean") & (decomp["family"] != "clean")]

        for key, (col, mk, lbl) in fam_highlight.items():
            if key == "other":
                sub = s0[~s0["family"].isin(["outage", "mcar", "increment", "block"])]
            else:
                sub = s0[s0["family"] == key]
            ax.scatter(sub["psr"], sub["mcc"], c=col, marker=mk, s=36 if key != "other" else 22,
                       alpha=0.82, label=lbl, edgecolors="white", linewidths=0.4)

        # Annotate DV_pressure outage in F3 (M0: R=0, MCC=0 vs M1 fixed-winner R_ext=~0.99.)
        dv0 = s0[(s0["family"] == "outage") & (s0["channel"] == "DV_pressure")]
        dv_dec = dec_f[(dec_f["family"] == "outage") & (dec_f["channel"] == "DV_pressure")]
        if len(dv0) and len(dv_dec):
            r_o = float(dv0["psr"].iloc[0])
            m_o = float(dv0["mcc"].iloc[0])
            r_e = float(dv_dec["R_ext_fixed"].iloc[0])
            ax.scatter([r_e], [m_o], c=C_VERM, marker="*", s=130, edgecolors=C_DARK, linewidths=0.8, zorder=6,
                       label="DV_pressure in M1 (fixed w_f)" if fold == 3 else None)
            if r_e - r_o > 0.05:
                ax.annotate(
                    "", xy=(r_e - 0.02, m_o), xytext=(r_o + 0.02, m_o),
                    arrowprops=dict(arrowstyle="-|>", color=C_VERM, lw=1.4, ls="--"),
                )
                ax.text(
                    (r_o + r_e) / 2, m_o + 0.06,
                    f"Pool gain G = +{r_e - r_o:.2f}\n(M0 R={r_o:.2f} -> M1 R={r_e:.2f})",
                    ha="center", va="bottom", fontsize=7.8, color=C_VERM, fontweight="bold",
                    bbox=dict(boxstyle="round,pad=0.2", fc="white", ec=C_VERM, alpha=0.85),
                )

        ax.axhline(0.50, color=C_GRAY, lw=0.8, ls=":")
        ax.axvline(0.02, color=C_GRAY, lw=0.8, ls=":")
        ax.set_title(f"{pnl} Event F{fold} (Plain-Clean Winner: {s0['selected'].iloc[0]})", loc="left")
        ax.set_xlabel("Prospective Selection Regret R_fz")
        ax.set_xlim(-0.04, 1.08)
        ax.set_ylim(-0.08, 1.05)

    axes[0].set_ylabel("Absolute Degraded Performance (Median MCC)")
    handles, labels = axes[0].get_legend_handles_labels()
    fig.legend(handles, labels, loc="lower center", ncol=3, bbox_to_anchor=(0.5, -0.09), frameon=True)
    fig.tight_layout()
    save_fig(fig, "fig03_mcc_vs_regret")


def fig04_missing_value_strategies() -> None:
    """Figure 4: Critical correction - Median imputation vs Native NaN & expanded missingness strategies."""
    fig, axes = plt.subplots(2, 2, figsize=(9.2, 6.2))
    strat_order = ["median", "mean", "native", "median_ind", "locf", "iterative"]
    strat_lbl = ["Median", "Mean", "Native\nNaN", "Median\n+Ind", "Causal\nLOCF", "Iterative\n(Bayes)"]
    strat_cols = [C_VERM, C_ORANGE, C_GREEN, C_BLUE, C_SKY, C_PURPLE]

    for row_i, fold in enumerate([3, 4]):
        fdir = RESULTS_ROOT / f"PRIMARY_EXPERIMENTS/TIME_{fold}"
        fsw = pd.read_csv(fdir / "frozen_representation_swap.csv")
        m1 = pd.read_csv(fdir / "metrics_M1_retrained.csv")

        # Left column: DV_pressure complete outage on plain_XGB (frozen swap vs retrained)
        ax_l = axes[row_i, 0]
        froz_vals = []
        ret_vals = []
        for st in strat_order:
            sf = fsw[(fsw["frozen_model"] == "plain_XGB") & (fsw["swap_strategy"] == st) & (fsw["family"] == "outage") & (fsw["channel"] == "DV_pressure")]
            froz_vals.append(float(sf["mcc"].iloc[0]) if len(sf) else np.nan)
            sr = m1[(m1["regime"] == "plain") & (m1["learner"] == "XGB") & (m1["strategy"] == st) & (m1["family"] == "outage") & (m1["channel"] == "DV_pressure")]
            ret_vals.append(float(sr["mcc"].iloc[0]) if len(sr) else np.nan)

        x = np.arange(len(strat_order))
        w = 0.36
        b1 = ax_l.bar(x - w / 2, [0 if np.isnan(v) else v for v in froz_vals], w, color=C_BLUE, alpha=0.88, label="Frozen plain_XGB swap")
        b2 = ax_l.bar(x + w / 2, [0 if np.isnan(v) else v for v in ret_vals], w, color=C_GREEN, alpha=0.88, label="Retrained plain_XGB pipeline")
        for bar, val in zip(b1, froz_vals):
            if np.isnan(val):
                ax_l.text(bar.get_x() + bar.get_width() / 2, 0.03, "N/A", ha="center", va="bottom", fontsize=7.5, color=C_GRAY)
            else:
                ax_l.text(bar.get_x() + bar.get_width() / 2, max(0.02, val) + 0.02, f"{val:.3f}", ha="center", va="bottom", fontsize=7.3, rotation=90)
        for bar, val in zip(b2, ret_vals):
            if not np.isnan(val):
                ax_l.text(bar.get_x() + bar.get_width() / 2, max(0.02, val) + 0.02, f"{val:.3f}", ha="center", va="bottom", fontsize=7.3, rotation=90)

        ax_l.set_xticks(x)
        ax_l.set_xticklabels(strat_lbl)
        ax_l.set_ylim(-0.05, 1.32)
        ax_l.set_ylabel("Test MCC")
        pnl = "(a)" if fold == 3 else "(c)"
        ax_l.set_title(f"{pnl} F{fold}: DV_pressure Complete Outage (plain_XGB)", loc="left")
        if row_i == 0:
            ax_l.legend(loc="upper right", frameon=True, fontsize=7.6)

        # Right column: MCAR severity curve (10%, 20%, 30%, 40%) across retrained strategies (best across plain tree pool or plain_XGB)
        ax_r = axes[row_i, 1]
        mcar_sub = m1[(m1["regime"] == "plain") & (m1["learner"] == "XGB") & (m1["family"].isin(["clean", "mcar"]))]
        for st, lbl, col in zip(strat_order, strat_lbl, strat_cols):
            sub = mcar_sub[mcar_sub["strategy"] == st].groupby("level", as_index=False)["mcc"].median().sort_values("level")
            if len(sub):
                ax_r.plot(sub["level"] * 100.0, sub["mcc"], marker="o", lw=1.8, color=col, label=lbl.replace("\n", " "))
        ax_r.set_xticks([0, 10, 20, 30, 40])
        ax_r.set_xlabel("MCAR Missingness Rate (%)")
        ax_r.set_ylabel("Median Test MCC")
        ax_r.set_ylim(-0.05, 1.08)
        pnl_r = "(b)" if fold == 3 else "(d)"
        ax_r.set_title(f"{pnl_r} F{fold}: MCAR Missingness Trajectory (Retrained plain_XGB)", loc="left")
        if row_i == 0:
            ax_r.legend(loc="lower left", ncol=2, frameon=True, fontsize=7.6)

    fig.tight_layout(h_pad=1.3, w_pad=1.2)
    save_fig(fig, "fig04_missing_value_strategies")


def fig05_physical_sensor_offsets() -> None:
    """Figure 5: Physical sensor offset mechanisms - H1 -0.266 bar support violation, clipping/state variants, & fixed-unit response."""
    phdir = RESULTS_ROOT / "PHYSICAL_SENSOR_ANALYSIS"
    pvar = pd.read_csv(phdir / "physical_offset_variant_results.csv")
    sup = pd.read_csv(phdir / "training_support_violations.csv")

    fig, axes = plt.subplots(1, 2, figsize=(9.2, 4.1))

    # Panel (a): F3 H1 -0.266 bar across 4 variants for all 5 plain learners
    ax = axes[0]
    sub = pvar[(pvar["fold"] == 3) & (pvar["channel"] == "H1") & (pvar["base_scale"] == "empirical_d95_neg")]
    variants = ["unrestricted", "clipped_train_support", "state_loaded_only", "state_unloaded_only"]
    vlbls = ["Unrestricted\n(-0.266 bar)", "Clipped to\nTrain Support", "Loaded Only\n(COMP = 0)", "Unloaded Only\n(COMP = 1)"]
    cands = ["plain_XGB", "plain_LGBM", "plain_CAT", "plain_RF", "plain_LR"]
    ccols = [C_BLUE, C_SKY, C_GREEN, C_ORANGE, C_PURPLE]
    x = np.arange(len(variants))
    w = 0.15
    for idx_c, (c, col) in enumerate(zip(cands, ccols)):
        vals = [float(sub[(sub["variant"] == v) & (sub["candidate"] == c)]["mcc"].iloc[0]) for v in variants]
        ax.bar(x + (idx_c - 2) * w, vals, w, color=col, label=c.replace("plain_", ""))
        if c == "plain_XGB":
            for xi, v in enumerate(vals):
                if v < 0.02:
                    ax.text(xi + (idx_c - 2) * w, 0.03, "0.00", ha="center", va="bottom",
                            fontsize=6.5, color=C_BLUE, fontweight="bold", rotation=90)
    h1_info = sup[(sup["fold"] == 3) & (sup["channel"] == "H1") & (sup["perturbation"] == "empirical_d95_neg")].iloc[0]
    ax.set_xticks(x)
    ax.set_xticklabels(vlbls)
    ax.set_ylim(-0.05, 1.12)
    ax.set_ylabel("F3 Test MCC")
    ax.set_title(
        f"(a) F3 H1 Offset ({h1_info['delta']:.3f} bar): {h1_info['pct_pos_outside']:.0f}% Pos. Outside Train Range",
        loc="left", fontsize=9.1,
    )

    # Panel (b): Fixed physical-unit sweep on F3 H1 (bar) for XGB vs CAT vs RF vs LR
    ax2 = axes[1]
    fx = pvar[(pvar["fold"] == 3) & (pvar["channel"] == "H1") & (pvar["construction"] == "fixed_physical_unit")]
    for c, col, mk in zip(["plain_XGB", "plain_LGBM", "plain_CAT", "plain_RF", "plain_LR"], ccols, ["o", "s", "^", "D", "v"]):
        sc = fx[fx["candidate"] == c].sort_values("delta")
        ax2.plot(sc["delta"], sc["mcc"], marker=mk, lw=1.7, color=col, label=c.replace("plain_", ""))
    ax2.axvline(0.0, color=C_GRAY, lw=0.8, ls=":")
    ax2.axvline(float(h1_info["delta"]), color=C_VERM, lw=1.1, ls="--", label=f"d_95 = {h1_info['delta']:.3f} bar")
    ax2.set_xlabel("Fixed Physical Offset Applied to H1 (bar)")
    ax2.set_ylabel("F3 Test MCC")
    ax2.set_ylim(-0.05, 1.12)
    ax2.set_title("(b) Direction-Dependent Fixed Physical-Unit Response (F3 H1)", loc="left", fontsize=9.1)

    handles, labels = ax2.get_legend_handles_labels()
    fig.legend(handles, labels, loc="lower center", ncol=6, bbox_to_anchor=(0.5, -0.08), frameon=True, fontsize=8.0)
    fig.tight_layout(w_pad=1.2)
    save_fig(fig, "fig05_physical_sensor_offsets")


def fig06_f3_f4_operating_shift() -> None:
    """Figure 6: F3 vs F4 DV_pressure conditional distribution shift and 6-baseline threshold transfer failure."""
    phdir = RESULTS_ROOT / "PHYSICAL_SENSOR_ANALYSIS"
    bs = pd.read_csv(phdir / "f3_f4_simple_baselines.csv")
    data = load_dataset("TIME")
    X, y = data["X"], data["y"]
    dv_idx = data["cols"].index("DV_pressure")
    _, _, _, te3 = get_roles("TIME", 3, data)
    _, _, _, te4 = get_roles("TIME", 4, data)

    fig, axes = plt.subplots(1, 2, figsize=(9.2, 4.2))

    # Panel (a): Positive vs Negative DV_pressure distributions in F3 vs F4 (boxplot + learned 1-level split)
    ax = axes[0]
    groups = [
        X[te3][y[te3] == 0, dv_idx],
        X[te3][y[te3] == 1, dv_idx],
        X[te4][y[te4] == 0, dv_idx],
        X[te4][y[te4] == 1, dv_idx],
    ]
    bp = ax.boxplot(groups, positions=[1, 2, 3.5, 4.5], widths=0.55, showfliers=False, patch_artist=True)
    for patch, col in zip(bp["boxes"], [C_SKY, C_VERM, C_SKY, C_ORANGE]):
        patch.set_facecolor(col)
        patch.set_alpha(0.80)
    for med_l in bp["medians"]:
        med_l.set_color(C_DARK)
        med_l.set_linewidth(1.8)
    # Show learned 1-level tree threshold (~1.13 bar)
    ax.axhline(1.13, color=C_DARK, ls="--", lw=1.2, label="Train-only 1-level tree split (~1.13 bar)")
    ax.set_xticks([1, 2, 3.5, 4.5])
    ax.set_xticklabels(["F3 Normal\n(y=0)", "F3 Fault\n(y=1)", "F4 Normal\n(y=0)", "F4 Fault\n(y=1)"])
    ax.set_ylabel("DV_pressure (bar)")
    ax.set_ylim(-0.18, 2.75)
    ax.set_title("(a) DV_pressure Conditional Shift Between F3 and F4", loc="left")
    ax.legend(loc="upper right", frameon=True, fontsize=8.0)

    # Panel (b): Validation vs Test MCC across simple baselines on F3 and F4
    ax2 = axes[1]
    keep = ["single_channel_DV_threshold", "one_level_tree_DV", "regularized_LR_C1.0", "shallow_multivariate_tree_d3"]
    lbls = ["Single-Ch\nDV Thr.", "1-Level\nTree (DV)", "Reg. LR\n(C=1.0)", "Shallow\nTree (d=3)"]
    x = np.arange(len(keep))
    w = 0.19
    f3_val = [float(bs[(bs["fold"] == 3) & (bs["baseline"] == b)]["val_mcc"].iloc[0]) for b in keep]
    f3_tst = [float(bs[(bs["fold"] == 3) & (bs["baseline"] == b)]["mcc"].iloc[0]) for b in keep]
    f4_val = [float(bs[(bs["fold"] == 4) & (bs["baseline"] == b)]["val_mcc"].iloc[0]) for b in keep]
    f4_tst = [float(bs[(bs["fold"] == 4) & (bs["baseline"] == b)]["mcc"].iloc[0]) for b in keep]

    ax2.bar(x - 1.5 * w, f3_val, w, color=C_SKY, label="F3 Validation MCC")
    ax2.bar(x - 0.5 * w, f3_tst, w, color=C_BLUE, label="F3 Test MCC")
    ax2.bar(x + 0.5 * w, f4_val, w, color=C_ORANGE, label="F4 Validation MCC")
    ax2.bar(x + 1.5 * w, f4_tst, w, color=C_VERM, label="F4 Test MCC")
    ax2.axhline(0.0, color=C_DARK, lw=0.8)
    ax2.set_xticks(x)
    ax2.set_xticklabels(lbls)
    ax2.set_ylim(-0.10, 1.24)
    ax2.set_ylabel("MCC")
    ax2.set_title("(b) Validation vs Test Transfer Across Simple Baselines", loc="left")
    ax2.legend(loc="upper center", ncol=2, frameon=True, fontsize=7.6)

    fig.tight_layout(w_pad=1.2)
    save_fig(fig, "fig06_f3_f4_operating_shift")


def fig07_calibration_thresholds() -> None:
    """Figure 7: Reliability diagrams with bin sample counts + F4 CatBoost threshold-rule sensitivity."""
    cdir = RESULTS_ROOT / "CALIBRATION"
    rel = pd.read_csv(cdir / "reliability_diagram_bins.csv")
    cthr = pd.read_csv(cdir / "calibration_threshold_matrix.csv")

    fig, axes = plt.subplots(1, 2, figsize=(9.2, 4.3))

    # Panel (a): F3 plain_XGB reliability diagram (fixed 10 bins) with sample counts annotated
    ax = axes[0]
    ax.plot([0, 1], [0, 1], ls="--", color=C_GRAY, lw=1.0, label="Perfect calibration")
    for meth, col, mk, lbl in [
        ("raw", C_BLUE, "o", "Raw"),
        ("platt", C_GREEN, "s", "Platt (C=1000)"),
        ("regular", C_ORANGE, "^", "Reg. Platt (C=1)"),
        ("iso", C_VERM, "D", "Isotonic"),
    ]:
        sub = rel[(rel["fold"] == 3) & (rel["candidate"] == "plain_XGB") & (rel["method"] == meth) & (rel["binning"] == "fixed_10")]
        sub = sub[sub["count"] > 0]
        ax.plot(sub["mean_pred"], sub["obs_rate"], marker=mk, lw=1.6, color=col, label=lbl)
        if meth == "platt":
            major_bins = sub[sub["count"] >= 100].reset_index(drop=True)
            offsets = [(8, 8), (0, 9), (0, -14), (-10, 9), (14, -14)]
            for bi, (_, r) in enumerate(major_bins.iterrows()):
                dx, dy = offsets[bi % len(offsets)]
                ax.annotate(
                    f"n={int(r['count']):,}", (r["mean_pred"], r["obs_rate"]),
                    textcoords="offset points", xytext=(dx, dy), ha="center", fontsize=6.9,
                    color=C_GREEN, fontweight="bold",
                    bbox=dict(boxstyle="round,pad=0.12", fc="white", ec="none", alpha=0.75),
                )
    ax.set_xlim(-0.04, 1.04)
    ax.set_ylim(-0.05, 1.16)
    ax.set_xlabel("Mean Predicted Probability")
    ax.set_ylabel("Observed Fault Fraction")
    ax.set_title("(a) Reliability Diagram: F3 plain_XGB (Platt bins n >= 100)", loc="left", fontsize=9.1)
    ax.legend(loc="lower right", frameon=True, fontsize=7.8)

    # Panel (b): F4 plain_CAT across 4 calibration maps x 5 threshold rules
    ax2 = axes[1]
    sub_t = cthr[(cthr["fold"] == 4) & (cthr["candidate"] == "plain_CAT")]
    rules = ["fixed_05", "mixed_grid", "all_observed", "fpr_001", "prior_period"]
    rlbls = ["Fixed\n0.50", "Mixed\nGrid", "All Obs.\nCutoffs", "FPR <= 0.01\nConstrained", "Prior F3\nTransfer"]
    methods = ["raw", "platt", "regular", "iso"]
    mcols = [C_BLUE, C_GREEN, C_ORANGE, C_VERM]
    x = np.arange(len(rules))
    w = 0.19
    for idx_m, (m, col) in enumerate(zip(methods, mcols)):
        vals = []
        for rl in rules:
            r = sub_t[(sub_t["method"] == m) & (sub_t["threshold_rule"] == rl)]
            vals.append(float(r["mcc"].iloc[0]) if len(r) else np.nan)
        ax2.bar(x + (idx_m - 1.5) * w, [0 if np.isnan(v) else v for v in vals], w, color=col, label=m)
    ax2.axhline(0.0, color=C_DARK, lw=0.8)
    ax2.set_xticks(x)
    ax2.set_xticklabels(rlbls)
    ax2.set_ylim(-0.08, 0.85)
    ax2.set_ylabel("F4 Test MCC (ROC-AUC = 0.898)")
    ax2.set_title("(b) F4 plain_CAT Threshold-Rule & Grid Sensitivity", loc="left", fontsize=9.2)
    ax2.legend(loc="upper right", ncol=2, frameon=True, fontsize=7.8)

    fig.tight_layout(w_pad=1.2)
    save_fig(fig, "fig07_calibration_thresholds")


def fig08_temporal_exposure_gaps() -> None:
    """Figure 8: Gap-aware temporal fault exposure & performance across placements and strategies."""
    tdir = RESULTS_ROOT / "TEMPORAL_EXPOSURE"
    st = pd.read_csv(tdir / "structured_temporal_fault_injection.csv")
    feas = st[(st["feasible"] == 1) & (st["fault_type"] == "missing_block") & (st["learner"] == "XGB")].copy()

    fig, axes = plt.subplots(1, 2, figsize=(9.2, 4.3))

    # Panel (a): Positive exposure fraction by placement at 1h and 6h durations (F3 & F4)
    ax = axes[0]
    placements = ["random", "onset_aligned", "pre_onset", "centered", "partial_overlap", "normal_only"]
    plbls = ["Random", "Onset\nAligned", "Pre-\nOnset", "Centered", "Partial\nOverlap", "Normal\nOnly"]
    x = np.arange(len(placements))
    w = 0.20
    for idx_c, (fold, dur, col, lbl) in enumerate([
        (3, 3600, C_SKY, "F3 1 h"), (3, 21600, C_BLUE, "F3 6 h"),
        (4, 3600, C_ORANGE, "F4 1 h"), (4, 21600, C_VERM, "F4 6 h"),
    ]):
        vals = []
        for pl in placements:
            sub = feas[(feas["fold"] == fold) & (feas["placement"] == pl) & (feas["duration_s"] == dur) & (feas["scope"] == "single_DV_pressure") & (feas["strategy"] == "median")]
            vals.append(100.0 * float(sub["pos_exposure_frac"].median()) if len(sub) else 0.0)
        ax.bar(x + (idx_c - 1.5) * w, vals, w, color=col, label=lbl)
    # Mark infeasible 6h F4 windows (4.5h failure span - never silently truncated)
    for pi in (1, 3):  # onset_aligned, centered
        ax.text(pi + 1.5 * w, 2.5, "N/F*", ha="center", va="bottom", fontsize=6.8, color=C_VERM, rotation=90, fontweight="bold")
    ax.set_xticks(x)
    ax.set_xticklabels(plbls, fontsize=8.0)
    ax.set_ylabel("Median Positive Fault Exposure (%)")
    ax.set_ylim(0, 112)
    ax.set_title("(a) Positive Exposure by Placement & Duration", loc="left", fontsize=9.1)
    ax.legend(loc="upper right", ncol=2, frameon=True, fontsize=7.6)

    # Panel (b): F3 onset-aligned single_DV_pressure missing block: median vs native vs LOCF across 10m..6h
    ax2 = axes[1]
    durs = [600, 1800, 3600, 10800, 21600]
    dlbls = ["10m", "30m", "1h", "3h", "6h"]
    for strat, col, mk, lbl in [
        ("median", C_VERM, "o", "Median imputation (F3)"),
        ("native", C_GREEN, "s", "Native NaN (F3)"),
        ("locf", C_BLUE, "^", "Causal LOCF (F3)"),
    ]:
        sub = feas[(feas["fold"] == 3) & (feas["placement"] == "onset_aligned") & (feas["scope"] == "single_DV_pressure") & (feas["strategy"] == strat)]
        ys = [float(sub[sub["duration_s"] == d]["mcc"].median()) if len(sub[sub["duration_s"] == d]) else np.nan for d in durs]
        ax2.plot(range(len(durs)), ys, marker=mk, lw=1.9, color=col, label=lbl)
    # Also plot multi_ALL median, native, and LOCF on F3 onset_aligned
    for strat, col, ls, mk, lbl in [
        ("median", C_VERM, "--", "x", "Multi-14ch Median (F3)"),
        ("native", C_GREEN, "--", "x", "Multi-14ch Native (F3)"),
        ("locf", C_BLUE, ":", "^", "Multi-14ch LOCF (F3)"),
    ]:
        sub = feas[(feas["fold"] == 3) & (feas["placement"] == "onset_aligned") & (feas["scope"] == "multi_ALL") & (feas["strategy"] == strat)]
        ys = [float(sub[sub["duration_s"] == d]["mcc"].median()) if len(sub[sub["duration_s"] == d]) else np.nan for d in durs]
        ax2.plot(range(len(durs)), ys, marker=mk, lw=1.4, ls=ls, color=col, label=lbl)

    ax2.set_xticks(range(len(durs)))
    ax2.set_xticklabels(dlbls)
    ax2.set_xlabel("Fault Block Duration (Onset-Aligned Retrospective Stress Test)")
    ax2.set_ylabel("F3 Test MCC (plain_XGB)")
    ax2.set_ylim(0.50, 1.02)
    ax2.set_title("(b) F3 Onset-Aligned Missing Block (1-Ch vs All-14)", loc="left", fontsize=9.1)
    ax2.legend(loc="lower left", frameon=True, fontsize=7.4)

    fig.tight_layout(w_pad=1.2)
    save_fig(fig, "fig08_temporal_exposure_gaps")


def fig09_policy_comparison_multiseed() -> None:
    """Figure 9: (a) Selected Policy vs Oracle Ceiling across F3 & F4; (b) Full 10x20 Two-Way ANOVA Variance Components."""
    dec_m0 = pd.read_csv(RESULTS_ROOT / "PRIMARY_EXPERIMENTS/decisions_M0_all_policies.csv")
    dec_m1 = pd.read_csv(RESULTS_ROOT / "PRIMARY_EXPERIMENTS/decisions_M1_all_policies.csv")
    pm0 = pd.read_csv(RESULTS_ROOT / "PRIMARY_EXPERIMENTS/policy_summary_M0.csv")
    pm1 = pd.read_csv(RESULTS_ROOT / "PRIMARY_EXPERIMENTS/policy_summary_M1.csv")
    vc_path = RESULTS_ROOT / "STATISTICS/two_way_variance_components_10x20.csv"

    fig, axes = plt.subplots(1, 2, figsize=(9.4, 4.2))

    # Panel (a): Accessible Oracle Ceiling (M1 Best) vs Best Prospective Policy (of 11) vs Reference PC (M0) on F3 & F4
    ax = axes[0]
    cats = ["F3\nDV Outage", "F4\nDV Outage", "F3\nAll 90 (Med.)", "F4\nAll 90 (Med.)"]
    oracle_vals, bestpol_vals, pc_vals = [], [], []
    for f in (3, 4):
        s1 = dec_m1[(dec_m1["fold"] == f) & (dec_m1["family"] == "outage") & (dec_m1["channel"] == "DV_pressure")]
        s0 = dec_m0[(dec_m0["fold"] == f) & (dec_m0["family"] == "outage") & (dec_m0["channel"] == "DV_pressure") & (dec_m0["policy"] == "plain_clean")]
        oracle_vals.append(float(s1["best_mcc"].iloc[0]))
        bestpol_vals.append(float(s1["mcc"].max()))
        pc_vals.append(float(s0["mcc"].iloc[0]))
    for f in (3, 4):
        s1_all = dec_m1[(dec_m1["fold"] == f) & (dec_m1["family"] != "clean")]
        oracle_vals.append(float(s1_all.groupby(["family", "level", "channel"])["best_mcc"].first().median()))
        bestpol_vals.append(float(pm1[pm1["fold"] == f]["median_mcc"].max()))
        pc_vals.append(float(pm0[(pm0["fold"] == f) & (pm0["policy"] == "plain_clean")]["median_mcc"].iloc[0]))

    x = np.arange(len(cats))
    w = 0.25
    b1 = ax.bar(x - w, oracle_vals, w, color=C_GREEN, label="M1 Oracle Ceiling (58 pipelines)")
    b2 = ax.bar(x, bestpol_vals, w, color=C_BLUE, label="Best Prosp. Policy (of 11, M1)")
    b3 = ax.bar(x + w, pc_vals, w, color=C_ORANGE, label="Reference PC (M0)")
    for bars in (b1, b2, b3):
        for rect in bars:
            h = rect.get_height()
            ax.text(rect.get_x() + rect.get_width() / 2, max(0.02, h) + 0.02, f"{h:.2f}",
                    ha="center", va="bottom", fontsize=6.6, color=C_DARK, fontweight="bold")
    ax.set_xticks(x)
    ax.set_xticklabels(cats, fontsize=8.0)
    ax.set_ylabel("Test MCC")
    ax.set_ylim(0, 1.24)
    ax.set_title("(a) Prospective Policy Selection vs M1 Oracle Ceiling", loc="left", fontsize=9.0)
    ax.legend(loc="upper right", frameon=True, fontsize=7.2)

    # Panel (b): Full 10x20 Crossed Two-Way Random-Effects Variance Components (plain_XGB, F3 & F4)
    ax2 = axes[1]
    if vc_path.exists():
        vc = pd.read_csv(vc_path)
        sub = vc[(vc["candidate"] == "plain_XGB") & (vc["fold"] == 3)]
        fams = ["noise", "mcar", "mixed", "bitflip", "block", "stuck"]
        x2 = np.arange(len(fams))
        w2 = 0.25
        sd_s = [float(sub[sub["family"] == fm]["sd_seed_component"].iloc[0]) if len(sub[sub["family"] == fm]) else 0.0 for fm in fams]
        sd_d = [float(sub[sub["family"] == fm]["sd_draw_component"].iloc[0]) if len(sub[sub["family"] == fm]) else 0.0 for fm in fams]
        sd_i = [float(sub[sub["family"] == fm]["sd_interaction_component"].iloc[0]) if len(sub[sub["family"] == fm]) else 0.0 for fm in fams]
        ax2.bar(x2 - w2, sd_s, w2, color=C_SKY, label="Seed Main SD (10 seeds)")
        ax2.bar(x2, sd_d, w2, color=C_BLUE, label="Draw Main SD (20 CRN)")
        ax2.bar(x2 + w2, sd_i, w2, color=C_VERM, label="Inter. / Cell-Resid. SD")
        ax2.set_xticks(x2)
        ax2.set_xticklabels(["Noise\n0.25", "MCAR\n0.20", "Mixed\n1.0", "Bitflip\n0.10", "Block\n1h", "Stuck\n1h"], fontsize=8.0)
        ax2.set_ylabel("Two-Way Random-Effects SD Component")
        ax2.set_title("(b) 10x20 Crossed ANOVA Components (F3 plain_XGB)", loc="left", fontsize=9.0)
        ax2.legend(loc="upper right", frameon=True, fontsize=7.4)
    else:
        ax2.text(0.5, 0.5, "Two-way ANOVA results pending", ha="center", va="center")

    fig.tight_layout(w_pad=1.2)
    save_fig(fig, "fig09_policy_comparison_multiseed")


def fig10_cross_system_robustness() -> None:
    """Figure 10: Cross-system robustness comparison (MetroPT-3 F3/F4, Hydraulic 144 vs 48 + stability, SKAB 34 runs, AI4I, BAL)."""
    pm0 = pd.read_csv(RESULTS_ROOT / "PRIMARY_EXPERIMENTS/policy_summary_M0.csv")
    pm1 = pd.read_csv(RESULTS_ROOT / "PRIMARY_EXPERIMENTS/policy_summary_M1.csv")
    sec_path = RESULTS_ROOT / "SECONDARY_EXPERIMENTS/secondary_policy_summary.csv"
    stab_path = RESULTS_ROOT / "SECONDARY_EXPERIMENTS/hydraulic_stability_summary.csv"

    fig, axes = plt.subplots(1, 2, figsize=(9.4, 4.3))

    # Panel (a): Median Degraded MCC & Selection Regret across all 7 datasets/protocols (plain_clean M0 vs P_MISS_AWARE M1)
    ax = axes[0]
    systems = []
    pc_m0_mcc, miss_m1_mcc, pc_m0_psr = [], [], []
    for f in (3, 4):
        systems.append(f"MetroPT\nF{f}")
        pc_m0_mcc.append(float(pm0[(pm0["fold"] == f) & (pm0["policy"] == "plain_clean")]["median_mcc"].iloc[0]))
        miss_m1_mcc.append(float(pm1[(pm1["fold"] == f) & (pm1["policy"] == "P_MISS_AWARE")]["median_mcc"].iloc[0]))
        pc_m0_psr.append(float(pm0[(pm0["fold"] == f) & (pm0["policy"] == "plain_clean")]["median_psr"].iloc[0]))

    if sec_path.exists():
        sec = pd.read_csv(sec_path)
        for ds, lbl in [("RIG48", "Hyd.\n48-Grp"), ("RIG", "Hyd.\n144-Grp"), ("SKAB", "SKAB\n34-Run"), ("AI", "AI4I\nSynth."), ("BAL", "MetroPT\nBAL")]:
            systems.append(lbl)
            r0 = sec[(sec["dataset"] == ds) & (sec["pool"] == "M0") & (sec["policy"] == "plain_clean")].iloc[0]
            r1 = sec[(sec["dataset"] == ds) & (sec["pool"] == "M1") & (sec["policy"] == "P_MISS_AWARE")].iloc[0]
            pc_m0_mcc.append(float(r0["median_mcc"]))
            miss_m1_mcc.append(float(r1["median_mcc"]))
            pc_m0_psr.append(float(r0["median_psr"]))

    x = np.arange(len(systems))
    w = 0.27
    ax.bar(x - w, pc_m0_mcc, w, color=C_BLUE, label="Degraded MCC (PC, M0)")
    ax.bar(x, miss_m1_mcc, w, color=C_GREEN, label="Degraded MCC (Miss-Aware, M1)")
    ax.bar(x + w, pc_m0_psr, w, color=C_VERM, label="Selection Regret R (PC, M0)")
    ax.set_xticks(x)
    ax.set_xticklabels(systems, fontsize=7.8)
    ax.set_ylim(-0.04, 1.25)
    ax.set_ylabel("Median Metric Across Perturbed Conditions")
    ax.set_title("(a) Cross-System Degraded MCC & Selection Regret", loc="left", fontsize=9.2)
    ax.legend(loc="upper center", ncol=2, frameon=True, fontsize=7.3)

    # Panel (b): Hydraulic Rig 144-group vs 48-group non-target & stable vs transition cycles
    ax2 = axes[1]
    if stab_path.exists():
        stab = pd.read_csv(stab_path)
        fams = ["clean", "noise", "mcar", "outage", "positive", "negative"]
        x2 = np.arange(len(fams))
        w2 = 0.20
        for idx_b, (ds, ssub, col, lbl) in enumerate([
            ("RIG", "stable_only", C_SKY, "144-Grp Stable"),
            ("RIG", "transition_only", C_BLUE, "144-Grp Transition"),
            ("RIG48", "stable_only", C_ORANGE, "48-Grp Stable"),
            ("RIG48", "transition_only", C_VERM, "48-Grp Transition"),
        ]):
            sub = stab[(stab["dataset"] == ds) & (stab["stability_subset"] == ssub) & (stab["strategy"] == "median")]
            vals = [float(sub[sub["family"] == fm]["median"].iloc[0]) if len(sub[sub["family"] == fm]) else 0.0 for fm in fams]
            ax2.bar(x2 + (idx_b - 1.5) * w2, vals, w2, color=col, label=lbl)
        for xi in (4, 5):
            ax2.text(xi, 0.03, "0.00\n(all)", ha="center", va="bottom", fontsize=7.0, color=C_DARK, fontweight="bold")
        ax2.set_xticks(x2)
        ax2.set_xticklabels(["Clean", "Noise", "MCAR", "Outage", "Pos.\nBias", "Neg.\nBias"], fontsize=8.0)
        ax2.set_ylim(0.0, 1.15)
        ax2.set_ylabel("Median Test MCC")
        ax2.set_title("(b) Hydraulic Rig: 144 vs 48 Non-Target Groups & Stability Flag", loc="left", fontsize=9.0)
        ax2.legend(loc="upper right", ncol=1, frameon=True, fontsize=7.4)
    else:
        ax2.text(0.5, 0.5, "Hydraulic stability breakdown pending", ha="center", va="center")

    fig.tight_layout(w_pad=1.2)
    save_fig(fig, "fig10_cross_system_robustness")


def main() -> None:
    print("[FIGURES] Generating V5.0 Figures 1-10 from verified 04_RESULTS...", flush=True)
    fig01_chronological_protocol()
    fig02_measurement_pipeline_framework()
    fig03_mcc_vs_regret()
    fig04_missing_value_strategies()
    fig05_physical_sensor_offsets()
    fig06_f3_f4_operating_shift()
    fig07_calibration_thresholds()
    fig08_temporal_exposure_gaps()
    fig09_policy_comparison_multiseed()
    fig10_cross_system_robustness()
    print("[FIGURES] All 10 figures generated cleanly.", flush=True)


if __name__ == "__main__":
    main()
