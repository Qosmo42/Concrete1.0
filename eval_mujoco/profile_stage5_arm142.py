"""Record matched Stage 5 traces and attribute graph kernels to the upsampling path."""

import argparse
from collections import Counter
import json
from pathlib import Path
import re
import sqlite3
from statistics import median
from tempfile import TemporaryDirectory
from types import SimpleNamespace

from profile_stage5 import (
    CALLS,
    META,
    MS,
    ROOT,
    VISION,
    capture_metrics,
    collect_trace,
    digest,
    trace_report,
    write_json,
)


ARMS = ("arm1", "arm4", "arm2")
OUT = ROOT / "results/can-stage5/closedloop-arm142"
MODELS = ROOT / "artifacts/can-stage5"
BUILD = ROOT / "build/stage3"
PLUGIN = ROOT / "build/stage5/libcan_plugins.so"
TARGET = "/unet/up_modules.0.2/conv/ConvTranspose"
RAW = ("graph-on.sqlite", "graph-on.nsys-rep", "graph-on.log")


def configuration(arm):
    files = dict(
        unet=MODELS / arm / "noise_pred_net.engine",
        layers=MODELS / arm / "layers.json",
        runtime=next(BUILD.glob("can_native.*.so")),
        vision=VISION,
        runtime_meta=META,
        plugin_library=PLUGIN,
        golden=ROOT / "calibration/can-ddim10/golden.h5",
        fixture_script=ROOT / "eval_mujoco/profile_graph_can.py",
    )
    return dict(
        arm=arm,
        sha256={key: digest(path) for key, path in files.items()},
        fixture=dict(
            mode="graph-on", golden_row=43, gpu_rng_seed=4300000, warmup_calls=12, traced_calls=CALLS
        ),
        cuda_graph_trace="node",
    )


def record(arm, config, summarize_only):
    out = OUT / arm / "profile"
    if not out.exists():
        if summarize_only:
            raise FileNotFoundError(out)
        out.parent.mkdir(exist_ok=True, parents=True)
        args = SimpleNamespace(
            build_dir=BUILD, unet_engine=MODELS / arm / "noise_pred_net.engine", plugin_library=PLUGIN
        )
        with TemporaryDirectory(dir=out.parent) as tmp:
            stage = Path(tmp) / "profile"
            stage.mkdir()
            try:
                collect_trace(stage, args)
            except Exception:
                if (stage / RAW[-1]).exists():
                    print((stage / RAW[-1]).read_text()[-3000:])
                raise
            if config != configuration(arm):
                raise ValueError(f"{arm} inputs changed while profiling")
            write_json(
                stage / "run.json", dict(configuration=config, raw_sha256={f: digest(stage / f) for f in RAW})
            )
            stage.rename(out)
    manifest = json.loads((out / "run.json").read_text())
    if manifest["configuration"] != config or manifest["raw_sha256"] != {f: digest(out / f) for f in RAW}:
        raise ValueError(f"{arm} profile configuration or raw reports have changed")
    print(f"{arm} raw reports verified at {out}", flush=True)
    return out


CATEGORIES = (
    "core_main",
    "split_k",
    "weight_pad",
    "weight_dq",
    "activation_qdq",
    "reformat",
    "gather_fused",
    "shared_output",
)
CORE = ("core_main", "split_k")
MOVES = ("reformat", "gather_fused", "shared_output")
UPSTREAM = "/unet/up_modules.0.1/blocks.1/block/block.1/FusedGNAct"
DOWNSTREAM = "/unet/up_modules.1.0/blocks.0/block/block.1/FusedGNAct"


