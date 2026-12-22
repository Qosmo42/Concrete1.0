"""Check target math and run isolated TensorRT probes from the three frozen graphs."""

import argparse
import ctypes
from hashlib import sha256
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

import numpy as np
import onnx
from onnx import TensorProto as T, helper, numpy_helper
from onnx.external_data_helper import load_external_data_for_model
from onnx.reference import ReferenceEvaluator
from onnx.utils import Extractor

from stage4_quantize import encode8
from stage5_engine_audit import FP8, index_layers
from stage5_fuse_onnx import ROOT, TARGET, file_hash

BASE = ROOT / "artifacts/can-stage5"
OUT = ROOT / "results/can-stage5/arm4"
PROBES = BASE / "arm4/local"
PLUGIN = ROOT / "build/stage5/libcan_plugins.so"
HISTORY = ROOT / "artifacts/can-stage4/calibration/unet_inputs.npz"
ARMS = ("arm1", "arm4", "arm2")
INPUT = "/unet/up_modules.0.1/Add_1_output_0"
OUTPUT = TARGET + "_output_0"
BIAS = "unet.up_modules.0.2.conv.bias"
SHAPE = (1, 1024, 4)
FLAGS = [
    "--stronglyTyped",
    "--maxAuxStreams=0",
    "--memPoolSize=workspace:256",
    "--builderOptimizationLevel=2",
    "--profilingVerbosity=detailed",
    "--skipInference",
]
E4M3 = numpy_helper.float8e4m3_to_float32(np.arange(256, dtype=np.int32))


def extract(key):
    source = BASE / ("arm2" if key == "prefix" else key) / "noise_pred_net.onnx"
    model = onnx.load(source, load_external_data=False)
    model.graph.value_info.extend(
        [
            helper.make_tensor_value_info(INPUT, T.FLOAT16, SHAPE),
            helper.make_tensor_value_info(OUTPUT, T.FLOAT16, [1, 1024, 8]),
        ]
    )
    inputs, outputs = (
        ([i.name for i in model.graph.input], [INPUT]) if key == "prefix" else ([INPUT], [OUTPUT])
    )
    probe = Extractor(model).extract_model(inputs, outputs)
    load_external_data_for_model(probe, str(source.parent))
    onnx.checker.check_model(probe)
    return probe


def build(key, model):
    """Build once per probe. Reject stale or incomplete checkpoints on resume."""
    import tensorrt as trt

    dest = PROBES / key
    data = model.SerializeToString()
    flags = FLAGS + (["--staticPlugins=" + str(PLUGIN)] if key == "prefix" else [])
    config = dict(
        onnx_sha256=sha256(data).hexdigest(),
        flags=flags,
        trt=trt.__version__,
        plugin_sha256=file_hash(PLUGIN),
    )
    if not dest.exists():
        PROBES.mkdir(parents=True, exist_ok=True)
        with TemporaryDirectory(dir=PROBES) as tmp:
            stage = Path(tmp) / key
            stage.mkdir()
            (stage / "probe.onnx").write_bytes(data)
            command = [
                "trtexec",
                "--onnx=probe.onnx",
                *flags,
                "--saveEngine=probe.engine",
                "--exportLayerInfo=layers.json",
            ]
            print("Building", key, flush=True)
            with (stage / "build.log").open("w") as log:
                result = subprocess.run(command, cwd=stage, stdout=log, stderr=subprocess.STDOUT)
            if result.returncode:
                raise RuntimeError((stage / "build.log").read_text()[-4000:])
            config.update(
                engine_sha256=file_hash(stage / "probe.engine"),
                layers_sha256=file_hash(stage / "layers.json"),
            )
            (stage / "run.json").write_text(json.dumps(config, indent=2) + "\n")
            stage.rename(dest)
    saved = json.loads((dest / "run.json").read_text())
    config.update(
        engine_sha256=file_hash(dest / "probe.engine"), layers_sha256=file_hash(dest / "layers.json")
    )
    if config != saved or file_hash(dest / "probe.onnx") != saved["onnx_sha256"]:
        raise ValueError(f"Probe configuration or artifact changed at {dest}")
    if key != "prefix":
        layers = json.loads((dest / "layers.json").read_text())["Layers"]
        matches = [
            layer
            for layer in index_layers(layers)[TARGET]
            if "gemm" in layer["LayerType"].lower()
            or "gemm" in layer.get("TacticName", "").lower()
            or "deconvolution" in layer["LayerType"].lower()
        ]
        if len(matches) != 1:
            raise ValueError(f"Unresolved local compute layer in {dest}: {layers}")
        (core,) = matches
        formats = [t["Format/Datatype"] for t in core["Inputs"]]
        tactic = core.get("TacticName", "")
        if key == "arm1":
            ok = "deconvolution" in core["LayerType"].lower() and core["Weights"]["Type"] == "Half"
        elif key == "arm4":
            ok = "gemm" in (core["LayerType"] + tactic).lower() and "f16" in tactic and not FP8.search(tactic)
        else:
            ok = bool(FP8.search(tactic))
        if not ok or formats[0] != ("FP8" if key == "arm2" else "Half"):
            raise ValueError(f"Unexpected {key} probe precision: {core}")
        config["target_engine_layer"] = core
    return config


