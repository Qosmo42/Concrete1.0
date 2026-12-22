"""Collect and verify Stage 5 native CUDA graph and hot-path heap evidence."""

import argparse
from collections import Counter, defaultdict
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import shutil
import sqlite3
from statistics import median
import subprocess
import sys

from audit_graph_capture import capture_metrics

ROOT = Path(__file__).resolve().parents[1]
VISION = ROOT / "artifacts/can-stage2/vision_rgb.engine"
META = ROOT / "artifacts/can-stage2/runtime_meta.json"
CALLS = 5
MS = 1e6
HEAP_WINDOWS = {"positive_control", "20_fixed_x_T_calls", "20_cuRAND_calls"}
REFORMAT = re.compile(
    r"^(?:__myl_Tran|__myl_Move)|genericReformat|nchwToNhwc|nhwcToNchw|"
    r"transpose|reformat",
    re.IGNORECASE,
)
CUDA_ALLOCATION = re.compile(
    r"Alloc|Malloc|Free|Mem(?:Map|Unmap|Create|Release)|Host(?:Register|Unregister)", re.IGNORECASE
)


def write_json(path, data):
    path.write_text(json.dumps(data, indent=2, allow_nan=False) + "\n")


def digest(path):
    checksum = sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            checksum.update(block)
    return checksum.hexdigest()


def collect_trace(out, args):
    nsys = shutil.which("nsys")
    if nsys is None:
        raise RuntimeError("nsys is missing from PATH")
    database = out / "graph-on.sqlite"
    database.unlink(missing_ok=True)
    command = [
        nsys,
        "profile",
        "--force-overwrite=true",
        "--sample=none",
        "--cpuctxsw=none",
        "--trace=cuda,nvtx",
        "--cuda-event-trace=false",
        "--cuda-graph-trace=node",
        "--export=sqlite",
        "-o",
        str(out / "graph-on"),
        sys.executable,
        str(ROOT / "eval_mujoco/profile_graph_can.py"),
        "--mode",
        "graph-on",
        "--full-trace",
        "--build-dir",
        str(args.build_dir),
        "--calls",
        str(CALLS),
        "--unet-engine",
        str(args.unet_engine),
    ]
    if args.plugin_library:
        command.extend(["--plugin-library", str(args.plugin_library)])
    with (out / "graph-on.log").open("w") as log:
        subprocess.run(command, stdout=log, stderr=subprocess.STDOUT, check=True)
    if not database.is_file():
        raise RuntimeError("Nsight did not export graph-on.sqlite")


def fixture(path):
    import h5py
    import numpy as np

    keys = (
        "agentview_image",
        "robot0_eye_in_hand_image",
        "robot0_eef_pos",
        "robot0_eef_quat",
        "robot0_gripper_qpos",
        "x_T",
    )
    with h5py.File(ROOT / "calibration/can-ddim10/golden.h5") as data, path.open("wb") as stream:
        for key in keys:
            values = data[f"inputs/{key}"][43].astype(np.float32)
            if key.endswith("image"):
                values = values.transpose(0, 3, 1, 2) / np.float32(255)
            np.ascontiguousarray(values).tofile(stream)


def collect_heap(out, args, mode):
    fixture_path = out / "fixture.f32"
    fixture(fixture_path)
    interposer = args.build_dir / "libcan_malloc_audit.so"
    if not interposer.is_file():
        raise FileNotFoundError(interposer)
    preloads = [str(interposer)]
    if args.plugin_library:
        preloads.append(str(args.plugin_library))
    if os.environ.get("LD_PRELOAD"):
        preloads.append(os.environ["LD_PRELOAD"])
    environment = dict(os.environ, LD_PRELOAD=":".join(preloads))
    command = [args.build_dir / "can_alloc_probe", VISION, args.unet_engine, META, fixture_path, "rgb", mode]
    with (out / f"heap-{mode}.tsv").open("w") as tsv, (out / f"heap-{mode}.log").open("w") as log:
        subprocess.run(command, env=environment, stdout=tsv, stderr=log, check=True)


