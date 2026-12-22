"""Export Stage 5 ablations from the frozen Stage 4 FP8 graph."""

import argparse
import hashlib
from collections import Counter
import json
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
import onnx
import onnx_graphsurgeon as gs
from onnx import TensorProto as T, helper, numpy_helper

from stage4_lower import can_input_length, lower_convolution

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "artifacts/can-stage4/fp8-edges-plus/noise_pred_net.onnx"
TARGET = "/unet/up_modules.0.2/conv/ConvTranspose"
PROBE = "/unet/mid_modules.0/blocks.1/block/block.0/Conv"
LOWERED = ("arm2", "arm3")


def lower(model, originals, directory, *, ordered=False):
    nodes = {n.name: n for n in model.graph.node}
    conv = nodes[TARGET]
    dq = nodes[TARGET + "_DQweight"]
    weight = originals[dq.input[0]]
    external = {e.key: e.value for e in weight.external_data}
    codes = np.memmap(
        directory / external["location"],
        np.uint8,
        "r",
        offset=int(external["offset"]),
        shape=tuple(weight.dims),
    )
    bias = originals[conv.input[2]]
    b = numpy_helper.to_array(bias, base_dir=str(directory))
    replacement, constants, matrix, _ = lower_convolution(conv, 4, codes, b)
    (gemm,) = [n for n in replacement if n.op_type == "Gemm"]
    gemm.input[1:] = [dq.output[0], bias.name]
    # Quantize the aligned A operand at the GEMM boundary.
    q = nodes[TARGET + "_Qactivation"]
    replacement[0].input[0] = q.input[0]
    activation_dq = nodes[TARGET + "_DQactivation"]
    q.input[0], gemm.input[0] = gemm.input[0], activation_dq.output[0]
    next(a for a in dq.attribute if a.name == "axis").i = 0
    if ordered:
        # Arm 3 keeps the frozen ONNX order outside the lowered fragment.
        original_qdq = [onnx.NodeProto.FromString(n.SerializeToString()) for n in (q, activation_dq)]
        model.graph.node.remove(q)
        model.graph.node.remove(activation_dq)
        gemm_index = replacement.index(gemm)
        replacement[gemm_index:gemm_index] = original_qdq
    index = list(model.graph.node).index(conv)
    del model.graph.node[index]
    for n in reversed(replacement):
        model.graph.node.insert(index, n)
    model.graph.initializer.extend(constants)
    originals[weight.name] = helper.make_tensor(
        weight.name, weight.data_type, matrix.shape, matrix.tobytes(), raw=True
    )


def const_value(t):
    (node,) = t.inputs
    assert node.op == "Constant"
    return node.attrs["value"].values


def consumers(t, expected):
    assert sorted(n.name for n in t.outputs) == sorted(n.name for n in expected), t.name


def validate_norm(by_name, norm, p, block, gamma, beta):
    reshape = by_name[p + "/Reshape"]
    ungroup = by_name[p + "/Reshape_1"]
    x = reshape.inputs[0]
    assert norm.inputs[0] is reshape.outputs[0]
    assert np.array_equal(const_value(reshape.inputs[1]), [0, 8, -1])
    for t, value in zip(norm.inputs[1:], [1, 0]):
        v = const_value(t)
        assert v.shape == (8,) and v.dtype == np.float16 and np.all(v == value)
    assert np.isclose(norm.attrs["epsilon"], 1e-5, rtol=1e-6, atol=0)
    shape = by_name[p + "/Shape"]
    assert shape.inputs == [x] and ungroup.inputs == [norm.outputs[0], shape.outputs[0]]
    scale = by_name[p + "/Unsqueeze"]
    bias = by_name[p + "/Unsqueeze_1"]
    for n, t in [(scale, gamma), (bias, beta)]:
        assert n.inputs[0] is t and np.array_equal(const_value(n.inputs[1]), [1])
        assert t.shape == gamma.shape and t.dtype == np.float16
    assert len(gamma.shape) == 1 and gamma.shape[0] % 8 == 0
    if x.dtype is not None:
        assert x.dtype == np.float16
    affine_mul = by_name[p + "/Mul"]
    affine_add = by_name[p + "/Add"]
    soft = by_name[block + "/block.2/Softplus"]
    tanh = by_name[block + "/block.2/Tanh"]
    mish = by_name[block + "/block.2/Mul"]
    assert affine_mul.inputs == [ungroup.outputs[0], scale.outputs[0]]
    assert affine_add.inputs == [affine_mul.outputs[0], bias.outputs[0]]
    assert soft.inputs == [affine_add.outputs[0]] and tanh.inputs == [soft.outputs[0]]
    assert mish.inputs == [affine_add.outputs[0], tanh.outputs[0]]
    for src, dst in [
        (reshape, [norm]),
        (norm, [ungroup]),
        (shape, [ungroup]),
        (ungroup, [affine_mul]),
        (scale, [affine_mul]),
        (bias, [affine_add]),
        (affine_mul, [affine_add]),
        (affine_add, [soft, mish]),
        (soft, [tanh]),
        (tanh, [mish]),
    ]:
        consumers(src.outputs[0], dst)


