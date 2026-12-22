"""Compare Marlin vs native NVFP4 at the two Muse MLP shapes."""

import json
import os
import sys
from pathlib import Path

import torch
from safetensors import safe_open
from vllm import _custom_ops as ops
from vllm.model_executor.layers.quantization.utils.marlin_utils_fp4 import (
    apply_fp4_marlin_linear,
    prepare_fp4_layer_for_marlin,
)
from vllm.model_executor.layers.quantization.utils.nvfp4_utils import swizzle_blockscale

capability = ".".join(map(str, torch.cuda.get_device_capability()))
if capability != os.environ["EXPECT_CC"]:
    raise RuntimeError(f"Unexpected GPU compute capability {capability}")
print(torch.cuda.get_device_name(), capability, flush=True)
verify = "--verify" in sys.argv
if verify:
    from thor_mlp import MARLIN_MAX_ROWS, project, retain_prefill_weights

torch.manual_seed(314)
idx = json.loads(Path("/model/model.safetensors.index.json").read_text())["weight_map"]


def read(name, suffix):
    key = "model.language_model.layers.0.mlp." + name + "_proj." + suffix
    with safe_open("/model/" + idx[key], framework="pt", device="cpu") as f:
        return f.get_tensor(key).cuda()


def benchmark(keys):

    def pack(s):
        return torch.cat(
            [
                read(key, s).view(-1)
                if s.endswith(("scale_2", "input_scale"))
                else read(key, s)
                for key in keys
            ]
        )

    w = pack("weight")
    s = pack("weight_scale")
    gs = pack("weight_scale_2").max()
    a = pack("input_scale").max()
    n, k = w.shape
    k *= 2
    l = torch.nn.Module()
    l.params_dtype = torch.bfloat16
    l.output_size_per_partition = n
    l.input_size_per_partition = k
    # Give the in-place repacker private storage. The native reference needs the original.
    for name, v in [("weight", w), ("weight_scale", s), ("weight_global_scale", gs)]:
        l.register_parameter(name, torch.nn.Parameter(v.clone(), requires_grad=False))
    bc = swizzle_blockscale(s)
    inv = a.reciprocal()
    alpha = a * gs
    if verify:
        l.input_global_scale_inv = inv
        l.alpha = alpha
        retain_prefill_weights(l)
    prepare_fp4_layer_for_marlin(l)

    def marlin(x):
        return apply_fp4_marlin_linear(
            x, l.weight, l.weight_scale, l.weight_global_scale, None, n, k
        )

    def cutlass(x):
        q, sf = ops.scaled_fp4_quant(x, inv, is_sf_swizzled_layout=True, padded_n=k)
        return ops.cutlass_scaled_fp4_mm(q, w, sf, bc, alpha, x.dtype)

    for m in [1, 8, 16, 32, 64, 128, 256, 512, 2048, 4096]:
        x = torch.randn(m, k, device="cuda", dtype=torch.bfloat16) * a.item() * 480
        if verify:
            actual = project(
                x,
                l.weight,
                l.weight_scale,
                l.weight_global_scale,
                l.thor_packed,
                l.thor_scales,
                inv,
                alpha,
            )
            expected = marlin(x) if m <= MARLIN_MAX_ROWS else cutlass(x)
            torch.testing.assert_close(actual, expected, rtol=0, atol=0)
            assert torch.isfinite(actual).all()
            print(n, k, m, "ok", flush=True)
            continue
        results = []
        for fn in [marlin, cutlass]:
            y = fn(x)
            assert torch.isfinite(y).all()
            start, end = [torch.cuda.Event(enable_timing=True) for i in range(2)]
            start.record()
            for _ in range(6):
                fn(x)
            end.record()
            end.synchronize()
            results.append(round(start.elapsed_time(end) / 6, 3))
        print(n, k, m, *results, flush=True)


for names in [["gate", "up"], ["down"]]:
    benchmark(names)
