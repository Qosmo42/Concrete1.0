"""Match engine inspector records to ONNX weighted operators and report native arithmetic evidence."""

import argparse
import csv
import hashlib
import json
import math
from pathlib import Path
import re


def digest(path):
    h = hashlib.sha256()
    with path.open("rb") as f:
        while block := f.read(8 << 20):
            h.update(block)
    return h.hexdigest()


def measure(directory):
    graph = json.loads((directory / "graph.json").read_text())
    layers = json.loads((directory / "layers.json").read_text())["Layers"]
    target = graph["dtype"]
    pattern = r"fp8|e4m3|f8f8" if target == "fp8" else r"int8|i8(?:i8|f32_i8|f16_i8)|s8s8|u8i8|i8i4"
    rows = []
    for w in graph["nodes"]:
        ops = [
            layer
            for layer in layers
            if layer.get("LayerType", "") not in ("NoOp", "Reformat", "Shuffle")
            and (f"[ONNX Layer: {w['name']}]" in layer.get("Metadata", "") or layer["Name"] == w["name"])
        ]
        linear = [
            layer
            for layer in ops
            if (
                "conv" in layer["LayerType"].lower()
                or "gemm" in layer["LayerType"].lower()
                or any(term in layer.get("TacticName", "").lower() for term in ("gemm", "fprop", "deconv"))
            )
        ]
        evidence = []
        for layer in linear:
            datatype = [i.get("Format/Datatype", "") for i in layer.get("Inputs", [])]
            weight_type = layer.get("Weights", {}).get("Type", "")
            tactic = layer.get("TacticName", "")
            if re.search(pattern, tactic, re.I):
                evidence.append("tactic")
            elif re.search(pattern, " ".join(datatype), re.I) and re.search(pattern, weight_type, re.I):
                evidence.append("activation+weight")
        rows.append(
            dict(
                name=w["name"],
                op=w["op"],
                qdq=w["quantized"],
                weight_elements=math.prod(w["shape"]),
                identified_weighted_layers=len(linear),
                native_8bit=bool(evidence),
                evidence="|".join(evidence),
                tactic="|".join(layer.get("TacticName", "") for layer in linear),
                implementation="|".join(layer["LayerType"] for layer in linear),
                inputs="|".join(
                    str([i.get("Format/Datatype", "") for i in layer.get("Inputs", [])]) for layer in linear
                ),
                weights="|".join(layer.get("Weights", {}).get("Type", "") for layer in linear),
            )
        )
    with (directory / "precision.csv").open("w", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=rows[0])
        writer.writeheader()
        writer.writerows(rows)
    plan = directory / "noise_pred_net.engine"
    important = sorted(rows, key=lambda x: -x["weight_elements"])[:8]
    report = dict(
        engine_sha256=digest(plan),
        bytes=plan.stat().st_size,
        weight_operators=len(rows),
        qdq_weight_ops=sum(r["qdq"] for r in rows),
        weighted_layers_with_native_evidence=sum(r["native_8bit"] for r in rows),
        fraction_weights_with_native_evidence=sum(r["weight_elements"] for r in rows if r["native_8bit"])
        / sum(r["weight_elements"] for r in rows),
        top_8_weighted_nodes_native=sum(r["native_8bit"] for r in important),
        top_8_weighted_nodes=[r["name"] for r in important],
        detailed_csv="precision.csv",
        source="engine inspector tactic name or both quantized input and quantized weights of the weighted layer",
    )
    (directory / "engine_audit.json").write_text(json.dumps(report, indent=2) + "\n")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("directory", type=Path)
    measure(p.parse_args().directory)
