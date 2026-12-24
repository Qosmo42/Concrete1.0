"""G1 causal innovation pyramid (Gemini hypothesis 1, ideas/gemini_r1.md).

e_0 = token embedding. Layer l sees only the innovation stream e_{l-1}, produces p_l (its
prediction of the next position's e_{l-1}, i.e. the block's residual increment), and passes up
e_l = e_{l-1} - g_l * shift(p_l), where shift moves p from position t-1 to t (p_0 = 0).
Output at position t: sum_l p_l -> norm -> tied head (the telescoped next-embedding estimate).
Causal: p_l at t-1 depends on e_{<=t-1}; e_l at t uses inputs <= t.

sign=+1 : ablation, adds the shifted prediction instead of subtracting it.
skip0=True : output also includes e_0 (current token), diagnosis 1 of p1_innov.
gate=False : g_l = 1 (pure subtraction); gate=True : g_l = tanh(a_l) per channel, a_l init 1.
"""
import torch, torch.nn as nn, torch.nn.functional as F
from models.gpt import Block

class Model(nn.Module):
    def __init__(s, vocab, max_len, d=512, layers=8, heads=8, mult=4, emb_std=0.02, gate=False, skip0=False, sign=-1.0):
        super().__init__(); s.max_len = max_len; s.gate_on, s.skip0, s.sign = gate, skip0, sign
        s.emb = nn.Embedding(vocab, d); s.blocks = nn.ModuleList(Block(d, heads, mult) for _ in range(layers))
        s.norm = nn.RMSNorm(d, eps=1e-6)
        s.gate = nn.ParameterList(nn.Parameter(torch.ones(d)) for _ in range(layers))  # 1-D -> AdamW
        for m in s.modules():
            if isinstance(m, nn.Linear): nn.init.normal_(m.weight, std=d ** -.5)
        nn.init.normal_(s.emb.weight, std=emb_std); s.in_scale = 1 / emb_std
        for b in s.blocks: nn.init.zeros_(b.o.weight); nn.init.zeros_(b.down.weight)
        h = d // heads // 2; f = 10000.0 ** (-torch.arange(h) / h); t = torch.outer(torch.arange(max_len), f)
        s.register_buffer("cos", t.cos(), persistent=False); s.register_buffer("sin", t.sin(), persistent=False)

    def forward(s, idx):
        e = s.emb(idx) * s.in_scale; rot = s.cos[:idx.size(1)], s.sin[:idx.size(1)]; out = e if s.skip0 else 0
        for l, b in enumerate(s.blocks):
            p = b(e, rot) - e                                   # residual increment = prediction
            out = out + p
            g = torch.tanh(s.gate[l]) if s.gate_on else 1.
            e = e + s.sign * g * F.pad(p, (0, 0, 1, 0))[:, :-1]  # subtract p_{t-1} at position t (sign=-1)
        return F.linear(s.norm(out), s.emb.weight)