def fuse(graph):
    by_name = {n.name: n for n in graph.nodes}
    records = []
    for norm in [n for n in graph.nodes if n.op == "InstanceNormalization"]:
        p = norm.name.rsplit("/", 1)[0]
        block = p.rsplit("/", 1)[0]
        x = by_name[p + "/Reshape"].inputs[0]
        gamma = by_name[p + "/Unsqueeze"].inputs[0]
        beta = by_name[p + "/Unsqueeze_1"].inputs[0]
        mish = by_name[block + "/block.2/Mul"]
        validate_norm(by_name, norm, p, block, gamma, beta)
        end = mish
        inputs = []
        mode = 0
        if "/blocks.0/" in p:
            (mul,) = mish.outputs[0].outputs
            (end,) = mul.outputs[0].outputs
            assert mul.op == "Mul" and end.op == "Add"
            inputs = [
                next(t for t in mul.inputs if t is not mish.outputs[0]),
                next(t for t in end.inputs if t is not mul.outputs[0]),
            ]
            mode = 1
        elif "/blocks.1/" in p:
            (end,) = mish.outputs[0].outputs
            assert end.op == "Add"
            inputs = [next(t for t in end.inputs if t is not mish.outputs[0])]
            mode = 2
        (channels,) = gamma.shape
        length = can_input_length(p)
        shape = [1, channels, length, 1]
        prefix = p + "/FusedGNAct"
        axes = gs.Constant(prefix + "_axis", np.array([3], np.int64))

        def expand(t, suffix):
            out = gs.Variable(prefix + suffix, np.float16, shape)
            graph.nodes.append(gs.Node("Unsqueeze", out.name, inputs=[t, axes], outputs=[out]))
            return out

        extra_inputs = [t.name for t in inputs]
        if mode == 2:
            inputs = [expand(inputs[0], "_residual")]
        out = gs.Variable(prefix + "_rank4", np.float16, shape)
        (original,) = end.outputs
        end.outputs.clear()
        graph.nodes.append(
            gs.Node(
                "FusedGNAct",
                prefix,
                attrs=dict(
                    mode=mode, epsilon=float(norm.attrs["epsilon"]), plugin_version="1", plugin_namespace=""
                ),
                inputs=[expand(x, "_x"), gamma, beta, *inputs],
                outputs=[out],
                domain="trt.plugins",
            )
        )
        graph.nodes.append(gs.Node("Squeeze", prefix + "_squeeze", inputs=[out, axes], outputs=[original]))
        records.append(
            dict(
                name=prefix,
                mode=mode,
                shape=shape,
                output=original.name,
                groups=8,
                epsilon=float(norm.attrs["epsilon"]),
                gamma=gamma.name,
                beta=beta.name,
                input=x.name,
                extra_inputs=extra_inputs,
                consumers=[n.name for n in original.outputs],
            )
        )
    assert Counter(r["mode"] for r in records) == {0: 1, 1: 12, 2: 12}
    return records


def probe(graph, fused):
    by_name = {n.name: n for n in graph.nodes}
    x = by_name[PROBE + "_Qactivation"].inputs[0]
    tail = (
        by_name["/unet/mid_modules.0/Add_1"]
        if not fused
        else by_name[PROBE.replace("block.0/Conv", "block.1/FusedGNAct_squeeze")]
    )
    residual = (
        tail.inputs[1]
        if not fused
        else by_name[PROBE.replace("block.0/Conv", "block.1/FusedGNAct_residual")].inputs[0]
    )
    graph.inputs = [x, residual]
    graph.outputs = list(tail.outputs)
    for t in [*graph.inputs, *graph.outputs]:
        t.dtype, t.shape = np.float16, [1, 2048, 4]
    for t in graph.inputs:
        t.inputs.clear()


