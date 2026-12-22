"""Size-based MLP dispatch for the single-GPU Muse 1.5 NVFP4 server."""

import math
import os

import torch
from vllm import _custom_ops as ops
from vllm.model_executor.layers.quantization.utils.marlin_utils_fp4 import (
    apply_fp4_marlin_linear,
)
from vllm.model_executor.layers.quantization.utils.nvfp4_utils import swizzle_blockscale

MARLIN_MAX_ROWS = int(os.getenv("MUSE_MARLIN_MAX_ROWS", "64"))
if MARLIN_MAX_ROWS not in (32, 64, 128, 256, 512):
    raise ValueError("Choose a profiled Marlin limit between 32 and 512 rows")


def retain_prefill_weights(layer: torch.nn.Module) -> None:
    # W4A16 layers, including the assistant, have no activation calibration.
    if not hasattr(layer, "input_global_scale_inv"):
        return
    n = layer.output_size_per_partition
    k = layer.input_size_per_partition
    if (n, k) not in {(39936, 6656), (6656, 19968)}:
        raise ValueError(f"Unexpected Muse W4A4 projection {n} x {k}")
    if layer.weight.shape != (n, k // 2) or not hasattr(layer, "alpha"):
        raise ValueError("Expected single-GPU ModelOpt weights with calibrated scales")
    # Marlin's repacker can overwrite the old parameter storage in place.
    layer.register_buffer(
        "thor_packed", layer.weight.detach().clone(), persistent=False
    )
    layer.register_buffer(
        "thor_scales",
        swizzle_blockscale(layer.weight_scale.detach()).clone(),
        persistent=False,
    )


# Keep dispatch inside one op so Dynamo does not specialize a dynamic graph
# at the threshold. Rows up to MARLIN_MAX_ROWS (default 64 = 4 slots x 16
# verify tokens) use Marlin; larger prefill chunks use CUTLASS FP4.
@torch.library.custom_op("thor_muse::mlp", mutates_args=())
def project(
    x: torch.Tensor,
    marlin_w: torch.Tensor,
    marlin_s: torch.Tensor,
    marlin_g: torch.Tensor,
    packed: torch.Tensor,
    scales: torch.Tensor,
    inv: torch.Tensor,
    alpha: torch.Tensor,
) -> torch.Tensor:
    n, k = packed.shape[0], packed.shape[1] * 2
    flat = x.reshape(-1, k)
    if flat.shape[0] <= MARLIN_MAX_ROWS:
        return apply_fp4_marlin_linear(x, marlin_w, marlin_s, marlin_g, None, n, k)
    q, sf = ops.scaled_fp4_quant(flat, inv, is_sf_swizzled_layout=True, padded_n=k)
    out = ops.cutlass_scaled_fp4_mm(q, packed, sf, scales, alpha, x.dtype)
    return out.view(*x.shape[:-1], n)


@project.register_fake
def fake_project(x, marlin_w, marlin_s, marlin_g, packed, scales, inv, alpha):
    return x.new_empty((*x.shape[:-1], packed.shape[0]))


# Experimental: BF16 prefill for W4A16 layers (attention projections and the
# DFlash2 assistant). Marlin dequantizes NVFP4 to BF16 inside the kernel, so a
# cuBLAS GEMM on a pre-dequantized copy computes the same products. Each copy
# is checked against Marlin at load time. Costs about 14 GiB on Muse.
BF16_PREFILL = os.getenv("MUSE_BF16_PREFILL", "0") == "1"
# Below about 384 rows the BF16 GEMM is bound by reading 4x the weight bytes
# and Marlin wins; from 512 rows BF16 wins or ties for every W4A16 shape.
BF16_MIN_ROWS = int(os.getenv("MUSE_BF16_MIN_ROWS", "512"))
_WARMED: set[tuple[int, int]] = set()


def dequantize_w4a16(layer: torch.nn.Module) -> list[torch.Tensor] | None:
    """Return BF16 candidates (direct and inverted global scale) before Marlin repacking."""
    if not BF16_PREFILL or hasattr(layer, "input_global_scale_inv"):
        return None
    n = layer.output_size_per_partition
    if n >= 100_000:  # output head: prefill computes only the last rows
        return None
    from vllm.model_executor.layers.quantization.utils.nvfp4_emulation_utils import (
        dequantize_nvfp4_linear_weight,
    )

    scale = layer.weight_global_scale.detach().float().reshape(-1)
    widths = list(getattr(layer, "output_partition_sizes", None) or [n])
    if scale.numel() == 1:
        widths = [n]
    elif scale.numel() != len(widths):
        raise ValueError(f"Unexpected global scales {scale.numel()} for {widths}")
    return [
        dequantize_nvfp4_linear_weight(
            layer.weight.detach(), layer.weight_scale.detach(), scale, widths,
            torch.bfloat16, 16, invert_global_scales=invert,
        )
        for invert in (False, True)
    ]


def keep_matching_bf16(layer: torch.nn.Module, candidates: list[torch.Tensor]) -> None:
    """After Marlin repacking, keep the candidate that reproduces Marlin's output."""
    n, k = candidates[0].shape
    device = candidates[0].device
    gen = torch.Generator(device=device).manual_seed(321)
    x = torch.randn(16, k, device=device, dtype=torch.bfloat16, generator=gen)
    ref = apply_fp4_marlin_linear(
        x, layer.weight, layer.weight_scale, layer.weight_global_scale, None, n, k
    ).float()
    norm = ref.norm().item()
    if not math.isfinite(norm) or norm <= 0:
        raise ValueError("Invalid Marlin reference norm")
    errors = [((x @ c.T).float() - ref).norm().item() / norm for c in candidates]
    errors = [e if math.isfinite(e) else math.inf for e in errors]
    best = min(range(len(errors)), key=errors.__getitem__)
    if errors[best] > 0.01:
        raise ValueError(f"BF16 copy of a {n} x {k} layer differs from Marlin: {errors}")
    layer.register_buffer("thor_bf16", candidates[best], persistent=False)
    # cuBLAS picks a kernel the first time it sees each row count. Prefill
    # steps have many distinct counts (a 1,024-token chunk plus decode rows),
    # so pay that cost once at load instead of during the first requests.
    if (n, k) not in _WARMED:
        _WARMED.add((n, k))
        dense = candidates[best]
        top = int(os.getenv("MUSE_BF16_WARM_ROWS", "1088"))
        for rows in range(BF16_MIN_ROWS, top + 1):
            torch.nn.functional.linear(x.new_empty(rows, k), dense)


@torch.library.custom_op("thor_muse::w4a16", mutates_args=())
def project_w4a16(
    x: torch.Tensor,
    marlin_w: torch.Tensor,
    marlin_s: torch.Tensor,
    marlin_g: torch.Tensor,
    dense: torch.Tensor,
) -> torch.Tensor:
    n, k = dense.shape
    if x.reshape(-1, k).shape[0] < BF16_MIN_ROWS:
        return apply_fp4_marlin_linear(x, marlin_w, marlin_s, marlin_g, None, n, k)
    return torch.nn.functional.linear(x, dense)


@project_w4a16.register_fake
def fake_project_w4a16(x, marlin_w, marlin_s, marlin_g, dense):
    return x.new_empty((*x.shape[:-1], dense.shape[0]))
