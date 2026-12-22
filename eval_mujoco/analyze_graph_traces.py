"""Compare paired CUDA Graph traces; render elapsed timelines and device-time-weighted frames."""

import argparse
from collections import Counter, defaultdict
import json
import os
from pathlib import Path
import re
import sqlite3
from statistics import median

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.collections import PolyCollection
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
MS = 1e6
LABELS = {
    "pytorch": "PyTorch FP32 (archive)",
    "python-trt": "Python · TRT FP16",
    "graph-off": "C++ · Graph OFF",
    "graph-on": "C++ · Graph ON",
}
COLORS = {"Vision": "#4778ae", "U-Net": "#167d78", "DDIM": "#e68332", "Other": "#83909f"}
LAUNCH = re.compile(r"(?:cuda|cu)(?:LaunchKernel|GraphLaunch)")


def inside(t, start, end):
    return start <= t < end


def get_events(path):
    with sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True) as db:
        tables = {x[0] for x in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        nvtx = list(
            db.execute("""SELECT start,end,globalTid,COALESCE(n.text,s.value)
            FROM NVTX_EVENTS n LEFT JOIN StringIds s ON s.id=n.textId WHERE end IS NOT NULL ORDER BY start""")
        )
        api = []
        for table in ("CUPTI_ACTIVITY_KIND_RUNTIME", "CUPTI_ACTIVITY_KIND_DRIVER"):
            if table in tables:
                api.extend(
                    db.execute(f"""SELECT start,end,globalTid,correlationId,s.value
                    FROM {table} LEFT JOIN StringIds s ON s.id=nameId ORDER BY start""")
                )
        kernels = list(
            db.execute("""SELECT start,end,streamId,correlationId,short.value,graphNodeId
            FROM CUPTI_ACTIVITY_KIND_KERNEL k LEFT JOIN StringIds short ON short.id=k.shortName ORDER BY start""")
        )
        copies = []
        for table in ("CUPTI_ACTIVITY_KIND_MEMCPY", "CUPTI_ACTIVITY_KIND_MEMSET"):
            if table in tables:
                copies.extend(
                    db.execute(f"SELECT start,end,streamId,correlationId FROM {table} ORDER BY start")
                )
    return nvtx, sorted(api), kernels, copies


def merged_intervals(intervals):
    merged = []
    for a, b in sorted(intervals):
        if not merged or a > merged[-1][1]:
            merged.append((a, b))
        else:
            merged[-1] = (merged[-1][0], max(b, merged[-1][1]))
    return merged


def busy_and_gaps(intervals):
    intervals = merged_intervals(intervals)
    busy = sum(b - a for a, b in intervals)
    gaps = [a - b for (_, b), (a, _) in zip(intervals, intervals[1:])]
    return busy, gaps


def one_call(mode, top, nvtx, api, kernels, copies):
    a, b, tid, _ = top
    labels = [x for x in nvtx if x[2] == tid and a <= x[0] and x[1] <= b]
    host = [x for x in api if x[2] == tid and inside(x[0], a, b)]
    origins = {x[3]: x[0] for x in host}
    work = [x for x in kernels if a <= x[0] < x[1] <= b]
    if not work:
        raise ValueError(f"{mode}: no GPU kernels in annotated prediction")
    native = mode.startswith("graph-")
    if native:
        (loop,) = [r for r in labels if r[3] == "ddim_loop"]
        lo, hi, _, _ = loop
    elif mode == "pytorch":
        (loop,) = [r for r in labels if r[3] == "ddim_sampling"]
        lo, hi, _, _ = loop
    else:
        lo = min(r[0] for r in labels if r[3] == "noise_unet")
        hi = max(r[1] for r in labels if r[3] == "ddim_update")
    loop_api = [x for x in host if inside(x[0], lo, hi)]
    corrs = {x[3] for x in loop_api}
    if mode == "graph-on":
        in_loop = [x for x in work if x[5] or x[3] in corrs]
    else:
        in_loop = [x for x in work if x[3] in corrs]
    if not in_loop:
        raise ValueError(f"{mode}: no CUDA activity attributable to DDIM")
    first, last = in_loop[0][0], max(x[1] for x in in_loop)
    moves = [x for x in copies if not (x[1] <= first or last <= x[0])]
    loop_ids = {x[3] for x in in_loop}
    busy, gaps = busy_and_gaps(
        [(x[0], x[1]) for x in in_loop] + [(max(first, x[0]), min(last, x[1])) for x in moves]
    )
    span = last - first
    graph_launches = sum("GraphLaunch" in x[4] for x in loop_api)
    single_kernel_launches = sum("LaunchKernel" in x[4] for x in loop_api)
    launches = [(x[0], x[1]) for x in loop_api if LAUNCH.search(x[4])]
    launchbusy, hostgaps = busy_and_gaps(launches)
    forbidden = Counter(
        x[4]
        for x in loop_api
        if re.search(r"Synchronize|Memcpy|Malloc|MemAlloc|HostAlloc|GraphInstantiate|BeginCapture", x[4])
    )
    if native:
        updates = sum("ddim_update" in x[4] for x in in_loop)
        if updates != 10 or len({x[2] for x in in_loop}) != 1 or forbidden or moves:
            raise ValueError(
                f"{mode}: incomplete or unexpected trace {updates=}, {forbidden=}, memcpy={len(moves)}"
            )
        if mode == "graph-on" and (graph_launches != 1 or single_kernel_launches != 0):
            raise ValueError(f"{mode}: unexpected launch counts {graph_launches}/{single_kernel_launches}")
        if mode == "graph-off" and (graph_launches != 0 or single_kernel_launches != len(in_loop)):
            raise ValueError(f"{mode}: unexpected launch counts {graph_launches}/{single_kernel_launches}")
    gpu = []
    ranges_by_label = {
        key: [(x[0], x[1]) for x in labels if x[3] == key]
        for key in ("vision_encoder", "noise_unet", "ddim_update")
    }
    for start, end, stream, corr, name, node in work:
        if native:
            if (node and mode == "graph-on") or corr in loop_ids:
                group = "DDIM" if "ddim_update" in name else "U-Net"
            elif start < first and not ("initial_noise" in name or "assemble_condition" in name):
                group = "Vision"
            else:
                group = "Other"
        else:
            submit = origins.get(corr, -1)
            group = "Other"
            for label, category in (
                ("vision_encoder", "Vision"),
                ("noise_unet", "U-Net"),
                ("ddim_update", "DDIM"),
            ):
                if any(inside(submit, u, v) for u, v in ranges_by_label[label]):
                    group = category
                    break
        gpu.append((start, end, group, name))
    gap_ms = np.array(gaps, dtype=float) / MS
    metrics = dict(
        predict_ms=(b - a) / MS,
        host_loop_range_ms=(hi - lo) / MS,
        graph_launches=graph_launches,
        host_individual_kernel_launches=single_kernel_launches,
        host_launch_api_union_ms=launchbusy / MS,
        host_interlaunch_gap_ms=sum(hostgaps) / MS,
        loop_cuda_api_count=len(loop_api),
        loop_cuda_api_counts=dict(Counter(x[4] for x in loop_api)),
        loop_gpu_kernel_count=len(in_loop),
        loop_graph_node_kernel_count=sum(bool(x[5]) for x in in_loop),
        loop_gpu_stream_ids=sorted({x[2] for x in in_loop}),
        loop_gpu_span_ms=span / MS,
        loop_device_activity_union_ms=busy / MS,
        loop_device_inactive_ms=(span - busy) / MS,
        loop_device_inactive_pct=100 * (span - busy) / span,
        loop_inactive_p99_gap_us=float(np.percentile(gap_ms, 99) * 1000) if len(gap_ms) else 0,
        loop_largest_inactive_gap_us=float(max(gap_ms) * 1000) if len(gap_ms) else 0,
        loop_gaps_over_10us=int((gap_ms > 0.010).sum()),
        loop_cpu_sync_copy_alloc_calls=dict(forbidden),
        loop_gpu_memcpy_memset_events=len(moves),
        total_gpu_kernel_time_ms=sum(x[1] - x[0] for x in gpu) / MS,
    )
    return metrics, dict(
        start=a, end=b, host=(lo, hi), gpu=gpu, launches=launches, loop_gpu=(first, last), copies=moves
    )


def graph_level(path):
    # Aggregate graph tracing suppresses device kernel records for graph nodes.
    # It still exposes the host API and the synchronized prediction boundaries.
    nvtx, api, _, _ = get_events(path)
    predicted = [n for n in nvtx if n[3] == "predict_action"]
    if len(predicted) != 5:
        raise ValueError("Expected five graph-level predictions")
    samples = []
    for start, end, tid, _ in predicted:
        loops = [r for r in nvtx if r[3] == "ddim_loop" and r[2] == tid and start <= r[0] < r[1] <= end]
        ((lo, hi, _, _),) = loops
        launches = [x for x in api if x[2] == tid and lo <= x[0] < hi and "GraphLaunch" in x[4]]
        if len(launches) != 1:
            raise ValueError("Missing single graph launch in coarser trace")
        g = launches[0]
        samples.append(
            dict(
                predict_ms=(end - start) / MS,
                host_loop_range_ms=(hi - lo) / MS,
                graph_launch_api_ms=(g[1] - g[0]) / MS,
            )
        )
    return dict(
        report=os.path.relpath(path.resolve(), ROOT),
        calls=samples,
        median_of_traced_calls={k: median(x[k] for x in samples) for k in samples[0]},
    )


def flame(out, snapshots):
    fig, axes = plt.subplots(len(snapshots), 1, figsize=(13, 2.0 * len(snapshots)), layout="constrained")
    for ax, (mode, call) in zip(axes, snapshots.items()):
        subs = defaultdict(Counter)
        for a, b, g, name in call["gpu"]:
            subs[g][name] += (b - a) / MS
        total = sum(v.total() for v in subs.values())
        ax.barh(0, total, color="#293b52", height=0.88)
        ax.text(total * 0.5, 0, f"CUDA kernels · {total:.2f} ms", color="white", ha="center", va="center")
        left = 0
        for group, counts in subs.items():
            duration = counts.total()
            ax.barh(1, duration, left=left, color=COLORS[group], height=0.88)
            if duration / total > 0.06:
                ax.text(left + duration / 2, 1, group, ha="center", va="center", color="white", fontsize=9)
            x = left
            for name, ms in counts.most_common():
                ax.barh(
                    2,
                    ms,
                    left=x,
                    height=0.86,
                    color=COLORS[group],
                    alpha=0.85,
                    edgecolor="white",
                    linewidth=0.4,
                )
                if ms / total > 0.05:
                    pretty = name if len(name) < 33 else name[:30] + "…"
                    if len(pretty) > 135 * ms / total:
                        pretty = pretty[: max(4, int(135 * ms / total) - 1)] + "…"
                    ax.text(x + ms / 2, 2, pretty, ha="center", va="center", color="white", fontsize=7)
                x += ms
            left += duration
        ax.set(
            yticks=[0, 1, 2], yticklabels=["Total", "Stage", "Kernel"], xlim=(0, total), title=LABELS[mode]
        )
        ax.set_xlabel("Summed device kernel time (ms) · panel uses its own measured scale", fontsize=8)
    fig.savefig(out / "flame-comparison.png", dpi=160)
    plt.close(fig)


def timeline(out, snapshots):
    native = [(key, snapshots[key]) for key in ("graph-off", "graph-on")]
    fig, axes = plt.subplots(2, 1, figsize=(14, 4.8), layout="constrained", sharex=True)
    for ax, (mode, call) in zip(axes, native):
        zero = call["start"]

        def bars(items, y, colors):
            vertices = [
                [
                    ((a - zero) / MS, y - 0.31),
                    ((b - zero) / MS, y - 0.31),
                    ((b - zero) / MS, y + 0.31),
                    ((a - zero) / MS, y + 0.31),
                ]
                for a, b in items
            ]
            ax.add_collection(PolyCollection(vertices, facecolors=colors, edgecolor="none"))

        bars([call["host"]], 2, "#65748a")
        bars(call["launches"], 1, "#d68934")
        bars([(a, b) for a, b, g, n in call["gpu"]], 0, [COLORS[g] for a, b, g, n in call["gpu"]])
        ax.set(
            title=LABELS[mode],
            yticks=[2, 1, 0],
            yticklabels=["CPU loop submission", "Host launch APIs", "GPU kernels"],
            ylim=(-0.55, 2.55),
        )
        start, end = call["loop_gpu"]
        for x in (start, end):
            ax.axvline((x - zero) / MS, color="#67738b", ls=":", lw=1)
    axes[0].set_xlim(0, max((v["end"] - v["start"]) / MS for _, v in native) * 1.01)
    axes[-1].set_xlabel(
        "Elapsed from synchronized prediction entry (ms); dotted lines bound the GPU denoising work"
    )
    fig.savefig(out / "graph-timeline.png", dpi=180)
    plt.close(fig)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--directory", type=Path, default=ROOT / "results/can-graph-ab/profile")
    directory = parser.parse_args().directory
    results = {}
    snapshots = {}
    for mode in LABELS:
        path = (
            ROOT / "results/can-ddim10/profile/ddim10.sqlite"
            if mode == "pytorch"
            else directory / f"{mode}.sqlite"
        )
        nvtx, api, kernels, copies = get_events(path)
        calls = [
            one_call(mode, r, nvtx, api, kernels, copies)
            for r in nvtx
            if r[3] == "predict_action"
            and not any(t[3] == "predict_action" and t[0] < r[0] and r[1] < t[1] for t in nvtx)
        ]
        if len(calls) != (1 if mode == "pytorch" else 5):
            raise ValueError(f"{mode}: unexpected call count {len(calls)}")
        metrics = [c[0] for c in calls]
        medians = {
            key: median(c[key] for c in metrics)
            for key, val in metrics[0].items()
            if isinstance(val, (int, float))
        }
        stages = Counter()
        for a, b, g, name in calls[0][1]["gpu"]:
            stages[g] += (b - a) / MS
        results[mode] = dict(
            report=os.path.relpath(path.resolve(), ROOT),
            calls=metrics,
            median_of_traced_calls=medians,
            first_call_flame_stage_ms=dict(stages),
        )
        snapshots[mode] = calls[0][1]
    off, on = results["graph-off"]["calls"], results["graph-on"]["calls"]
    if [r["loop_gpu_kernel_count"] for r in off] != [r["loop_gpu_kernel_count"] for r in on]:
        raise ValueError("ON/OFF denoising kernel counts differ")
    for mode in ("graph-off", "graph-on", "python-trt"):
        snapshot = next(
            json.loads(line)
            for line in (directory / f"{mode}.log").read_text().splitlines()
            if line.startswith('{"mode":')
        )
        results[mode]["fixture"] = snapshot
    for field in ("native_module_sha256", "final_action_sha256"):
        if results["graph-off"]["fixture"][field] != results["graph-on"]["fixture"][field]:
            raise ValueError(f"Native traces differ: {field}")
    summary = dict(
        runs=results,
        scope="5 warmed calls per new capture, full NVTX prediction range; native host NCHW -> host commands, "
        "stage-1 Python TRT GPU->GPU boundary. PyTorch archive: one call, original first obs of seed 4300000; new captures: row 43. "
        "CUDA node-level trace, one stream. Only native graph-off/on isolate graph effects.",
        gap_definition="On the measured process stream, from first denoising kernel start to last end, subtract union of "
        "attributed kernel, memcpy and memset intervals. Gaps include hardware scheduling and tracing effects. "
        "GPU-idle totals are local to this process/stream; CPU submission duration overlaps GPU execution.",
        plots="First traced prediction. Flame rectangles show cumulative kernel elapsed GPU time by stage and kernel name; "
        "timeline rectangles show elapsed timestamps. The precision/timing A/B runs separately without nsys.",
    )
    coarse = directory / "graph-on-coarse.sqlite"
    if coarse.is_file():
        summary["graph_level_crosscheck"] = graph_level(coarse)
    (directory / "trace-summary.json").write_text(json.dumps(summary, indent=2, allow_nan=False) + "\n")
    flame(directory, snapshots)
    timeline(directory, snapshots)
    print(json.dumps({k: r["median_of_traced_calls"] for k, r in results.items()}, indent=2))


if __name__ == "__main__":
    main()
