"""Baseline: RoPE, RMSNorm, SwiGLU, QK-norm, no biases, tied embeddings, zero-init outputs.

reinject=k (optional, default off): after block k, add W_r(scaled token embedding) to the residual
stream (embedding re-injection; adopted 2026-12-14 from the R3-b ablation, see NOTEBOOK.md).
"""
import torch, torch.nn as nn, torch.nn.functional as F

def rms(x): return F.rms_norm(x, (x.size(-1),), eps=1e-6)

class Block(nn.Module):
    def __init__(s, d, heads, mult):
        super().__init__(); s.h = heads; hid = int(d * mult * 2 / 3 + 63) // 64 * 64
        s.n1, s.n2 = nn.RMSNorm(d, eps=1e-6), nn.RMSNorm(d, eps=1e-6)
        s.qkv, s.o = nn.Linear(d, 3 * d, bias=False), nn.Linear(d, d, bias=False)
        s.up, s.down = nn.Linear(d, 2 * hid, bias=False), nn.Linear(hid, d, bias=False)
        s.qs = nn.Parameter(torch.full((heads, 1, 1), (d // heads) ** .5))
    def forward(s, x, rot):
        B, T, D = x.shape
        q, k, v = s.qkv(s.n1(x)).view(B, T, 3, s.h, D // s.h).permute(2, 0, 3, 1, 4)
        q, k = rotate(rms(q), rot), rotate(rms(k), rot)
        q = q * (s.qs / (D // s.h) ** .5).to(q.dtype)
        y = F.scaled_dot_product_attention(q.to(v.dtype), k.to(v.dtype), v, is_causal=True)
        x = x + s.o(y.transpose(1, 2).reshape(B, T, D))
        a, b = s.up(s.n2(x)).chunk(2, -1)
        return x + s.down(F.silu(a) * b)

def rotate(x, rot):
    c, s = rot; a, b = x.chunk(2, -1)
    return torch.cat([a * c - b * s, a * s + b * c], -1).to(x.dtype)

class Model(nn.Module):
    def __init__(s, vocab, max_len, d=512, layers=8, heads=8, mult=4, tie=True, emb_std=0.02, reinject=None):
        super().__init__(); s.max_len = max_len; s.reinject = reinject
        s.emb = nn.Embedding(vocab, d); s.blocks = nn.ModuleList(Block(d, heads, mult) for _ in range(layers))
        s.norm = nn.RMSNorm(d, eps=1e-6)
        if reinject is not None: s.wr = nn.Linear(d, d, bias=False)
        for m in s.modules():
            if isinstance(m, nn.Linear): nn.init.normal_(m.weight, std=d ** -.5)
        nn.init.normal_(s.emb.weight, std=emb_std); s.in_scale = 1 / emb_std
        s.head = None if tie else nn.Parameter(torch.zeros(vocab, d))
        for b in s.blocks: nn.init.zeros_(b.o.weight); nn.init.zeros_(b.down.weight)
        if reinject is not None: nn.init.zeros_(s.wr.weight)
        h = d // heads // 2; f = 10000.0 ** (-torch.arange(h) / h); t = torch.outer(torch.arange(max_len), f)
        s.register_buffer("cos", t.cos(), persistent=False); s.register_buffer("sin", t.sin(), persistent=False)
    def forward(s, idx):
        e = s.emb(idx) * s.in_scale; x = e; rot = s.cos[:idx.size(1)], s.sin[:idx.size(1)]
        for i, b in enumerate(s.blocks):
            if i == s.reinject: x = x + s.wr(e)
            x = b(x, rot)
        return F.linear(s.norm(x), s.emb.weight if s.head is None else s.head)
