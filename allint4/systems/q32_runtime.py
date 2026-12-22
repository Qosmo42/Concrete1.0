#!/usr/bin/env python3
"""
q32_runtime.py — BitPlane-OS v2 Bijective Gap-Free Radix-16 Bit-Plane Arithmetic,
Epoch-RCU Reader Pinning, and Deterministic Q32 int64 Runtime.

Hardened against all mathematical & systems edge cases:
  1. Gap-Free Bijective 12-bit Two's-Complement Radix-16 (`q0 in [-8,7], q1,q2 in [0,15]`):
     4,096 exact uniform levels, 0.000% residual clipping across all 3 planes!
     Unbiased midpoint reconstruction at Tier 1 (+1/2) and Tier 2 (+1/32).
  2. Explicit E5M3-Ceil domain bound (`s_max = 122,880`, max transformed magnitude `982,560`),
     with explicit validation against NaN/Inf/out-of-domain tensors.
  3. Canonical ascending-stride 7-stage FP32 FWHT-128 (`step = 1, 2, 4, 8, 16, 32, 64`,
     IEEE-754 round-to-nearest-even) so CPU & GPU produce bit-identical quantized operands!
  4. Cumulative `int64` overflow auditing (checks BOTH per-group shift AND running sum!).
  5. Epoch-RCU Reader Pinning (`EpochRcuController`) protecting pointer load THROUGH
     CUDA kernel submission + stream event completion before VMM physical unmap!
"""
from __future__ import annotations

import ctypes
import math
import os
import subprocess
import threading
import time
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import torch
import torch.distributed as dist
import torch.nn as nn

GROUP_SIZE = 128
KERNEL_SCHEMA_VERSION = "bitplane_q32_bijective_v2"
E5M3_S_MIN = 2.0 ** -15
E5M3_S_MAX = 15.0 * (2.0 ** 13)  # 122,880.0
BIJECTIVE_3PLANE_MAX_R = 2047.0 / 256.0  # 7.99609375 (exact Q in [-2048, +2047])
BIJECTIVE_2PLANE_MAX_R = 127.0 / 16.0    # 7.9375 (exact Q_x in [-128, +127])
MAX_SUPPORTED_GROUP_ABS = E5M3_S_MAX * BIJECTIVE_3PLANE_MAX_R  # 982,560.0


# ============================================================================
# 1. Exact Dyadic E5M3-Ceil, Canonical FWHT-128, & Bijective Gap-Free Radix-16
# ============================================================================

def quant_scale_e5m3_ceil(s_raw: torch.Tensor) -> torch.Tensor:
    sf = s_raw.float().clamp(min=E5M3_S_MIN, max=E5M3_S_MAX)
    m, e = torch.frexp(sf)
    mant = torch.ceil((m * 2.0 - 1.0) * 8.0)
    carry = mant >= 8.0
    mant = torch.where(carry, torch.zeros_like(mant), mant)
    e = torch.where(carry, e, e - 1)
    return torch.ldexp(1.0 + mant / 8.0, e)


def encode_e5m3_u8(s_raw: torch.Tensor) -> torch.Tensor:
    sf = quant_scale_e5m3_ceil(s_raw)
    m, e = torch.frexp(sf)
    exp = (e - 1).clamp(-15, 16)
    mant = torch.round((m * 2.0 - 1.0) * 8.0).clamp(0, 7)
    return (((exp + 15).to(torch.uint8) << 3) | mant.to(torch.uint8)).contiguous()


def decode_e5m3_u8(u8: torch.Tensor) -> torch.Tensor:
    exp = ((u8 >> 3).to(torch.int32) - 15)
    mant = (u8 & 0x07).float() * 0.125
    return torch.ldexp(1.0 + mant, exp)