def inspector_window(layers):
    """Identify the two adjacent plugins and trace actual input edges from Concat_5."""
    plugins = [i for i, layer in enumerate(layers) if layer["LayerType"] == "PluginV3"]
    names = [layers[i]["Name"] for i in plugins]
    ordinal = names.index(UPSTREAM)
    if len(names) != 25 or names[ordinal + 1] != DOWNSTREAM:
        raise ValueError("Expected 25 plugin boundaries enclosing the upsampling path")
    indices = range(plugins[ordinal] + 1, plugins[ordinal + 1])
    [end] = [i for i in indices if "[ONNX Layer: /unet/Concat_5]" in layers[i]["Metadata"]]
    needed = {"/unet/Concat_5_output_0"}
    selected = set()
    for i in reversed(indices):
        if any(t["Name"] in needed for t in layers[i]["Outputs"]):
            selected.add(i)
            needed.update(t["Name"] for t in layers[i]["Inputs"])
    if end not in selected or not any(t["Name"] in needed for t in layers[plugins[ordinal]]["Outputs"]):
        raise ValueError("Disconnected Concat_5 and target input")
    records = []
    for i in indices:
        layer = layers[i]
        kind, info = layer["LayerType"], layer["Metadata"]
        if kind in ("NoOp", "Constant"):
            continue
        if i not in selected:
            category = "excluded"
        elif i == end:
            category = "shared_output"
        elif kind in ("gemm", "CaskGemmDeconvolution") and f"[ONNX Layer: {TARGET}]" in info:
            category = "core_main"
        elif kind == "Reformat":
            category = "reformat"
        elif TARGET + "__Lower/window" in info:
            category = "gather_fused"
        elif TARGET + "_DQweight" in info:
            category = "weight_dq"
        elif TARGET + "_Qactivation" in info or TARGET + "_DQactivation" in info:
            category = "activation_qdq"
        else:
            raise ValueError(f"Unknown target layer {i}: {info}")
        records.append(dict(index=i, category=category, **layer))
    return ordinal, records


def match_window(records, kernels):
    """Check every intervening launch, including unrelated condition and next-conv tactics."""
    matched = []
    for layer in records:
        kind, category = layer["LayerType"], layer["category"]
        if kind == "CaskGemmDeconvolution":
            # TRT exposes this as one tactic value, without individual kernel names.
            expected = [
                ("reformat", r"void nhwc_to_nhwcin_ker<.*"),
                ("weight_pad", r"void .*::padGemmDeconvFilterWeights<__half,.*"),
                ("core_main", r"sm\d+_xmma_gemm_f16f16_f16\w+_execute_kernel_trt"),
                ("split_k", r"sm\d+_xmma_gemm_f16f16_f16\w+_execute_split_k_kernel_trt"),
                ("reformat", r"void nhwuvk_to_npqk_ker<.*"),
            ]
        elif kind == "Reformat":
            expected = [(category, r"void (?:genericReformat::copyPackedKernel|cuInt8::nhwcTonchw)<.*")]
        else:
            tactic = re.escape(layer["TacticName"])
            expected = [(category, tactic if kind == "kgen" else tactic + "_execute_kernel_trt")]
        for group, pattern in expected:
            if len(matched) == len(kernels) or not re.fullmatch(pattern, kernels[len(matched)]):
                raise ValueError(
                    f"Cannot map Inspector layer {layer['index']} to {kernels[len(matched) :][:1]}"
                )
            matched.append((layer["index"], group))
    if len(matched) != len(kernels):
        raise ValueError("Unassigned kernels between plugin boundaries")
    return matched


def totals(rows):
    return dict(count=len(rows), summed_ms=sum(row["duration_ns"] for row in rows) / MS)


def target_metrics(db, call, ordinal, records):
    graph = db.execute(
        """SELECT k.start,k.end,k.deviceId,k.streamId,k.graphNodeId,s.value,original.start
        FROM CUPTI_ACTIVITY_KIND_KERNEL k JOIN StringIds s ON s.id=k.demangledName
        JOIN CUDA_GRAPH_NODE_EVENTS replay ON replay.graphNodeId=k.graphNodeId
        JOIN CUDA_GRAPH_NODE_EVENTS original ON original.graphNodeId=replay.originalGraphNodeId
        WHERE k.graphNodeId>0 AND k.correlationId=? ORDER BY k.start""",
        (call["graph_launch_correlation_id"],),
    ).fetchall()
    if (
        len(graph) != call["unique_graph_kernel_nodes"]
        or len({(r[2], r[3]) for r in graph}) != 1
        or any(a[6] >= b[6] for a, b in zip(graph, graph[1:]))
    ):
        raise ValueError("Expected one stream in the original capture order")
    graph = [r[:6] for r in graph]
    slices = [r for r in graph if r[-1].startswith("__myl_Slic_")]
    call["graph"]["categories"]["Myelin_Slic_prefix"] = dict(
        count=len(slices), summed_ms=sum(r[1] - r[0] for r in slices) / MS
    )
    nodes = []
    updates = [i for i, row in enumerate(graph) if "ddim_update" in row[-1]]
    if len(updates) != 10:
        raise ValueError("Expected ten iterations")
    for step, end in enumerate(updates):
        start = updates[step - 1] + 1 if step else 0
        plugins = [i for i in range(start, end) if "fused_gn" in graph[i][-1]]
        if len(plugins) != 25:
            raise ValueError("Plugin count changed")
        window = graph[plugins[ordinal] + 1 : plugins[ordinal + 1]]
        mapping = match_window(records, [r[-1] for r in window])
        for (index, group), (a, b, _, _, node, name) in zip(mapping, window):
            nodes.append(
                dict(
                    step=step,
                    inspector_index=index,
                    category=group,
                    graph_node_id=node,
                    kernel=name,
                    duration_ns=b - a,
                )
            )
    groups: dict[str, tuple[str, ...]] = {key: (key,) for key in CATEGORIES}
    groups.update(core=CORE, data_movement=MOVES, subgraph=CATEGORIES)
    call["target"] = {
        key: totals([r for r in nodes if r["category"] in subset]) for key, subset in groups.items()
    }
    call["target_window_nodes"] = nodes
    selected_ids = {r["graph_node_id"] for r in nodes if r["category"] in CATEGORIES}
    other = [r for r in graph if r[4] not in selected_ids]
    call["graph"]["categories"]["outside_target"] = dict(
        count=len(other), summed_ms=sum(r[1] - r[0] for r in other) / MS
    )
    counts = call["target"]
    if (
        counts["core_main"]["count"] != 10
        or counts["shared_output"]["count"] != 10
        or counts["weight_pad"]["count"] != call["graph"]["categories"]["padGemmDeconvFilterWeights"]["count"]
    ):
        raise ValueError("Target core, output or weight padding node count inconsistent")
    return [(r["graph_node_id"], r["kernel"], r["category"]) for r in nodes]