def tensor_bytes(t, directory):
    if not t.external_data:
        return t.raw_data if t.raw_data else t.SerializeToString()
    e = {i.key: i.value for i in t.external_data}
    return np.memmap(
        directory / e["location"], dtype="uint8", mode="r", offset=int(e["offset"]), shape=(int(e["length"]),)
    )


def file_hash(path):
    with path.open("rb") as f:
        digest = hashlib.sha256()
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            digest.update(chunk)
        return digest.hexdigest()


def verify(source, dest, kind, records):
    before = onnx.load(source, load_external_data=False)
    after = onnx.load(dest / source.name, load_external_data=False)
    originals = {t.name: t for t in before.graph.initializer}
    new = {t.name: t for t in after.graph.initializer}
    nodes = {n.name: n for n in before.graph.node}
    final = {n.name: n for n in after.graph.node}
    weights = nodes[TARGET + "_DQweight"].input[0]
    matrix = None
    count = 0
    if kind.startswith("arm"):
        assert originals.keys() <= new.keys()
    for name in originals.keys() & new.keys():
        a, b = originals[name], new[name]
        raw_a, raw_b = tensor_bytes(a, source.parent), tensor_bytes(b, dest)
        assert a.data_type == b.data_type
        if kind in LOWERED and name == weights:
            cin, cout, kernel = a.dims
            matrix = list(b.dims)
            assert matrix == [cout, cin * kernel]
            original = np.frombuffer(raw_a, np.uint8).reshape(cin, cout, kernel)
            lowered = np.frombuffer(raw_b, np.uint8).reshape(cout, kernel, cin)
            for tap in range(kernel):
                assert np.array_equal(original[:, :, tap].T, lowered[:, tap, :])
        else:
            assert a.dims == b.dims and hashlib.sha256(raw_a).digest() == hashlib.sha256(raw_b).digest(), name
        count += 1
    for n in after.graph.node:
        if n.op_type not in ("QuantizeLinear", "DequantizeLinear"):
            continue
        original = nodes[n.name]
        assert n.output == original.output and n.input[1:] == original.input[1:]
        if not (kind in LOWERED and n.name == TARGET + "_Qactivation"):
            assert n.input == original.input
        if kind in LOWERED and n.name == TARGET + "_DQweight":
            assert helper.get_attribute_value(n.attribute[0]) == 0
        else:
            assert n.attribute == original.attribute
    ops = Counter(n.op_type for n in after.graph.node)
    if kind.startswith("arm"):
        assert ops["FusedGNAct"] == (0 if kind == "arm3" else 25)
        for typ in ("QuantizeLinear", "DequantizeLinear"):
            assert ops[typ] == sum(n.op_type == typ for n in nodes.values())
    unchanged_nodes = None
    if kind == "arm3":
        changed = {TARGET, TARGET + "_Qactivation", TARGET + "_DQweight"}
        assert not any(n.domain for n in after.graph.node)
        assert ops["InstanceNormalization"] == 25
        prefix = TARGET + "__Lower/"
        assert [n for n in before.graph.node if n.name not in changed] == [
            n for n in after.graph.node if n.name not in changed and not n.name.startswith(prefix)
        ]
        unchanged_nodes = len(nodes) - len(changed)
        expected = onnx.ModelProto.FromString(before.SerializeToString())
        expected_init = {t.name: t for t in expected.graph.initializer}
        lower(expected, expected_init, source.parent, ordered=True)
        additions = {t.name: t for t in expected.graph.initializer if t.name not in originals}
        assert new.keys() - originals.keys() == additions.keys()
        assert all(new[name] == tensor for name, tensor in additions.items())
        # External data offsets can move, but all other model metadata and graph
        # protobufs should match the source with just the lowering applied.
        del expected.graph.initializer[:]
        expected.graph.initializer.extend(after.graph.initializer)
        assert expected == after
    sites = [r for r in records if r["name"] in final]
    for r in sites:
        plugin = final[r["name"]]
        attrs = {a.name: helper.get_attribute_value(a) for a in plugin.attribute}
        assert attrs == dict(epsilon=r["epsilon"], mode=r["mode"], plugin_version=b"1", plugin_namespace=b"")
        assert plugin.op_type == "FusedGNAct" and plugin.domain == "trt.plugins"
        expand_x = final[r["name"] + "_x"]
        assert expand_x.input[0] == r["input"] and expand_x.op_type == "Unsqueeze"
        assert numpy_helper.to_array(new[expand_x.input[1]]).tolist() == [3]
        extra = r["extra_inputs"]
        if r["mode"] == 2:
            res = final[r["name"] + "_residual"]
            assert res.op_type == "Unsqueeze" and res.input == [extra[0], expand_x.input[1]]
            extra = [res.output[0]]
        assert list(plugin.input) == [expand_x.output[0], r["gamma"], r["beta"], *extra]
        squeeze = final[r["name"] + "_squeeze"]
        assert squeeze.op_type == "Squeeze" and squeeze.input == [plugin.output[0], expand_x.input[1]]
        assert squeeze.output == [r["output"]]
        if kind.startswith("arm"):
            remap = {
                site["output"].removesuffix("_output_0"): site["name"] + "_residual"
                for site in sites
                if site["mode"] == 2
            }
            if kind == "arm2":
                remap[TARGET + "_Qactivation"] = TARGET + "__Lower/to_NLC"
            expected = sorted(remap.get(n, n) for n in r["consumers"])
            found = sorted(n.name for n in final.values() if r["output"] in n.input)
            assert expected == found, (r["output"], expected, found)
    audit = dict(
        source=str(source),
        source_sha256=file_hash(source),
        source_data_sha256=file_hash(source.with_suffix(".data")),
        kind=kind,
        operations=ops,
        lowered_matrix=matrix,
        checked_initializers=count,
        model_sha256=file_hash(dest / source.name),
        data_sha256=file_hash(dest / "noise_pred_net.data"),
        sites=sites,
    )
    if kind == "arm3":
        audit["unchanged_nodes"] = unchanged_nodes
    (dest / "rewrite_audit.json").write_text(json.dumps(audit, indent=2) + "\n")


