"""Audit Stage 5 compiled plugin nodes, native FP8 tactics and deconvolution lowering."""

import argparse
from collections import Counter, defaultdict
import csv
import json
import math
from pathlib import Path
import re

import numpy as np
import onnx
from onnx import helper, numpy_helper

from stage4_engine_audit import digest
from stage5_fuse_onnx import SOURCE, TARGET

ROOT = Path(__file__).resolve().parents[1]
FP8 = re.compile(r"fp8|e4m3|f8f8", re.I)


def layer_nodes(layer):
    return set(re.findall(r"\[ONNX Layer: ([^\]]+)\]", layer.get("Metadata", ""))) | {layer["Name"]}


def index_layers(layers):
    by_node = defaultdict(list)
    for layer in layers:
        for node in layer_nodes(layer):
            by_node[node].append(layer)
    return by_node


def is_plugin(layer):
    return "plugin" in layer["LayerType"].lower()


def layer_record(layer):
    keys = ("Name", "LayerType", "TacticName", "Inputs", "Outputs", "Weights")
    return {key: layer[key] for key in keys if key in layer}


def weighted_evidence(layers):
    linear = [
        layer
        for layer in layers
        if re.search(r"conv|gemm|matmul", layer["LayerType"], re.I)
        or re.search(r"gemm|fprop|deconv", layer.get("TacticName", ""), re.I)
    ]
    native = []
    for layer in linear:
        formats = " ".join(t.get("Format/Datatype", "") for t in layer.get("Inputs", []))
        if FP8.search(layer.get("TacticName", "")):
            native.append({"source": "tactic", **layer_record(layer)})
        elif FP8.search(formats) and FP8.search(layer.get("Weights", {}).get("Type", "")):
            native.append({"source": "activation and weights", **layer_record(layer)})
    return dict(layers=[layer_record(layer) for layer in linear], fp8=native)


def surrounding(layers, plugin):
    by_input, by_output = defaultdict(list), defaultdict(list)
    for layer in layers:
        for tensor in layer.get("Inputs", []):
            by_input[tensor["Name"]].append(layer)
        for tensor in layer.get("Outputs", []):
            by_output[tensor["Name"]].append(layer)

    neighbors = {}
    for field, mapping, direction in (("Inputs", by_output, "upstream"), ("Outputs", by_input, "downstream")):
        queue = [layer for t in plugin.get(field, []) for layer in mapping[t["Name"]]]
        neighbors[direction] = {}
        while queue:
            layer = queue.pop()
            name = layer["Name"]
            if name in neighbors[direction]:
                continue
            neighbors[direction][name] = layer_record(layer)
            if layer["LayerType"] == "Reformat":
                queue.extend(other for tensor in layer.get(field, []) for other in mapping[tensor["Name"]])
    return {direction: list(records.values()) for direction, records in neighbors.items()}


