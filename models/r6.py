"""Round 6 (equal GPU time, known techniques; ideas/gemini_r6.md), on the current baseline
(re-injection + BPE merge-tree embeddings, models/mergeemb.py).

ngram=S   : G6-3 over-encoding style hashed n-gram input embeddings. For n in (2, 3) the hash of the
            last n tokens indexes a table of S rows (one table per n, named *_emb so AdamW trains it);
            the rows are added to the input embedding. Causal: uses tokens <= t only. Zero-init.
out_bias=True : learned output bias (round 7: harness can initialise it to log unigram frequencies).
vres=True : G6-5 value residual (ResFormer, arXiv 2410.17897): every block after the first mixes the
            first block's values into its own, v_l <- v_l + lam_l * v_1 (lam_l learned, init 0.5).
"""
import torch, torch.nn as nn, torch.nn.functional as F
from models import mergeemb
from models.gpt import rms, rotate

P1, P2 = 1000003, 998244353

class Model(mergeemb.Model):
    def __init__(s, vocab, max_len, ngram=0, vres=False, out_bias=False, **kw):
        super().__init__(vocab, max_len, **kw); d = s.emb.weight.size(1); s.S, s.vres = ngram, vres
        s.out_bias_emb = nn.Parameter(torch.zeros(vocab)) if out_bias else None   # 1-D -> AdamW; set by harness init
        if ngram:
            s.ng2_emb, s.ng3_emb = nn.Embedding(ngram, d), nn.Embedding(ngram, d)
            nn.init.zeros_(s.ng2_emb.weight); nn.init.zeros_(s.ng3_emb.weight)
        if vres: s.vres_lam = nn.Parameter(torch.full((len(s.blocks),), 0.5))

    def hashes(s, idx):
        x = idx.long(); p1 = F.pad(x, (1, 0))[:, :-1]; p2 = F.pad(x, (2, 0))[:, :-2]
        h2 = (x * P1 + p1 * P2) % s.S
        h3 = (x * P1 + p1 * P2 + p2 * 7919) % s.S
        return h2, h3

    def block(s, i, b, x, rot, v1):
        B, T, D = x.shape
        q, k, v = b.qkv(b.n1(x)).view(B, T, 3, b.h, D // b.h).permute(2, 0, 3, 1, 4)
        if s.vres:
            if v1 is None: v1 = v
            else: v = v + s.vres_lam[i].to(v.dtype) * v1
        q, k = rotate(rms(q), rot), rotate(rms(k), rot); q = q * (b.qs / (D // b.h) ** .5).to(q.dtype)
        y = F.scaled_dot_product_attention(q.to(v.dtype), k.to(v.dtype), v, is_causal=True)
        x = x + b.o(y.transpose(1, 2).reshape(B, T, D))
        a, c = b.up(b.n2(x)).chunk(2, -1)
        return x + b.down(F.silu(a) * c), v1

    def forward(s, idx):
        E = s.table()
        e = F.embedding(idx, E) * s.in_scale
        if s.S:
            h2, h3 = s.hashes(idx)
            e = e + (s.ng2_emb(h2) + s.ng3_emb(h3)) * s.in_scale
        x = e; rot = s.cos[:idx.size(1)], s.sin[:idx.size(1)]; v1 = None
        for i, b in enumerate(s.blocks):
            if i == s.reinject: x = x + s.wr(e)
            x, v1 = s.block(i, b, x, rot, v1)
        return F.linear(s.norm(x), E, s.out_bias_emb)