def heap_metrics(path, plugin):
    windows = {}
    plugin_name = plugin.name if plugin else None
    current = None
    for line in path.read_text().splitlines():
        fields = line.split("\t")
        if fields[0] == "window":
            current = dict(by_origin_calls=Counter(), by_origin_requested_bytes=Counter())
            if fields[1] in windows:
                raise ValueError(f"Duplicate heap window {fields[1]}")
            windows[fields[1]] = current
        elif fields[0] == "site":
            _, _, direct, _, calls, requested, _, upstream, _ = fields
            origin = Path(upstream if upstream != "-" else direct).name
            current["by_origin_calls"][origin] += int(calls)
            current["by_origin_requested_bytes"][origin] += int(requested)
        elif fields[0] in ("allocation_calls", "site_overflow_calls"):
            current[fields[0]] = int(fields[1])
    if set(windows) != HEAP_WINDOWS:
        raise ValueError(f"Incomplete heap windows: {sorted(windows)}")
    if windows["positive_control"].get("allocation_calls") != 2:
        raise ValueError("Heap interception positive control failed")
    for name, window in windows.items():
        if window.get("site_overflow_calls") != 0:
            raise ValueError(f"Heap site attribution incomplete in {name}")
        if window.get("allocation_calls") != sum(window["by_origin_calls"].values()):
            raise ValueError(f"Heap allocation sums do not match in {name}")
        window["plugin_origin_calls"] = window["by_origin_calls"][plugin_name] if plugin_name else None
        window["plugin_origin_requested_bytes"] = (
            window["by_origin_requested_bytes"][plugin_name] if plugin_name else None
        )
    return dict(
        status="available",
        plugin_library_basename=plugin_name,
        windows=windows,
        origin="C++ operator new caller when available, immediate allocator caller otherwise",
    )


def kernel_stats(kernels, fusion):
    names = defaultdict(lambda: dict(count=0, summed_ms=0.0))
    matchers = {
        "all": lambda _: True,
        "Gnor": lambda name: name.startswith("__myl_Gnor_"),
        "ReshMove_prefix": lambda name: name.startswith("__myl_ReshMove_"),
        "ReshMove_contains": lambda name: "reshmove" in name.lower(),
        "Myelin_non_Gnor": lambda name: name.startswith("__myl_") and not name.startswith("__myl_Gnor_"),
        "Myelin_Tran_prefix": lambda name: name.startswith("__myl_Tran"),
        "reformat": REFORMAT.search,
        "custom_plugin": fusion.search,
        "padGemmDeconvFilterWeights": lambda name: "padGemmDeconvFilterWeights" in name,
    }
    totals = {category: dict(count=0, summed_ms=0.0) for category in matchers}
    for start, end, _, _, _, _, name in kernels:
        duration = (end - start) / MS
        names[name]["count"] += 1
        names[name]["summed_ms"] += duration
        for category, matches in matchers.items():
            if matches(name):
                totals[category]["count"] += 1
                totals[category]["summed_ms"] += duration
    return dict(categories=totals, kernels_by_name=dict(sorted(names.items())))