def check_lowering(directory, model, original):
    nodes = {n.name: n for n in model.graph.node}
    old = {n.name: n for n in original.graph.node}
    before = old[TARGET]
    after = nodes[TARGET]
    if after.op_type == "ConvTranspose":
        return {"kind": after.op_type, "matches_original": before == after}

    init = {t.name: t for t in model.graph.initializer}
    old_init = {t.name: t for t in original.graph.initializer}
    attributes = {a.name: helper.get_attribute_value(a) for a in before.attribute}
    (stride,) = attributes["strides"]
    pad, right_pad = attributes["pads"]
    (kernel,) = attributes["kernel_shape"]
    prefix = TARGET + "__Lower/"
    dq = nodes[TARGET + "_DQweight"]
    old_dq = old[dq.name]
    q = nodes[TARGET + "_Qactivation"]
    old_q = old[q.name]
    dequant = nodes[TARGET + "_DQactivation"]
    source_weight = old_init[old_dq.input[0]]
    cin, cout, _ = source_weight.dims
    length = 4
    output = (length - 1) * stride - pad - right_pad + kernel
    taps = np.arange(output)[:, None] + pad - np.arange(kernel)
    indices = np.where((taps % stride == 0) & (taps >= 0) & (taps // stride < length), taps // stride, length)

    def constant(suffix):
        return numpy_helper.to_array(init[prefix + suffix])

    def contents(tensor, root):
        info = {e.key: e.value for e in tensor.external_data}
        if info:
            with (root / info["location"]).open("rb") as stream:
                stream.seek(int(info["offset"]))
                return stream.read(int(info["length"]))
        return tensor.raw_data or tensor.SerializeToString()

    lowering_path = ("to_NLC", "to_LC", "append_zero", "window", "flatten_window", "align_MK")
    lowering_nodes = [nodes[prefix + suffix] for suffix in lowering_path]
    post_nodes = [nodes[prefix + suffix] for suffix in ("crop_output", "to_CL", "to_NCL")]
    resulting_weight = init[dq.input[0]]
    original_bytes = contents(source_weight, SOURCE.parent)
    new_bytes = contents(resulting_weight, directory)
    expected_codes = np.frombuffer(original_bytes, np.uint8).reshape(cin, cout, kernel)
    expected_codes = expected_codes.transpose(1, 2, 0).copy()
    checks = dict(
        operation=after.op_type == "Gemm",
        preprocessing_wiring=(
            lowering_nodes[0].input[0] == old_q.input[0]
            and all(
                successor.input[0] == predecessor.output[0]
                for predecessor, successor in zip(lowering_nodes, lowering_nodes[1:])
            )
        ),
        postprocessing_wiring=all(
            successor.input[0] == predecessor.output[0]
            for predecessor, successor in zip([after, *post_nodes], post_nodes)
        ),
        activation_qdq_after_padding=(
            q.input[0] == nodes[prefix + "align_MK"].output[0]
            and dequant.input[0] == q.output[0]
            and after.input[0] == dequant.output[0]
        ),
        transposed_B=any(a.name == "transB" and a.i == 1 for a in after.attribute),
        zero_row_padding=nodes[prefix + "append_zero"].op_type == "Pad"
        and np.array_equal(constant("zero_row_pads"), [0, 0, 1, 0]),
        gather_valid_times=nodes[prefix + "window"].op_type == "Gather"
        and np.array_equal(constant("time_indices"), indices),
        aligned_work_shape=np.array_equal(constant("MK"), [output, kernel * cin])
        and np.array_equal(constant("tensorcore_pads"), [0, 0, 16 - output, 0]),
        crop_and_restore_output=(
            nodes[prefix + "crop_output"].op_type == "Slice"
            and np.array_equal(constant("start"), [0, 0])
            and np.array_equal(constant("end"), [output, cout])
            and np.array_equal(constant("axes"), [0, 1])
            and np.array_equal(constant("NCL"), [1, cout, output])
            and list(nodes[prefix + "to_NCL"].output) == list(before.output)
        ),
        fp8_weight_codes=(
            source_weight.data_type == resulting_weight.data_type
            and list(resulting_weight.dims) == [cout, kernel * cin]
            and new_bytes == expected_codes.tobytes()
        ),
        output_channel_scale=any(a.name == "axis" and a.i == 0 for a in dq.attribute),
        frozen_bias_and_scales=(
            contents(init[after.input[2]], directory) == contents(old_init[before.input[2]], SOURCE.parent)
            and all(
                contents(init[new], directory) == contents(old_init[prev], SOURCE.parent)
                for new, prev in zip([*q.input[1:], *dq.input[1:]], [*old_q.input[1:], *old_dq.input[1:]])
            )
        ),
    )
    return {
        "kind": after.op_type,
        "source_attributes": attributes,
        "output_length": output,
        "weight_matrix": list(resulting_weight.dims),
        "checks": checks,
        "matches_original": all(checks.values()),
    }


def run(arm):
    directory = ROOT / "artifacts/can-stage5" / arm
    output = ROOT / "results/can-stage5" / arm
    output.mkdir(parents=True, exist_ok=True)
    model_path = directory / "noise_pred_net.onnx"
    baseline = SOURCE.parent
    model = onnx.load(model_path, load_external_data=False)
    original = onnx.load(SOURCE, load_external_data=False)
    onnx_plugins = {
        n.name for n in model.graph.node if n.op_type == "FusedGNAct" or n.domain == "trt.plugins"
    }
    inspector = directory / "layers.json"
    layers = json.loads(inspector.read_text())["Layers"]
    reference = json.loads((baseline / "layers.json").read_text())["Layers"]
    plugin_layers = [layer for layer in layers if is_plugin(layer)]
    sites = []
    for layer in plugin_layers:
        surrounding_layers = surrounding(layers, layer)
        sites.append(
            dict(
                onnx_nodes=sorted(onnx_plugins & layer_nodes(layer)),
                **layer_record(layer),
                **surrounding_layers,
            )
        )
    matched_plugins = [name for site in sites for name in site["onnx_nodes"]]
    weights = json.loads((baseline / "graph.json").read_text())["nodes"]
    heavy = sorted(weights, key=lambda node: -math.prod(node["shape"]))[:8]
    baseline_index = index_layers(reference)
    candidate_index = index_layers(layers)
    comparisons = {}
    for node in weights:
        name = node["name"]
        comps = {
            "arm0": weighted_evidence(baseline_index[name]),
            arm: weighted_evidence(candidate_index[name]),
        }
        comparisons[name] = comps
    with (output / "layer_comparison.csv").open("w", newline="") as stream:
        writer = csv.writer(stream)
        writer.writerow(
            [
                "onnx_name",
                "weight_elements",
                "arm0_fp8",
                f"{arm}_fp8",
                "arm0_layers",
                f"{arm}_layers",
                "arm0_tactics",
                f"{arm}_tactics",
            ]
        )
        for node in weights:
            name = node["name"]
            a, b = (comparisons[name][variant] for variant in ("arm0", arm))
            writer.writerow(
                [
                    name,
                    math.prod(node["shape"]),
                    bool(a["fp8"]),
                    bool(b["fp8"]),
                    *("|".join(layer["LayerType"] for layer in m["layers"]) for m in (a, b)),
                    *("|".join(layer.get("TacticName", "") for layer in m["layers"]) for m in (a, b)),
                ]
            )

    lowering = check_lowering(directory, model, original)
    plan_name = "noise_pred_net.engine"
    byte_counts = {"arm0": (baseline / plan_name).stat().st_size, arm: (directory / plan_name).stat().st_size}
    heavy_fp8 = {n["name"]: comparisons[n["name"]][arm]["fp8"] for n in heavy}
    target = comparisons[TARGET]
    fp8_counts = {
        variant: sum(bool(comp[variant]["fp8"]) for comp in comparisons.values()) for variant in ("arm0", arm)
    }
    expected_target = "ConvTranspose" if arm == "arm1" else "Gemm"
    plugins_match = len(plugin_layers) == len(onnx_plugins) == 25 and (
        Counter(matched_plugins) == Counter(onnx_plugins)
    )
    gates = dict(
        actual_plugin_nodes=(not plugin_layers and not onnx_plugins) if arm == "arm3" else plugins_match,
        heavy_native_fp8=all(heavy_fp8.values()),
        target_onnx=lowering["matches_original"] and lowering["kind"] == expected_target,
    )
    if arm in ("arm2", "arm3"):
        gates["target_native_fp8"] = bool(target[arm]["fp8"])
    if arm == "arm3":
        gates["weighted_native_fp8"] = len(weights) == 49 and fp8_counts[arm] >= 37
        gates["engine_size"] = byte_counts[arm] <= 270_000_000
        records = [layer_record(layer) for layer in layers]
        with (output / "layers.csv").open("w", newline="") as stream:
            fields = ("Name", "LayerType", "TacticName", "Inputs", "Outputs", "Weights")
            writer = csv.DictWriter(stream, fieldnames=fields)
            writer.writeheader()
            for record in records:
                writer.writerow(
                    {
                        key: json.dumps(value) if isinstance(value, (list, dict)) else value
                        for key, value in record.items()
                    }
                )
    report = dict(
        arm=arm,
        passed=all(gates.values()),
        gates=gates,
        source_sha256={
            str(path.relative_to(ROOT)): digest(path)
            for path in (
                inspector,
                model_path,
                directory / "noise_pred_net.data",
                SOURCE,
                baseline / "layers.json",
                baseline / plan_name,
                directory / plan_name,
            )
        },
        engine_bytes=byte_counts,
        engine_byte_delta=byte_counts[arm] - byte_counts["arm0"],
        layer_counts={
            "arm0": Counter(layer["LayerType"] for layer in reference),
            arm: Counter(layer["LayerType"] for layer in layers),
        },
        plugin_count=len(plugin_layers),
        plugins=sites,
        reformats_at_plugin_boundaries={
            direction: sorted(
                {
                    neighbor["Name"]
                    for site in sites
                    for neighbor in site[direction]
                    if neighbor["LayerType"] == "Reformat"
                }
            )
            for direction in ("upstream", "downstream")
        },
        heavy_native_fp8_count=sum(map(bool, heavy_fp8.values())),
        heavy_native_fp8=heavy_fp8,
        target=TARGET,
        target_lowering=lowering,
        target_layers=target,
        weighted_fp8_counts=fp8_counts,
        detailed_csv="layer_comparison.csv",
    )
    (output / "engine_audit.json").write_text(json.dumps(report, indent=2, allow_nan=False) + "\n")
    print(arm, "gates", gates, "engine bytes", byte_counts, "report", output / "engine_audit.json")
    if not report["passed"]:
        raise SystemExit(1)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("arm", choices=("arm1", "arm2", "arm3"))
    run(cli.parse_args().arm)
