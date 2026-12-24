"""R4-1 BPE merge-tree composed embeddings (IDEAS.md, round 4), on top of the re-injection baseline.

For every merge (a, b) -> c of the frozen tokenizer, E[c] = E_base[c] + g * (E[a] + E[b]) / 2,
computed recursively (level by level in depth order with index_copy; sparse=True gives the original cuSPARSE form). The composed table E
is used for the input embedding, the re-injection and the tied output head.
parents="merge"  : the tokenizer's merge tree (the hypothesis)
parents="random" : ablation, every composite token gets two random parents with smaller ids
                   (same graph statistics, no morphological meaning)
parents="bytes"  : ablation, E[c] = E_base[c] + g * mean of its leaf (byte-level) token embeddings, no recursion
"""
import json, os, torch, torch.nn as nn, torch.nn.functional as F
from models import gpt

def merge_parents(vocab):
    t = json.load(open(os.environ.get("ARCHLAB_FROZEN", "./frozen") + "/data/tokenizer.json"))
    v = t["model"]["vocab"]; out = []
    for m in t["model"]["merges"]:
        a, b = m if isinstance(m, list) else m.split(" ")
        out.append((v[a + b], v[a], v[b]))
    assert max(max(x) for x in out) < vocab and all(a < c and b < c for c, a, b in out), "parents must precede children"
    return out

class Model(gpt.Model):
    def __init__(s, vocab, max_len, parents="merge", seed=1234, **kw):
        super().__init__(vocab, max_len, **kw); d = s.emb.weight.size(1)
        tri = merge_parents(vocab)
        if parents == "random":
            g = torch.Generator().manual_seed(seed)
            tri = [(c, int(torch.randint(0, c, (1,), generator=g)), int(torch.randint(0, c, (1,), generator=g))) if c > 0 else (c, 0, 0) for c, _, _ in tri]
        depth = torch.zeros(vocab, dtype=torch.long)
        for c, a, b in sorted(tri, key=lambda x: x[0]): depth[c] = 1 + max(depth[a], depth[b])
        s.depth = int(depth.max())
        rows = torch.tensor([c for c, _, _ in tri] * 2); cols = torch.tensor([a for _, a, _ in tri] + [b for _, _, b in tri])
        s.register_buffer("M", torch.sparse_coo_tensor(torch.stack([rows, cols]), torch.full((len(rows),), .5), (vocab, vocab)).coalesce(), persistent=False)
        # level-wise schedule: tokens of depth k depend only on depths < k (same math, no cuSPARSE)
        par = {c: (a, b) for c, a, b in tri}; s.levels = []
        for k in range(1, s.depth + 1):
            cs = [c for c in range(vocab) if int(depth[c]) == k and c in par]
            for name, val in (("c", cs), ("a", [par[c][0] for c in cs]), ("b", [par[c][1] for c in cs])):
                s.register_buffer(f"lv{k}{name}", torch.tensor(val, dtype=torch.long), persistent=False)
            s.levels.append(k)
        s.sparse = False
        s.emb_g = nn.Parameter(torch.ones(d))                    # 1-D -> AdamW
        s.bytes = parents == "bytes"
        if s.bytes:   # ablation: flat mean of the leaf (byte-level) tokens, no recursion through intermediate merges
            leaves = {}
            def lv(t):
                if t not in leaves: leaves[t] = lv(par[t][0]) + lv(par[t][1]) if t in par else [t]
                return leaves[t]
            r, c_, w = [], [], []
            for t in sorted(par):
                L = lv(t); r += [t] * len(L); c_ += L; w += [1 / len(L)] * len(L)
            s.register_buffer("A", torch.sparse_coo_tensor(torch.tensor([r, c_]), torch.tensor(w), (vocab, vocab)).coalesce(), persistent=False)

    def table(s):
        with torch.autocast("cuda", enabled=False):          # no bf16 sparse matmul on CUDA
            base = s.emb.weight.float(); g = s.emb_g.float()
            if s.bytes: return base + g * torch.sparse.mm(s.A, base)
            if s.sparse:
                e = base
                for _ in range(s.depth): e = base + g * torch.sparse.mm(s.M, e)
                return e
            e = base
            for k in s.levels:
                c, a, b = (getattr(s, f"lv{k}{n}") for n in "cab")
                e = e.index_copy(0, c, base[c] + g * .5 * (e[a] + e[b]))
        return e

    def forward(s, idx):
        E = s.table()
        e = F.embedding(idx, E) * s.in_scale; x = e; rot = s.cos[:idx.size(1)], s.sin[:idx.size(1)]
        for i, b in enumerate(s.blocks):
            if i == s.reinject: x = x + s.wr(e)
            x = b(x, rot)
        return F.linear(s.norm(x), E)
