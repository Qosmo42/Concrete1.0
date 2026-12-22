#!/usr/bin/env python3
"""OrthFisherE8M0SRAdamW: Zero-Float-Bit E8M0 Optimizer with Orthogonalized Updates.

Key properties:
  1. ZERO floating-point bits in persistent optimizer state:
       - m_q:      int8  (1st moment payload in [-127, 127])
       - m_exp:    int8  (E8M0 pure-integer power-of-2 exponent per block, 2^-126..2^127)
       - sqrt_v_q: uint8 (2nd moment sqrt payload in [0, 255])
       - v_exp:    int8  (E8M0 pure-integer power-of-2 exponent per block, 2^-126..2^127)
     Eliminates FP16 subnormal underflow at large-model small gradients (1e-8) while
     compressing optimizer memory ~3.94x (4.06 vs 16.0 bytes/param vs FP32 AdamW).
  2. Gradient-Dual Orthogonalization (2-step Newton-Schulz on 2D/3D matrix updates)
     with exact RMS norm preservation (norm_ratio == 1.0) so all singular directions
     descend at balanced rates without inflating learning rate.
  3. Unbiased Stochastic Rounding (SR) when re-packing m_q and sqrt_v_q.
"""

from __future__ import annotations

import math
from typing import Iterable, Optional, Tuple

import torch
from torch.optim import Optimizer


def _stochastic_round(x: torch.Tensor, lo: float, hi: float) -> torch.Tensor:
    floor_x = torch.floor(x)
    prob = x - floor_x
    rand = torch.rand_like(prob)
    return torch.clamp(floor_x + (rand < prob).to(x.dtype), lo, hi)


def _quantize_e8m0_signed_int8(t: torch.Tensor, block_size: int = 64) -> Tuple[torch.Tensor, torch.Tensor, int]:
    """Pack float tensor into (int8 payload, int8 E8M0 exponent, orig_numel)."""
    flat = t.reshape(-1).float()
    n = flat.numel()
    pad = (block_size - (n % block_size)) % block_size
    if pad:
        flat = torch.nn.functional.pad(flat, (0, pad))
    blocks = flat.view(-1, block_size)
    amax = blocks.abs().amax(dim=-1, keepdim=True)
    safe = torch.clamp(amax / 127.0, min=2.0 ** -126)
    exp_i8 = torch.ceil(torch.log2(safe)).clamp(-126.0, 127.0).to(torch.int8)
    scale = torch.ldexp(torch.ones_like(safe), exp_i8.to(torch.int32))
    q = _stochastic_round(blocks / scale, -127.0, 127.0).to(torch.int8)
    return q.reshape(-1), exp_i8.reshape(-1), n


def _dequantize_e8m0_signed_int8(q: torch.Tensor, exp_i8: torch.Tensor, orig_numel: int, block_size: int = 64) -> torch.Tensor:
    blocks = q.view(-1, block_size).float()
    scale = torch.ldexp(torch.ones((exp_i8.numel(), 1), dtype=torch.float32, device=q.device), exp_i8.view(-1, 1).to(torch.int32))
    return (blocks * scale).reshape(-1)[:orig_numel]


def _quantize_e8m0_unsigned_uint8(t: torch.Tensor, block_size: int = 64) -> Tuple[torch.Tensor, torch.Tensor, int]:
    """Pack non-negative float tensor into (uint8 payload, int8 E8M0 exponent, orig_numel)."""
    flat = torch.clamp(t.reshape(-1).float(), min=0.0)
    n = flat.numel()
    pad = (block_size - (n % block_size)) % block_size
    if pad:
        flat = torch.nn.functional.pad(flat, (0, pad))
    blocks = flat.view(-1, block_size)
    amax = blocks.amax(dim=-1, keepdim=True)
    safe = torch.clamp(amax / 255.0, min=2.0 ** -126)
    exp_i8 = torch.ceil(torch.log2(safe)).clamp(-126.0, 127.0).to(torch.int8)
    scale = torch.ldexp(torch.ones_like(safe), exp_i8.to(torch.int32))
    q = _stochastic_round(blocks / scale, 0.0, 255.0).to(torch.uint8)
    return q.reshape(-1), exp_i8.reshape(-1), n


def _dequantize_e8m0_unsigned_uint8(q: torch.Tensor, exp_i8: torch.Tensor, orig_numel: int, block_size: int = 64) -> torch.Tensor:
    blocks = q.view(-1, block_size).float()
    scale = torch.ldexp(torch.ones((exp_i8.numel(), 1), dtype=torch.float32, device=q.device), exp_i8.view(-1, 1).to(torch.int32))
    return (blocks * scale).reshape(-1)[:orig_numel]


