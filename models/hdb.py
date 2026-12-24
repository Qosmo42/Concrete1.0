"""G2-5 Harvard dual-bus LM (Gemini round 2, hypothesis 5; ideas/gemini_r2.md).

Two residual streams: a narrow address bus a (d_A) and a content bus c (d_C).
  Q, K for all heads come only from a. Values: H_A heads from a, H_C heads from c; one SDPA call.
  Head outputs return to their own bus (O_A, O_C); separate SwiGLU FFNs per bus.
  bridge: low-rank one-way c -> a summary each layer (d_C -> r -> d_A); bridge=False removes it.
  Token embedding and the tied output head live on c only; a_0 = W_in c_0.
"""
import torch, torch.nn as nn, torch.nn.functional as F
from models.gpt import rms, rotate

def swiglu_hidden(d, mult): return int(d * mult * 2 / 3 + 63) // 64 * 64

class Block(nn.Module):
    def __init__(s, dA, dC, hA, hC, mult, rank, bridge, hd=64):
        super().__init__(); s.hA, s.hC, s.hd, s.bridge = hA, hC, hd, bridge; H = hA + hC
        s.na, s.nc, s.na2, s.nc2 = (nn.RMSNorm(x, eps=1e-6) for x in (dA, dC, dA, dC))
        s.qk = nn.Linear(dA, 2 * H * hd, bias=False)
        s.va, s.vc = nn.Linear(dA, hA * hd, bias=False), nn.Linear(dC, hC * hd, bias=False)
        s.oa, s.oc = nn.Linear(hA * hd, dA, bias=False), nn.Linear(hC * hd, dC, bias=False)
        s.qs = nn.Parameter(torch.full((H, 1, 1), hd ** .5))
        ha, hc = swiglu_hidden(dA, mult), swiglu_hidden(dC, mult)
        s.upa, s.downa = nn.Linear(dA, 2 * ha, bias=False), nn.Linear(ha, dA, bias=False)
        s.upc, s.downc = nn.Linear(dC, 2 * hc, bias=False), nn.Linear(hc, dC, bias=False)
        if bridge: s.b1, s.b2 = nn.Linear(dC, rank, bias=False), nn.Linear(rank, dA, bias=False)
    def forward(s, a, c, rot):
        B, T, _ = a.shape; H, hd = s.hA + s.hC, s.hd
        ha, hc = s.na(a), s.nc(c)
        q, k = s.qk(ha).view(B, T, 2, H, hd).permute(2, 0, 3, 1, 4)
        v = torch.cat([s.va(ha).view(B, T, s.hA, hd), s.vc(hc).view(B, T, s.hC, hd)], 2).transpose(1, 2)
        q, k = rotate(rms(q), rot), rotate(rms(k), rot); q = q * (s.qs / hd ** .5).to(q.dtype)
        y = F.scaled_dot_product_attention(q.to(v.dtype), k.to(v.dtype), v, is_causal=True).transpose(1, 2)
        a = a + s.oa(y[:, :, :s.hA].reshape(B, T, -1)); c = c + s.oc(y[:, :, s.hA:].reshape(B, T, -1))
        u, g = s.upa(s.na2(a)).chunk(2, -1); a = a + s.downa(F.silu(u) * g)
        u, g = s.upc(s.nc2(c)).chunk(2, -1); c = c + s.downc(F.silu(u) * g)
        if s.bridge: a = a + s.b2(s.b1(s.nc2(c)))
        return a, c

class Model(nn.Module):
    def __init__(s, vocab, max_len, dA=128, dC=256, hA=2, hC=4, layers=9, mult=4, rank=64, bridge=True,
                 emb_std=0.02, d=None, heads=None):          # d/heads accepted and ignored (config symmetry)
        super().__init__(); s.max_len = max_len; hd = 64
        s.emb = nn.Embedding(vocab, dC); s.inp = nn.Linear(dC, dA, bias=False)
        s.blocks = nn.ModuleList(Block(dA, dC, hA, hC, mult, rank, bridge) for _ in range(layers))
        s.norm = nn.RMSNorm(dC, eps=1e-6)
        for m in s.modules():
            if isinstance(m, nn.Linear): nn.init.normal_(m.weight, std=m.in_features ** -.5)
        nn.init.normal_(s.emb.weight, std=emb_std); s.in_scale = 1 / emb_std
        for b in s.blocks:
            for w in (b.oa, b.oc, b.downa, b.downc) + ((b.b2,) if bridge else ()): nn.init.zeros_(w.weight)
        h = hd // 2; f = 10000.0 ** (-torch.arange(h) / h); t = torch.outer(torch.arange(max_len), f)
        s.register_buffer("cos", t.cos(), persistent=False); s.register_buffer("sin", t.sin(), persistent=False)
    def forward(s, idx):
        c = s.emb(idx) * s.in_scale; a = s.inp(c); rot = s.cos[:idx.size(1)], s.sin[:idx.size(1)]
        for b in s.blocks: a, c = b(a, c, rot)
        return F.linear(s.norm(c), s.emb.weight)
