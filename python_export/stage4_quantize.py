"""Build fixed-shape explicitly quantized ONNX from the verified Can U-Net and training ranges."""

import argparse
from hashlib import sha256
import json
from pathlib import Path

import numpy as np
import onnx
from onnx import TensorProto as T, helper, numpy_helper

ROOT = Path(__file__).resolve().parents[1]
WEIGHTED = {"Conv", "ConvTranspose", "Gemm"}


def digest(path):
    h = sha256()
    with path.open("rb") as f:
        while part := f.read(4 << 20):
            h.update(part)
    return h.hexdigest()


def read_external(tensor, directory):
    if tensor.data_location == T.EXTERNAL:
        info = {e.key: e.value for e in tensor.external_data}
        return np.memmap(
            directory / info["location"],
            mode="r",
            dtype=helper.tensor_dtype_to_np_dtype(tensor.data_type),
            offset=int(info["offset"]),
            shape=tuple(tensor.dims),
        )
    return numpy_helper.to_array(tensor)


def as_external(name, dtype, array, out):
    out.write(b"\0" * (-out.tell() % 64))
    offset = out.tell()
    arr = np.ascontiguousarray(array)
    out.write(memoryview(arr).cast("B"))
    t = T(name=name, data_type=dtype, dims=array.shape, data_location=T.EXTERNAL)
    for key, value in [("location", Path(out.name).name), ("offset", offset), ("length", arr.nbytes)]:
        t.external_data.add(key=key, value=str(value))
    return t


def encode8(x, fp8):
    if not fp8:
        return np.clip(np.rint(x), -128, 127).astype(np.int8)
    # Encode E4M3FN with nearest-even rounding. The 127th positive encoding is NaN.
    magnitude = np.abs(x)
    table = np.arange(127, dtype=np.uint8)
    exponent = (table >> 3).astype(np.int32)
    mantissa = (table & 7).astype(np.float32)
    values = np.where(exponent == 0, mantissa * 2**-9, np.ldexp(1 + mantissa / 8, exponent - 7))
    upper = np.searchsorted(values, magnitude, side="left").clip(0, 126).astype(np.uint8)
    lower = np.maximum(upper.astype(np.int16) - 1, 0).astype(np.uint8)
    du, dl = np.abs(values[upper] - magnitude), np.abs(values[lower] - magnitude)
    result = np.where((dl < du) | ((dl == du) & ((lower & 1) == 0)), lower, upper)
    return result | (np.signbit(x).astype(np.uint8) << 7)


def half_constant(node):
    for attr in node.attribute:
        if attr.type == onnx.AttributeProto.TENSOR and attr.t.data_type == T.FLOAT:
            attr.t.CopyFrom(
                numpy_helper.from_array(numpy_helper.to_array(attr.t).astype(np.float16), attr.t.name)
            )
        if node.op_type == "Cast" and attr.name == "to" and attr.i == T.FLOAT:
            attr.i = T.FLOAT16