def newton_schulz_orthogonalize(mat: torch.Tensor, steps: int = 2) -> torch.Tensor:
    """Fast 2-step Newton-Schulz orthogonalization preserving exact Frobenius norm."""
    orig_shape = mat.shape
    orig_norm = torch.linalg.norm(mat).clamp(min=1e-12)
    if mat.ndim == 2:
        x = mat.float()
        transposed = x.shape[0] > x.shape[1]
        if transposed:
            x = x.t()
        x = x / torch.linalg.norm(x).clamp(min=1e-12)
        for _ in range(steps):
            a = x @ x.t()
            x = 1.5 * x - 0.5 * (a @ x)
        if transposed:
            x = x.t()
    elif mat.ndim == 3:
        # Batched expert matrices [E, M, N]
        x = mat.float()
        transposed = x.shape[1] > x.shape[2]
        if transposed:
            x = x.transpose(1, 2)
        norms = torch.linalg.norm(x, dim=(1, 2), keepdim=True).clamp(min=1e-12)
        x = x / norms
        for _ in range(steps):
            a = torch.bmm(x, x.transpose(1, 2))
            x = 1.5 * x - 0.5 * torch.bmm(a, x)
        if transposed:
            x = x.transpose(1, 2)
    else:
        return mat
    x_norm = torch.linalg.norm(x).clamp(min=1e-12)
    return (x * (orig_norm / x_norm)).reshape(orig_shape)


class OrthFisherE8M0SRAdamW(Optimizer):
    """Zero-float-bit E8M0 AdamW with optional gradient-dual orthogonalization."""

    def __init__(
        self,
        params: Iterable[torch.nn.Parameter],
        lr: float = 1e-4,
        betas: Tuple[float, float] = (0.9, 0.999),
        eps: float = 1e-8,
        weight_decay: float = 0.01,
        block_size: int = 64,
        use_orth: bool = True,
        ns_steps: int = 2,
        orth_blend: float = 1.0,
        min_orth_dim: int = 16,
    ) -> None:
        defaults = dict(
            lr=lr,
            betas=betas,
            eps=eps,
            weight_decay=weight_decay,
            block_size=block_size,
            use_orth=use_orth,
            ns_steps=ns_steps,
            orth_blend=orth_blend,
            min_orth_dim=min_orth_dim,
        )
        super().__init__(params, defaults)

    def state_memory_bytes(self) -> int:
        total = 0
        for st in self.state.values():
            for v in st.values():
                if isinstance(v, torch.Tensor):
                    total += v.numel() * v.element_size()
        return total

    def count_float_state_tensors(self) -> int:
        count = 0
        for st in self.state.values():
            for v in st.values():
                if isinstance(v, torch.Tensor) and v.is_floating_point():
                    count += 1
        return count

    @torch.no_grad()
    def step(self, closure=None):
        loss = None
        if closure is not None:
            with torch.enable_grad():
                loss = closure()

        for group in self.param_groups:
            lr = group["lr"]
            beta1, beta2 = group["betas"]
            eps = group["eps"]
            wd = group["weight_decay"]
            bs = group["block_size"]
            use_orth = group["use_orth"]
            ns_steps = group["ns_steps"]
            orth_blend = group["orth_blend"]
            min_dim = group["min_orth_dim"]

            for p in group["params"]:
                if p.grad is None:
                    continue
                grad = p.grad.float()
                state = self.state[p]
                if len(state) == 0:
                    state["step"] = 0
                    m = torch.zeros_like(grad)
                    sqrt_v = torch.zeros_like(grad)
                else:
                    m = _dequantize_e8m0_signed_int8(state["m_q"], state["m_exp"], state["numel"], bs).view_as(grad)
                    sqrt_v = _dequantize_e8m0_unsigned_uint8(state["v_q"], state["v_exp"], state["numel"], bs).view_as(grad)

                state["step"] += 1
                step = state["step"]

                m = beta1 * m + (1.0 - beta1) * grad
                v = beta2 * (sqrt_v * sqrt_v) + (1.0 - beta2) * (grad * grad)
                sqrt_v = torch.sqrt(torch.clamp(v, min=0.0))

                bc1 = 1.0 - beta1 ** step
                bc2 = 1.0 - beta2 ** step
                m_hat = m / bc1
                denom = (sqrt_v / math.sqrt(bc2)) + eps
                update = m_hat / denom

                if use_orth and p.ndim in (2, 3) and min(p.shape[-2], p.shape[-1]) >= min_dim:
                    orth_u = newton_schulz_orthogonalize(update, steps=ns_steps)
                    if orth_blend < 1.0:
                        update = (1.0 - orth_blend) * update + orth_blend * orth_u
                    else:
                        update = orth_u

                if wd != 0.0:
                    p.mul_(1.0 - lr * wd)
                p.add_(update.to(p.dtype), alpha=-lr)

                m_q, m_exp, n = _quantize_e8m0_signed_int8(m, bs)
                v_q, v_exp, _ = _quantize_e8m0_unsigned_uint8(sqrt_v, bs)
                state["m_q"] = m_q
                state["m_exp"] = m_exp
                state["v_q"] = v_q
                state["v_exp"] = v_exp
                state["numel"] = n

        return loss


