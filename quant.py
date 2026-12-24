"""Quantisation-aware training for the HWSIM k measurement (fake-quant simulation on the GPU).

mode="ternary"   : BitNet b1.58 (arXiv 2402.17764): weight W_q = clip(round(W / mean|W|), -1, 1) * mean|W| (per tensor),
                   activations int8 per token (absmax). Backward in high precision (straight-through estimator).
mode="int8"      : weights int8 per output channel (absmax), activations int8 per token; backward high precision.
mode="int8_sb"   : SwitchBack (Wortsman et al. 2023): int8 forward and int8 input-gradient GEMM, weight-gradient GEMM 16-bit.
mode="int8_sr"   : as int8_sb, but the int8 output gradient uses stochastic rounding (unbiased).
mode="int8_full" : as int8, and the backward GEMMs also see int8 per-token-quantised output gradients
                   (simulates int8 forward + backward GEMMs; HWSIM "int8 전체").
Only the linear layers inside the blocks (qkv, o, up, down) and the re-injection map are quantised; the tied
embedding / output head stays bf16, as in BitNet. Per-token activation quantisation never mixes positions, so the
evaluator's causality / batch-mixing check still holds.
"""
import torch, torch.nn as nn

def q_tok(x):            # int8 per token (last dim), symmetric absmax
    s = 127.0 / x.abs().amax(-1, keepdim=True).clamp(min=1e-5)
    return (x * s).round().clamp(-128, 127) / s

def q_tok_sr(x):         # int8 per token with stochastic rounding (unbiased), for gradients
    s = 127.0 / x.abs().amax(-1, keepdim=True).clamp(min=1e-12)
    y = x * s
    return (y.floor() + (torch.rand_like(y) < (y - y.floor())).to(y.dtype)).clamp(-128, 127) / s

def q_w(w, mode):
    if mode == "ternary":
        s = w.abs().mean().clamp(min=1e-5)
        return (w / s).round().clamp(-1, 1) * s
    s = 127.0 / w.abs().amax(1, keepdim=True).clamp(min=1e-5)   # int8 per output channel
    return (w * s).round().clamp(-128, 127) / s

class _QLin(torch.autograd.Function):
    @staticmethod
    def forward(ctx, x, w, mode):
        xq, wq = q_tok(x), q_w(w, mode)
        ctx.save_for_backward(xq, wq); ctx.mode = mode
        return xq @ wq.t()

    @staticmethod
    def backward(ctx, g):
        xq, wq = ctx.saved_tensors
        gq = q_tok_sr(g) if ctx.mode == "int8_sr" else q_tok(g) if ctx.mode in ("int8_full", "int8_sb") else g
        gx = gq @ wq                                                   # STE through both quantisers
        gw_g = gq if ctx.mode == "int8_full" else g                    # int8_sb (SwitchBack): weight grad in 16-bit
        gw = gw_g.reshape(-1, g.size(-1)).t() @ xq.reshape(-1, xq.size(-1))
        return gx, gw.to(wq.dtype), None

class QLinear(nn.Linear):
    mode = "ternary"
    def forward(self, x):
        dt = torch.get_autocast_dtype("cuda") if torch.is_autocast_enabled() else x.dtype
        with torch.autocast("cuda", enabled=False):
            return _QLin.apply(x.to(dt), self.weight.to(dt), self.mode)

def quantize_linears(model, mode):
    n = 0
    for name, mod in model.named_modules():
        for cname in ("qkv", "o", "up", "down", "wr"):
            ch = getattr(mod, cname, None)
            if type(ch) is nn.Linear:
                ch.__class__ = QLinear; ch.mode = mode; n += 1
    return n
