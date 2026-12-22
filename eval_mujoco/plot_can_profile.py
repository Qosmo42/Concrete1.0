"""Render NVTX ranges and GPU activity on the common Nsight Systems clock."""

import argparse
from collections import defaultdict
import json
from pathlib import Path
import sqlite3

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt


def kernel_flame_chart(path, rows, ranges):
    """Weight captured NVTX launch paths by summed device kernel execution time."""
    spans = defaultdict(float)
    total = 0
    for start, end, tid, launch, name in rows:
        chain = ["CUDA kernels"]
        active = {
            label
            for label, a, b, thread in ranges
            if thread == tid and launch is not None and a <= launch < b
        }
        if "vision_encoder" in active:
            chain += ["Vision encoder", "Encoder ops"]
        elif "ddim_sampling" in active:
            stage = (
                "U-Net"
                if "noise_unet" in active
                else "DDIM update"
                if "ddim_update" in active
                else "Sampling ops"
            )
            chain += ["DDIM sampling", stage]
        elif "predict_action" in active:
            chain += ["Policy ops", "Other ops"]
        else:
            chain += ["Unattributed", "Unattributed ops"]
        chain.append(name or "Unknown kernel")
        duration = (end - start) / 1e6
        total += duration
        for n in range(1, len(chain) + 1):
            spans[tuple(chain[:n])] += duration
    fig, ax = plt.subplots(figsize=(13, 4), layout="constrained")
    colors = ["#334155", "#5079a8", "#387c86", "#b67237"]
    left = {(): 0.0}
    for depth in range(4):
        for parent in [key for key in list(left) if len(key) == depth]:
            x = left[parent]
            children = [k for k in spans if k[:-1] == parent]
            for key in sorted(children, key=lambda k: (-spans[k], k)):
                w = spans[key]
                left[key] = x
                ax.barh(depth, w, left=x, height=0.91, color=colors[depth], edgecolor="white", linewidth=0.35)
                if w > total * 0.028:
                    label = key[-1]
                    room = max(2, int(130 * w / total))
                    if len(label) > room:
                        label = label[: room - 1] + "…"
                    ax.text(x + w / 2, depth, label, ha="center", va="center", color="white", fontsize=9)
                x += w
    ax.set_xlim(0, total)
    ax.set_yticks(range(4), ["Total", "Policy stage", "Module", "Kernel"])
    ax.set_xlabel("Summed CUDA kernel execution time (ms)")
    ax.set_title("Can DDIM-10   |   GPU flame graph by NVTX launch context", loc="left")
    fig.savefig(path, dpi=170)
    plt.close(fig)
    return {"/".join(k): round(v, 6) for k, v in spans.items() if len(k) <= 3}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("sqlite", type=Path)
    args = parser.parse_args()
    with sqlite3.connect(args.sqlite.resolve().as_uri() + "?mode=ro", uri=True) as db:
        ranges = db.execute("""
            SELECT COALESCE(n.text, s.value), n.start, n.end, n.globalTid FROM NVTX_EVENTS n
            LEFT JOIN StringIds s ON s.id = n.textId
            WHERE n.end IS NOT NULL ORDER BY n.start""").fetchall()
        # CUDA correlation IDs link each device kernel to its launching CPU thread.
        kernel_rows = db.execute("""
            SELECT k.start, k.end, r.globalTid, r.start, s.value
            FROM CUPTI_ACTIVITY_KIND_KERNEL k
            LEFT JOIN CUPTI_ACTIVITY_KIND_RUNTIME r ON r.correlationId = k.correlationId
            LEFT JOIN StringIds s ON s.id = k.shortName ORDER BY k.start""").fetchall()
        (count,) = db.execute("SELECT count(*) FROM CUPTI_ACTIVITY_KIND_KERNEL").fetchone()
        if len(kernel_rows) != count:
            raise ValueError("Non-unique CUDA API/kernel correlation")
    kernels = [(row[0], row[1]) for row in kernel_rows]

    def select(name):
        return [(a, b) for n, a, b, _ in ranges if n == name]

    top = select("predict_action")
    if len(top) != 1 or len(select("vision_encoder")) != 1 or len(select("ddim_sampling")) != 1:
        raise ValueError("Expected one full policy call, encoder and sampling loop")
    start, end = top[0]
    kernels = [(a, b) for a, b in kernels if start <= a < b <= end]
    if not kernels or len(select("noise_unet")) != 10 or len(select("ddim_update")) != 10:
        raise ValueError("Missing CUDA kernels or incomplete DDIM-10 capture")

    fig, ax = plt.subplots(figsize=(12, 4.2), layout="constrained")

    def bars(intervals, y, color):
        spans = [((a - start) / 1e6, (b - a) / 1e6) for a, b in intervals]
        ax.broken_barh(spans, (y - 0.30, 0.60), facecolors=color, edgecolors="none")

    bars(top, 3, "#334155")
    bars(select("vision_encoder"), 2, "#159399")
    bars(select("ddim_sampling"), 2, "#5573aa")
    bars(select("noise_unet"), 1, "#3373c5")
    bars(select("ddim_update"), 1, "#e08c25")
    for i, (a, b) in enumerate(select("noise_unet"), 1):
        ax.text(((a + b) / 2 - start) / 1e6, 1, str(i), color="white", ha="center", va="center", fontsize=8)
    bars(kernels, 0, "#247258")
    ax.set_yticks(range(4), ["GPU kernels", "U-Net / update", "Encoder / sampling", "Policy (host)"])
    ax.set_xlim(0, (end - start) / 1e6)
    ax.set_xlabel("Elapsed time from predict_action entry (ms)")
    ax.set_title("Can   |   PyTorch FP32   |   DDIM-10   |   batch 1", loc="left")
    fig.savefig(args.sqlite.with_suffix(".png"), dpi=170)
    plt.close(fig)

    # Union across streams prevents double counting overlapping kernels.
    cursor = start
    busy = 0
    for a, b in kernels:
        busy += max(0, b - max(a, cursor))
        cursor = max(cursor, b)
    summary = {
        "scope": "One warmed-up annotated predict_action, CUDA synchronized before return",
        "capture_duration_ms": (end - start) / 1e6,
        "cuda_kernel_count": len(kernels),
        "gpu_kernel_active_union_ms": busy / 1e6,
        "host_nvtx_ms": {
            name: [(b - a) / 1e6 for a, b in select(name)]
            for name in ("vision_encoder", "ddim_sampling", "noise_unet", "ddim_update")
        },
    }
    summary["gpu_kernel_ms_by_nvtx_path"] = kernel_flame_chart(
        args.sqlite.with_name(args.sqlite.stem + "-flame.png"),
        [row for row in kernel_rows if start <= row[0] < row[1] <= end],
        ranges,
    )
    args.sqlite.with_suffix(".json").write_text(json.dumps(summary, indent=2) + "\n")
    print(f"Verified 1 encoder, 10 U-Nets, 10 scheduler updates and {len(kernels)} CUDA kernels")


if __name__ == "__main__":
    main()
