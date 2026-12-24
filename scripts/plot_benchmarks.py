#!/usr/bin/env python3
"""Generate publication-style SVG and 300 dpi PNG benchmark figures."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.lines import Line2D
from matplotlib.patches import Patch
import numpy as np


FONT_FAMILY = "DejaVu Sans"
SIZE_PANEL = 13
SIZE_AXIS = 12
SIZE_TICK = 10.5

COLOR_BASELINE = "#9CA3AF"
COLOR_PRIMARY = "#0F766E"
COLOR_BUDGET = "#374151"
COLOR_TEXT = "#111111"


def _style_axis(ax: plt.Axes) -> None:
    ax.spines["top"].set_visible(False)
    ax.spines["right"].set_visible(False)
    ax.spines["left"].set_color(COLOR_TEXT)
    ax.spines["bottom"].set_color(COLOR_TEXT)
    ax.spines["left"].set_linewidth(0.9)
    ax.spines["bottom"].set_linewidth(0.9)
    ax.tick_params(axis="both", labelsize=SIZE_TICK, colors=COLOR_TEXT, length=4)
    ax.yaxis.grid(True, linestyle=":", linewidth=0.6, color="#D1D5DB", zorder=0)
    ax.set_axisbelow(True)


def _label_bars(ax: plt.Axes, bars, fmt: str, offset_frac: float = 0.02) -> None:
    y_max = ax.get_ylim()[1]
    offset = y_max * offset_frac
    for bar in bars:
        height = bar.get_height()
        ax.text(
            bar.get_x() + bar.get_width() / 2.0,
            height + offset,
            fmt.format(height),
            ha="center",
            va="bottom",
            fontsize=SIZE_TICK,
            fontweight="bold",
            color=COLOR_TEXT,
        )


def plot_benchmark(input_json: Path, output_stem: Path) -> None:
    data = json.loads(input_json.read_text(encoding="utf-8"))
    runs = data["runs"]

    by_key = {(r["context_label"], r["effort"]): r for r in runs}
    efforts = ["low", "medium", "high"]
    effort_labels = ["Low", "Medium", "High"]

    decode_4k = [by_key[("4K", e)]["decode_tps"] for e in efforts]
    decode_250k = [by_key[("250K", e)]["decode_tps"] for e in efforts]

    prefill_vals = [
        by_key[("4K", "low")]["effective_prefill_tps"],
        by_key[("250K", "low")]["effective_prefill_tps"],
        by_key[("250K", "medium")]["effective_prefill_tps"],
    ]
    prefill_labels = ["4K\nLow", "250K\nLow", "250K\nMedium"]
    prefill_colors = [COLOR_BASELINE, COLOR_PRIMARY, COLOR_PRIMARY]

    mem_vals = [
        max(by_key[("4K", e)]["peak_memory_gb"] for e in efforts),
        by_key[("250K", "low")]["peak_memory_gb"],
        max(by_key[("250K", "medium")]["peak_memory_gb"], by_key[("250K", "high")]["peak_memory_gb"]),
    ]
    mem_labels = ["4K", "250K\nLow", "250K\nMed/High"]
    mem_colors = [COLOR_BASELINE, COLOR_PRIMARY, COLOR_PRIMARY]

    # Metal budget from Splash default working-set cap (recommended_max_working_set - 1 GiB).
    recommended_gb = data["device"]["recommended_max_working_set_bytes"] / 1e9
    metal_budget_gb = recommended_gb - 1.073741824

    plt.rcParams.update(
        {
            "font.family": FONT_FAMILY,
            "text.color": COLOR_TEXT,
            "axes.labelcolor": COLOR_TEXT,
            "xtick.color": COLOR_TEXT,
            "ytick.color": COLOR_TEXT,
        }
    )

    fig, axes = plt.subplots(
        1,
        3,
        figsize=(11.6, 4.1),
        gridspec_kw={"width_ratios": [1.35, 1.0, 1.0], "wspace": 0.34},
    )

    # Panel a: Decode speed across reasoning efforts
    ax_a = axes[0]
    x = np.arange(len(efforts))
    bar_w = 0.36
    bars_4k = ax_a.bar(
        x - bar_w / 2.0, decode_4k, width=bar_w, color=COLOR_BASELINE, edgecolor="none", zorder=3
    )
    bars_250k = ax_a.bar(
        x + bar_w / 2.0, decode_250k, width=bar_w, color=COLOR_PRIMARY, edgecolor="none", zorder=3
    )
    ax_a.set_xticks(x)
    ax_a.set_xticklabels(effort_labels)
    ax_a.set_xlabel("Reasoning effort", fontsize=SIZE_AXIS, labelpad=8)
    ax_a.set_ylabel("Decode speed (tok/s)", fontsize=SIZE_AXIS, labelpad=6)
    ax_a.set_ylim(0, 130)
    _style_axis(ax_a)
    _label_bars(ax_a, bars_4k, "{:.0f}")
    _label_bars(ax_a, bars_250k, "{:.0f}")

    # Panel b: Cold prefill speed
    ax_b = axes[1]
    x_b = np.arange(len(prefill_vals))
    bars_b = ax_b.bar(x_b, prefill_vals, width=0.52, color=prefill_colors, edgecolor="none", zorder=3)
    ax_b.set_xticks(x_b)
    ax_b.set_xticklabels(prefill_labels)
    ax_b.set_xlabel("Cold prompt run", fontsize=SIZE_AXIS, labelpad=8)
    ax_b.set_ylabel("Prefill speed (tok/s)", fontsize=SIZE_AXIS, labelpad=6)
    ax_b.set_ylim(0, 560)
    _style_axis(ax_b)
    _label_bars(ax_b, bars_b, "{:.0f}")

    # Panel c: Peak Metal memory
    ax_c = axes[2]
    x_c = np.arange(len(mem_vals))
    bars_c = ax_c.bar(x_c, mem_vals, width=0.52, color=mem_colors, edgecolor="none", zorder=3)
    ax_c.axhline(metal_budget_gb, color=COLOR_BUDGET, linestyle="--", linewidth=1.2, zorder=4)
    ax_c.set_xticks(x_c)
    ax_c.set_xticklabels(mem_labels)
    ax_c.set_xlabel("Context load", fontsize=SIZE_AXIS)
    ax_c.set_ylabel("Peak Metal RAM (GB)", fontsize=SIZE_AXIS, labelpad=6)
    ax_c.set_ylim(0, 31)
    _style_axis(ax_c)
    _label_bars(ax_c, bars_c, "{:.1f}", offset_frac=0.016)

    for ax, letter in zip(axes, ["a", "b", "c"]):
        ax.xaxis.set_label_coords(0.5, -0.23)
        ax.text(
            -0.18,
            1.06,
            letter,
            transform=ax.transAxes,
            fontsize=SIZE_PANEL,
            fontweight="bold",
            va="top",
            ha="left",
            color=COLOR_TEXT,
        )

    legend_handles = [
        Patch(facecolor=COLOR_BASELINE, edgecolor="none", label="4K context (3,907 tok)"),
        Patch(facecolor=COLOR_PRIMARY, edgecolor="none", label="250K context (251,812 tok)"),
        Line2D(
            [0],
            [0],
            color=COLOR_BUDGET,
            linestyle="--",
            linewidth=1.2,
            label=f"Splash Metal budget ({metal_budget_gb:.1f} GB)",
        ),
    ]
    fig.legend(
        handles=legend_handles,
        loc="upper center",
        bbox_to_anchor=(0.52, 0.99),
        ncol=3,
        frameon=False,
        fontsize=SIZE_TICK,
        handlelength=1.8,
        columnspacing=1.8,
    )

    fig.subplots_adjust(left=0.07, right=0.985, top=0.82, bottom=0.22)

    output_stem.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(output_stem.with_suffix(".svg"), format="svg")
    fig.savefig(output_stem.with_suffix(".png"), format="png", dpi=300)
    plt.close(fig)


def main() -> None:
    repo_root = Path(__file__).resolve().parent.parent
    parser = argparse.ArgumentParser(description="Plot 4K vs 250K Splash benchmark results.")
    parser.add_argument(
        "--input-json",
        default=str(repo_root / "results" / "benchmark_250k.json"),
    )
    parser.add_argument(
        "--output-stem",
        default=str(repo_root / "figures" / "swift_qwen4_250k_benchmark"),
    )
    args = parser.parse_args()
    plot_benchmark(Path(args.input_json), Path(args.output_stem))


if __name__ == "__main__":
    main()