def infer(key, feeds, output_name):
    from polygraphy.backend.trt import EngineFromPath, TrtRunner

    with TrtRunner(EngineFromPath(str(PROBES / key / "probe.engine"))) as runner:
        return np.stack([runner.infer(feed)[output_name].copy() for feed in feeds])


def synthetic():
    rng = np.random.default_rng(4300000)
    inputs = {"zero": np.zeros(SHAPE, np.float16)}
    for scale in (0.25, 1, 3):
        inputs[f"random_{scale}"] = (rng.normal(size=SHAPE) * scale).astype(np.float16)
    for t, c in enumerate((0, 17, 512, 1023)):
        impulse = np.zeros(SHAPE, np.float16)
        impulse[0, c, t] = (-1) ** t
        inputs[f"impulse_{t}_{c}"] = impulse
    return inputs


def real_features():
    if file_hash(HISTORY) != json.loads((HISTORY.parent / "ranges.json").read_text())["input_sha256"]:
        raise ValueError("Golden replay history changed")
    with np.load(HISTORY) as history:
        idx = np.flatnonzero(
            np.isin(history["row"], [0, 43, 167, 319]) & np.isin(history["timestep"], [90, 50, 0])
        )
        names = [f"real_row{history['row'][i]}_t{history['timestep'][i]}" for i in idx]
        feeds = [{k: history[k][i : i + 1] for k in ("sample", "timestep", "global_cond")} for i in idx]
    xs = infer("prefix", feeds, INPUT)
    if xs.shape != (12, *SHAPE) or xs.dtype != np.float16 or not np.isfinite(xs).all():
        raise ValueError("Invalid Arm 2 intermediate features")
    return dict(zip(names, xs))


def constants(probe):
    arrays = {
        t.name: (
            np.frombuffer(t.raw_data, np.uint8).reshape(t.dims)
            if t.data_type == T.FLOAT8E4M3FN
            else numpy_helper.to_array(t)
        )
        for t in probe.graph.initializer
    }
    if arrays["s4_733_z"].any() or arrays.get("s4_733_wz", np.array(0)).any():
        raise ValueError("Expected symmetric Q/DQ")
    for node in probe.graph.node:
        if node.name == TARGET + "_DQweight":
            codes, scale, _ = (arrays[k] for k in node.input)
            (axis,) = [a.i for a in node.attribute if a.name == "axis"]
            shape = [1] * codes.ndim
            shape[axis] = -1
            arrays[node.output[0]] = (E4M3[codes] * scale.reshape(shape)).astype(np.float16)
    return arrays


def activation(x, scale):
    codes = encode8(x.astype(np.float32) / scale, fp8=True)
    return (E4M3[codes] * scale).astype(np.float16).astype(np.float64)


def scatter(x, a):
    """Direct definition of transposed convolution, independent of all window indices."""
    x = activation(x, a["s4_733_as"])
    w = np.ascontiguousarray(a["s4_733_wh"].transpose(2, 0, 1), dtype=np.float64)
    y = np.broadcast_to(a[BIAS].astype(np.float64), (1, 8, 1024)).copy()
    for t in range(4):
        for tap in range(4):
            index = t * 2 + tap - 1
            if 0 <= index < 8:
                y[0, index] += x[0, :, t] @ w[tap]
    return y.transpose(0, 2, 1)


def evaluate_lowering(x, a, model):
    """Use the extracted ONNX ops and constants. Only the product and bias are promoted."""
    env = dict(a, **{INPUT: x})
    for n in model.graph.node:
        if n.name == TARGET + "_DQweight":
            continue
        if n.name == TARGET + "_Qactivation":
            env[n.output[0]] = encode8(env[n.input[0]].astype(np.float32) / env[n.input[1]], fp8=True)
        elif n.name == TARGET + "_DQactivation":
            env[n.output[0]] = (E4M3[env[n.input[0]]] * env[n.input[1]]).astype(np.float16)
        else:
            if n.op_type == "Gemm":
                for name in n.input:
                    env[name] = env[name].astype(np.float64)
            (env[n.output[0]],) = ReferenceEvaluator(n).run(None, {k: env[k] for k in n.input})
    return env[OUTPUT]