def analyze(arm, out, layers):
    database = out / "graph-on.sqlite"
    capture = dict(status="available", **capture_metrics(database))
    trace = trace_report(out, capture, 250, re.compile("fused_gn"))
    if not capture["passed"] or not trace["capture_linkage_available"] or not trace["passed"]:
        raise ValueError(f"Graph capture or replay checks failed: {capture} {trace['failed_checks']}")
    ordinal, records = inspector_window(layers)
    calls = trace["calls"]
    with sqlite3.connect(database.resolve().as_uri() + "?mode=ro", uri=True) as db:
        [(device, uuid)] = db.execute("""SELECT DISTINCT g.name, g.uuid FROM TARGET_INFO_GPU g
            JOIN CUPTI_ACTIVITY_KIND_KERNEL k ON g.id=k.deviceId WHERE k.graphNodeId>0""")
        trace.update(gpu=device, gpu_uuid="GPU-" + uuid)
        mappings = [target_metrics(db, call, ordinal, records) for call in calls]
    if any(mapping != mappings[0] for mapping in mappings):
        raise ValueError("Target graph node mapping changed between hot calls")
    names = list(dict.fromkeys(name for _, name, group in mappings[0] if group in CORE))
    if all(re.search(r"_gemm_e4m3f\d+_e4m3f\d+_", name) for name in names):
        precision = "FP8"
    elif all(re.search(r"_gemm_f16f\d+_f16f\d+_", name) for name in names):
        precision = "FP16"
    else:
        raise ValueError(f"Unidentified native multiply types: {names}")
    [core] = [r for r in records if r["category"] == "core_main"]
    expected_type = "CaskGemmDeconvolution" if arm == "arm1" else "gemm"
    if (
        precision != ("FP8" if arm == "arm2" else "FP16")
        or core["LayerType"] != expected_type
        or core["Inputs"][0]["Format/Datatype"] != ("FP8" if precision == "FP8" else "Half")
    ):
        raise ValueError(f"{arm} target tactic and precision requirements failed: {precision}, {core}")
    summary = trace["median_of_traced_calls"]
    summary["target"] = {
        key: {metric: median(c["target"][key][metric] for c in calls) for metric in values}
        for key, values in calls[0]["target"].items()
    }
    for key in ("Myelin_Slic_prefix", "outside_target"):
        summary["graph"][key] = {
            metric: median(c["graph"]["categories"][key][metric] for c in calls)
            for metric in ("count", "summed_ms")
        }
    trace["target"] = dict(
        node=TARGET,
        precision=precision,
        core_kernel_names=names,
        inspector_window=records,
        upstream_plugin=UPSTREAM,
        downstream_plugin=DOWNSTREAM,
        upstream_plugin_ordinal_zero_based=ordinal,
        attribution="Graph replay IDs linked to ddim_capture. Match all launches between consecutive "
        "plugins on the same stream in each step to Inspector tactics, including excluded layers. "
        "CaskGemmDeconvolution expands into input layout, pad, main, split-K and output layout.",
        scope="Follow Inspector edges backwards from Concat_5 to the preceding plugin, excluding the plugin. "
        "Include the entire shared Concat_5 and next Conv activation quantization kernel in every arm. "
        "Exclude the independent condition encoder and the following convolution.",
        inseparable="Gather, padding, transpose and activation quantization in a fused input kernel cannot "
        "be split. The output crop/transpose fused with Concat_5 and next activation quantization "
        "cannot be split. No time is imputed to any of these individual operations.",
        groups=dict(core=CORE, data_movement=MOVES, subgraph=CATEGORIES),
    )
    return capture, trace


