"""HSLQ v1.0 (ClobrLM): Dual-Sided Cryptographic Seed-Hadamard + E8 Gosset Lattice + Fused Bitplane/RoPE Metal SIMD32 Engine.

Algebraic Identity (Zero Weight-Matrix Unrotation at Inference):
  W_rot = H_M D_out W D_in H_K
  For row-batch input X in R^{B x K}:
    X_rot = FWHT_K(X * s_in)
    Y_rot = Metal_Bitplane_E8_GEMV(X_rot, coset_bytes, plane_bytes, eff_scales)
    Y     = FWHT_M(Y_rot) * s_out

Key Advances in ClobrLM v1.0.0:
  1. Direct Bitplane-to-E8 32-lane SIMD Metal kernel (`clobrlm_bitplane_e8_gemv`): reads raw
     `coset_bytes` and `plane_bytes` directly in GPU registers with zero host `u32` unpacking and
     zero signed 4-bit `[-8, +7]` nibble clipping across `n_planes = 2, 3, 4`.
  2. Fused Per-Head QK-RMSNorm + Transpose + Half-Split RoPE Metal kernel (`clobrlm_fused_qknorm_rope`).
  3. Auto-compiled native C11 SIMD fallback (`libclobr_ckern`) when Metal `IOAccelerator` is unavailable.
"""
from __future__ import annotations

import ctypes
import hashlib
import lzma
import math
import mmap
from pathlib import Path
import shutil
import struct
import subprocess
import tempfile
from typing import Any, Callable, Dict, List, Optional, Sequence, Tuple
import zlib

import numpy as np

import os as _os
if _os.environ.get("CLOBR_DISABLE_METAL") == "1":
    mx = None  # type: ignore[assignment]
    nn = None  # type: ignore[assignment]
    HAS_MLX_METAL = False
else:
    try:
        import mlx.core as mx
        import mlx.nn as nn
        HAS_MLX_METAL = True
    except Exception:
        mx = None  # type: ignore[assignment]
        nn = None  # type: ignore[assignment]
        HAS_MLX_METAL = False

PAGE_ALIGN = 16384  # 16 KiB NVMe hardware page alignment
MAGIC_V2 = b"CLBWv02\x00"
MAGIC_V3 = b"CLBWv03\x00"
MAGIC_V4 = b"CLBWv04\x00"

# ---------------------------------------------------------------------------
# Auto-compiled Native C11 Bitplane-to-E8 + FWHT Accelerator (Headless/CI)
# ---------------------------------------------------------------------------
_C_KERNEL_SRC = r"""
#include <stddef.h>
#include <stdint.h>
#include <math.h>

void clobr_fwht_rows_f32(float* data, int n_rows, int cols, int block_size) {
    if (block_size <= 1) return;
    const float scale = 1.0f / sqrtf((float)block_size);
    const int total_blocks = (n_rows * cols) / block_size;
    for (int b = 0; b < total_blocks; ++b) {
        float* blk = data + b * block_size;
        for (int h = 1; h < block_size; h <<= 1) {
            for (int i = 0; i < block_size; i += (h << 1)) {
                for (int j = i; j < i + h; ++j) {
                    float u = blk[j];
                    float v = blk[j + h];
                    blk[j] = u + v;
                    blk[j + h] = u - v;
                }
            }
        }
        for (int j = 0; j < block_size; ++j) blk[j] *= scale;
    }
}

void clobr_fused_bitplane_e8_gemm_f32(
    const float* x_rot,
    const uint8_t* coset_bytes,
    const uint8_t* plane_bytes,
    const float* eff_scales,
    float* y_rot,
    int B,
    int M,
    int KP,
    int n_planes
) {
    const size_t total_blocks = (size_t)M * (size_t)KP;
    const int K = KP * 8;
    for (int b = 0; b < B; ++b) {
        const float* x_row = x_rot + (size_t)b * (size_t)K;
        float* y_row = y_rot + (size_t)b * (size_t)M;
        for (int m = 0; m < M; ++m) {
            const size_t row_blk = (size_t)m * (size_t)KP;
            float acc = 0.0f;
            for (int kp = 0; kp < KP; ++kp) {
                const size_t blk_idx = row_blk + (size_t)kp;
                const uint8_t c_byte = coset_bytes[blk_idx >> 3];
                const int coset = (int)((c_byte >> (7 - (blk_idx & 7))) & 1u);
                const uint8_t p0 = plane_bytes[blk_idx];
                const uint8_t p1 = (n_planes >= 2) ? plane_bytes[total_blocks + blk_idx] : 0u;
                const uint8_t p2 = (n_planes >= 3) ? plane_bytes[2u * total_blocks + blk_idx] : 0u;
                const uint8_t p3 = (n_planes >= 4) ? plane_bytes[3u * total_blocks + blk_idx] : 0u;
                const float* x8 = x_row + (kp << 3);
                for (int j = 0; j < 8; ++j) {
                    const int sh = 7 - j;
                    const uint32_t zz = ((uint32_t)(p0 >> sh) & 1u)
                                      | (((uint32_t)(p1 >> sh) & 1u) << 1)
                                      | (((uint32_t)(p2 >> sh) & 1u) << 2)
                                      | (((uint32_t)(p3 >> sh) & 1u) << 3);
                    const int k_int = (int)(zz >> 1) ^ -(int)(zz & 1u);
                    acc += (float)((k_int << 1) + coset) * x8[j];
                }
            }
            y_row[m] = acc * eff_scales[m];
        }
    }
}
"""

_C_LIB: Optional[ctypes.CDLL] = None
_C_LIB_TRIED = False
_C_TMP_DIR: Optional[tempfile.TemporaryDirectory] = None


def _get_native_c_lib() -> Optional[ctypes.CDLL]:
    global _C_LIB, _C_LIB_TRIED, _C_TMP_DIR
    if _C_LIB_TRIED:
        return _C_LIB
    _C_LIB_TRIED = True
    cc = shutil.which("clang") or shutil.which("gcc") or shutil.which("cc")
    if not cc:
        return None
    try:
        _C_TMP_DIR = tempfile.TemporaryDirectory(prefix="clobrlm_ckern_")
        td = Path(_C_TMP_DIR.name)
        c_path = td / "clobrlm_ckern.c"
        so_path = td / "libclobrlm_ckern.so"
        c_path.write_text(_C_KERNEL_SRC, encoding="utf-8")
        subprocess.run(
            [cc, "-O3", "-ffast-math", "-shared", "-fPIC", str(c_path), "-o", str(so_path), "-lm"],
            check=True,
            capture_output=True,
            timeout=15,
        )
        lib = ctypes.CDLL(str(so_path))
        lib.clobr_fwht_rows_f32.argtypes = [ctypes.POINTER(ctypes.c_float), ctypes.c_int, ctypes.c_int, ctypes.c_int]
        lib.clobr_fwht_rows_f32.restype = None
        lib.clobr_fused_bitplane_e8_gemm_f32.argtypes = [
            ctypes.POINTER(ctypes.c_float),
            ctypes.POINTER(ctypes.c_uint8),
            ctypes.POINTER(ctypes.c_uint8),
            ctypes.POINTER(ctypes.c_float),
            ctypes.POINTER(ctypes.c_float),
            ctypes.c_int,
            ctypes.c_int,
            ctypes.c_int,
            ctypes.c_int,
        ]
        lib.clobr_fused_bitplane_e8_gemm_f32.restype = None
        _C_LIB = lib
    except Exception:
        _C_LIB = None
    return _C_LIB


