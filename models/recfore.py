"""G4-1 asymmetric record/forecast dual trajectory (Gemini round 4, hypothesis 1; ideas/gemini_r4.md).

Record stream: r0 = e, L_R standard causal blocks, never connected to the head.
Forecast stream: f0 = e (fresh start from the current-token embedding). Forecast layer k builds Q
from f and K, V from a record state (causal cross attention over positions j <= t), then SwiGLU.
kv="unet" : forecast layer k reads r^(L_R - k)   (r3, r2, r1 for L_R = 3)   [the hypothesis]
kv="top"  : every forecast layer reads r^(L_R)                              [ablation]
Output: tied head on norm(f).
"""
import torch, torch.nn as nn, torch.nn.functional as F
from models.gpt import Block, rms, rotate

class XBlock(nn.Module):
    def __init__(s, d, heads, mult):
        super().__init__(); s.h = heads; hid = int(d * mult * 2 / 3 + 63) // 64 * 64
        s.nq, s.nkv, s.n2 = (nn.RMSNorm(d, eps=1e-6) for _ in range(3))
        s.q, s.kv, s.o = nn.Linear(d, d, bias=False), nn.Linear(d, 2 * d, bias=False), nn.Linear(d, d, bias=False)
        s.up, s.down = nn.Linear(d, 2 * hid, bias=False), nn.Linear(hid, d, bias=False)
        s.qs = nn.Parameter(torch.full((heads, 1, 1), (d // heads) ** .5))
    def forward(s, f, r, rot):
        B, T, D = f.shape; hd = D // s.h
        q = s.q(s.nq(f)).view(B, T, s.h, hd).transpose(1, 2)
        k, v = s.kv(s.nkv(r)).view(B, T, 2, s.h, hd).permute(2, 0, 3, 1, 4)
        q, k = rotate(rms(q), rot), rotate(rms(k), rot); q = q * (s.qs / hd ** .5).to(q.dtype)
        y = F.scaled_dot_product_attention(q.to(v.dtype), k.to(v.dtype), v, is_causal=True)
        f = f + s.o(y.transpose(1, 2).reshape(B, T, D))
        a, b = s.up(s.n2(f)).chunk(2, -1)
        return f + s.down(F.silu(a) * b)

class Model(nn.Module):
    def __init__(s, vocab, max_len, d=512, layers=8, heads=8, mult=4, emb_std=0.02, kv="unet", record=None):
        super().__init__(); s.max_len = max_len; s.kv = kv
        s.LR = layers // 2 if record is None else record; LF = layers - s.LR
        s.emb = nn.Embedding(vocab, d)
        s.rec = nn.ModuleList(Block(d, heads, mult) for _ in range(s.LR))
        s.fore = nn.ModuleList(XBlock(d, heads, mult) for _ in range(LF))
        s.norm = nn.RMSNorm(d, eps=1e-6)
        for m in s.modules():
            if isinstance(m, nn.Linear): nn.init.normal_(m.weight, std=d ** -.5)
        nn.init.normal_(s.emb.weight, std=emb_std); s.in_scale = 1 / emb_std
        for b in list(s.rec) + list(s.fore): nn.init.zeros_(b.o.weight); nn.init.zeros_(b.down.weight)
        h = d // heads // 2; f = 10000.0 ** (-torch.arange(h) / h); t = torch.outer(torch.arange(max_len), f)
        s.register_buffer("cos", t.cos(), persistent=False); s.register_buffer("sin", t.sin(), persistent=False)
    def forward(s, idx):
        e = s.emb(idx) * s.in_scale; rot = s.cos[:idx.size(1)], s.sin[:idx.size(1)]
        r = e; states = []
        for b in s.rec: r = b(r, rot); states.append(r)
        f = e
        for k, b in enumerate(s.fore):
            src = states[-1] if s.kv == "top" else states[max(len(states) - 1 - k, 0)]
            f = b(f, src, rot)
        return F.linear(s.norm(f), s.emb.weight)