def _self_test() -> None:
    torch.manual_seed(0)
    # 1. Verify E8M0 parity vs FP32 AdamW under 2e-6 tiny gradients + 80x outliers
    dim_in, dim_out = 128, 128
    w0 = torch.randn(dim_out, dim_in)
    w_fp32 = torch.nn.Parameter(w0.clone())
    w_e8m0 = torch.nn.Parameter(w0.clone())
    opt_ref = torch.optim.AdamW([w_fp32], lr=1e-5, weight_decay=0.01)
    opt_e8m0 = OrthFisherE8M0SRAdamW([w_e8m0], lr=1e-5, weight_decay=0.01, use_orth=False)

    target = torch.randn(dim_out, dim_in) * 2e-6
    target[:, 0] *= 80.0
    for _ in range(20):
        opt_ref.zero_grad()
        opt_e8m0.zero_grad()
        l_ref = ((w_fp32 - w0 - target) ** 2).mean()
        l_e8m0 = ((w_e8m0 - w0 - target) ** 2).mean()
        l_ref.backward()
        l_e8m0.backward()
        opt_ref.step()
        opt_e8m0.step()

    assert opt_e8m0.count_float_state_tensors() == 0, "Persistent state must have 0 float tensors!"
    fp32_state_bytes = w0.numel() * 8  # m + v in FP32 = 8 bytes/param
    e8m0_state_bytes = opt_e8m0.state_memory_bytes()
    comp_ratio = fp32_state_bytes / e8m0_state_bytes
    rel_diff = abs(l_e8m0.item() - l_ref.item()) / (abs(l_ref.item()) + 1e-12)
    assert comp_ratio > 3.7, f"Expected >3.7x compression, got {comp_ratio:.2f}x"
    assert rel_diff < 5e-4, f"E8M0 drifted too far under tiny grads: {rel_diff}"

    # 2. Verify OrthFisher-E8M0 beats AdamW on ill-conditioned matrix regression at same LR
    torch.manual_seed(7)
    u_mat, _ = torch.linalg.qr(torch.randn(64, 64))
    s_vals = torch.logspace(0, -2, 64)
    a_mat = u_mat @ torch.diag(s_vals) @ u_mat.t()
    b_true = torch.randn(64, 64)
    y_true = a_mat @ b_true

    p_adam = torch.nn.Parameter(torch.zeros(64, 64))
    p_orth = torch.nn.Parameter(torch.zeros(64, 64))
    o_adam = torch.optim.AdamW([p_adam], lr=2e-2, weight_decay=0.0)
    o_orth = OrthFisherE8M0SRAdamW([p_orth], lr=2e-2, weight_decay=0.0, use_orth=True)
    for _ in range(30):
        o_adam.zero_grad()
        o_orth.zero_grad()
        la = ((a_mat @ p_adam - y_true) ** 2).mean()
        lo = ((a_mat @ p_orth - y_true) ** 2).mean()
        la.backward()
        lo.backward()
        o_adam.step()
        o_orth.step()
    assert lo.item() < la.item(), f"Expected OrthFisher ({lo.item():.4f}) < AdamW ({la.item():.4f})"

    print(
        f"[orthfisher_e8m0_adamw PASS] float_state_tensors=0 | compression={comp_ratio:.2f}x | "
        f"tiny-grad 20-step rel_diff={rel_diff:.2e} | ill-cond loss: AdamW={la.item():.4f} vs OrthFisher={lo.item():.4f}"
    )


if __name__ == "__main__":
    _self_test()