def export(kind, source, dest):
    model = onnx.load(source, load_external_data=False)
    originals = {t.name: t for t in model.graph.initializer}
    if kind in LOWERED:
        lower(model, originals, source.parent, ordered=kind == "arm3")
    records = []
    result = model
    if kind != "arm3":
        # GraphSurgeon only needs initializer metadata. Preserve original protobufs,
        # including float8 codes and external offsets, through its graph rewrite.
        for t in model.graph.initializer:
            if t.name in originals:
                t.dims[:] = originals[t.name].dims
        graph = gs.import_onnx(model)
        records = fuse(graph) if kind != "probe-original" else []
        if kind.startswith("probe-"):
            probe(graph, bool(records))
        graph.cleanup().toposort()
        result = gs.export_onnx(graph)
    dest.mkdir(parents=True, exist_ok=True)
    data = dest / "noise_pred_net.data"
    with data.open("wb") as out:
        for t in result.graph.initializer:
            if t.name not in originals:
                continue
            t.CopyFrom(originals[t.name])
            if t.external_data:
                info = {e.key: e.value for e in t.external_data}
                with (source.parent / info["location"]).open("rb") as f:
                    f.seek(int(info["offset"]))
                    raw = f.read(int(info["length"]))
            elif t.raw_data and len(t.raw_data) > 4096:
                raw = t.raw_data
            else:
                continue
            out.write(bytes(-out.tell() % 64))
            offset = out.tell()
            out.write(raw)
            t.ClearField("raw_data")
            del t.external_data[:]
            t.data_location = T.EXTERNAL
            for k, v in [("location", data.name), ("offset", offset), ("length", len(raw))]:
                t.external_data.add(key=k, value=str(v))
    path = dest / source.name
    onnx.save(result, path)
    onnx.checker.check_model(str(path))
    verify(source, dest, kind, records)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--audit-only", action="store_true")
    parser.add_argument("--source", type=Path, default=SOURCE)
    parser.add_argument("--dest", type=Path, default=ROOT / "artifacts/can-stage5")
    parser.add_argument("variants", nargs="*", default=["arm1", "probe-original", "probe-fused", "arm2"])
    args = parser.parse_args()
    for variant in args.variants:
        if variant not in ("arm1", "arm2", "arm3", "probe-original", "probe-fused"):
            parser.error(f"unknown variant {variant}")
        dest = args.dest / variant
        if args.audit_only or dest.exists():
            records = []
            if variant not in ("arm3", "probe-original"):
                graph = gs.import_onnx(onnx.load(args.source, load_external_data=False))
                records = fuse(graph)
            verify(args.source, dest, variant, records)
        else:
            args.dest.mkdir(parents=True, exist_ok=True)
            with TemporaryDirectory(dir=args.dest) as tmp:
                staged = Path(tmp) / variant
                export(variant, args.source, staged)
                staged.rename(dest)
        print(variant, dest / args.source.name, flush=True)
