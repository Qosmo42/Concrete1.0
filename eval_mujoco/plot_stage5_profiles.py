"""Plot matched Stage 5 Nsight timelines from three captured CUDA graph replays."""

import argparse
import json
from pathlib import Path
import re
import sqlite3

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.collections import LineCollection
from matplotlib.lines import Line2D

from profile_stage5 import MS, REFORMAT, ROOT

PALETTE = {
    "Outside DDIM graph": "#a6abb5",
    "Other graph kernels": "#557185",
    "TRT GroupNorm": "#c64e43",
    "TRT ReshMove": "#a575a8",
    "Fused GroupNorm + Mish": "#00794f",
    "Weight padding": "#d19320",
    "Reformat": "#477ace",
    "DDIM update": "#171b28",
}
ARMS = {"arm0": "Arm 0 · Stage 4 FP8", "arm1": "Arm 1 · fusion", "arm2": "Arm 2 · fusion + upsampler rewrite"}


def classify(name, inside_graph, fusion):
    if not inside_graph:
        return "Outside DDIM graph"
    if fusion.search(name):
        return "Fused GroupNorm + Mish"
    if name.startswith("__myl_Gnor_"):
        return "TRT GroupNorm"
    if name.startswith("__myl_ReshMove_"):
        return "TRT ReshMove"
    if "padGemmDeconvFilterWeights" in name:
        return "Weight padding"
    if REFORMAT.search(name):
        return "Reformat"
    if "ddim_update" in name:
        return "DDIM update"
    return "Other graph kernels"


def read_call(directory):
    summary = json.loads((directory / "trace-summary.json").read_text())
    if not summary["passed"] or not summary["capture_linkage_available"]:
        raise ValueError(f"Trace verification failed for {directory}")
    calls = summary["calls"]
    span = summary["median_of_traced_calls"]["graph_gpu_span_ms"]
    call = min(calls, key=lambda entry: abs(entry["graph_gpu_span_ms"] - span))
    correlation = call["graph_launch_correlation_id"]
    uri = (directory / "graph-on.sqlite").resolve().as_uri() + "?mode=ro"
    with sqlite3.connect(uri, uri=True) as db:
        bounds = db.execute("""SELECT n.start,n.end FROM NVTX_EVENTS n
            LEFT JOIN StringIds s ON n.textId=s.id
            WHERE COALESCE(n.text,s.value)='predict_action' AND n.end IS NOT NULL ORDER BY n.start""").fetchall()
        start, end = bounds[call["call"] - 1]
        launch = db.execute(
            """SELECT r.start,r.end FROM CUPTI_ACTIVITY_KIND_RUNTIME r
            JOIN StringIds s ON r.nameId=s.id WHERE s.value LIKE 'cudaGraphLaunch%'
            AND r.correlationId=? AND r.start>=? AND r.end<=?""",
            (correlation, start, end),
        ).fetchone()
        raw = db.execute(
            """SELECT k.start,k.end,k.correlationId,k.graphNodeId,s.value
            FROM CUPTI_ACTIVITY_KIND_KERNEL k JOIN StringIds s ON k.demangledName=s.id
            WHERE k.start>=? AND k.end<=? ORDER BY k.start""",
            (start, end),
        ).fetchall()
    graph = [row for row in raw if row[3] and row[2] == correlation]
    first_update = next(row[1] for row in graph if "ddim_update" in row[4])
    matcher = re.compile(summary["fusion_kernel_pattern"])
    full = [
        (a, b, classify(name, bool(node and cid == correlation), matcher)) for a, b, cid, node, name in raw
    ]
    step = [(a, b, classify(name, True, matcher)) for a, b, _, _, name in graph if b <= first_update]
    return (start, end), launch, full, step


def draw_kernels(axis, kernels, origin, lane):
    for category, color in PALETTE.items():
        lines = [
            (((a - origin) / MS, lane), ((b - origin) / MS, lane))
            for a, b, label in kernels
            if label == category
        ]
        if lines:
            axis.add_collection(LineCollection(lines, colors=color, linewidths=11, capstyle="butt", zorder=3))


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--directory", type=Path, default=ROOT / "results/can-stage5")
    cli.add_argument("--arms", nargs="+", choices=tuple(ARMS), default=tuple(ARMS))
    args = cli.parse_args()
    snapshots = {arm: read_call(args.directory / arm / "profile") for arm in args.arms}
    fig, axes = plt.subplots(2, 1, figsize=(13, 6.4))
    overview, detail = axes
    width = step_width = 0
    for lane, ((start, end), launch, full, step) in enumerate(snapshots.values()):
        duration = (end - start) / MS
        width = max(width, duration)
        step_width = max(step_width, (step[-1][1] - step[0][0]) / MS)
        overview.hlines(lane, 0, duration, color="#b8c1cc", linewidth=1, zorder=1)
        overview.scatter([duration], [lane], marker="|", c="#6b7785", s=110, zorder=4)
        overview.hlines(
            lane + 0.19,
            (launch[0] - start) / MS,
            (launch[1] - start) / MS,
            color="#323648",
            linewidth=2,
            zorder=4,
        )
        draw_kernels(overview, full, start, lane)
        draw_kernels(detail, step, step[0][0], lane)
    overview.set_xlim(0, width * 1.03)
    detail.set_xlim(0, step_width * 1.02)
    overview.set_title("Full synchronized prediction", loc="left", fontweight="bold")
    overview.set_xlabel("Time from predict_action entry (ms)")
    detail.set_title("First DDIM step", loc="left", fontweight="bold")
    detail.set_xlabel("Time from the first recorded kernel (ms)")
    for axis in axes:
        axis.set(
            yticks=range(len(snapshots)),
            yticklabels=[ARMS[arm] for arm in snapshots],
            ylim=(len(snapshots) - 0.5, -0.5),
        )
        axis.grid(axis="x", alpha=0.24, zorder=0)
        axis.tick_params(axis="y", length=0)
        axis.spines[["left", "right", "top"]].set_visible(False)
    legend = [
        Line2D([0], [0], color=color, linewidth=5, label=category) for category, color in PALETTE.items()
    ]
    legend.append(Line2D([0], [0], color="#323648", linewidth=2, label="Host cudaGraphLaunch"))
    fig.legend(
        handles=legend, loc="lower center", ncol=5, frameon=False, bbox_to_anchor=(0.5, 0.012), fontsize=9
    )
    fig.suptitle("Stage 5 CUDA graph replay", x=0.24, y=0.99, ha="left", fontsize=17, fontweight="bold")
    fig.text(
        0.24,
        0.934,
        "One warmed prediction per arm, selected by median DDIM graph GPU span. "
        "Nsight node tracing adds overhead.",
        fontsize=10,
        color="#394858",
    )
    fig.subplots_adjust(left=0.24, right=0.98, top=0.85, bottom=0.17, hspace=0.72)
    output = args.directory / "profile-timeline.png"
    fig.savefig(output, dpi=175)
    print(output)


if __name__ == "__main__":
    main()