def fwht_128_canonical(x: torch.Tensor) -> torch.Tensor:
    """
    Canonical 7-stage ascending-stride orthonormal block-128 Walsh-Hadamard Transform:
      stage s in {0,1,2,3,4,5,6}, butterfly stride = 2^s, exact FP32 add/sub,
      final scaling by IEEE-754 float32(1/sqrt(128))!
    """
    orig = x.shape
    y = x.float().reshape(-1, orig[-1] // 128, 128)
    for stage in range(7):
        step = 1 << stage
        y = y.reshape(-1, 128 // (2 * step), 2, step)
        a, b = y[:, :, 0, :], y[:, :, 1, :]
        y = torch.stack((a + b, a - b), dim=2)
    inv_sqrt128 = float(torch.tensor(1.0 / math.sqrt(128.0), dtype=torch.float32).item())
    return y.reshape(orig) * inv_sqrt128


def pack_4bit_u32_transposed(q_nk: torch.Tensor) -> torch.Tensor:
    """Pack 4-bit nibbles (signed [-8,7] or unsigned [0,15]) [N, K] -> transposed [K//8, N] int32."""
    N, K = q_nk.shape
    assert K % 8 == 0, f"K={K} must be divisible by 8"
    q_i64 = (q_nk.to(torch.int64) & 0xF).view(N, K // 8, 8)
    shifts = torch.arange(8, device=q_nk.device, dtype=torch.int64) * 4
    packed_nk = (q_i64 << shifts).sum(dim=-1).to(torch.int32)
    return packed_nk.transpose(0, 1).contiguous()


def unpack_4bit_u32_transposed(packed_kn: torch.Tensor, signed: bool = True) -> torch.Tensor:
    """Unpack transposed [K//8, N] int32 -> [N, K] int8 (signed [-8,7] or unsigned [0,15])."""
    K8, N = packed_kn.shape
    w = packed_kn.transpose(0, 1).contiguous().to(torch.int32).unsqueeze(-1)
    shifts = torch.arange(8, device=packed_kn.device, dtype=torch.int32) * 4
    nib = (w >> shifts) & 0xF
    if signed:
        out = torch.where(nib >= 8, nib - 16, nib).to(torch.int8)
    else:
        out = nib.to(torch.int8)
    return out.reshape(N, K8 * 8).contiguous()


def split_3planes_g128_e5m3(
    w_nk: torch.Tensor,
    use_fwht: bool = True,
) -> Tuple[torch.Tensor, torch.Tensor, torch.Tensor, torch.Tensor, int]:
    """
    Gap-free bijective 12-bit two's-complement Radix-16 decomposition (0% residual clipping!):
      Q = clamp(round(256 * (w_tilde / s_w)), -2048, +2047)
      q0 = Q >> 8           in [-8, +7] (signed 4-bit, Plane 0)
      q1 = (Q >> 4) & 0xF   in [0, 15]  (unsigned 4-bit, Plane 1)
      q2 = Q & 0xF          in [0, 15]  (unsigned 4-bit, Plane 2)
    Satisfies (q0 << 8) + (q1 << 4) + q2 == Q identically for all Q in [-2048, +2047]!
    """
    if not torch.isfinite(w_nk).all():
        raise ValueError("Non-finite weights (NaN/Inf) are unsupported in BitPlane-FS encoding.")
    N, K = w_nk.shape
    K_pad = ((K + GROUP_SIZE - 1) // GROUP_SIZE) * GROUP_SIZE
    wf = w_nk.float()
    if K_pad > K:
        wf = torch.nn.functional.pad(wf, (0, K_pad - K))
    if use_fwht:
        wf = fwht_128_canonical(wf)
    G = K_pad // GROUP_SIZE
    tg = wf.view(N, G, GROUP_SIZE)
    amax = tg.abs().amax(dim=-1)
    if float(amax.max().item()) > MAX_SUPPORTED_GROUP_ABS:
        raise ValueError(f"Transformed group magnitude {amax.max().item()} exceeds E5M3 domain limit {MAX_SUPPORTED_GROUP_ABS}.")

    sc_u8 = encode_e5m3_u8(amax.clamp(min=1e-8) / BIJECTIVE_3PLANE_MAX_R)
    sc = decode_e5m3_u8(sc_u8)
    # Exact 12-bit signed integer Q in [-2048, +2047] (0% clipping whenever amax <= MAX_SUPPORTED_GROUP_ABS!)
    Q = torch.round((tg / sc.unsqueeze(-1)) * 256.0).to(torch.int32).clamp(-2048, 2047)
    q0 = (Q >> 8).to(torch.int8)         # arithmetic right shift -> [-8, +7]
    q1 = ((Q >> 4) & 0xF).to(torch.int8) # [0, 15]
    q2 = (Q & 0xF).to(torch.int8)        # [0, 15]

    W0_T = pack_4bit_u32_transposed(q0.view(N, K_pad))
    W1_T = pack_4bit_u32_transposed(q1.view(N, K_pad))
    W2_T = pack_4bit_u32_transposed(q2.view(N, K_pad))
    sw_u8_T = sc_u8.transpose(0, 1).contiguous()
    return W0_T, W1_T, W2_T, sw_u8_T, K_pad


def reconstruct_from_planes(
    W0_T: torch.Tensor,
    sw_u8_T: torch.Tensor,
    K_orig: int,
    W1_T: Optional[torch.Tensor] = None,
    W2_T: Optional[torch.Tensor] = None,
    use_fwht: bool = True,
) -> torch.Tensor:
    """Reconstruct [N, K_orig] float32 weights with exact unbiased tier midpoints."""
    q = unpack_4bit_u32_transposed(W0_T, signed=True).float()
    if W1_T is None:
        q = q + 0.5  # Tier 1 unbiased midpoint of [q0, q0 + 1)
    else:
        q = q + unpack_4bit_u32_transposed(W1_T, signed=False).float() * (1.0 / 16.0)
        if W2_T is None:
            q = q + (1.0 / 32.0)  # Tier 2 unbiased midpoint
        else:
            q = q + unpack_4bit_u32_transposed(W2_T, signed=False).float() * (1.0 / 256.0)
    N, K_pad = q.shape
    G = K_pad // GROUP_SIZE
    sc = decode_e5m3_u8(sw_u8_T.transpose(0, 1).contiguous())
    wf = (q.view(N, G, GROUP_SIZE) * sc.unsqueeze(-1)).view(N, K_pad)
    if use_fwht:
        wf = fwht_128_canonical(wf)
    return wf[:, :K_orig].contiguous()


def quantize_act_g128_e5m3(
    x_mk: torch.Tensor,
    n_slices: int = 2,
    use_fwht: bool = True,
) -> Tuple[torch.Tensor, Optional[torch.Tensor], torch.Tensor]:
    """Gap-free bijective activation quantization: X0 in [-8,7], X1 in [0,15], SX E5M3-Ceil."""
    M, K = x_mk.shape
    K_pad = ((K + GROUP_SIZE - 1) // GROUP_SIZE) * GROUP_SIZE
    xf = x_mk.float()
    if K_pad > K:
        xf = torch.nn.functional.pad(xf, (0, K_pad - K))
    if use_fwht:
        xf = fwht_128_canonical(xf)
    G = K_pad // GROUP_SIZE
    tg = xf.view(M, G, GROUP_SIZE)
    amax = tg.abs().amax(dim=-1).clamp(min=1e-8)
    if n_slices == 1:
        sc = decode_e5m3_u8(encode_e5m3_u8(amax / 7.5))
        q0 = torch.floor(tg / sc.unsqueeze(-1)).to(torch.int32).clamp(-8, 7).to(torch.int8)
        return q0.view(M, K_pad).contiguous(), None, sc.contiguous()
    sc = decode_e5m3_u8(encode_e5m3_u8(amax / BIJECTIVE_2PLANE_MAX_R))
    Q = torch.round((tg / sc.unsqueeze(-1)) * 16.0).to(torch.int32).clamp(-128, 127)
    q0 = (Q >> 4).to(torch.int8)         # [-8, +7]
    q1 = (Q & 0xF).to(torch.int8)        # [0, 15]
    return q0.view(M, K_pad).contiguous(), q1.view(M, K_pad).contiguous(), sc.contiguous()


def measure_max_theorem1_margin(SX: torch.Tensor, SW_T: torch.Tensor) -> Dict[str, float]:
    """Measures empirical max(e_x + e_w) + log2(G) vs Theorem 1 threshold 16."""
    G = SX.shape[1]
    _, ex = torch.frexp(SX.float().clamp(min=E5M3_S_MIN))
    _, ew = torch.frexp(SW_T.float().clamp(min=E5M3_S_MIN))
    ex_max = int((ex - 1).max().item())
    ew_max = int((ew - 1).max().item())
    lhs = float(ex_max + ew_max) + math.log2(max(G, 1))
    return {
        "max_ex": ex_max,
        "max_ew": ew_max,
        "G": int(G),
        "emax_plus_log2G": round(lhs, 4),
        "theorem1_headroom_bits": round(16.0 - lhs, 4),
        "theorem1_certified": bool(lhs < 16.0),
    }


def cpu_reference_q32_gemm(
    X0: torch.Tensor,
    X1: Optional[torch.Tensor],
    SX: torch.Tensor,
    W0_T: torch.Tensor,
    W1_T: Optional[torch.Tensor],
    W2_T: Optional[torch.Tensor],
    SW_T: torch.Tensor,
    w_tier: int = 1,
) -> Tuple[torch.Tensor, int]:
    """
    Bit-exact CPU reference of `cuda_bitplane_q32.cu` v2 (bijective Radix-16 +
    unbiased tier midpoints + cumulative int64 overflow detection!).
    Returns `(out_i64, overflow_count)`.
    """
    M, K = X0.shape
    N = W0_T.shape[1]
    G = K // GROUP_SIZE

    w0 = unpack_4bit_u32_transposed(W0_T, signed=True).to(torch.int64).view(N, G, GROUP_SIZE)
    w1 = unpack_4bit_u32_transposed(W1_T, signed=False).to(torch.int64).view(N, G, GROUP_SIZE) if (w_tier >= 2 and W1_T is not None) else None
    w2 = unpack_4bit_u32_transposed(W2_T, signed=False).to(torch.int64).view(N, G, GROUP_SIZE) if (w_tier >= 3 and W2_T is not None) else None

    if w_tier == 1:
        W_scaled = (w0 << 8) + 128
    elif w_tier == 2:
        W_scaled = (w0 << 8) + (w1 << 4) + 8
    else:
        W_scaled = (w0 << 8) + (w1 << 4) + w2

    x0 = X0.to(torch.int64).view(M, G, GROUP_SIZE)
    if X1 is not None:
        X_scaled = (x0 << 4) + X1.to(torch.int64).view(M, G, GROUP_SIZE)
    else:
        X_scaled = (x0 << 4) + 8

    sx_u32 = SX.contiguous().view(torch.int32)
    sw_u32 = SW_T.transpose(0, 1).contiguous().view(torch.int32)

    out = torch.zeros((M, N), dtype=torch.int64)
    ovf_count = 0
    I64_MAX = (1 << 63) - 1
    I64_MIN = -(1 << 63)

    for g in range(G):
        d_comb = X_scaled[:, g, :] @ W_scaled[:, g, :].t()  # exact int64
        ux = sx_u32[:, g].unsqueeze(1)
        uw = sw_u32[:, g].unsqueeze(0)
        ax = ux & 0x7FFFFFFF
        aw = uw & 0x7FFFFFFF
        ex = ((ax >> 23) & 0xFF) - 127
        ew = ((aw >> 23) & 0xFF) - 127
        mx = (8 | ((ax >> 20) & 0x7)).to(torch.int64)
        mw = (8 | ((aw >> 20) & 0x7)).to(torch.int64)
        prod = d_comb * (mx * mw)
        neg = ((ux ^ uw) & -2147483648) != 0
        prod = torch.where(neg, -prod, prod)
        sh = (ex + ew + 14).to(torch.int64)
        nz = (d_comb != 0) & (ax != 0) & (aw != 0)

        mag = prod.abs()
        pos_sh = sh.clamp(min=0, max=62)
        neg_sh = (-sh).clamp(min=0, max=62)
        # Shift overflow check
        # Safe if mag == 0 or sh <= 62 - floor(log2(mag))
        # Using Python/float-free bit check via (I64_MAX >> pos_sh) >= mag
        max_mag_allowed = I64_MAX >> pos_sh
        shift_ovf = nz & (sh >= 0) & ((sh >= 63) | (mag > max_mag_allowed))
        ovf_count += int(shift_ovf.sum().item())

        left_val = torch.where(prod < 0, -(mag << pos_sh), mag << pos_sh)
        sat_val = torch.where(prod < 0, torch.full_like(prod, I64_MIN + 1), torch.full_like(prod, I64_MAX))
        left_safe = torch.where(shift_ovf, sat_val, left_val)
        right_val = torch.where(prod < 0, -(mag >> neg_sh), mag >> neg_sh)
        term = torch.where(sh >= 0, left_safe, torch.where((-sh) >= 63, torch.zeros_like(prod), right_val))
        term = torch.where(nz, term, torch.zeros_like(term))

        # Cumulative addition overflow check!
        add_ovf = ((term > 0) & (out > (I64_MAX - term))) | ((term < 0) & (out < (I64_MIN - term)))
        ovf_count += int(add_ovf.sum().item())
        out = torch.where(
            add_ovf,
            torch.where(term > 0, torch.full_like(out, I64_MAX), torch.full_like(out, I64_MIN)),
            out + term,
        )
    return out, ovf_count


# ============================================================================
# 2. Epoch-RCU Reader Pinning Protocol (Closes P0.5 Stale-Reader Race!)
# ============================================================================

class EpochRcuController:
    """
    Safe Epoch-RCU lifetime manager protecting host reader pointer acquisition
    THROUGH asynchronous CUDA kernel submission and GPU stream completion!

    Protocol:
      Reader (Serving Thread):
        ep = rcu.enter_read()      # increments active_readers[ep] BEFORE reading tier[]/ptrs
        tier, ptrs = read_layer()
        launch_cuda_kernel(ptrs, stream=compute_stream)
        rcu.exit_read(ep)          # decrements active_readers[ep] AFTER kernel is enqueued

      Reclaimer (Memory Controller):
        1. Atomically demote tier[] -> target_tier (release)
        2. old_ep = rcu.advance_epoch_and_drain()  # waits until active_readers[old_ep] == 0!
           (Guarantees NO host thread can still submit a kernel using old pointers!)
        3. Record & synchronize CUDA event on ALL registered compute streams!
           (Guarantees every already-submitted GPU kernel has finished reading old pages!)
        4. Invoke cuMemUnmap + cuMemRelease safely!
    """
    def __init__(self):
        self._mu = threading.Lock()
        self._cond = threading.Condition(self._mu)
        self._epoch: int = 0
        self._active: Dict[int, int] = {0: 0}
        self._streams: List[torch.cuda.Stream] = []

    def register_stream(self, stream: torch.cuda.Stream) -> None:
        with self._mu:
            if stream not in self._streams:
                self._streams.append(stream)

    def enter_read(self) -> int:
        with self._mu:
            ep = self._epoch
            self._active[ep] = self._active.get(ep, 0) + 1
            return ep

    def exit_read(self, ep: int) -> None:
        with self._mu:
            self._active[ep] -= 1
            if self._active[ep] == 0:
                self._cond.notify_all()

    def quiesce_for_reclaim(self) -> float:
        """
        Advances epoch, drains all pre-demotion host readers (through kernel submission),
        and synchronizes CUDA events across all compute streams (through GPU completion).
        Returns quiescence wait time in milliseconds.
        """
        t0 = time.perf_counter()
        with self._mu:
            old_ep = self._epoch
            self._epoch += 1
            self._active[self._epoch] = 0
            while any(cnt > 0 for e, cnt in self._active.items() if e <= old_ep):
                self._cond.wait()
            for e in list(self._active.keys()):
                if e <= old_ep and self._active[e] == 0:
                    del self._active[e]
            streams = list(self._streams)

        if torch.cuda.is_available():
            if streams:
                for st in streams:
                    ev = torch.cuda.Event()
                    ev.record(st)
                    ev.synchronize()
            else:
                ev = torch.cuda.Event()
                ev.record(torch.cuda.current_stream())
                ev.synchronize()
        return (time.perf_counter() - t0) * 1000.0


# ============================================================================
# 3. CUDA JIT Backend & Progressive Linear Layer
# ============================================================================

class BitPlaneCudaBackend:
    _instance = None

    def __init__(self):
        self.lib = None
        if torch.cuda.is_available():
            src = Path(__file__).resolve().parent / "cuda_bitplane_q32.cu"
            cap = torch.cuda.get_device_capability(0)
            arch = f"sm_{cap[0]}{cap[1]}"
            so = Path(__file__).resolve().parent / f"libbitplane_q32_v2_{arch}.so"
            if not so.exists():
                tmp_so = Path(__file__).resolve().parent / f"libbitplane_q32_v2_{arch}.{os.getpid()}.so"
                cmd = [
                    "nvcc", "-O3", "--fmad=false", "--shared", "-Xcompiler", "-fPIC",
                    f"-arch={arch}", str(src), "-o", str(tmp_so),
                ]
                subprocess.run(cmd, check=True)
                os.replace(tmp_so, so)
            lib = ctypes.CDLL(str(so))
            lib.launch_bitplane_g128_gemm.argtypes = [
                ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p,
                ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p,
                ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p,
                ctypes.c_int, ctypes.c_int, ctypes.c_int,
                ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_void_p,
            ]
            lib.launch_q32_to_f32.argtypes = [
                ctypes.c_void_p, ctypes.c_void_p, ctypes.c_int64, ctypes.c_void_p,
            ]
            self.lib = lib

    @classmethod
    def get(cls) -> "BitPlaneCudaBackend":
        if cls._instance is None:
            cls._instance = cls()
        return cls._instance

    def gemm(
        self,
        X0: torch.Tensor,
        X1: Optional[torch.Tensor],
        SX: torch.Tensor,
        W0_T: torch.Tensor,
        W1_T: Optional[torch.Tensor],
        W2_T: Optional[torch.Tensor],
        SW_T: torch.Tensor,
        *,
        w_tier: int = 1,
        audit_i64: bool = True,
        return_i64: bool = False,
        overflow_cnt: Optional[torch.Tensor] = None,
    ) -> torch.Tensor:
        if not X0.is_cuda:
            if audit_i64:
                out_i64, ovf = cpu_reference_q32_gemm(X0, X1, SX, W0_T, W1_T, W2_T, SW_T, w_tier=w_tier)
                if overflow_cnt is not None:
                    overflow_cnt.add_(ovf)
                return out_i64 if return_i64 else torch.ldexp(out_i64.float(), torch.tensor(-32))
            raise RuntimeError("Fast non-audit GEMM requires CUDA; use audit_i64=True on CPU.")

        assert self.lib is not None, "CUDA library not compiled"
        M, K = X0.shape
        N = W0_T.shape[1]
        stream = torch.cuda.current_stream(X0.device).cuda_stream
        has_x1 = 1 if X1 is not None else 0
        if audit_i64:
            out_i64 = torch.empty((M, N), dtype=torch.int64, device=X0.device)
            ovf_ptr = overflow_cnt.data_ptr() if overflow_cnt is not None else 0
            self.lib.launch_bitplane_g128_gemm(
                X0.data_ptr(),
                X1.data_ptr() if X1 is not None else 0,
                SX.data_ptr(),
                W0_T.data_ptr(),
                W1_T.data_ptr() if (w_tier >= 2 and W1_T is not None) else 0,
                W2_T.data_ptr() if (w_tier >= 3 and W2_T is not None) else 0,
                SW_T.data_ptr(),
                out_i64.data_ptr(),
                0,
                ovf_ptr,
                M, N, K, has_x1, w_tier, 1, 0, stream,
            )
            if return_i64:
                return out_i64
            out_f32 = torch.empty((M, N), dtype=torch.float32, device=X0.device)
            self.lib.launch_q32_to_f32(out_i64.data_ptr(), out_f32.data_ptr(), M * N, stream)
            return out_f32
        else:
            out_f32 = torch.empty((M, N), dtype=torch.float32, device=X0.device)
            self.lib.launch_bitplane_g128_gemm(
                X0.data_ptr(),
                X1.data_ptr() if X1 is not None else 0,
                SX.data_ptr(),
                W0_T.data_ptr(),
                W1_T.data_ptr() if (w_tier >= 2 and W1_T is not None) else 0,
                W2_T.data_ptr() if (w_tier >= 3 and W2_T is not None) else 0,
                SW_T.data_ptr(),
                0,
                out_f32.data_ptr(),
                0,
                M, N, K, has_x1, w_tier, 0, 0, stream,
            )
            return out_f32

    def q32_to_f32(self, t_i64: torch.Tensor) -> torch.Tensor:
        if not t_i64.is_cuda:
            return torch.ldexp(t_i64.float(), torch.tensor(-32))
        out = torch.empty(t_i64.shape, dtype=torch.float32, device=t_i64.device)
        stream = torch.cuda.current_stream(t_i64.device).cuda_stream
        self.lib.launch_q32_to_f32(t_i64.data_ptr(), out.data_ptr(), t_i64.numel(), stream)
        return out


class BitPlaneProgressiveLinear(nn.Module):
    """
    Epoch-RCU-safe progressive bit-plane linear layer supporting:
      - Lock-free tier upgrade (`attach_plane1` / `attach_plane2`)
      - Race-free eviction (`begin_demote` -> `rcu.quiesce_for_reclaim()` -> `release_evicted_planes`)
      - Fast `__dp4a -> fp32` OR Auditable `Q32 int64` execution with cumulative overflow auditing
    """
    def __init__(
        self,
        in_features: int,
        out_features: int,
        k_pad: int,
        W0_T: torch.Tensor,
        sw_u8_T: torch.Tensor,
        use_fwht: bool = True,
        bias: Optional[torch.Tensor] = None,
        audit_i64: bool = False,
        act_slices: int = 2,
        rcu: Optional[EpochRcuController] = None,
    ):
        super().__init__()
        self.in_features = in_features
        self.out_features = out_features
        self.k_pad = k_pad
        self.use_fwht = use_fwht
        self.audit_i64 = audit_i64
        self.act_slices = act_slices
        self.rcu = rcu

        self.register_buffer("W0_T", W0_T, persistent=False)
        self.register_buffer("sw_u8_T", sw_u8_T, persistent=False)
        self.register_buffer("SW_T", decode_e5m3_u8(sw_u8_T).contiguous(), persistent=False)
        self.W1_T: Optional[torch.Tensor] = None
        self.W2_T: Optional[torch.Tensor] = None
        self.bias = bias
        self._tier: int = 1
        self.overflow_cnt: Optional[torch.Tensor] = None

    @property
    def tier(self) -> int:
        return self._tier

    def attach_plane1(self, W1_T: torch.Tensor) -> None:
        self.W1_T = W1_T
        if self._tier < 2:
            self._tier = 2

    def attach_plane2(self, W2_T: torch.Tensor) -> None:
        self.W2_T = W2_T
        if self.W1_T is not None:
            self._tier = 3

    def evict_to_tier(self, target_tier: int) -> int:
        """
        Race-free Epoch-RCU eviction:
          1. Demotes `_tier` first so new readers stop accessing Plane 1/2.
          2. Calls `rcu.quiesce_for_reclaim()` (if attached) to drain in-flight readers & GPU kernels.
          3. Releases Plane 2 (and Plane 1) references safely.
        """
        self._tier = min(self._tier, target_tier)
        if self.rcu is not None:
            self.rcu.quiesce_for_reclaim()
        reclaimed = 0
        if target_tier <= 2 and self.W2_T is not None:
            reclaimed += self.W2_T.numel() * self.W2_T.element_size()
            self.W2_T = None
        if target_tier <= 1 and self.W1_T is not None:
            reclaimed += self.W1_T.numel() * self.W1_T.element_size()
            self.W1_T = None
        return reclaimed

    def forward_i64(self, x: torch.Tensor) -> torch.Tensor:
        orig_shape = x.shape
        x2d = x.reshape(-1, orig_shape[-1])
        ep = self.rcu.enter_read() if self.rcu is not None else -1
        try:
            t = self._tier
            w1 = self.W1_T if t >= 2 else None
            w2 = self.W2_T if t >= 3 else None
            X0, X1, SX = quantize_act_g128_e5m3(x2d, n_slices=self.act_slices, use_fwht=self.use_fwht)
            be = BitPlaneCudaBackend.get()
            y_i64 = be.gemm(
                X0, X1, SX, self.W0_T, w1, w2, self.SW_T,
                w_tier=t, audit_i64=True, return_i64=True, overflow_cnt=self.overflow_cnt,
            )
            return y_i64.reshape(*orig_shape[:-1], self.out_features)
        finally:
            if ep >= 0 and self.rcu is not None:
                self.rcu.exit_read(ep)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        orig_shape = x.shape
        orig_dtype = x.dtype
        x2d = x.reshape(-1, orig_shape[-1])
        ep = self.rcu.enter_read() if self.rcu is not None else -1
        try:
            t = self._tier
            w1 = self.W1_T if t >= 2 else None
            w2 = self.W2_T if t >= 3 else None
            if x2d.is_cuda or self.audit_i64:
                X0, X1, SX = quantize_act_g128_e5m3(x2d, n_slices=self.act_slices, use_fwht=self.use_fwht)
                be = BitPlaneCudaBackend.get()
                y = be.gemm(
                    X0, X1, SX, self.W0_T, w1, w2, self.SW_T,
                    w_tier=t, audit_i64=self.audit_i64, return_i64=False, overflow_cnt=self.overflow_cnt,
                )
            else:
                w_rec = reconstruct_from_planes(self.W0_T, self.sw_u8_T, self.in_features, w1, w2, use_fwht=self.use_fwht)
                y = torch.matmul(x2d.float(), w_rec.t())
        finally:
            if ep >= 0 and self.rcu is not None:
                self.rcu.exit_read(ep)

        if self.bias is not None:
            y = y + self.bias.float()
        return y.to(orig_dtype).reshape(*orig_shape[:-1], self.out_features)


def q32_allreduce_sum_i64(t_i64: torch.Tensor) -> torch.Tensor:
    if dist.is_initialized() and dist.get_world_size() > 1:
        dist.all_reduce(t_i64, op=dist.ReduceOp.SUM)
    return t_i64
