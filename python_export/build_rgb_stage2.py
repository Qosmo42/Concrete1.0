"""Extract the Can policy's two RGB branches and compile an FP16 TensorRT encoder."""

import argparse
import hashlib
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

import numpy as np
import onnx
from onnx import TensorProto, helper, numpy_helper

ROOT = Path(__file__).resolve().parents[1]
CAMERAS = ("agentview_image", "robot0_eye_in_hand_image")
PROPRIO = ("robot0_eef_pos", "robot0_eef_quat", "robot0_gripper_qpos")


def sha256(path):
    h = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(4 << 20), b""):
            h.update(block)
    return h.hexdigest()


def export(source, checkpoint, stage):
    # Source graph and external initializers are the verified fixed-shape Can export.
    source_hash = sha256(source / "vision_encoder.onnx")
    artifact_hashes = {
        name: digest
        for digest, name in (line.split() for line in (source / "SHA256SUMS").read_text().splitlines())
    }
    for name in ("vision_encoder.onnx", "vision_encoder.data", "runtime_meta.json"):
        if sha256(source / name) != artifact_hashes[name]:
            raise ValueError(f"Corrupt source artifact: {name}")
    model = onnx.load(source / "vision_encoder.onnx")
    g = model.graph
    producer = {output: node for node in g.node for output in node.output}
    view = producer[g.output[0].name]
    concat = producer[view.input[0]]
    if (
        view.op_type != "Reshape"
        or concat.op_type != "Concat"
        or len(concat.input) != 5
        or [i.name for i in g.input] != list(CAMERAS + PROPRIO)
    ):
        raise ValueError("Expected the original two-vision / three-state Can encoder")
    names = {i.name for i in g.input}

    def ancestors(outputs):
        needed = set(outputs)
        nodes = []
        for n in reversed(g.node):
            if any(o in needed for o in n.output):
                needed.update(n.input)
                nodes.append(n)
        return needed, nodes[::-1]

    for i, key in enumerate(CAMERAS + PROPRIO):
        needed, _ = ancestors([concat.input[i]])
        if needed & names != {key}:
            raise ValueError(f"Feature group {i} does not originate solely from {key}")
    rgb_terms = list(concat.input[:2])
    needed, nodes = ancestors(rgb_terms)
    shape = numpy_helper.from_array(np.array([1, 2, 128], np.int64), "rgb_shape")
    nodes.extend(
        [
            helper.make_node("Concat", rgb_terms, ["rgb_by_frame"], axis=-1, name="ConcatRgb"),
            helper.make_node("Reshape", ["rgb_by_frame", "rgb_shape"], ["rgb_features"], name="RgbHistory"),
        ]
    )
    initializers = {i.name: i for i in g.initializer}
    rgb_graph = helper.make_graph(
        nodes,
        "can_rgb_encoder",
        [i for i in g.input if i.name in CAMERAS],
        [helper.make_tensor_value_info("rgb_features", TensorProto.FLOAT, [1, 2, 128])],
        [v for k, v in initializers.items() if k in needed] + [shape],
    )
    rgb_model = helper.make_model(rgb_graph, opset_imports=model.opset_import, ir_version=model.ir_version)
    onnx_file = stage / "vision_rgb.onnx"
    onnx.save_model(
        rgb_model,
        onnx_file,
        save_as_external_data=True,
        all_tensors_to_one_file=True,
        location="vision_rgb.data",
        size_threshold=1024,
    )
    onnx.checker.check_model(str(onnx_file))

    meta = json.loads((source / "runtime_meta.json").read_text())
    if sha256(checkpoint) != meta["checkpoint_sha256"]:
        raise ValueError("EMA SHA differs from source runtime metadata")
    # Only artifact preparation reads PyTorch. Runtime and regression paths read JSON.
    import torch

    state = torch.load(checkpoint, weights_only=True, mmap=True, map_location="cpu")["ema_model"]
    for parameter in ("scale", "offset"):
        values = []
        for key in PROPRIO:
            name = f"normalizer.params_dict.{key}.{parameter}"
            value = state[name].numpy()
            if value.dtype != np.float32:
                raise ValueError(f"Expected float32 parameter {name}")
            np.testing.assert_array_equal(value, numpy_helper.to_array(initializers[name]))
            values.extend(value.tolist())
        if len(values) != 9:
            raise ValueError(f"Incorrect {parameter} dimensions")
        meta[f"proprio_{parameter}"] = values
    meta.update(
        proprio_order=list(PROPRIO),
        rgb_order=list(CAMERAS),
        rgb_output_name="rgb_features",
        rgb_output_shape=[1, 2, 128],
        source_vision_onnx_sha256=source_hash,
    )
    (stage / "runtime_meta.json").write_text(json.dumps(meta, indent=2) + "\n")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=ROOT / "artifacts/can-onnx")
    parser.add_argument("--checkpoint", type=Path, default=ROOT / "data/can/ema_model.pt")
    parser.add_argument("--out", type=Path, default=ROOT / "artifacts/can-stage2")
    args = parser.parse_args()
    if args.out.exists():
        parser.error("Choose a fresh --out or reuse the existing artifact directory")
    args.out.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=args.out.parent) as tmp:
        stage = Path(tmp).resolve() / "encoder"
        stage.mkdir()
        export(args.source, args.checkpoint, stage)
        cmd = [
            "trtexec",
            "--onnx=vision_rgb.onnx",
            "--fp16",
            "--noTF32",
            "--skipInference",
            "--maxAuxStreams=0",
            "--memPoolSize=workspace:256",
            "--builderOptimizationLevel=2",
            "--profilingVerbosity=detailed",
            "--exportLayerInfo=vision_rgb.layers.json",
            "--saveEngine=vision_rgb.engine",
        ]
        with (stage / "vision_rgb.build.log").open("w") as log:
            subprocess.run(cmd, cwd=stage, stdout=log, stderr=subprocess.STDOUT, check=True)
        (stage / "SHA256SUMS").write_text(
            "".join(f"{sha256(path)}  {path.name}\n" for path in sorted(stage.iterdir()))
        )
        stage.rename(args.out)
    print(args.out)


if __name__ == "__main__":
    main()
