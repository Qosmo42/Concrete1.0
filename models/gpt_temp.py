"""R3-g per-token temperature (baseline-strengthening candidate, not a new direction).

The final RMSNorm removes the hidden-state scale, so the logit magnitude cannot carry per-token
confidence. A d -> 1 head gives log tau(h); logits are divided by tau. Everything else is gpt.py.
"""
import torch, torch.nn as nn, torch.nn.functional as F
from models import gpt

class Model(gpt.Model):
    def __init__(s, vocab, max_len, **kw):
        super().__init__(vocab, max_len, **kw); d = s.emb.weight.size(1)
        s.temp = nn.Parameter(torch.zeros(d))          # 1-D -> AdamW; log tau = <temp, norm(x)>
    def forward(s, idx):
        x = s.emb(idx) * s.in_scale; rot = s.cos[:idx.size(1)], s.sin[:idx.size(1)]
        for b in s.blocks: x = b(x, rot)
        h = s.norm(x)
        logits = F.linear(h, s.emb.weight if s.head is None else s.head)
        return logits * torch.exp(-(h * s.temp).sum(-1, keepdim=True)).to(logits.dtype)
