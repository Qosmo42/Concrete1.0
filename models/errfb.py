"""R3-b vector prediction-error feedback (IDEAS.md, round 3).

After block k, predict the next token's input embedding: yhat_t = W_p norm(h_k[t]) (d x d, no vocab
softmax). At position t the token x_t is an input, so the error delta_t = E[x_t] - yhat_{t-1} is
causal. W_d delta_t is added to the residual stream before block k+1. The standard residual stream
and the tied output head are unchanged (unlike G1). yhat is trained end-to-end through W_d, plus an
optional auxiliary cosine loss towards the (detached) next embedding.

mode="error" : delta_t = E[x_t] - yhat_{t-1}      (the hypothesis)
mode="emb"   : delta_t = E[x_t]                    (ablation: same extra params, no prediction)
mode="pred"  : delta_t = yhat_{t-1}                (ablation: prediction without the error)
"""
import torch, torch.nn as nn, torch.nn.functional as F
from models.gpt import Block

class Model(nn.Module):
    def __init__(s, vocab, max_len, d=512, layers=8, heads=8, mult=4, emb_std=0.02, k=None, mode="error", aux=0.1):
        super().__init__(); s.max_len = max_len; s.k = layers // 2 if k is None else k; s.mode, s.aux = mode, aux
        s.emb = nn.Embedding(vocab, d); s.blocks = nn.ModuleList(Block(d, heads, mult) for _ in range(layers))
        s.norm, s.pnorm = nn.RMSNorm(d, eps=1e-6), nn.RMSNorm(d, eps=1e-6)
        s.wp, s.wd = nn.Linear(d, d, bias=False), nn.Linear(d, d, bias=False)
        for m in s.modules():
            if isinstance(m, nn.Linear): nn.init.normal_(m.weight, std=d ** -.5)
        nn.init.normal_(s.emb.weight, std=emb_std); s.in_scale = 1 / emb_std
        for b in s.blocks: nn.init.zeros_(b.o.weight); nn.init.zeros_(b.down.weight)
        nn.init.zeros_(s.wd.weight)
        h = d // heads // 2; f = 10000.0 ** (-torch.arange(h) / h); t = torch.outer(torch.arange(max_len), f)
        s.register_buffer("cos", t.cos(), persistent=False); s.register_buffer("sin", t.sin(), persistent=False)

    def _run(s, idx):
        e = s.emb(idx) * s.in_scale; x = e; rot = s.cos[:idx.size(1)], s.sin[:idx.size(1)]
        for b in s.blocks[:s.k]: x = b(x, rot)
        yhat = s.wp(s.pnorm(x))                                   # predicts e at t+1
        prev = F.pad(yhat, (0, 0, 1, 0))[:, :-1]                  # yhat_{t-1} at position t (0 at t=0)
        delta = {"error": e - prev, "emb": e, "pred": prev}[s.mode]
        x = x + s.wd(delta)
        for b in s.blocks[s.k:]: x = b(x, rot)
        return F.linear(s.norm(x), s.emb.weight), yhat, e

    def forward(s, idx): return s._run(idx)[0]

    def loss(s, x, y):
        logits, yhat, e = s._run(x)
        l = F.cross_entropy(logits.float().flatten(0, 1), y.flatten())
        if s.aux and s.mode != "emb":
            tgt = (s.emb(y) * s.in_scale).detach()
            l = l + s.aux * (1 - F.cosine_similarity(yhat.float(), tgt.float(), dim=-1)).mean()
        return l