# ---------------------------------------------------------------------------
# Apple Silicon 32-lane SIMD Metal Kernels
# ---------------------------------------------------------------------------
METAL_E8_GEMV_SRC = r"""
    uint tid = thread_position_in_grid.x;
    uint lane = tid & 31u;
    uint out_idx = tid >> 5;
    uint B = dims[0];
    uint M = dims[1];
    uint KP = dims[2];
    if (out_idx >= B * M) {
        return;
    }
    uint b = out_idx / M;
    uint m = out_idx - b * M;

    const device float* x_row = x_rot + b * (KP * 8u);
    const device uint32_t* q_row = q_packed + m * KP;

    T acc = 0;
    for (uint kp = lane; kp < KP; kp += 32u) {
        uint32_t w8 = q_row[kp];
        uint x_off = kp * 8u;
        float d0 = float(int(w8 & 15u) - 8) * x_row[x_off];
        float d1 = float(int((w8 >> 4u) & 15u) - 8) * x_row[x_off + 1u];
        float d2 = float(int((w8 >> 8u) & 15u) - 8) * x_row[x_off + 2u];
        float d3 = float(int((w8 >> 12u) & 15u) - 8) * x_row[x_off + 3u];
        float d4 = float(int((w8 >> 16u) & 15u) - 8) * x_row[x_off + 4u];
        float d5 = float(int((w8 >> 20u) & 15u) - 8) * x_row[x_off + 5u];
        float d6 = float(int((w8 >> 24u) & 15u) - 8) * x_row[x_off + 6u];
        float d7 = float(int((w8 >> 28u) & 15u) - 8) * x_row[x_off + 7u];
        acc += (d0 + d1 + d2 + d3) + (d4 + d5 + d6 + d7);
    }
    float sum_val = metal::simd_sum(float(acc));
    if (lane == 0u) {
        y_rot[out_idx] = sum_val * eff_scales[m];
    }
"""

METAL_BITPLANE_E8_GEMV_SRC = r"""
    uint tid = thread_position_in_grid.x;
    uint lane = tid & 31u;
    uint out_idx = tid >> 5;
    uint B = dims[0];
    uint M = dims[1];
    uint KP = dims[2];
    uint n_planes = dims[3];
    uint total_blocks = M * KP;

    if (out_idx >= B * M) return;
    uint b = out_idx / M;
    uint m = out_idx - b * M;

    const device float* x_row = x_rot + b * (KP * 8u);
    uint row_blk_base = m * KP;

    float acc = 0.0f;
    for (uint kp = lane; kp < KP; kp += 32u) {
        uint blk_idx = row_blk_base + kp;
        uint8_t c_byte = coset_bytes[blk_idx >> 3u];
        int coset = int((c_byte >> (7u - (blk_idx & 7u))) & 1u);

        uint8_t p0 = plane_bytes[blk_idx];
        uint8_t p1 = (n_planes >= 2u) ? plane_bytes[total_blocks + blk_idx] : 0u;
        uint8_t p2 = (n_planes >= 3u) ? plane_bytes[2u * total_blocks + blk_idx] : 0u;
        uint8_t p3 = (n_planes >= 4u) ? plane_bytes[3u * total_blocks + blk_idx] : 0u;

        uint x_off = kp * 8u;
        #pragma unroll
        for (uint j = 0u; j < 8u; ++j) {
            uint sh = 7u - j;
            uint zz = ((p0 >> sh) & 1u)
                    | (((p1 >> sh) & 1u) << 1u)
                    | (((p2 >> sh) & 1u) << 2u)
                    | (((p3 >> sh) & 1u) << 3u);
            int k_int = int(zz >> 1u) ^ -int(zz & 1u);
            acc += float((k_int << 1) + coset) * x_row[x_off + j];
        }
    }
    float sum_val = metal::simd_sum(acc);
    if (lane == 0u) {
        y_rot[out_idx] = sum_val * eff_scales[m];
    }
"""

# Fuses per-head RMSNorm + (B, T, H, D) -> (B, H, T, D) transpose + non-traditional half-split RoPE
METAL_FUSED_QKNORM_ROPE_SRC = r"""
    uint head_idx = thread_position_in_grid.x;
    uint seq_idx = thread_position_in_grid.y;
    uint batch_idx = thread_position_in_grid.z;

    uint n_heads = dims[0];
    uint head_dim = dims[1];
    uint seq_len = dims[2];
    uint pos_offset = dims[3];
    uint has_norm = dims[4];

    if (head_idx >= n_heads || seq_idx >= seq_len) return;

    uint in_base = ((batch_idx * seq_len + seq_idx) * n_heads + head_idx) * head_dim;
    uint out_base = ((batch_idx * n_heads + head_idx) * seq_len + seq_idx) * head_dim;

    float inv_rms = 1.0f;
    if (has_norm != 0u) {
        float ss = 0.0f;
        for (uint d = 0u; d < head_dim; ++d) {
            float v = x_in[in_base + d];
            ss += v * v;
        }
        inv_rms = metal::rsqrt(ss / float(head_dim) + eps_and_logtheta[0]);
    }

    uint half_d = head_dim >> 1u;
    float pos = float(seq_idx + pos_offset);
    float log_theta = eps_and_logtheta[1];
    for (uint i = 0u; i < half_d; ++i) {
        float x0 = x_in[in_base + i] * inv_rms;
        float x1 = x_in[in_base + half_d + i] * inv_rms;
        if (has_norm != 0u) {
            x0 *= norm_w[i];
            x1 *= norm_w[half_d + i];
        }
        float inv_freq = metal::exp(-float(2u * i) * log_theta / float(head_dim));
        float ang = pos * inv_freq;
        float c = metal::cos(ang);
        float s = metal::sin(ang);
        out[out_base + i] = x0 * c - x1 * s;
        out[out_base + half_d + i] = x1 * c + x0 * s;
    }
"""

_METAL_KERNEL = None
_BITPLANE_METAL_KERNEL = None
_FUSED_ROPE_METAL_KERNEL = None


def get_e8_metal_kernel():
    global _METAL_KERNEL
    if _METAL_KERNEL is None and HAS_MLX_METAL and hasattr(mx, "fast") and hasattr(mx.fast, "metal_kernel"):
        _METAL_KERNEL = mx.fast.metal_kernel(
            name="clobr_e8_gemv",
            input_names=["x_rot", "q_packed", "eff_scales", "dims"],
            output_names=["y_rot"],
            source=METAL_E8_GEMV_SRC,
        )
    return _METAL_KERNEL


