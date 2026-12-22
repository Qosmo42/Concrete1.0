"""Cross-check the three serialized plans against trtexec exports, ONNX and graph replays."""

import csv
import ctypes
import json
from importlib import import_module
import math
import re
from collections import Counter

import onnx

from stage5_arm4 import BASE, DST, NAME, export
from stage5_engine_audit import index_layers, is_plugin, layer_nodes, weighted_evidence
from stage5_fuse_onnx import ROOT, SOURCE, TARGET, file_hash

ARMS = ("arm1", "arm4", "arm2")
OUT = ROOT / "results/can-stage5/arm4"
RUN = OUT.parent / "closedloop-arm142"
PLUGIN = ROOT / "build/stage5/libcan_plugins.so"


def read(path):
    return json.loads(path.read_text())


def frozen_diff():
    """Check by name since the original GraphSurgeon exports sort independent nodes."""
    a, b = (onnx.load(BASE / arm / NAME).graph for arm in ("arm1", "arm2"))
    result = {}
    for field, expected in (
        ("node", {TARGET, TARGET + "_Qactivation", TARGET + "_DQweight"}),
        ("initializer", {"s4_733_wq"}),
        ("value_info", set()),
        ("input", set()),
        ("output", set()),
    ):
        before, after = ({x.name: x for x in getattr(g, field)} for g in (a, b))
        changed = {name for name, obj in before.items() if after.get(name) != obj}
        added = set(after) - set(before)
        if (
            changed != expected
            or not set(before) <= set(after)
            or any(not name.startswith(TARGET + "__Lower/") for name in added)
            or len(before) != len(getattr(a, field))
            or len(after) != len(getattr(b, field))
        ):
            raise ValueError(f"Unexpected frozen ONNX delta in {field}")
        result[field] = dict(
            unchanged=len(before) - len(changed), changed=sorted(changed), added=sorted(added)
        )
    return result


def inspect(engine_path):
    trt = import_module("tensorrt")

    logger = trt.Logger(trt.Logger.ERROR)
    with trt.Runtime(logger) as runtime:
        engine = runtime.deserialize_cuda_engine(engine_path.read_bytes())
        if (
            not engine
            or engine.num_aux_streams
            or engine.profiling_verbosity != trt.ProfilingVerbosity.DETAILED
        ):
            raise RuntimeError(f"Unexpected plan configuration at {engine_path}")
        inspector = engine.create_engine_inspector()
        info = inspector.get_engine_information(trt.LayerInformationFormat.JSON)
        return json.loads(info)["Layers"]


def signature(layer):
    # Ignore volatile Myelin group numbers and tensor identifiers. Preserve
    # actual tactic hashes, ONNX fusion membership and physical I/O layouts.
    nodes = sorted(re.findall(r"\[ONNX Layer: ([^\]]+)\]", layer.get("Metadata", "")))

    def ports(key):
        return [(t["Dimensions"], t["Format/Datatype"]) for t in layer.get(key, [])]

    return dict(
        kind=layer["LayerType"],
        nodes=nodes,
        fallback="" if nodes else re.sub(r"_myl\d+_\d+$", "", layer["Name"]),
        tactic=layer.get("TacticName", layer.get("TacticValue")),
        inputs=ports("Inputs"),
        outputs=ports("Outputs"),
    )


def differences(rows, left, right):
    def unmatched(a, b):
        deficit = Counter(x["signature"] for x in rows[a]) - Counter(x["signature"] for x in rows[b])
        result = []
        for row in rows[a]:
            if deficit[row["signature"]]:
                result.append(row)
                deficit[row["signature"]] -= 1
        return result

    return {arm: unmatched(arm, other) for arm, other in ((left, right), (right, left))}


