"""G3-4 moment-2 variance-aware attention (Gemini round 3, hypothesis 4; ideas/gemini_r3.md).

Per head (head_dim 64): v_raw has 32 dims; one SDPA call on V = [v_raw, v_raw^2] gives the
attention-weighted first and second raw moments. sigma = sqrt(relu(m2 - mu^2) + 1e-5), and
[mu, sigma] (64 dims) goes through W_o. The QKV projection shrinks from 3d to 2.5d.
sigma=False : ablation, sigma replaced by zeros (same shapes: a 32-dim-value attention).
"""
import torch, torch.nn as nn, torch.nn.functional as F
from models.gpt import rms, rotate

class Block(nn.Module):
    def __init__(s, d, heads, mult, sigma):
        super().__init__(); s.h, s.sigma = heads, sigma; hid = int(d * mult * 2 / 3 + 63) // 64 * 64
        s.n1, s.n2 = nn.RMSNorm(d, eps=1e-6), nn.RMSNorm(d, eps=1e-6)
        s.qkv, s.o = nn.Linear(d, 2 * d + d // 2, bias=False), nn.Linear(d, d, bias=False)
        s.up, s.down = nn.Linear(d, 2 * hid, bias=False), nn.Linear(hid, d, bias=False)
        s.qs = nn.Parameter(torch.full((heads, 1, 1), (d // heads) ** .5))
    def forward(s, x, rot):
        B, T, D = x.shape; hd = D // s.h
        q, k, v = s.qkv(s.n1(x)).split([D, D, D // 2], -1)
        q, k = (z.view(B, T, s.h, hd).transpose(1, 2) for z in (q, k))
        v = v.view(B, T, s.h, hd // 2).transpose(1, 2)
        q, k = rotate(rms(q), rot), rotate(rms(k), rot); q = q * (s.qs / hd ** .5).to(q.dtype)
        V = torch.cat([v, v * v], -1)
        y = F.scaled_dot_product_attention(q.to(V.dtype), k.to(V.dtype), V, is_causal=True)
        mu, m2 = y.float().chunk(2, -1)
        sd = torch.sqrt(F.relu(m2 - mu * mu) + 1e-5) if s.sigma else torch.zeros_like(mu)
        y = torch.cat([mu, sd], -1).to(x.dtype)
        x = x + s.o(y.transpose(1, 2).reshape(B, T, D))
        a, b = s.up(s.n2(x)).chunk(2, -1)
        return x + s.down(F.silu(a) * b)

class Model(nn.Module):
    def __init__(s, vocab, max_len, d=512, layers=8, heads=8, mult=4, emb_std=0.02, sigma=True):
        super().__init__(); s.max_len = max_len
        s.emb = nn.Embedding(vocab, d); s.blocks = nn.ModuleList(Block(d, heads, mult, sigma) for _ in range(layers))
        s.norm = nn.RMSNorm(d, eps=1e-6)
        for m in s.modules():
            if isinstance(m, nn.Linear): nn.init.normal_(m.weight, std=d ** -.5)
        nn.init.normal_(s.emb.weight, std=emb_std); s.in_scale = 1 / emb_std
        for b in s.blocks: nn.init.zeros_(b.o.weight); nn.init.zeros_(b.down.weight)
        h = d // heads // 2; f = 10000.0 ** (-torch.arange(h) / h); t = torch.outer(torch.arange(max_len), f)
        s.register_buffer("cos", t.cos(), persistent=False); s.register_buffer("sin", t.sin(), persistent=False)
    def forward(s, idx):
        x = s.emb(idx) * s.in_scale; rot = s.cos[:idx.size(1)], s.sin[:idx.size(1)]
        for b in s.blocks: x = b(x, rot)
        return F.linear(s.norm(x), s.emb.weight)
