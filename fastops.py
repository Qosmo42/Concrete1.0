"""Round 9 baseline-strengthening kernels (R9_CANDIDATES.md, "기준선 강화 묶음").

Int8Linear      : real int8 tensor-core GEMMs (torch._int_mm on CUDA) for the forward pass and the input-gradient
                  GEMM; per-token activation / gradient scales, per-output-row weight scales for the forward and
                  per-input-column weight scales for the input gradient (so the scales factor out of the integer
                  GEMM). Output gradients are rounded stochastically (sr=True; round-to-nearest failed in the HWSIM
                  measurement). The weight-gradient GEMM stays in 16-bit (SwitchBack). On CPU, or for shapes
                  _int_mm does not take (rows <= 16, dims not multiple of 8), the same integer products are
                  computed in float64 (exact), which is also the reference the CPU check compares against.
fused_linear_ce : output head + cross-entropy in token chunks; the [N, V] logits are never materialised for the
                  whole batch. Gradients are computed in the forward chunk loop (the loss is a scalar), so the
                  backward is a scale. Same FLOPs as the plain head; the saving is memory traffic.
"""
import torch, torch.nn as nn, torch.nn.functional as F

def _mm_i8(a, b):
    """int8 [M,K] @ int8 [K,N] -> int32-valued tensor. CUDA tensor cores when the shape allows, exact float64 otherwise."""
    M, K = a.shape; N = b.size(1)
    if a.is_cuda and M > 16 and K % 8 == 0 and N % 8 == 0:
        if not b.t().is_contiguous(): b = b.t().contiguous().t()          # column-major mat2
        return torch._int_mm(a.contiguous(), b)
    return (a.double() @ b.double()).to(torch.int32) if not a.is_cuda else (a.float() @ b.float()).round().to(torch.int32)

def quant_rows(x, sr=False):
    """Symmetric int8 per row (last dim). Returns (int8 tensor, float32 scale [..., 1])."""
    x = x.float(); s = x.abs().amax(-1, keepdim=True).clamp(min=1e-12) / 127.0
    y = x / s
    y = (y.floor() + (torch.rand_like(y) < (y - y.floor())).float()) if sr else y.round()
    return y.clamp(-127, 127).to(torch.int8), s

class _Int8Lin(torch.autograd.Function):
    @staticmethod
    def forward(ctx, x2, w, sr):                         # x2 [M,K], w [N,K]
        xq, xs = quant_rows(x2)                          # per token
        wq, ws = quant_rows(w)                           # per output row  [N,1]
        y = _mm_i8(xq, wq.t()).float() * xs * ws.t()
        ctx.save_for_backward(xq, xs, w); ctx.sr = sr
        return y.to(x2.dtype)

    @staticmethod
    def backward(ctx, g):
        xq, xs, w = ctx.saved_tensors
        gq, gs = quant_rows(g, sr=ctx.sr)                # per token, stochastic rounding
        wcq, wcs = quant_rows(w.t())                     # per input column: [K,N] rows -> scales [K,1]
        gx = _mm_i8(gq, wcq.t()).float() * gs * wcs.t()  # [M,N] @ [N,K]
        gw = g.t() @ (xq.float() * xs).to(g.dtype)       # 16-bit weight gradient (SwitchBack)
        return gx.to(g.dtype), gw.to(w.dtype), None

class Int8Linear(nn.Linear):
    sr = True
    def forward(self, x):
        dt = torch.get_autocast_dtype("cuda") if (x.is_cuda and torch.is_autocast_enabled()) else x.dtype
        with torch.autocast("cuda", enabled=False):
            y = _Int8Lin.apply(x.reshape(-1, x.size(-1)).to(dt), self.weight, self.sr)
        return y.view(*x.shape[:-1], -1)

def int8_linears(model, sr=True, names=("qkv", "o", "up", "down", "wr")):
    """Swap the block linears (and the re-injection map) for Int8Linear in place. Returns how many."""
    n = 0
    for mod in model.modules():
        for cname in names:
            ch = getattr(mod, cname, None)
            if type(ch) is nn.Linear:
                ch.__class__ = Int8Linear; ch.sr = sr; n += 1
    return n

class _FLCE(torch.autograd.Function):
    @staticmethod
    def forward(ctx, h, W, b, y, chunk):
        N = h.size(0); dt = h.dtype; Wd = W.to(dt)
        gh = torch.empty_like(h); gW = torch.zeros(W.shape, dtype=torch.float32, device=W.device)
        gb = torch.zeros(W.size(0), dtype=torch.float32, device=W.device) if b is not None else None
        loss = torch.zeros((), dtype=torch.float32, device=h.device)
        for s0 in range(0, N, chunk):
            hc, yc = h[s0:s0 + chunk], y[s0:s0 + chunk]
            z = (hc @ Wd.t()).float()
            if b is not None: z = z + b.float()
            lse = z.logsumexp(-1)
            loss += (lse - z.gather(1, yc[:, None]).squeeze(1)).sum()
            p = (z - lse[:, None]).exp(); p[torch.arange(len(yc), device=p.device), yc] -= 1.0; p /= N
            gh[s0:s0 + chunk] = (p.to(dt) @ Wd)
            gW.addmm_(p.t(), hc.float())
            if gb is not None: gb += p.sum(0)
        ctx.save_for_backward(gh, gW, gb if gb is not None else torch.empty(0))
        ctx.has_b = b is not None; ctx.wdt = W.dtype
        return loss / N

    @staticmethod
    def backward(ctx, go):
        gh, gW, gb = ctx.saved_tensors
        return gh * go.to(gh.dtype), (gW * go).to(ctx.wdt), ((gb * go) if ctx.has_b else None), None, None

def fused_linear_ce(h, W, b, y, chunk=2048):
    """mean CE of softmax(h @ W^T + b) against y; h [N,d], W [V,d], y [N]."""
    with torch.autocast("cuda", enabled=False):
        return _FLCE.apply(h, W, b, y, chunk)