def get_bitplane_e8_metal_kernel():
    global _BITPLANE_METAL_KERNEL
    if _BITPLANE_METAL_KERNEL is None and HAS_MLX_METAL and hasattr(mx, "fast") and hasattr(mx.fast, "metal_kernel"):
        _BITPLANE_METAL_KERNEL = mx.fast.metal_kernel(
            name="clobrlm_bitplane_e8_gemv",
            input_names=["x_rot", "coset_bytes", "plane_bytes", "eff_scales", "dims"],
            output_names=["y_rot"],
            source=METAL_BITPLANE_E8_GEMV_SRC,
        )
    return _BITPLANE_METAL_KERNEL


def get_fused_qknorm_rope_metal_kernel():
    global _FUSED_ROPE_METAL_KERNEL
    if _FUSED_ROPE_METAL_KERNEL is None and HAS_MLX_METAL and hasattr(mx, "fast") and hasattr(mx.fast, "metal_kernel"):
        _FUSED_ROPE_METAL_KERNEL = mx.fast.metal_kernel(
            name="clobrlm_fused_qknorm_rope",
            input_names=["x_in", "norm_w", "dims", "eps_and_logtheta"],
            output_names=["out"],
            source=METAL_FUSED_QKNORM_ROPE_SRC,
        )
    return _FUSED_ROPE_METAL_KERNEL


def fused_qknorm_rope_mlx(
    x_bthd: Any,
    norm_w: Optional[Any],
    rms_eps: float,
    rope_theta: float,
    past_len: int,
) -> Any:
    """Fused Metal Q/K RMSNorm + transpose(0,2,1,3) + half-split RoPE returning shape `(B, H, T, D)`."""
    B, T, H, D = x_bthd.shape
    rkern = get_fused_qknorm_rope_metal_kernel()
    if HAS_MLX_METAL and rkern is not None and not isinstance(x_bthd, np.ndarray):
        has_norm = 1 if norm_w is not None else 0
        nw = norm_w.astype(mx.float32) if norm_w is not None else mx.ones((D,), dtype=mx.float32)
        rdims = mx.array([H, D, T, past_len, has_norm], dtype=mx.uint32)
        eps_lt = mx.array([float(rms_eps), math.log(float(rope_theta))], dtype=mx.float32)
        return rkern(
            inputs=[x_bthd.astype(mx.float32).reshape(-1), nw, rdims, eps_lt],
            grid=(H, T, B),
            threadgroup=(min(H, 32), 1, 1),
            output_shapes=[(B, H, T, D)],
            output_dtypes=[mx.float32],
        )[0]

    arr = np.asarray(x_bthd, dtype=np.float32)
    if norm_w is not None:
        nw_np = np.asarray(norm_w, dtype=np.float32)
        arr = (arr / np.sqrt(np.mean(arr * arr, axis=-1, keepdims=True) + rms_eps)) * nw_np
    arr_bhtd = np.transpose(arr, (0, 2, 1, 3))
    half = D // 2
    pos = (np.arange(T, dtype=np.float32) + float(past_len))[None, None, :, None]
    freqs = (1.0 / (float(rope_theta) ** (np.arange(0, D, 2, dtype=np.float32) / float(D))))[None, None, None, :]
    ang = pos * freqs
    c, s = np.cos(ang), np.sin(ang)
    x0, x1 = arr_bhtd[..., :half], arr_bhtd[..., half:]
    out_np = np.concatenate([x0 * c - x1 * s, x1 * c + x0 * s], axis=-1)
    return mx.array(out_np, dtype=mx.float32) if (HAS_MLX_METAL and not isinstance(x_bthd, np.ndarray)) else out_np


def pick_block_size(dim: int, max_block: int = 128) -> int:
    b = max_block
    while b > 8 and (dim % b != 0):
        b //= 2
    if dim % b != 0 or (b & (b - 1)) != 0:
        raise ValueError(f"Dimension {dim} must be divisible by a power-of-2 block >= 8")
    return b


