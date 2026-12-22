"""Fold just the target E4M3 weight DQ of frozen Arm 2 into its FP16 initializer."""

import json
from collections import Counter
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Any

import numpy as np
import onnx
from onnx import TensorProto, numpy_helper

from stage5_engine_audit import check_lowering
from stage5_fuse_onnx import ROOT, SOURCE, TARGET, file_hash

BASE = ROOT / "artifacts/can-stage5"
SRC = BASE / "arm2"
DST = BASE / "arm4"
NAME = "noise_pred_net.onnx"


def fold_weight(model) -> dict[str, Any]:
    nodes = {n.name: n for n in model.graph.node}
    tensors = {t.name: t for t in model.graph.initializer}
    gemm, dq = nodes[TARGET], nodes[TARGET + "_DQweight"]
    codes, scale, zero = (tensors[t] for t in dq.input)
    if (
        gemm.op_type != "Gemm"
        or dq.op_type != "DequantizeLinear"
        or [n.name for n in model.graph.node if dq.output[0] in n.input] != [TARGET]
        or gemm.input[1] != dq.output[0]
        or list(codes.dims) != [1024, 4096]
        or codes.data_type != TensorProto.FLOAT8E4M3FN
        or zero.data_type != codes.data_type
        or zero.dims != scale.dims
        or zero.raw_data != bytes(1024)
        or scale.data_type != TensorProto.FLOAT16
        or list(scale.dims) != [1024]
        or {a.name: a.i for a in dq.attribute} != {"axis": 0}
    ):
        raise ValueError("Unexpected Arm 2 weight DQ contract")
    # Decode all 256 byte patterns just once. FP32 exactly represents the product
    # of finite E4M3FN and half operands, then round once to the ONNX DQ dtype.
    lut = numpy_helper.float8e4m3_to_float32(np.arange(256, dtype=np.int32))
    w = lut[np.frombuffer(codes.raw_data, np.uint8).reshape(codes.dims)]
    w *= numpy_helper.to_array(scale)[:, None]
    half = w.astype(np.float16)
    if not np.isfinite(half).all():
        raise ValueError("Non-finite DQ weight")
    audit = dict(
        source_codes_sha256=sha256(codes.raw_data).hexdigest(),
        scales_sha256=sha256(scale.raw_data).hexdigest(),
        axis=0,
        fp16_sha256=sha256(half.tobytes()).hexdigest(),
        changed_initializer=[codes.name, dq.output[0]],
        removed_node=dq.name,
        retained_scale_and_zero_point=[scale.name, zero.name],
    )
    codes.CopyFrom(numpy_helper.from_array(half, dq.output[0]))
    codes.data_location = TensorProto.DEFAULT
    model.graph.node.remove(dq)
    return audit


def export(dest):
    frozen = json.loads((SRC / "rewrite_audit.json").read_text())
    for key, suffix in [("model_sha256", ".onnx"), ("data_sha256", ".data")]:
        if file_hash((SRC / NAME).with_suffix(suffix)) != frozen[key]:
            raise ValueError("Arm 2 fingerprint differs from the original export")
    lowering = check_lowering(
        SRC, onnx.load(SRC / NAME, load_external_data=False), onnx.load(SOURCE, load_external_data=False)
    )
    if not lowering["matches_original"]:
        raise ValueError(lowering)
    model = onnx.load(SRC / NAME)
    audit = fold_weight(model)
    path = dest / NAME
    if not path.exists():
        # ONNX 1.17 compares the Python bytes object size (including overhead).
        # Keep 4096-byte scale vectors inline as in Arm 2.
        onnx.save_model(
            model, path, save_as_external_data=True, location="noise_pred_net.data", size_threshold=4200
        )
        # Saving external data mutates the model. Rebuild the reference from
        # frozen inputs for a full protobuf comparison independent of offsets.
        del model
        model = onnx.load(SRC / NAME)
        fold_weight(model)
    onnx.checker.check_model(str(path))
    actual = onnx.load(path)
    if model != actual:
        raise ValueError("Arm 4 differs from Arm 2 beyond the single folded DQ")
    ops = Counter(n.op_type for n in actual.graph.node)
    if ops["FusedGNAct"] != 25:
        raise ValueError("Missing fused sites")
    audit.update(
        source=str(SRC / NAME),
        source_sha256=frozen["model_sha256"],
        source_data_sha256=frozen["data_sha256"],
        kind="arm4",
        operations=ops,
        model_sha256=file_hash(path),
        data_sha256=file_hash(path.with_suffix(".data")),
        onnx_checker=True,
        unchanged_nodes=len(actual.graph.node),
        unchanged_initializers=len(actual.graph.initializer) - 1,
        activation_qdq_unchanged=True,
        bias_unchanged=True,
        exact_model_comparison=True,
        shapes=dict(A=[16, 4096], B=[4096, 1024], Y=[16, 1024], output=[1, 1024, 8]),
        arm2_lowering=lowering,
    )
    report = dest / "rewrite_audit.json"
    if report.exists():
        if json.loads(report.read_text()) != audit:
            raise ValueError("Arm 4 audit changed")
    else:
        report.write_text(json.dumps(audit, indent=2, allow_nan=False) + "\n")
    print(audit["model_sha256"], "ONNX verified", flush=True)


if __name__ == "__main__":
    if DST.exists():
        if not (DST / NAME).exists():
            raise FileNotFoundError(DST / NAME)
        export(DST)
    else:
        with TemporaryDirectory(dir=BASE) as tmp:
            export_dir = Path(tmp) / "arm4"
            export_dir.mkdir()
            export(export_dir)
            export_dir.rename(DST)