def trace_metrics(path, capture, expected, fusion):
    with sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True) as db:
        ranges = db.execute("""SELECT n.start,n.end,n.globalTid,COALESCE(n.text,s.value)
            FROM NVTX_EVENTS n LEFT JOIN StringIds s ON n.textId=s.id
            WHERE COALESCE(n.text,s.value) IN ('predict_action','ddim_loop')
            AND n.end IS NOT NULL ORDER BY n.start""").fetchall()
        kernels = db.execute("""SELECT k.start,k.end,k.deviceId,k.streamId,k.correlationId,k.graphNodeId,s.value
            FROM CUPTI_ACTIVITY_KIND_KERNEL k JOIN StringIds s ON s.id=k.demangledName
            ORDER BY k.start""").fetchall()
        launches = db.execute("""SELECT r.start,r.end,r.globalTid,r.correlationId
            FROM CUPTI_ACTIVITY_KIND_RUNTIME r JOIN StringIds s ON r.nameId=s.id
            WHERE s.value LIKE 'cudaGraphLaunch%'""").fetchall()
        tables = {row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        allocation_api_calls = []
        for table in ("CUPTI_ACTIVITY_KIND_RUNTIME", "CUPTI_ACTIVITY_KIND_DRIVER"):
            if table in tables:
                allocation_api_calls.extend(
                    (start, name)
                    for start, name in db.execute(
                        f"SELECT r.start,s.value FROM {table} r JOIN StringIds s ON r.nameId=s.id"
                    )
                    if CUDA_ALLOCATION.search(name)
                )
        recorded_nodes = set()
        if capture.get("status") == "available":
            recorded_nodes = {
                node
                for (node,) in db.execute(
                    """SELECT DISTINCT replay.graphNodeId
                FROM CUDA_GRAPH_NODE_EVENTS replay JOIN CUDA_GRAPH_NODE_EVENTS original
                ON replay.originalGraphNodeId=original.graphNodeId
                WHERE original.start>=? AND original.start<?""",
                    (capture["capture_start_ns"], capture["capture_end_ns"]),
                )
            }

    predictions = [row for row in ranges if row[3] == "predict_action"]
    if len(predictions) != CALLS:
        raise ValueError(f"Expected {CALLS} hot predict_action ranges, got {len(predictions)}")
    calls = []
    failures = []
    replay_ids = None
    replay_fusion_ids = None
    for index, (start, end, tid, _) in enumerate(predictions, start=1):
        [(loop_start, loop_end, _, _)] = [
            row
            for row in ranges
            if row[3] == "ddim_loop" and row[2] == tid and start <= row[0] < row[1] <= end
        ]
        call_launches = [r for r in launches if r[2] == tid and start <= r[0] < end]
        if len(call_launches) != 1 or not loop_start <= call_launches[0][0] < loop_end:
            raise ValueError(f"Expected one graph launch in hot call {index}'s DDIM range")
        launch_start, launch_end, _, correlation = call_launches[0]
        full = [row for row in kernels if start <= row[0] < row[1] <= end]
        graph = [row for row in full if row[5] and row[4] == correlation]
        if not graph:
            raise ValueError(f"No graph-attributed kernels in hot call {index}")
        nodes = {row[5] for row in graph}
        if len(nodes) != len(graph) or any(row[5] and row[4] != correlation for row in full):
            failures.append(f"Call {index}: duplicate or foreign graph node")
        if capture.get("status") == "available" and nodes != recorded_nodes:
            failures.append(f"Call {index}: replay node IDs differ from the recorded graph")
        if replay_ids is not None and nodes != replay_ids:
            failures.append(f"Call {index}: graph node IDs changed between replays")
        replay_ids = nodes
        fusion_nodes = sorted(row[5] for row in graph if fusion.search(row[6]))
        if replay_fusion_ids is not None and fusion_nodes != replay_fusion_ids:
            failures.append(f"Call {index}: fusion graph node IDs changed between replays")
        replay_fusion_ids = fusion_nodes
        step_fusions = []
        count = 0
        for row in graph:
            if fusion.search(row[6]):
                count += 1
            if "ddim_update" in row[6]:
                step_fusions.append(count)
                count = 0
        if len(step_fusions) != 10 or count:
            failures.append(f"Call {index}: expected ten DDIM updates ending the ten denoising steps")
        if len(fusion_nodes) != expected or any(count != expected // 10 for count in step_fusions):
            failures.append(f"Call {index}: expected {expected} fusion nodes equally across ten steps")
        span = (max(row[1] for row in graph) - graph[0][0]) / MS
        loop_allocations = Counter(
            name for when, name in allocation_api_calls if loop_start <= when < loop_end
        )
        calls.append(
            dict(
                call=index,
                synchronized_predict_ms=(end - start) / MS,
                graph_launch_api_ms=(launch_end - launch_start) / MS,
                graph_gpu_span_ms=span,
                graph_launch_correlation_id=correlation,
                unique_graph_kernel_nodes=len(nodes),
                cuda_allocation_api_calls_in_ddim_loop=dict(loop_allocations),
                fusion_graph_node_ids=fusion_nodes,
                fusion_nodes_per_step=step_fusions,
                graph=kernel_stats(graph, fusion),
                full_predict=kernel_stats(full, fusion),
            )
        )
    summary = {}
    for scope in ("graph", "full_predict"):
        categories = calls[0][scope]["categories"]
        summary[scope] = {
            category: {
                metric: median(call[scope]["categories"][category][metric] for call in calls)
                for metric in categories[category]
            }
            for category in categories
        }
    for metric in ("synchronized_predict_ms", "graph_launch_api_ms", "graph_gpu_span_ms"):
        summary[metric] = median(call[metric] for call in calls)
    return dict(
        status="available",
        passed=not failures,
        failed_checks=failures,
        capture_linkage_available=bool(recorded_nodes),
        captured_kernel_node_ids=sorted(recorded_nodes),
        expected_fusion_nodes_per_call=expected,
        fusion_kernel_pattern=fusion.pattern,
        reformat_kernel_pattern=REFORMAT.pattern,
        category_counts_overlap=True,
        median_of_traced_calls=summary,
        calls=calls,
    )


def get_report(log, action, analyze, collect):
    try:
        if collect:
            action()
        return analyze()
    except (
        OSError,
        RuntimeError,
        ValueError,
        TypeError,
        KeyError,
        sqlite3.Error,
        subprocess.CalledProcessError,
    ) as error:
        return dict(status="unavailable", reason=str(error), log=log.name)


def trace_report(out, capture, expected, fusion):
    trace = trace_metrics(out / "graph-on.sqlite", capture, expected, fusion)
    records = [
        json.loads(line)
        for line in (out / "graph-on.log").read_text().splitlines()
        if line.startswith('{"mode": "graph-on",')
    ]
    if len(records) != 1 or records[0]["traced_calls"] != CALLS:
        raise ValueError("Expected one completed Graph ON hot-call fixture record")
    trace["fixture"] = records[0]
    return trace


def arm3_profile_gates(trace, heap, baseline_trace):
    gates = {}
    comparison = None
    if trace["status"] == "available":
        calls = trace["calls"]
        graph = trace["median_of_traced_calls"]["graph"]
        summed = graph["all"]["summed_ms"]
        gates = dict(
            zero_hot_pad_kernels=all(
                not call["full_predict"]["categories"]["padGemmDeconvFilterWeights"]["count"]
                for call in calls
            ),
            fewer_than_1380_graph_kernels=all(call["unique_graph_kernel_nodes"] < 1380 for call in calls),
            summed_graph_ms_below_11_68=summed < 11.68,
            no_observed_cuda_allocation_api_in_hot_ddim_loop=all(
                not call["cuda_allocation_api_calls_in_ddim_loop"] for call in calls
            ),
        )
        comparison = dict(arm3_median_graph_summed_ms=summed, historic_arm0_graph_summed_ms=11.68)
        if baseline_trace:
            arm0 = json.loads(baseline_trace.read_text())
            if not arm0.get("passed") or len(arm0["calls"]) != CALLS:
                raise ValueError("Expected five valid Arm0 hot calls for comparison")
            arm0_ms = arm0["median_of_traced_calls"]["graph"]["all"]["summed_ms"]
            comparison.update(
                arm0_median_graph_summed_ms=arm0_ms,
                arm3_minus_arm0_ms=summed - arm0_ms,
                arm0_trace_summary=str(baseline_trace),
            )
    gates["zero_observed_project_host_allocations"] = all(
        result["status"] == "available"
        and all(
            not any(
                origin.startswith("can_alloc_probe") or origin.startswith("libcan")
                for origin in window["by_origin_calls"]
            )
            for name, window in result["windows"].items()
            if name != "positive_control"
        )
        for result in heap.values()
    )
    return gates, comparison


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--arm", required=True, choices=("arm0", "arm1", "arm2", "arm3"))
    parser.add_argument("--unet-engine", required=True, type=Path)
    parser.add_argument("--plugin-library", type=Path)
    parser.add_argument("--expect-fusion", type=int, choices=(0, 250))
    parser.add_argument("--fusion-pattern", default=r"fused_gn", type=re.compile)
    parser.add_argument("--build-dir", type=Path, default=ROOT / "build/stage3")
    parser.add_argument("--output-dir", type=Path)
    parser.add_argument(
        "--baseline-trace-summary", type=Path, help="Fresh Arm0 trace summary to compare against Arm3"
    )
    parser.add_argument(
        "--summarize-only",
        action="store_true",
        help="Re-analyze this arm's existing raw traces using its original inputs",
    )
    args = parser.parse_args()
    args.build_dir = args.build_dir.resolve()
    args.unet_engine = args.unet_engine.resolve(strict=True)
    if args.plugin_library:
        args.plugin_library = args.plugin_library.resolve(strict=True)
    expected = (
        args.expect_fusion if args.expect_fusion is not None else (250 if args.arm in ("arm1", "arm2") else 0)
    )
    if args.arm == "arm3" and args.plugin_library:
        parser.error("Arm3 must run without --plugin-library")
    if expected and not args.plugin_library:
        parser.error("--plugin-library is required when fusion is expected")
    out = args.output_dir or ROOT / "results/can-stage5" / args.arm / "profile"
    out.mkdir(parents=True, exist_ok=True)
    checksums = {
        label: digest(path)
        for label, path in (("unet", args.unet_engine), ("vision", VISION), ("runtime_meta", META))
    }
    if args.plugin_library:
        checksums["plugin_library"] = digest(args.plugin_library)
    summary_path = out / "summary.json"
    if args.summarize_only and summary_path.is_file():
        previous = json.loads(summary_path.read_text())
        if previous.get("sha256") != checksums:
            parser.error("--summarize-only inputs differ from the existing evidence")
    database = out / "graph-on.sqlite"
    trace_collection = get_report(
        out / "graph-on.log",
        lambda: collect_trace(out, args),
        lambda: dict(status="available"),
        not args.summarize_only,
    )
    if trace_collection["status"] == "available":
        capture = get_report(
            out / "graph-on.log", None, lambda: dict(status="available", **capture_metrics(database)), False
        )
        trace = get_report(
            out / "graph-on.log",
            None,
            lambda: trace_report(out, capture, expected, args.fusion_pattern),
            False,
        )
    else:
        capture = trace = trace_collection
    heap = {}
    for mode in ("graph-off", "graph-on"):
        heap[mode] = get_report(
            out / f"heap-{mode}.log",
            lambda: collect_heap(out, args, mode),
            lambda: heap_metrics(out / f"heap-{mode}.tsv", args.plugin_library),
            not args.summarize_only,
        )
    write_json(out / "capture.json", capture)
    write_json(out / "trace-summary.json", trace)
    write_json(out / "heap-summary.json", heap)
    plugin_zero_alloc = None
    if args.plugin_library and all(result["status"] == "available" for result in heap.values()):
        plugin_zero_alloc = all(
            not window["plugin_origin_calls"]
            for result in heap.values()
            for name, window in result["windows"].items()
            if name != "positive_control"
        )
    passed = (
        trace.get("passed", False)
        and trace.get("capture_linkage_available", False)
        and capture.get("passed", False)
        and all(mode["status"] == "available" for mode in heap.values())
        and (not args.plugin_library or plugin_zero_alloc is True)
    )
    summary = dict(
        arm=args.arm,
        passed=passed,
        sha256=checksums,
        capture=capture["status"],
        trace=trace["status"],
        heap={key: value["status"] for key, value in heap.items()},
        zero_observed_plugin_host_allocations=plugin_zero_alloc,
    )
    if args.arm == "arm3":
        gates, comparison = arm3_profile_gates(trace, heap, args.baseline_trace_summary)
        passed = passed and all(gates.values())
        summary.update(passed=passed, gates=gates, graph_summed_ms_comparison=comparison)
    write_json(summary_path, summary)
    print(summary_path)
    return 0 if passed else 1


if __name__ == "__main__":
    raise SystemExit(main())
