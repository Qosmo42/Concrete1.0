"""Round 5 (parameter limit lifted by the user, 2026-12-14): parameter-heavy models at equal GPU time,
built on the current baseline (re-injection + merge-tree embeddings, models/mergeemb.py).

route="lex"  : spelling-prefix deterministic routing FFN. Tokens are sorted by their byte strings and cut
               into E contiguous groups of equal training-token frequency; group g uses expert FFN g in
               every layer. No learned router, balanced by construction, same FLOPs per token as the
               baseline FFN, E x FFN parameters.
route="rand" : ablation, a random balanced assignment of tokens to experts (hash-layer style).
tao=r        : G5B-2 token-as-operator (Gemini round 5B): per layer, h += sum_r V_l[x]_r * <U_l[x]_r, norm(h)>
               with per-token tables U_l, V_l (rank r, V_l zero-init). Combinable with route.
"""
import json, os, numpy as np, torch, torch.nn as nn, torch.nn.functional as F
from models import mergeemb

FROZEN = os.environ.get("ARCHLAB_FROZEN", "./frozen")

def token_freq(vocab):
    cache = FROZEN + "/../token_freq.npy"
    try: return np.load(cache)
    except OSError: pass
    f = np.bincount(np.memmap(FROZEN + "/data/train.bpe16k.u16", np.uint16, "r"), minlength=vocab)[:vocab].astype(np.float64)
    try: np.save(cache, f)
    except OSError: pass
    return f

def assignment(vocab, E, route, seed=0):
    freq = token_freq(vocab) + 1.0
    if route == "lex":
        t = json.load(open(FROZEN + "/data/tokenizer.json"))["model"]["vocab"]
        order = [i for _, i in sorted(t.items(), key=lambda kv: kv[0].encode("utf-8"))]  # ByteLevel strings: shared prefix = shared leading bytes
        seen = set(order); order += [i for i in range(vocab) if i not in seen]
    else:
        order = list(np.random.default_rng(seed).permutation(vocab))
    cum = np.cumsum(freq[order]) / freq.sum()
    eid = np.zeros(vocab, dtype=np.int64)
    eid[np.array(order)] = np.minimum((cum * E).astype(np.int64), E - 1)
    return torch.from_numpy(eid)

class Experts(nn.Module):
    """fast=True: one padded bmm over all experts instead of a Python loop (same math)."""
    fast = False
    def __init__(s, d, hid, E):
        super().__init__()
        s.up = nn.ParameterList(nn.Parameter(torch.randn(2 * hid, d) * d ** -.5) for _ in range(E))
        s.down = nn.ParameterList(nn.Parameter(torch.zeros(d, hid)) for _ in range(E))
    def forward(s, h, order, counts):
        if s.fast: return s.forward_fast(h, order, counts)
        out = None; p = 0
        for e, n in enumerate(counts):
            if n == 0: continue
            idx = order[p:p + n]; p += n
            a, b = F.linear(h[idx], s.up[e]).chunk(2, -1)
            y = F.linear(F.silu(a) * b, s.down[e])
            if out is None: out = h.new_zeros(h.shape, dtype=y.dtype)   # autocast: y may be bf16
            out[idx] = y
        return out

    def forward_fast(s, h, order, counts):
        N, D = h.shape; E = len(counts); cap = max(counts)
        cnt = torch.tensor(counts, device=h.device)
        start = torch.cumsum(cnt, 0) - cnt                                   # [E]
        slot = torch.arange(cap, device=h.device)
        pos = start[:, None] + slot[None, :]                                  # [E,cap]
        valid = slot[None, :] < cnt[:, None]
        idx = torch.where(valid, order[pos.clamp(max=N - 1)], N)             # N = padding row
        hp = torch.cat([h, h.new_zeros(1, D)])[idx]                           # [E,cap,D]
        up = torch.stack(list(s.up)); down = torch.stack(list(s.down))        # [E,2H,D], [E,D,H]
        a, b = torch.bmm(hp, up.transpose(1, 2).to(hp.dtype)).chunk(2, -1)
        y = torch.bmm(F.silu(a) * b, down.transpose(1, 2).to(hp.dtype))       # [E,cap,D]
        out = h.new_zeros(N + 1, D, dtype=y.dtype)
        out[idx[valid]] = y[valid]
        return out[:N]

class Model(mergeemb.Model):
    def __init__(s, vocab, max_len, E=8, route="lex", tao=0, parents="merge", fast=False, **kw):
        super().__init__(vocab, max_len, parents=parents, **kw)
        Experts.fast = fast
        d = s.emb.weight.size(1); L = len(s.blocks); s.E, s.tao = E, tao
        hid = s.blocks[0].down.weight.size(1)
        if E > 1:
            s.register_buffer("eid", assignment(vocab, E, route), persistent=False)
            s.experts = nn.ModuleList(Experts(d, hid, E) for _ in range(L))
            for b in s.blocks: del b.up, b.down                      # replaced by the experts
        if tao:
            s.tao_u_emb = nn.ModuleList(nn.Embedding(vocab, tao * d) for _ in range(L))
            s.tao_v_emb = nn.ModuleList(nn.Embedding(vocab, tao * d) for _ in range(L))
            for m in s.tao_u_emb: nn.init.normal_(m.weight, std=d ** -.5)
            for m in s.tao_v_emb: nn.init.zeros_(m.weight)

    def block(s, i, b, x, rot, route, idx):
        B, T, D = x.shape
        q, k, v = b.qkv(b.n1(x)).view(B, T, 3, b.h, D // b.h).permute(2, 0, 3, 1, 4)
        from models.gpt import rms, rotate
        q, k = rotate(rms(q), rot), rotate(rms(k), rot); q = q * (b.qs / (D // b.h) ** .5).to(q.dtype)
        y = F.scaled_dot_product_attention(q.to(v.dtype), k.to(v.dtype), v, is_causal=True)
        x = x + b.o(y.transpose(1, 2).reshape(B, T, D))
        h = b.n2(x)
        if s.E > 1:
            order, counts = route
            x = x + s.experts[i](h.reshape(B * T, D), order, counts).view(B, T, D)
        else:
            a, c = b.up(h).chunk(2, -1); x = x + b.down(F.silu(a) * c)
        if s.tao:
            u = s.tao_u_emb[i](idx).view(B, T, s.tao, D); vv = s.tao_v_emb[i](idx).view(B, T, s.tao, D)
            x = x + ((u * h.unsqueeze(2)).sum(-1, keepdim=True) * vv).sum(2).to(x.dtype)
        return x

    def forward(s, idx):
        E = s.table()
        e = F.embedding(idx, E) * s.in_scale; x = e; rot = s.cos[:idx.size(1)], s.sin[:idx.size(1)]
        route = None
        if s.E > 1:
            eid = s.eid[idx].flatten(); order = torch.argsort(eid, stable=True)
            route = (order, torch.bincount(eid, minlength=s.E).tolist())
        for i, b in enumerate(s.blocks):
            if i == s.reinject: x = x + s.wr(e)
            x = s.block(i, b, x, rot, route, idx)
        return F.linear(s.norm(x), E)