def summarize(arm, out, config):
    layers = json.loads((MODELS / arm / "layers.json").read_text())["Layers"]
    capture, trace = analyze(arm, out, layers)
    wanted = dict(config["fixture"], native_module_sha256=config["sha256"]["runtime"])
    if any(trace["fixture"][k] != v for k, v in wanted.items()):
        raise ValueError(f"{arm} recorded a different fixture")
    trace.update(arm=arm, sha256=config["sha256"])
    write_json(out / "capture.json", capture)
    write_json(out / "trace-summary.json", trace)
    print(arm, trace["target"]["precision"], trace["median_of_traced_calls"]["target"])
    return trace["gpu_uuid"]


def outside_comparison(directories):
    """Compare whole launch groups, without assigning a repeated symbol to an ONNX layer."""
    arms = {}
    for arm, out in directories.items():
        calls = json.loads((out / "trace-summary.json").read_text())["calls"]
        times = []
        db_path = (out / "graph-on.sqlite").resolve().as_uri() + "?mode=ro"
        with sqlite3.connect(db_path, uri=True) as db:
            for call in calls:
                target = {
                    r["graph_node_id"] for r in call["target_window_nodes"] if r["category"] in CATEGORIES
                }
                durations, counts = Counter(), Counter()
                rows = db.execute(
                    """SELECT graphNodeId,end-start,s.value,gridX,gridY,gridZ,
                    blockX,blockY,blockZ,registersPerThread,staticSharedMemory,dynamicSharedMemory
                    FROM CUPTI_ACTIVITY_KIND_KERNEL k JOIN StringIds s ON k.demangledName=s.id
                    WHERE k.graphNodeId>0 AND k.correlationId=?""",
                    (call["graph_launch_correlation_id"],),
                )
                for node, elapsed, *attrs in rows:
                    if node not in target:
                        signature = tuple(attrs)
                        durations[signature] += elapsed
                        counts[signature] += 1
                other = call["graph"]["categories"]["outside_target"]
                if (
                    sum(counts.values()) != other["count"]
                    or sum(durations.values()) / MS != other["summed_ms"]
                    or (times and counts != times[0][0])
                ):
                    raise ValueError("Unstable non-target launch signature or timing mismatch")
                times.append((counts, durations))
        arms[arm] = times
    signatures = sorted(set().union(*(times[0][0] for times in arms.values())))
    common = {s for s in signatures if len({times[0][0][s] for times in arms.values()}) == 1}
    result = {}
    for key, group in (("same_launch_and_count", common), ("other", set(signatures) - common)):
        result[key] = {
            arm: dict(
                count=sum(times[0][0][s] for s in group),
                summed_ms=median(sum(d[s] for s in group) / MS for _, d in times),
            )
            for arm, times in arms.items()
        }
    result["signatures"] = [
        dict(
            kernel=s[0],
            grid=s[1:4],
            block=s[4:7],
            registers=s[7],
            static_bytes=s[8],
            dynamic_bytes=s[9],
            same_launch_and_count=s in common,
            arms={
                arm: dict(count=times[0][0][s], summed_ms=median(d[s] / MS for _, d in times))
                for arm, times in arms.items()
            },
        )
        for s in signatures
    ]
    write_json(OUT / "outside-target.json", result)


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    modes = cli.add_mutually_exclusive_group()
    modes.add_argument("--collect-only", action="store_true")
    modes.add_argument("--summarize-only", action="store_true")
    args = cli.parse_args()
    configs = {arm: configuration(arm) for arm in ARMS}
    directories = {arm: record(arm, config, args.summarize_only) for arm, config in configs.items()}
    if not args.collect_only:
        if len({summarize(arm, out, configs[arm]) for arm, out in directories.items()}) != 1:
            raise ValueError("Traces recorded on different GPUs")
        outside_comparison(directories)


if __name__ == "__main__":
    main()