def audit(arm, weights, heavy):
    folder = BASE / arm
    hashes = {
        f: file_hash(folder / f)
        for f in (NAME, "noise_pred_net.data", "noise_pred_net.engine", "layers.json")
    }
    onnx.checker.check_model(str(folder / NAME))
    model = onnx.load(folder / NAME, load_external_data=False)
    rewrite = read(folder / "rewrite_audit.json")
    if (hashes[NAME], hashes["noise_pred_net.data"]) != (rewrite["model_sha256"], rewrite["data_sha256"]):
        raise ValueError(f"ONNX or external data changed at {folder}")
    live = inspect(folder / "noise_pred_net.engine")
    layers = read(folder / "layers.json")["Layers"]
    if live != layers:
        raise ValueError(
            f"Deserialized Inspector differs from layers.json at {arm}: "
            f"{len(live)} vs {len(layers)}, "
            f"{next(((i, a, b) for i, (a, b) in enumerate(zip(live, layers)) if a != b), None)}"
        )
    profile = RUN / arm / "profile"
    trace = read(profile / "trace-summary.json")
    config = read(profile / "run.json")["configuration"]["sha256"]
    nodes = {n.name: n for n in model.graph.node}
    plugins = {n.name for n in nodes.values() if n.op_type == "FusedGNAct"}
    compiled = [layer for layer in live if is_plugin(layer)]
    index = index_layers(live)
    weighted = {n["name"]: weighted_evidence(index[n["name"]]) for n in weights}
    native = sorted(name for name, evidence in weighted.items() if evidence["fp8"])
    [target] = [layer for layer in index[TARGET] if layer["LayerType"] in ("gemm", "CaskGemmDeconvolution")]
    names = trace["target"]["core_kernel_names"]
    t = target.get("TacticName", "")
    prec = "FP8" if arm == "arm2" else "FP16"
    kernel_token = "_gemm_e4m3" if arm == "arm2" else "_gemm_f16f16_"
    checks = dict(
        live_inspector_matches_export=live == layers,
        trace_inputs=config["unet"] == hashes["noise_pred_net.engine"]
        and config["layers"] == hashes["layers.json"]
        and config["plugin_library"] == file_hash(PLUGIN),
        onnx_op=nodes[TARGET].op_type == ("ConvTranspose" if arm == "arm1" else "Gemm"),
        all_plugins=len(plugins) == len(compiled) == 25
        and Counter(n for layer in compiled for n in layer_nodes(layer) & plugins) == Counter(plugins),
        heavy_fp8=len(heavy) == 8 and heavy <= set(native),
        target_precision=trace["target"]["precision"] == prec
        and bool(names)
        and all(kernel_token in n for n in names)
        and target["Inputs"][0]["Format/Datatype"] == ("FP8" if arm == "arm2" else "Half"),
        native_tactic=(
            target["LayerType"] == "CaskGemmDeconvolution"
            and bool(target["TacticValue"])
            and target["Inputs"][1]["Format/Datatype"] == "Half"
            if arm == "arm1"
            else target["LayerType"] == "gemm"
            and kernel_token in t
            and any(n.startswith(t) for n in names)
            and target["Inputs"][0]["Dimensions"] == [16, 4096]
            and target["Outputs"][0]["Dimensions"] == [16, 1024]
        ),
        graph=trace["passed"]
        and trace["capture_linkage_available"]
        and len(trace["calls"]) == 5
        and all(
            c["target"]["core_main"]["count"] == 10
            and c["graph"]["categories"]["padGemmDeconvFilterWeights"]["count"]
            == (10 if arm == "arm1" else 0)
            for c in trace["calls"]
        ),
    )
    scope = {
        layer["index"] for layer in trace["target"]["inspector_window"] if layer["category"] != "excluded"
    }
    rows = [
        dict(
            arm=arm,
            index=i,
            target_path=i in scope,
            layer=layer["Name"],
            kind=layer["LayerType"],
            signature=json.dumps(signature(layer), sort_keys=True),
        )
        for i, layer in enumerate(live)
    ]
    report = dict(
        checks=checks,
        sha256=hashes,
        bytes=(folder / "noise_pred_net.engine").stat().st_size,
        layer_counts=Counter(layer["LayerType"] for layer in live),
        plugin_count=len(compiled),
        heavy_fp8=sorted(heavy & set(native)),
        native_fp8=native,
        target=target,
        precision=prec,
        kernels=names,
        pad_count=trace["median_of_traced_calls"]["target"]["weight_pad"]["count"],
    )
    return report, rows, weighted


def main():
    OUT.mkdir(exist_ok=True, parents=True)
    export(DST)
    plugin = ctypes.CDLL(str(PLUGIN), mode=ctypes.RTLD_GLOBAL)
    weights = read(SOURCE.parent / "graph.json")["nodes"]
    heavy = {n["name"] for n in sorted(weights, key=lambda n: -math.prod(n["shape"]))[:8]}
    reports, rows, weighted = {}, {}, {}
    for arm in ARMS:
        reports[arm], rows[arm], weighted[arm] = audit(arm, weights, heavy)
        print(arm, reports[arm]["checks"], len(reports[arm]["native_fp8"]), flush=True)
    del plugin
    with (OUT / "layer_comparison.csv").open("w", newline="") as stream:
        writer = csv.writer(stream)
        writer.writerow(
            [
                "onnx_node",
                "weight_elements",
                *[f"{arm}_{key}" for arm in ARMS for key in ("fp8", "tactics", "formats")],
            ]
        )
        for w in weights:
            data = []
            for arm in ARMS:
                ev = weighted[arm][w["name"]]
                data.extend(
                    [
                        bool(ev["fp8"]),
                        "|".join(layer.get("TacticName", "") or layer["LayerType"] for layer in ev["layers"]),
                        json.dumps([signature(layer)["inputs"] for layer in ev["layers"]]),
                    ]
                )
            writer.writerow([w["name"], math.prod(w["shape"]), *data])
    with (OUT / "all_layers.csv").open("w", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=list(rows["arm1"][0]))
        writer.writeheader()
        for arm in ARMS:
            writer.writerows(rows[arm])
    non_target = {a: [layer for layer in rows[a] if not layer["target_path"]] for a in ARMS}
    diffs = {
        f"{a}_vs_{b}": differences(non_target, a, b)
        for a, b in (("arm1", "arm4"), ("arm4", "arm2"), ("arm1", "arm2"))
    }
    same = all(
        set(r["native_fp8"]) - {TARGET} == set(reports["arm1"]["native_fp8"]) - {TARGET}
        for r in reports.values()
    )
    passed = same and all(all(r["checks"].values()) for r in reports.values())
    output = dict(
        passed=passed,
        same_other_fp8=same,
        plugin_sha256=file_hash(PLUGIN),
        arms=reports,
        frozen_arm1_to_arm2=frozen_diff(),
        arm2_to_arm4=read(DST / "rewrite_audit.json"),
        non_target_changes=diffs,
        comparison="Multiset differences of compiled layers outside the "
        "profiled path. Signature includes ONNX membership, tactic, shapes and formats. Unmatched "
        "entries on both sides may represent the same operation with a different tactic or grouping.",
    )
    (OUT / "engine_audit.json").write_text(json.dumps(output, indent=2, allow_nan=False) + "\n")
    if not passed:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