def build(args):
    dest = args.out
    if (dest / "noise_pred_net.engine").exists():
        raise FileExistsError(f"Choose a fresh directory; compiled engine already exists in {dest}")
    dest.mkdir(parents=True, exist_ok=True)
    model = onnx.load(args.onnx, load_external_data=False)
    cfg = json.loads(args.scales.read_text())
    if cfg["onnx_sha256"] != digest(args.onnx):
        raise ValueError("Calibration belongs to a different ONNX graph")
    expected = {
        name: checksum
        for checksum, name in (
            line.split() for line in (args.onnx.parent / "SHA256SUMS").read_text().splitlines()
        )
    }
    if expected[args.onnx.with_suffix(".data").name] != digest(args.onnx.with_suffix(".data")):
        raise ValueError("U-Net external weights differ from the verified source")
    thresholds = None
    if args.layer_ranges:
        mse = json.loads(args.layer_ranges.read_text())
        if mse["ranges_sha256"] != digest(args.scales) or mse["examples"] != 3200:
            raise ValueError("MSE ranges do not match the fixed calibration")
        thresholds = mse["layer_ranges"]
    fp8 = args.dtype == "fp8"
    qtype = T.FLOAT8E4M3FN if fp8 else T.INT8
    divisor = 448 if fp8 else 127
    graph = model.graph
    originals = {t.name: t for t in graph.initializer}
    weighted = [n for n in graph.node if n.op_type in WEIGHTED]
    skips = set(args.skip)
    if args.selection or args.preset:
        selection = json.loads((args.selection or args.preset).read_text())
        if args.selection and selection["range_sha256"] != digest(args.scales):
            raise ValueError("Sensitivity selection was calibrated on different ranges")
        if selection["format"] != args.dtype:
            raise ValueError("Sensitivity selection and quantization inputs disagree")
        expected_method = {"max": "max", "p9999": "percentile"}[selection["calibration"]]
        if args.method != expected_method:
            raise ValueError("Sensitivity selection and requested calibration method disagree")
        skips.update(selection["fallback_nodes"])
    if len(weighted) != 49 or not skips.issubset({n.name for n in weighted}):
        raise ValueError("Unknown fallback node or unexpected layer count")
    transformed = {}
    lowered = set(args.lower)
    if lowered:
        from stage4_lower import lower_convolution, can_input_length

        if not lowered.issubset({n.name for n in weighted if n.op_type in ("Conv", "ConvTranspose")}):
            raise ValueError("Unsupported lowered operator")

    def source_tensor(w):
        if w.name in transformed:
            return transformed[w.name]
        return read_external(w, args.onnx.parent)

    extra = []
    new_nodes = []
    specs = []
    replaced_weights = {}
    # Keep the deployed I/O ABI; everything inside (except shapes and quantized data) is half.
    for key in ("sample", "global_cond"):
        new_nodes.append(helper.make_node("Cast", [key], [key + "__half"], to=T.FLOAT16, name="cast_" + key))
    nodes = []
    original_winfo = {n.name: (n.op_type, list(originals[n.input[1]].dims)) for n in weighted}
    obsolete = set()
    for n in graph.node:
        if n.name in lowered:
            old_w, old_b = n.input[1:]
            replacement, constants, matrix, bias = lower_convolution(
                n,
                can_input_length(n.name),
                read_external(originals[old_w], args.onnx.parent),
                read_external(originals[old_b], args.onnx.parent),
            )
            (gemm,) = [op for op in replacement if op.op_type == "Gemm"]
            for name, value in zip(gemm.input[1:], (matrix, bias)):
                if name in originals:
                    raise ValueError(f"Lowering reused original weight {name}")
                originals[name] = T(name=name, data_type=T.FLOAT, dims=value.shape)
                transformed[name] = value
            obsolete.update([old_w, old_b])
            extra.extend(constants)
            nodes.extend(replacement)
        else:
            nodes.append(n)
    for index, n in enumerate(nodes):
        half_constant(n)
        for i, name in enumerate(n.input):
            if name in ("sample", "global_cond"):
                n.input[i] = name + "__half"
        if "eps" in n.output:
            n.output[list(n.output).index("eps")] = "eps__half"
        if n.op_type in WEIGHTED:
            w = originals[n.input[1]]
            axis = 1 if n.op_type == "ConvTranspose" else 0
            spec = dict(
                name=n.name,
                op=n.op_type,
                weight=w.name,
                shape=list(w.dims),
                axis=axis,
                quantized=n.name not in skips,
                lowered=n.name in lowered,
                original_op=original_winfo[n.name][0],
                original_weight_shape=original_winfo[n.name][1],
            )
            specs.append(spec)
            if n.name not in skips:
                prefix = f"s4_{index}"
                amax = cfg["layers"][n.name][{"max": "max_abs", "percentile": "p9999_abs"}[args.method]]
                if thresholds is not None:
                    amax = thresholds[n.name]["selected_abs"]
                a_scale = np.float16(max(float(amax) / divisor, np.finfo(np.float16).tiny))
                zero = helper.make_tensor(prefix + "_z", qtype, [], bytes([0]), raw=True)
                extra.extend([zero, numpy_helper.from_array(np.array(a_scale), prefix + "_as")])
                pair_inputs = [prefix + "_as", prefix + "_z"]
                new_nodes += [
                    helper.make_node(
                        "QuantizeLinear",
                        [n.input[0], *pair_inputs],
                        [prefix + "_aq"],
                        name=n.name + "_Qactivation",
                    ),
                    helper.make_node(
                        "DequantizeLinear",
                        [prefix + "_aq", *pair_inputs],
                        [prefix + "_ah"],
                        name=n.name + "_DQactivation",
                    ),
                ]
                n.input[0] = prefix + "_ah"
                weight_name = w.name
                replaced_weights[weight_name] = (prefix, axis)
                dim = w.dims[axis]
                extra.append(helper.make_tensor(prefix + "_wz", qtype, [dim], bytes(dim), raw=True))
                new_nodes += [
                    helper.make_node(
                        "DequantizeLinear",
                        [prefix + "_wq", prefix + "_ws", prefix + "_wz"],
                        [prefix + "_wh"],
                        axis=axis,
                        name=n.name + "_DQweight",
                    )
                ]
                n.input[1] = prefix + "_wh"
        new_nodes.append(n)
    new_nodes.append(helper.make_node("Cast", ["eps__half"], ["eps"], to=T.FLOAT, name="cast_eps"))
    with (dest / "noise_pred_net.data").open("wb") as out:
        new_initializers = []
        for w in originals.values():
            if w.name in obsolete:
                continue
            array = source_tensor(w)
            if w.name in replaced_weights:
                prefix, axis = replaced_weights[w.name]
                reduce = tuple(i for i in range(array.ndim) if i != axis)
                scale = np.maximum(np.max(np.abs(array), axis=reduce) / divisor, np.float32(2**-24)).astype(
                    np.float16
                )
                extra.append(numpy_helper.from_array(scale, prefix + "_ws"))
                shape = [1] * array.ndim
                shape[axis] = -1
                # Emit small contiguous chunks along the first dimension.
                out.write(b"\0" * (-out.tell() % 64))
                offset = out.tell()
                stride = max(1, (2**20) // int(np.prod(array.shape[1:])))
                for a in range(0, len(array), stride):
                    selected = scale[a : a + stride] if axis == 0 else scale
                    values = array[a : a + stride] / selected.astype(np.float32).reshape(shape)
                    out.write(encode8(values, fp8).tobytes())
                t = T(name=prefix + "_wq", data_type=qtype, dims=array.shape, data_location=T.EXTERNAL)
                for k, v in [("location", Path(out.name).name), ("offset", offset), ("length", array.size)]:
                    t.external_data.add(key=k, value=str(v))
                new_initializers.append(t)
            else:
                dtype = T.FLOAT16 if w.data_type == T.FLOAT else w.data_type
                half = array.astype(np.float16) if dtype == T.FLOAT16 else array
                new_initializers.append(as_external(w.name, dtype, half, out))
    del graph.node[:]
    graph.node.extend(new_nodes)
    del graph.initializer[:]
    graph.initializer.extend(new_initializers + extra)
    del graph.value_info[:]
    model.opset_import[0].version = 19
    model.ir_version = max(model.ir_version, 9)
    output = dest / "noise_pred_net.onnx"
    onnx.save(model, output)
    onnx.checker.check_model(str(output))
    (dest / "graph.json").write_text(
        json.dumps(
            dict(
                dtype=args.dtype,
                method=args.method,
                input_onnx_sha256=cfg["onnx_sha256"],
                calibration_sha256=digest(args.scales),
                per_layer_thresholds_sha256=digest(args.layer_ranges) if args.layer_ranges else None,
                onnx_sha256=digest(output),
                data_sha256=digest(dest / "noise_pred_net.data"),
                qdq_weight_axis="per output channel (Conv / Gemm 0; ConvTranspose 1)",
                nodes=specs,
            ),
            indent=2,
        )
        + "\n"
    )


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--onnx", type=Path, default=ROOT / "artifacts/can-onnx/noise_pred_net.onnx")
    p.add_argument("--scales", type=Path, default=ROOT / "artifacts/can-stage4/calibration/ranges.json")
    p.add_argument("--layer-ranges", type=Path, help="Optional calibration-only per-layer MSE thresholds")
    p.add_argument("--dtype", choices=["int8", "fp8"], required=True)
    p.add_argument("--method", choices=["max", "percentile"], default="max")
    policy = p.add_mutually_exclusive_group()
    policy.add_argument("--selection", type=Path, help="Ranking results from this calibration run")
    policy.add_argument("--preset", type=Path, help="Fixed FP16 node list, using freshly calibrated scales")
    p.add_argument(
        "--lower",
        action="append",
        default=[],
        help="Conv or ConvTranspose node name to lower to equivalent aligned GEMM",
    )
    p.add_argument("--skip", action="append", default=[])
    p.add_argument("--out", type=Path, required=True)
    build(p.parse_args())
