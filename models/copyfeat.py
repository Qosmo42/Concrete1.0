"""H2 algorithmic copy primitive (IDEAS.md).

For each n in ns, find the latest j < t whose n-token suffix equals the suffix ending at t
(exact match via a rolling hash), and look up the token that followed it, x[j+1] (j+1 <= t, so
causal). Those candidate tokens and the match pattern are embedded and added to the input.
Not learned, no gradient through the search.

attn=True  : baseline GPT blocks + this feature (weak form)
attn=False : attention replaced by a short causal depthwise convolution; long-range information
             reaches the model only through the copy primitive (strong form)
feature=False : ablation, features off (identical model otherwise)
"""
import torch, torch.nn as nn, torch.nn.functional as F
from models.gpt import Block, rms

P = 0x9E3779B97F4A7C15 - (1 << 64)  # odd 64-bit multiplier as signed int64

@torch.no_grad()
def suffix_matches(idx, ns):
    """idx [B,T] -> next-token candidates [B,T,len(ns)] (-1 if no match)."""
    B, T = idx.shape; dev = idx.device; x = idx.long() + 1
    pos = torch.arange(T, device=dev)
    before = pos[None, :] < pos[:, None]                     # [t, j]: j < t
    h = torch.zeros_like(x); out = []; n_done = 0
    for n in ns:
        while n_done < n:                                    # extend hash by one older token
            sh = F.pad(x, (n_done, 0))[:, :T]                # x[t - n_done]
            h = h * P + sh; n_done += 1
        valid = pos >= n - 1
        eq = (h[:, :, None] == h[:, None, :]) & before & valid[None, None, :] & valid[None, :, None]
        j = torch.where(eq, pos, -1).amax(-1)                # latest match [B,T]
        nxt = idx.gather(1, (j + 1).clamp(min=0, max=T - 1))
        out.append(torch.where(j >= 0, nxt, -1))
    return torch.stack(out, -1)

class ConvBlock(nn.Module):
    """Block without attention: causal depthwise conv mixing + SwiGLU."""
    def __init__(s, d, mult, width=8):
        super().__init__(); hid = int(d * mult * 2 / 3 + 63) // 64 * 64
        s.n1, s.n2 = nn.RMSNorm(d, eps=1e-6), nn.RMSNorm(d, eps=1e-6)
        s.inp, s.o = nn.Linear(d, 2 * d, bias=False), nn.Linear(d, d, bias=False)
        s.conv = nn.Conv1d(d, d, width, groups=d, padding=width - 1)
        s.up, s.down = nn.Linear(d, 2 * hid, bias=False), nn.Linear(hid, d, bias=False)
    def forward(s, x, rot):
        T = x.size(1); a, g = s.inp(s.n1(x)).chunk(2, -1)
        a = s.conv(a.transpose(1, 2))[..., :T].transpose(1, 2)
        x = x + s.o(a * F.silu(g))
        u, v = s.up(s.n2(x)).chunk(2, -1)
        return x + s.down(F.silu(u) * v)

class Model(nn.Module):
    def __init__(s, vocab, max_len, d=512, layers=8, heads=8, mult=4, emb_std=0.02,
                 ns=(1, 2, 3, 4, 6, 8), attn=True, feature=True):
        super().__init__(); s.max_len = max_len; s.ns, s.feature = tuple(ns), feature
        s.emb = nn.Embedding(vocab, d)
        s.blocks = nn.ModuleList(Block(d, heads, mult) if attn else ConvBlock(d, mult) for _ in range(layers))
        s.norm = nn.RMSNorm(d, eps=1e-6)
        s.cand_emb = nn.Embedding(vocab, d)                       # candidate-token table
        s.found_emb = nn.Embedding(2 ** len(ns), d)               # which n matched (bit pattern)
        s.emb_gate = nn.Parameter(torch.zeros(len(ns), d))
        for m in s.modules():
            if isinstance(m, nn.Linear): nn.init.normal_(m.weight, std=d ** -.5)
        nn.init.normal_(s.emb.weight, std=emb_std); s.in_scale = 1 / emb_std
        nn.init.normal_(s.cand_emb.weight, std=emb_std); nn.init.zeros_(s.found_emb.weight)
        for b in s.blocks: nn.init.zeros_(b.o.weight); nn.init.zeros_(b.down.weight)
        h = d // heads // 2; f = 10000.0 ** (-torch.arange(h) / h); t = torch.outer(torch.arange(max_len), f)
        s.register_buffer("cos", t.cos(), persistent=False); s.register_buffer("sin", t.sin(), persistent=False)

    def forward(s, idx):
        x = s.emb(idx) * s.in_scale
        if s.feature:
            c = suffix_matches(idx, s.ns)                     # [B,T,N]
            hit = c >= 0
            e = s.cand_emb(c.clamp(min=0)) * s.in_scale * hit[..., None]   # [B,T,N,d]
            x = x + (e * s.emb_gate).sum(2)
            bits = (hit.long() << torch.arange(len(s.ns), device=idx.device)).sum(-1)
            x = x + s.found_emb(bits)
        rot = s.cos[:idx.size(1)], s.sin[:idx.size(1)]
        for b in s.blocks: x = b(x, rot)
        return F.linear(s.norm(x), s.emb.weight)