def math_outputs(xs, models):
    c = {arm: constants(model) for arm, model in models.items()}
    a, b, h = (c[k] for k in ("arm1", "arm2", "arm4"))
    for name in [BIAS, "s4_733_as", "s4_733_z"]:
        for other in (b, h):
            np.testing.assert_array_equal(a[name], other[name])
    np.testing.assert_array_equal(a["s4_733_ws"], b["s4_733_ws"])
    np.testing.assert_array_equal(a["s4_733_wq"].transpose(1, 2, 0).reshape(1024, 4096), b["s4_733_wq"])
    np.testing.assert_array_equal(b["s4_733_wh"].view(np.uint16), h["s4_733_wh"].view(np.uint16))
    values = {"conv64": np.stack([scatter(x, a) for x in xs])}
    for key in ("arm2", "arm4"):
        y = np.stack([evaluate_lowering(x, c[key], models[key]) for x in xs])
        if y.dtype != np.float64 or y.shape != (len(xs), 1, 1024, 8):
            raise ValueError("Invalid output precision or shape")
        np.testing.assert_allclose(y, values["conv64"], rtol=0, atol=1e-10)
        values[key + "_64"] = y
    return values


def error(y, ref):
    u, v = (z.astype(np.float64).ravel() for z in (y, ref))
    diff = np.abs(u - v)
    return dict(
        max_abs=float(diff.max()),
        mean_abs=float(diff.mean()),
        p99_abs=float(np.percentile(diff, 99)),
        relative_l2=float(np.linalg.norm(diff) / np.linalg.norm(v)),
        cosine=float(np.clip((u @ v) / (np.linalg.norm(u) * np.linalg.norm(v)), -1, 1)),
    )


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument(
        "--cpu-only",
        action="store_true",
        help="Check synthetic cases without building probes or writing files",
    )
    args = cli.parse_args()
    models = {key: extract(key) for key in ARMS}
    cases = synthetic()
    if args.cpu_only:
        values = math_outputs(np.stack(list(cases.values())), models)
        print("CPU", len(cases), error(values["arm4_64"], values["conv64"]))
        return
    probes = {"prefix": build("prefix", extract("prefix"))}
    probes.update({key: build(key, models[key]) for key in ARMS})
    ctypes.CDLL(str(PLUGIN), mode=ctypes.RTLD_GLOBAL)
    cases.update(real_features())
    names, xs = list(cases), np.stack(list(cases.values()))
    values = math_outputs(xs, models)
    for key in ARMS:
        y = infer(key, [{INPUT: x} for x in xs], OUTPUT)
        if y.shape != values["conv64"].shape or y.dtype != np.float16 or not np.isfinite(y).all():
            raise ValueError(f"Invalid {key} probe results")
        values[key] = y
    groups = {name: [i] for i, name in enumerate(names)}
    groups.update(
        {
            prefix: [i for i, name in enumerate(names) if name.startswith(prefix)]
            for prefix in ("real", "random", "impulse")
        }
    )
    groups["all"] = list(range(len(names)))
    pairs = [(key, "conv64") for key in ("arm4_64", "arm2_64", *ARMS)] + [
        ("arm4", "arm1"),
        ("arm2", "arm4"),
        ("arm2", "arm1"),
    ]
    metrics = {
        g: {f"{k}_vs_{ref}": error(values[k][idx], values[ref][idx]) for k, ref in pairs}
        for g, idx in groups.items()
    }
    report = dict(
        passed=True,
        target=TARGET,
        seed=4300000,
        cases=names,
        semantics="FP32 division, saturating nearest-even E4M3FN, half Q/DQ outputs; FP64 tap scatter vs "
        "extracted ONNX windows/Gemm in FP64. TRT probes include actual scaling and rounding.",
        feature_source="Arm 2 prefix ending at " + INPUT + ", replayed on teacher-forced Golden inputs",
        scope="Isolated TensorRT probes, potentially different tactics from the deployed U-Nets. No timings.",
        checks=dict(
            finite=True,
            fp64_atol=1e-10,
            fp8_code_permutation=True,
            dq_weight_bitwise=True,
            matching_activation_scale_and_bias=True,
            all_probe_precisions=True,
        ),
        history_sha256=file_hash(HISTORY),
        probes=probes,
        metrics=metrics,
    )
    OUT.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=OUT) as tmp:
        stage = Path(tmp)
        np.savez_compressed(stage / "local.npz", cases=names, xs=xs, **values)
        report.update(npz_sha256=file_hash(stage / "local.npz"))
        (stage / "local.json").write_text(json.dumps(report, indent=2, allow_nan=False) + "\n")
        for filename in ("local.npz", "local.json"):
            (stage / filename).replace(OUT / filename)
    print(json.dumps(metrics["all"], indent=2))


if __name__ == "__main__":
    main()