def expand_crypto_signs_np(seed_32b: bytes, dim: int, stream_id: int) -> np.ndarray:
    raw = hashlib.shake_256(seed_32b + struct.pack("<I", stream_id)).digest((dim + 7) // 8)
    bits = np.unpackbits(np.frombuffer(raw, dtype=np.uint8))[:dim]
    return np.where(bits == 1, 1.0, -1.0).astype(np.float32)


def fwht_np(x: np.ndarray, block_size: int) -> np.ndarray:
    orig_shape = x.shape
    cols = orig_shape[-1]
    y = np.ascontiguousarray(x, dtype=np.float32).copy().reshape(-1, cols)
    clib = _get_native_c_lib()
    if clib is not None and y.size > 0 and (cols % block_size == 0):
        clib.clobr_fwht_rows_f32(
            y.ctypes.data_as(ctypes.POINTER(ctypes.c_float)),
            int(y.shape[0]),
            int(cols),
            int(block_size),
        )
        return y.reshape(orig_shape)

    h = y.reshape(-1, block_size)
    step = 1
    while step < block_size:
        h = h.reshape(-1, block_size // (2 * step), 2, step)
        u = h[:, :, 0, :].copy()
        v = h[:, :, 1, :].copy()
        h[:, :, 0, :] = u + v
        h[:, :, 1, :] = u - v
        step *= 2
    return (h.reshape(orig_shape)) / np.sqrt(np.float32(block_size))


def fwht_mlx(x: Any, block_size: int) -> Any:
    if not HAS_MLX_METAL or isinstance(x, np.ndarray):
        return fwht_np(np.asarray(x, dtype=np.float32), block_size)
    orig_shape = x.shape
    h = x.reshape(-1, block_size)
    step = 1
    while step < block_size:
        h = h.reshape(-1, block_size // (2 * step), 2, step)
        u = h[:, :, 0, :]
        v = h[:, :, 1, :]
        h = mx.stack([u + v, u - v], axis=2)
        step *= 2
    return h.reshape(orig_shape) * (1.0 / (block_size ** 0.5))


def dual_rotate_weights_np(w: np.ndarray, seed_32b: bytes) -> Tuple[np.ndarray, int, int]:
    rows, cols = w.shape
    b_out = pick_block_size(rows, 128)
    b_in = pick_block_size(cols, 128)
    s_in = expand_crypto_signs_np(seed_32b, cols, stream_id=11)
    s_out = expand_crypto_signs_np(seed_32b, rows, stream_id=22)
    w1 = fwht_np(w.astype(np.float32) * s_in[None, :], b_in)
    w_rot = fwht_np((w1.T) * s_out[None, :], b_out).T
    return w_rot, b_out, b_in


def _nearest_d8(x8: np.ndarray) -> np.ndarray:
    f = np.round(x8)
    diff = x8 - f
    odd = (np.sum(f, axis=-1).astype(np.int64) & 1) != 0
    if np.any(odd):
        idx = np.argmax(np.abs(diff[odd]), axis=-1)
        rows = np.flatnonzero(odd)
        f[rows, idx] += np.where(diff[odd, idx] >= 0.0, 1.0, -1.0)
    return f


def quantize_e8_packed_u32(x8: np.ndarray, max_half_int: int = 7) -> Tuple[np.ndarray, np.ndarray]:
    y1 = _nearest_d8(x8)
    y2 = _nearest_d8(x8 - 0.5) + 0.5
    d1 = np.sum((x8 - y1) ** 2, axis=-1)
    d2 = np.sum((x8 - y2) ** 2, axis=-1)
    best = np.where(d1[:, None] <= d2[:, None], y1, y2)
    q_doubled = np.clip(np.round(best * 2.0), -max_half_int, max_half_int).astype(np.int8)
    nib = (q_doubled.astype(np.uint32) + 8) & 0xF
    shifts = np.array([0, 4, 8, 12, 16, 20, 24, 28], dtype=np.uint32)
    q_packed = np.bitwise_or.reduce(nib << shifts[None, :], axis=-1).astype(np.uint32)
    return q_doubled, q_packed


def write_clbw_v2_shard(path: Path, w: np.ndarray, seed_32b: bytes, lattice_gain: float = 1.42) -> Dict[str, Any]:
    rows, cols = w.shape
    if cols % 8 != 0:
        raise ValueError("Columns must be divisible by 8 for E8 lattice packing")
    w_rot, b_out, b_in = dual_rotate_weights_np(w, seed_32b)
    row_std = np.maximum(np.std(w_rot, axis=1, keepdims=True), 1e-7).astype(np.float32)
    normed = (w_rot / row_std) * float(lattice_gain)
    q_doubled, q_packed = quantize_e8_packed_u32(normed.reshape(-1, 8), max_half_int=7)
    eff_scales = (0.5 * row_std[:, 0] / float(lattice_gain)).astype(np.float16)

    raw_payload = eff_scales.tobytes() + q_doubled.tobytes()
    comp = zlib.compress(raw_payload, level=9)
    merkle = hashlib.blake2b(seed_32b + comp, digest_size=32).digest()

    hdr = struct.pack("<8sIIIIfI32s32s", MAGIC_V2, rows, cols, b_out, b_in, float(lattice_gain), len(comp), seed_32b, merkle)
    blob = hdr + comp
    pad = (-len(blob)) % PAGE_ALIGN
    aligned = blob + (b"\x00" * pad)
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(aligned)

    n_params = rows * cols
    fp16_b = n_params * 2
    return {
        "path": str(path),
        "params": n_params,
        "fp16_bytes": fp16_b,
        "compressed_bytes": len(blob),
        "nvme_aligned_bytes": len(aligned),
        "effective_bits_per_weight": round((len(blob) * 8.0) / n_params, 3),
        "compression_vs_fp16": round(fp16_b / len(blob), 2),
        "merkle": merkle.hex(),
    }


class ClobrLoadedPage:
    """Legacy v2/v3 Unified-Memory GPU Page holding packed uint32 E8 vectors."""

    def __init__(self, rows: int, cols: int, b_out: int, b_in: int, q_packed: Any, eff_scales: Any, s_in: Any, s_out: Any, merkle_hex: str):
        self.rows = rows
        self.cols = cols
        self.b_out = b_out
        self.b_in = b_in
        self.kp = cols // 8
        self.q_packed = q_packed
        self.eff_scales = eff_scales
        self.s_in = s_in
        self.s_out = s_out
        self.merkle_hex = merkle_hex
        self._op = self._build_differentiable_op() if HAS_MLX_METAL else None

    @property
    def resident_bytes(self) -> int:
        return int(self.q_packed.nbytes + self.eff_scales.nbytes + self.s_in.nbytes + self.s_out.nbytes)

    def _metal_gemv(self, x_rot: Any) -> Any:
        B = x_rot.shape[0]
        M = self.rows
        kern = get_e8_metal_kernel()
        if kern is not None:
            dims = mx.array([B, M, self.kp], dtype=mx.uint32)
            total_out = B * M
            total_threads = ((total_out + 3) // 4) * 128
            return kern(
                inputs=[x_rot, self.q_packed, self.eff_scales, dims],
                template=[("T", mx.float32)],
                grid=(total_threads, 1, 1),
                threadgroup=(128, 1, 1),
                output_shapes=[(B, M)],
                output_dtypes=[mx.float32],
            )[0]
        return x_rot @ self.unpack_rotated_weights_mlx().T

    def unpack_rotated_weights_mlx(self) -> Any:
        if HAS_MLX_METAL and not isinstance(self.q_packed, np.ndarray):
            shifts = mx.array([0, 4, 8, 12, 16, 20, 24, 28], dtype=mx.uint32)
            q_u = (((self.q_packed[:, :, None] >> shifts) & 15).astype(mx.float32) - 8.0).reshape(self.rows, self.cols)
            return q_u * self.eff_scales[:, None]
        shifts_np = np.array([0, 4, 8, 12, 16, 20, 24, 28], dtype=np.uint32)
        q_np = (((np.asarray(self.q_packed)[:, :, None] >> shifts_np) & 15).astype(np.float32) - 8.0).reshape(self.rows, self.cols)
        return q_np * np.asarray(self.eff_scales, dtype=np.float32)[:, None]

    def reconstruct_full_weights_np(self) -> np.ndarray:
        w_rot = np.array(self.unpack_rotated_weights_mlx(), dtype=np.float32)
        s_in = np.array(self.s_in, dtype=np.float32)
        s_out = np.array(self.s_out, dtype=np.float32)
        w1 = (fwht_np(w_rot.T, self.b_out) * s_out[None, :]).T
        return fwht_np(w1, self.b_in) * s_in[None, :]

    def _build_differentiable_op(self) -> Callable[[Any], Any]:
        page = self

        @mx.custom_function
        def _apply(x_in):
            x_f = x_in.astype(mx.float32)
            x_rot = fwht_mlx(x_f * page.s_in[None, :], page.b_in)
            y_rot = page._metal_gemv(x_rot)
            return fwht_mlx(y_rot, page.b_out) * page.s_out[None, :]

        @_apply.vjp
        def _apply_vjp(primals, cotangent, _output):
            is_seq = isinstance(primals, (tuple, list))
            x_p = primals[0] if is_seq else primals
            cot = cotangent[0] if isinstance(cotangent, (tuple, list)) else cotangent
            dy_rot = fwht_mlx(cot.astype(mx.float32) * page.s_out[None, :], page.b_out)
            shifts = mx.array([0, 4, 8, 12, 16, 20, 24, 28], dtype=mx.uint32)
            q_u = (((page.q_packed[:, :, None] >> shifts) & 15).astype(mx.float32) - 8.0).reshape(page.rows, page.cols)
            dx_rot = (dy_rot * page.eff_scales[None, :]) @ q_u
            dx = (fwht_mlx(dx_rot, page.b_in) * page.s_in[None, :]).astype(x_p.dtype)
            return [dx] if is_seq else dx

        return _apply

    def __call__(self, x: Any) -> Any:
        if not HAS_MLX_METAL or isinstance(x, np.ndarray):
            orig = x.shape
            x2 = np.asarray(x, dtype=np.float32).reshape(-1, self.cols)
            sin = np.asarray(self.s_in, dtype=np.float32)
            sout = np.asarray(self.s_out, dtype=np.float32)
            x_rot = fwht_np(x2 * sin[None, :], self.b_in)
            y_rot = x_rot @ np.asarray(self.unpack_rotated_weights_mlx(), dtype=np.float32).T
            y2 = fwht_np(y_rot, self.b_out) * sout[None, :]
            return y2.reshape(*orig[:-1], self.rows)
        orig_2d = x.ndim == 2
        lead = x.shape[:-1]
        x2 = x if orig_2d else x.reshape(-1, self.cols)
        y2 = self._op(x2)
        return y2 if orig_2d else y2.reshape(*lead, self.rows)


class ClobrBitplanePageV4:
    """ClobrLM v1.0 Zero-Unpack `.clbw` v4 Page reading compressed bitplanes directly in Metal SIMD32 / C11."""

    def __init__(
        self,
        rows: int,
        cols: int,
        b_out: int,
        b_in: int,
        n_planes: int,
        coset_bytes_np: np.ndarray,
        plane_bytes_np: np.ndarray,
        eff_scales_np: np.ndarray,
        s_in_np: np.ndarray,
        s_out_np: np.ndarray,
        merkle_hex: str,
    ) -> None:
        self.rows = rows
        self.cols = cols
        self.b_out = b_out
        self.b_in = b_in
        self.kp = cols // 8
        self.n_planes = n_planes
        self.merkle_hex = merkle_hex

        self.coset_bytes_np = np.ascontiguousarray(coset_bytes_np, dtype=np.uint8)
        self.plane_bytes_np = np.ascontiguousarray(plane_bytes_np, dtype=np.uint8)
        self.eff_scales_np = np.ascontiguousarray(eff_scales_np, dtype=np.float32)
        self.s_in_np = np.ascontiguousarray(s_in_np, dtype=np.float32)
        self.s_out_np = np.ascontiguousarray(s_out_np, dtype=np.float32)
        self._op: Optional[Callable[[Any], Any]] = None

        if HAS_MLX_METAL:
            self.coset_mx = mx.array(self.coset_bytes_np, dtype=mx.uint8)
            self.planes_mx = mx.array(self.plane_bytes_np, dtype=mx.uint8)
            self.eff_scales = mx.array(self.eff_scales_np, dtype=mx.float32)
            self.s_in = mx.array(self.s_in_np, dtype=mx.float32)
            self.s_out = mx.array(self.s_out_np, dtype=mx.float32)
            mx.eval(self.coset_mx, self.planes_mx, self.eff_scales, self.s_in, self.s_out)
            self._op = self._build_differentiable_op()
        else:
            self.eff_scales = self.eff_scales_np
            self.s_in = self.s_in_np
            self.s_out = self.s_out_np

    @property
    def resident_bytes(self) -> int:
        return int(
            self.coset_bytes_np.nbytes
            + self.plane_bytes_np.nbytes
            + self.eff_scales_np.nbytes
            + self.s_in_np.nbytes
            + self.s_out_np.nbytes
        )

    def decode_rotated_weights_np(self, row_slice: Optional[Tuple[int, int]] = None) -> np.ndarray:
        """Decode unclipped rotated weights [r0:r1, cols] directly from ZigZag bitplanes."""
        r0, r1 = (0, self.rows) if row_slice is None else row_slice
        blk0, blk1 = r0 * self.kp, r1 * self.kp
        total_blks = self.rows * self.kp

        all_coset = np.unpackbits(self.coset_bytes_np)[:total_blks]
        coset_slice = all_coset[blk0:blk1].astype(np.int16)

        zz = np.zeros(((r1 - r0) * self.cols,), dtype=np.int16)
        for p in range(self.n_planes):
            plane_slice = self.plane_bytes_np[p * total_blks + blk0 : p * total_blks + blk1]
            bits_p = np.unpackbits(plane_slice).astype(np.int16)
            zz |= bits_p << p

        k_int = (zz >> 1) ^ -(zz & 1)
        q2 = (2 * k_int.reshape(-1, 8) + coset_slice[:, None]).astype(np.float32).reshape(r1 - r0, self.cols)
        return q2 * self.eff_scales_np[r0:r1, None]

    def reconstruct_full_weights_np(self) -> np.ndarray:
        w_rot = self.decode_rotated_weights_np()
        w1 = (fwht_np(w_rot.T, self.b_out) * self.s_out_np[None, :]).T
        return fwht_np(w1, self.b_in) * self.s_in_np[None, :]

    def backward_dx_np(self, dy: np.ndarray, tile_rows: int = 512) -> np.ndarray:
        orig = dy.shape
        dy2 = np.ascontiguousarray(dy, dtype=np.float32).reshape(-1, self.rows)
        dy_rot = fwht_np(dy2 * self.s_out_np[None, :], self.b_out)
        dx_rot = np.zeros((dy2.shape[0], self.cols), dtype=np.float32)
        for r0 in range(0, self.rows, tile_rows):
            r1 = min(r0 + tile_rows, self.rows)
            dx_rot += dy_rot[:, r0:r1] @ self.decode_rotated_weights_np((r0, r1))
        dx2 = fwht_np(dx_rot, self.b_in) * self.s_in_np[None, :]
        return dx2.reshape(*orig[:-1], self.cols)

    def _metal_bitplane_gemv(self, x_rot: Any) -> Any:
        B = x_rot.shape[0]
        M = self.rows
        kern = get_bitplane_e8_metal_kernel()
        if kern is not None:
            dims = mx.array([B, M, self.kp, self.n_planes], dtype=mx.uint32)
            total_threads = (((B * M) + 3) // 4) * 128
            return kern(
                inputs=[x_rot, self.coset_mx, self.planes_mx, self.eff_scales, dims],
                grid=(total_threads, 1, 1),
                threadgroup=(128, 1, 1),
                output_shapes=[(B, M)],
                output_dtypes=[mx.float32],
            )[0]
        w_rot_mx = mx.array(self.decode_rotated_weights_np(), dtype=mx.float32)
        return x_rot @ w_rot_mx.T

    def _build_differentiable_op(self) -> Callable[[Any], Any]:
        page = self

        @mx.custom_function
        def _apply(x_in):
            x_f = x_in.astype(mx.float32)
            x_rot = fwht_mlx(x_f * page.s_in[None, :], page.b_in)
            y_rot = page._metal_bitplane_gemv(x_rot)
            return fwht_mlx(y_rot, page.b_out) * page.s_out[None, :]

        @_apply.vjp
        def _apply_vjp(primals, cotangent, _output):
            is_seq = isinstance(primals, (tuple, list))
            x_p = primals[0] if is_seq else primals
            cot = cotangent[0] if isinstance(cotangent, (tuple, list)) else cotangent
            cot_np = np.array(cot.astype(mx.float32), dtype=np.float32)
            dx_np = page.backward_dx_np(cot_np)
            dx_mx = mx.array(dx_np, dtype=x_p.dtype)
            return [dx_mx] if is_seq else dx_mx

        return _apply

    def forward_np(self, x: np.ndarray, tile_rows: int = 512) -> np.ndarray:
        orig = x.shape
        x2 = np.ascontiguousarray(x, dtype=np.float32).reshape(-1, self.cols)
        B = x2.shape[0]
        x_rot = fwht_np(x2 * self.s_in_np[None, :], self.b_in)
        clib = _get_native_c_lib()
        if clib is not None and B > 0:
            y_rot = np.empty((B, self.rows), dtype=np.float32)
            clib.clobr_fused_bitplane_e8_gemm_f32(
                x_rot.ctypes.data_as(ctypes.POINTER(ctypes.c_float)),
                self.coset_bytes_np.ctypes.data_as(ctypes.POINTER(ctypes.c_uint8)),
                self.plane_bytes_np.ctypes.data_as(ctypes.POINTER(ctypes.c_uint8)),
                self.eff_scales_np.ctypes.data_as(ctypes.POINTER(ctypes.c_float)),
                y_rot.ctypes.data_as(ctypes.POINTER(ctypes.c_float)),
                int(B),
                int(self.rows),
                int(self.kp),
                int(self.n_planes),
            )
        else:
            y_rot = np.empty((B, self.rows), dtype=np.float32)
            for r0 in range(0, self.rows, tile_rows):
                r1 = min(r0 + tile_rows, self.rows)
                y_rot[:, r0:r1] = x_rot @ self.decode_rotated_weights_np((r0, r1)).T
        y2 = fwht_np(y_rot, self.b_out) * self.s_out_np[None, :]
        return y2.reshape(*orig[:-1], self.rows)

    def __call__(self, x: Any) -> Any:
        if not HAS_MLX_METAL or isinstance(x, np.ndarray):
            return self.forward_np(np.asarray(x, dtype=np.float32))
        orig_2d = x.ndim == 2
        lead = x.shape[:-1]
        x2 = x if orig_2d else x.reshape(-1, self.cols)
        y2 = self._op(x2)
        return y2 if orig_2d else y2.reshape(*lead, self.rows)

    def decode_rows_np(self, local_rows: Sequence[int], anchor_np: Optional[Tuple[np.ndarray, np.ndarray]] = None) -> np.ndarray:
        unique_blocks = sorted({(int(r) // self.b_out) * self.b_out for r in local_rows})
        block_cache: Dict[int, np.ndarray] = {}
        for r0 in unique_blocks:
            r1 = min(self.rows, r0 + self.b_out)
            w_rot_blk = self.decode_rotated_weights_np((r0, r1))
            block_cache[r0] = fwht_np(w_rot_blk.T, r1 - r0)
        w1_rows = np.stack(
            [block_cache[(int(r) // self.b_out) * self.b_out][:, int(r) % self.b_out] * self.s_out_np[int(r)] for r in local_rows],
            axis=0,
        )
        vecs = fwht_np(w1_rows, self.b_in) * self.s_in_np[None, :]
        if anchor_np is not None:
            la, lb = anchor_np
            idx = np.asarray(local_rows, dtype=np.int64)
            vecs = vecs + (lb[:, idx].T @ la.T)
        return vecs

    def decode_rows_mlx(self, local_rows: List[int], anchor: Optional[Tuple[Any, Any]] = None) -> Any:
        """Block-selective token embedding decode from 128-row Hadamard+E8 bitplane blocks."""
        anc_np = None
        if anchor is not None:
            anc_np = (np.asarray(anchor[0], dtype=np.float32), np.asarray(anchor[1], dtype=np.float32))
        vecs_np = self.decode_rows_np(local_rows, anchor_np=anc_np)
        return mx.array(vecs_np, dtype=mx.float32) if HAS_MLX_METAL else vecs_np


def mmap_load_clbw_v2_page(path: Path) -> ClobrLoadedPage:
    hdr_fmt = "<8sIIIIfI32s32s"
    hdr_sz = struct.calcsize(hdr_fmt)
    with Path(path).open("rb") as f:
        mm = mmap.mmap(f.fileno(), 0, access=mmap.ACCESS_READ)
        try:
            magic, rows, cols, b_out, b_in, _gain, comp_len, seed_32b, exp_merkle = struct.unpack(hdr_fmt, mm[:hdr_sz])
            if magic != MAGIC_V2:
                raise ValueError(f"Invalid .clbw v2 magic in {path}")
            comp = mm[hdr_sz : hdr_sz + comp_len]
            if hashlib.blake2b(seed_32b + comp, digest_size=32).digest() != exp_merkle:
                raise ValueError(f"ClobrSeal Merkle verification failed on {path}")
            raw = zlib.decompress(comp)
        finally:
            mm.close()

    sc_bytes = rows * 2
    eff_scales_np = np.frombuffer(raw[:sc_bytes], dtype=np.float16).astype(np.float32).copy()
    q_doubled = np.frombuffer(raw[sc_bytes:], dtype=np.int8).reshape(-1, 8)
    nib = (q_doubled.astype(np.uint32) + 8) & 0xF
    shifts = np.array([0, 4, 8, 12, 16, 20, 24, 28], dtype=np.uint32)
    q_packed_np = np.bitwise_or.reduce(nib << shifts[None, :], axis=-1).astype(np.uint32).reshape(rows, cols // 8)

    s_in_np = expand_crypto_signs_np(seed_32b, cols, stream_id=11)
    s_out_np = expand_crypto_signs_np(seed_32b, rows, stream_id=22)

    if HAS_MLX_METAL:
        q_mx = mx.array(q_packed_np, dtype=mx.uint32)
        sc_mx = mx.array(eff_scales_np, dtype=mx.float32)
        sin_mx = mx.array(s_in_np, dtype=mx.float32)
        sout_mx = mx.array(s_out_np, dtype=mx.float32)
        mx.eval(q_mx, sc_mx, sin_mx, sout_mx)
        return ClobrLoadedPage(rows, cols, b_out, b_in, q_mx, sc_mx, sin_mx, sout_mx, exp_merkle.hex())
    return ClobrLoadedPage(rows, cols, b_out, b_in, q_packed_np, eff_scales_np, s_in_np, s_out_np, exp_merkle.hex())


def compute_sqnr_db(w_true: np.ndarray, w_hat: np.ndarray) -> float:
    sig = float(np.sum(w_true.astype(np.float64) ** 2))
    err = float(np.sum((w_true.astype(np.float64) - w_hat.astype(np.float64)) ** 2)) + 1e-12
    return round(10.0 * np.log10(sig / err), 2)


def quantize_e8_coset_split(x8: np.ndarray, max_int_k: int = 7) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Decompose E8 = D8 U (D8 + 0.5) using full symmetric n_planes ZigZag range without nibble clipping."""
    y0 = _nearest_d8(x8)
    k1_raw = _nearest_d8(x8 - 0.5)
    y1 = k1_raw + 0.5
    d0 = np.sum((x8 - y0) ** 2, axis=-1)
    d1 = np.sum((x8 - y1) ** 2, axis=-1)
    coset = (d1 < d0).astype(np.uint8)
    k_int = np.where(coset[:, None] == 1, k1_raw, y0)
    k_int = np.clip(np.round(k_int), -max_int_k - 1, max_int_k).astype(np.int8)
    q_doubled = (2 * k_int.astype(np.int16) + coset[:, None].astype(np.int16)).astype(np.int16)
    return coset, k_int, q_doubled


def _pack_zigzag_bitplanes(coset: np.ndarray, k_int: np.ndarray, n_planes: int = 3) -> bytes:
    coset_packed = np.packbits(coset.reshape(-1))
    flat_k = k_int.reshape(-1).astype(np.int16)
    zz = ((flat_k << 1) ^ (flat_k >> 15)).astype(np.uint8)
    planes = [coset_packed.tobytes()]
    for b in range(n_planes):
        bit_b = ((zz >> b) & 1).astype(np.uint8)
        planes.append(np.packbits(bit_b).tobytes())
    return b"".join(planes)


def _split_raw_bitplane_buffers(buf: bytes, rows: int, cols: int, n_planes: int) -> Tuple[np.ndarray, np.ndarray]:
    n_blocks8 = (rows * cols) // 8
    c_bytes = (n_blocks8 + 7) // 8
    coset_np = np.frombuffer(buf[:c_bytes], dtype=np.uint8).copy()
    planes_len = n_planes * n_blocks8
    planes_np = np.frombuffer(buf[c_bytes : c_bytes + planes_len], dtype=np.uint8).copy()
    return coset_np, planes_np


def write_clbw_v3_shard(
    path: Path,
    w: np.ndarray,
    seed_32b: bytes,
    lattice_gain: float = 0.96,
    max_int_k: int = 3,
    spectral_u: Optional[np.ndarray] = None,
    spectral_vh: Optional[np.ndarray] = None,
) -> Dict[str, Any]:
    rows, cols = w.shape
    rank = 0
    w_core = w.astype(np.float32)
    spec_bytes = b""
    if spectral_u is not None and spectral_vh is not None:
        rank = int(spectral_u.shape[1])
        w_core = w_core - (spectral_u.astype(np.float32) @ spectral_vh.astype(np.float32))
        spec_bytes = spectral_u.astype(np.float16).tobytes() + spectral_vh.astype(np.float16).tobytes()

    w_rot, b_out, b_in = dual_rotate_weights_np(w_core, seed_32b)
    row_std = np.maximum(np.std(w_rot, axis=1, keepdims=True), 1e-7).astype(np.float32)
    normed = (w_rot / row_std) * float(lattice_gain)
    n_planes = 3 if max_int_k <= 3 else 4
    coset, k_int, _qd = quantize_e8_coset_split(normed.reshape(-1, 8), max_int_k=max_int_k)
    eff_scales = (0.5 * row_std[:, 0] / float(lattice_gain)).astype(np.float16)

    bp_payload = eff_scales.tobytes() + spec_bytes + _pack_zigzag_bitplanes(coset, k_int, n_planes=n_planes)
    comp = lzma.compress(bp_payload, format=lzma.FORMAT_RAW, filters=[{"id": lzma.FILTER_LZMA2, "preset": 9 | lzma.PRESET_EXTREME}])
    merkle = hashlib.blake2b(seed_32b + comp, digest_size=32).digest()

    hdr = struct.pack("<8sIIIIHHfI32s32s", MAGIC_V3, rows, cols, b_out, b_in, rank, n_planes, float(lattice_gain), len(comp), seed_32b, merkle)
    blob = hdr + comp
    aligned = blob + (b"\x00" * ((-len(blob)) % PAGE_ALIGN))
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(aligned)

    n_params = rows * cols
    fp16_b = n_params * 2
    return {
        "path": str(path),
        "params": n_params,
        "rank_anchor": rank,
        "fp16_bytes": fp16_b,
        "compressed_bytes": len(blob),
        "nvme_aligned_bytes": len(aligned),
        "effective_bits_per_weight": round((len(blob) * 8.0) / n_params, 3),
        "compression_vs_fp16": round(fp16_b / len(blob), 2),
        "merkle": merkle.hex(),
    }


def mmap_load_clbw_v3_page(path: Path) -> Tuple[Any, Optional[Tuple[Any, Any]]]:
    hdr_fmt = "<8sIIIIHHfI32s32s"
    hdr_sz = struct.calcsize(hdr_fmt)
    with Path(path).open("rb") as f:
        mm = mmap.mmap(f.fileno(), 0, access=mmap.ACCESS_READ)
        try:
            if mm[:8] != MAGIC_V3:
                mm.close()
                return mmap_load_clbw_v2_page(path), None
            _magic, rows, cols, b_out, b_in, rank, n_planes, _gain, comp_len, seed_32b, exp_merkle = struct.unpack(hdr_fmt, mm[:hdr_sz])
            comp = mm[hdr_sz : hdr_sz + comp_len]
            if hashlib.blake2b(seed_32b + comp, digest_size=32).digest() != exp_merkle:
                raise ValueError(f"ClobrSeal Merkle mismatch on {path}")
            raw = lzma.decompress(comp, format=lzma.FORMAT_RAW, filters=[{"id": lzma.FILTER_LZMA2}])
        finally:
            if not mm.closed:
                mm.close()

    off = rows * 2
    eff_scales_np = np.frombuffer(raw[:off], dtype=np.float16).astype(np.float32).copy()
    spectral_pair = None
    if rank > 0:
        u_bytes = rows * rank * 2
        vh_bytes = rank * cols * 2
        u_np = np.frombuffer(raw[off : off + u_bytes], dtype=np.float16).astype(np.float32).reshape(rows, rank)
        off += u_bytes
        vh_np = np.frombuffer(raw[off : off + vh_bytes], dtype=np.float16).astype(np.float32).reshape(rank, cols)
        off += vh_bytes
        if HAS_MLX_METAL:
            la_mx = mx.array(vh_np.T, dtype=mx.float32)
            lb_mx = mx.array(u_np.T, dtype=mx.float32)
            mx.eval(la_mx, lb_mx)
            spectral_pair = (la_mx, lb_mx)
        else:
            spectral_pair = (np.ascontiguousarray(vh_np.T), np.ascontiguousarray(u_np.T))

    coset_np, planes_np = _split_raw_bitplane_buffers(raw[off:], rows, cols, n_planes)
    s_in_np = expand_crypto_signs_np(seed_32b, cols, stream_id=11)
    s_out_np = expand_crypto_signs_np(seed_32b, rows, stream_id=22)
    return ClobrBitplanePageV4(rows, cols, b_out, b_in, n_planes, coset_np, planes_np, eff_scales_np, s_in_np, s_out_np, exp_merkle.hex()), spectral_pair


def write_clbw_v4_shard(
    path: Path,
    w: np.ndarray,
    seed_32b: bytes,
    lattice_gain: float = 3.05,
    deadzone_norm: float = 0.0,
    max_int_k: int = 7,
    spectral_u: Optional[np.ndarray] = None,
    spectral_vh: Optional[np.ndarray] = None,
    lzma_preset: Optional[int] = None,
) -> Dict[str, Any]:
    """Write `CLBWv04\\x00` 16 KiB NVMe shard with unclipped n-plane ZigZag E8 + INT8 Spectral Anchor."""
    rows, cols = w.shape
    rank = 0
    w_core = w.astype(np.float32)
    spec_q_bytes = b""

    if spectral_u is not None and spectral_vh is not None:
        rank = int(spectral_u.shape[1])
        u_f = spectral_u.astype(np.float32)
        vh_f = spectral_vh.astype(np.float32)
        u_sc = np.maximum(np.max(np.abs(u_f), axis=0, keepdims=True) / 127.0, 1e-7).astype(np.float16)
        vh_sc = np.maximum(np.max(np.abs(vh_f), axis=1, keepdims=True) / 127.0, 1e-7).astype(np.float16)
        u_q = np.clip(np.round(u_f / u_sc.astype(np.float32)), -127, 127).astype(np.int8)
        vh_q = np.clip(np.round(vh_f / vh_sc.astype(np.float32)), -127, 127).astype(np.int8)
        u_hat = u_q.astype(np.float32) * u_sc.astype(np.float32)
        vh_hat = vh_q.astype(np.float32) * vh_sc.astype(np.float32)
        w_core = w_core - (u_hat @ vh_hat)
        spec_q_bytes = u_sc.tobytes() + vh_sc.tobytes() + u_q.tobytes() + vh_q.tobytes()

    w_rot, b_out, b_in = dual_rotate_weights_np(w_core, seed_32b)
    row_std = np.maximum(np.std(w_rot, axis=1, keepdims=True), 1e-7).astype(np.float32)
    normed = (w_rot / row_std) * float(lattice_gain)
    x8 = normed.reshape(-1, 8)

    if deadzone_norm > 0.0:
        norms8 = np.linalg.norm(x8, axis=-1)
        x8 = np.where((norms8 < deadzone_norm)[:, None], 0.0, x8)

    n_planes = 2 if max_int_k <= 1 else (3 if max_int_k <= 3 else 4)
    coset, k_int, _qd = quantize_e8_coset_split(x8, max_int_k=max_int_k)
    eff_scales = (0.5 * row_std[:, 0] / float(lattice_gain)).astype(np.float16)

    eff_preset = (9 | lzma.PRESET_EXTREME) if lzma_preset is None else int(lzma_preset)
    bp_payload = eff_scales.tobytes() + spec_q_bytes + _pack_zigzag_bitplanes(coset, k_int, n_planes=n_planes)
    comp = lzma.compress(bp_payload, format=lzma.FORMAT_RAW, filters=[{"id": lzma.FILTER_LZMA2, "preset": eff_preset}])
    merkle = hashlib.blake2b(seed_32b + comp, digest_size=32).digest()

    hdr = struct.pack("<8sIIIIHHfI32s32s", MAGIC_V4, rows, cols, b_out, b_in, rank, n_planes, float(lattice_gain), len(comp), seed_32b, merkle)
    blob = hdr + comp
    aligned = blob + (b"\x00" * ((-len(blob)) % PAGE_ALIGN))
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(aligned)

    n_params = rows * cols
    fp16_b = n_params * 2
    return {
        "path": str(path),
        "params": n_params,
        "rank_anchor": rank,
        "fp16_bytes": fp16_b,
        "compressed_bytes": len(blob),
        "nvme_aligned_bytes": len(aligned),
        "effective_bits_per_weight": round((len(blob) * 8.0) / n_params, 3),
        "compression_vs_fp16": round(fp16_b / len(blob), 2),
        "merkle": merkle.hex(),
    }


def mmap_load_clbw_v4_page(path: Path) -> Tuple[ClobrBitplanePageV4, Optional[Tuple[Any, Any]]]:
    """Zero-unpack `CLBWv04\\x00` loader uploading raw ZigZag bitplanes directly to GPU/C11."""
    hdr_fmt = "<8sIIIIHHfI32s32s"
    hdr_sz = struct.calcsize(hdr_fmt)
    with Path(path).open("rb") as f:
        mm = mmap.mmap(f.fileno(), 0, access=mmap.ACCESS_READ)
        try:
            head8 = mm[:8]
            if head8 != MAGIC_V4:
                mm.close()
                return mmap_load_clbw_v3_page(path)  # type: ignore[return-value]
            _m, rows, cols, b_out, b_in, rank, n_planes, _gain, comp_len, seed_32b, exp_merkle = struct.unpack(hdr_fmt, mm[:hdr_sz])
            comp = mm[hdr_sz : hdr_sz + comp_len]
            if hashlib.blake2b(seed_32b + comp, digest_size=32).digest() != exp_merkle:
                raise ValueError(f"ClobrSeal Merkle mismatch on {path}")
            raw = lzma.decompress(comp, format=lzma.FORMAT_RAW, filters=[{"id": lzma.FILTER_LZMA2}])
        finally:
            if not mm.closed:
                mm.close()

    off = rows * 2
    eff_scales_np = np.frombuffer(raw[:off], dtype=np.float16).astype(np.float32).copy()
    spectral_pair: Optional[Tuple[Any, Any]] = None
    if rank > 0:
        u_sc = np.frombuffer(raw[off : off + rank * 2], dtype=np.float16).astype(np.float32).reshape(1, rank)
        off += rank * 2
        vh_sc = np.frombuffer(raw[off : off + rank * 2], dtype=np.float16).astype(np.float32).reshape(rank, 1)
        off += rank * 2
        u_q = np.frombuffer(raw[off : off + rows * rank], dtype=np.int8).astype(np.float32).reshape(rows, rank)
        off += rows * rank
        vh_q = np.frombuffer(raw[off : off + rank * cols], dtype=np.int8).astype(np.float32).reshape(rank, cols)
        off += rank * cols
        u_np = u_q * u_sc
        vh_np = vh_q * vh_sc
        if HAS_MLX_METAL:
            la_mx = mx.array(vh_np.T, dtype=mx.float32)
            lb_mx = mx.array(u_np.T, dtype=mx.float32)
            mx.eval(la_mx, lb_mx)
            spectral_pair = (la_mx, lb_mx)
        else:
            spectral_pair = (np.ascontiguousarray(vh_np.T, dtype=np.float32), np.ascontiguousarray(u_np.T, dtype=np.float32))

    coset_np, planes_np = _split_raw_bitplane_buffers(raw[off:], rows, cols, n_planes)
    s_in_np = expand_crypto_signs_np(seed_32b, cols, stream_id=11)
    s_out_np = expand_crypto_signs_np(seed_32b, rows, stream_id=22)
    return ClobrBitplanePageV4(rows, cols, b_out, b_in, n_planes, coset_np, planes_np, eff_scales_np, s_in_np, s_out_np, exp_merkle.hex()), spectral_pair
