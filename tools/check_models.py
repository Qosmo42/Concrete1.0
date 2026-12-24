"""CPU sanity checks for new models: python tools/check_models.py (ARCHLAB_FROZEN set)."""
import os, sys, torch
F = os.environ["ARCHLAB_FROZEN"]; sys.path[:0] = [F + "/eval", "."]; torch.set_num_threads(4)
import evaluate as E
from models import copyfeat, surprisal
torch.manual_seed(0)
# 1) suffix_matches vs brute force
x = torch.randint(0, 5, (3, 60)); ns = (1, 2, 3, 4)
c = copyfeat.suffix_matches(x, ns)
for b in range(3):
    for t in range(60):
        for k, n in enumerate(ns):
            want = -1
            if t >= n - 1:
                for j in range(t - 1, n - 2, -1):
                    if torch.equal(x[b, t - n + 1:t + 1], x[b, j - n + 1:j + 1]): want = int(x[b, j + 1]); break
            assert int(c[b, t, k]) == want, (b, t, n, int(c[b, t, k]), want)
print("suffix_matches OK")
# 2) causality with the frozen checker, small models, CPU
codec = E.Codec("bpe16k", F + "/data"); text = open(F + "/data/val.bytes", "rb").read()[:200000]
for name, m in [("copy", copyfeat.Model(16384, 512, d=64, layers=2, heads=2)),
                ("copy-noattn", copyfeat.Model(16384, 512, d=64, layers=2, heads=2, attn=False)),
                ("surprisal", surprisal.Model(16384, 512, d=64, layers=2, heads=2))]:
    for p in m.parameters(): p.data += .05 * torch.randn_like(p)
    E.check_causal(m, codec, text, "cpu"); print(name, "causal OK")
# 3) feedback switch really changes / removes information
m = surprisal.Model(16384, 128, d=64, layers=2, heads=2)
for p in m.parameters(): p.data += .05 * torch.randn_like(p)
x = torch.randint(0, 16384, (2, 128)); a = m(x); m.feedback = False; b = m(x)
print("feedback effect", (a - b).abs().max().item()); assert (a - b).abs().max() > 0
y = torch.randint(0, 16384, (2, 128)); print("loss", m.loss(x, y).item())
print("ALL MODEL CHECKS PASSED")
from models import innov
for g in (False, True):
    m = innov.Model(16384, 512, d=64, layers=2, heads=2, gate=g)
    for p in m.parameters(): p.data += .05 * torch.randn_like(p)
    E.check_causal(m, codec, text, "cpu"); print("innov gate", g, "causal OK")
from models import pointer
for kw in ({}, {"content": False}, {"pointer": False}):
    m = pointer.Model(16384, 512, d=64, layers=2, heads=2, **kw)
    for p in m.parameters(): p.data += .05 * torch.randn_like(p)
    E.check_causal(m, codec, text, "cpu"); print("pointer", kw, "causal OK")
x = torch.randint(0, 5, (2, 40)); q = pointer.suffix_positions(x, (1, 2, 3)); c = copyfeat.suffix_matches(x, (1, 2, 3))
assert torch.equal(torch.where(q >= 0, x.gather(1, q.clamp(min=0).flatten(1)).view_as(q), -1), c); print("pointer positions agree with copyfeat")
m = innov.Model(16384, 512, d=64, layers=2, heads=2, skip0=True)
for p in m.parameters(): p.data += .05 * torch.randn_like(p)
E.check_causal(m, codec, text, "cpu"); print("innov skip0 causal OK")
for kw in ({"ema": True}, {"ema": True, "pointer": False}, {"ema": True, "pointer": False, "cand": False}):
    m = pointer.Model(16384, 512, d=64, layers=2, heads=2, **kw)
    for p in m.parameters(): p.data += .05 * torch.randn_like(p)
    E.check_causal(m, codec, text, "cpu"); print("pointer", kw, "causal OK")
m = innov.Model(16384, 512, d=64, layers=2, heads=2, sign=1.0)
for p in m.parameters(): p.data += .05 * torch.randn_like(p)
E.check_causal(m, codec, text, "cpu"); print("innov sign+ causal OK")
x = torch.randint(0, 4, (2, 50)); q = pointer.suffix_positions(x, (1, 2), [3, 2])
for b in range(2):
    for t in range(50):
        for (n, k, o) in ((1, 3, 0), (2, 2, 3)):
            want = [j + 1 for j in range(t - 1, n - 2, -1) if torch.equal(x[b, t - n + 1:t + 1], x[b, j - n + 1:j + 1])][:k]
            want += [-1] * (k - len(want)); assert q[b, t, o:o + k].tolist() == want, (b, t, n, q[b, t, o:o + k].tolist(), want)
print("multi-match positions OK")
m = pointer.Model(16384, 512, d=64, layers=2, heads=2, ema=True, ks=[4, 2, 1, 1, 1, 1, 1, 1])
for p in m.parameters(): p.data += .05 * torch.randn_like(p)
E.check_causal(m, codec, text, "cpu"); print("pointer multi causal OK")
z = torch.randn(10, 4, requires_grad=True); fl = torch.tensor([1, 1, 3, 9, 0, 1])
pointer.Take.apply(z, fl).pow(2).sum().backward(); g1 = z.grad.clone(); z.grad = None
z[fl].pow(2).sum().backward(); assert torch.allclose(g1, z.grad); print("Take backward OK")
from models import hdb
for kw in ({}, {"bridge": False}):
    m = hdb.Model(16384, 512, dA=64, dC=128, hA=1, hC=2, layers=2, **kw)
    for p in m.parameters(): p.data += .05 * torch.randn_like(p)
    E.check_causal(m, codec, text, "cpu"); print("hdb", kw, "causal OK", sum(p.numel() for p in m.parameters()))
from models import errfb, gpt_temp
for kw in ({"mode": "error"}, {"mode": "emb"}, {"mode": "pred"}):
    m = errfb.Model(16384, 512, d=64, layers=2, heads=2, **kw)
    for p in m.parameters(): p.data += .05 * torch.randn_like(p)
    E.check_causal(m, codec, text, "cpu"); print("errfb", kw, "causal OK")
m = gpt_temp.Model(16384, 512, d=64, layers=2, heads=2)
for p in m.parameters(): p.data += .05 * torch.randn_like(p)
E.check_causal(m, codec, text, "cpu"); print("gpt_temp causal OK")
from models import m2a
for kw in ({}, {"sigma": False}):
    m = m2a.Model(16384, 512, d=128, layers=2, heads=2, **kw)
    for p in m.parameters(): p.data += .05 * torch.randn_like(p)
    E.check_causal(m, codec, text, "cpu"); print("m2a", kw, "causal OK")
from models import gpt
torch.manual_seed(0); a = gpt.Model(16384, 512, d=64, layers=2, heads=2); torch.manual_seed(0); b = gpt.Model(16384, 512, d=64, layers=2, heads=2, reinject=None)
assert all(torch.equal(p, q) for p, q in zip(a.state_dict().values(), b.state_dict().values())); print("gpt default unchanged")
m = gpt.Model(16384, 512, d=64, layers=2, heads=2, reinject=1)
for p in m.parameters(): p.data += .05 * torch.randn_like(p)
E.check_causal(m, codec, text, "cpu"); print("gpt reinject causal OK")
from models import mergeemb
for kw in ({"parents": "merge"}, {"parents": "random"}):
    m = mergeemb.Model(16384, 512, d=64, layers=2, heads=2, reinject=1, **kw)
    for p in m.parameters(): p.data += .05 * torch.randn_like(p)
    E.check_causal(m, codec, text, "cpu"); print("mergeemb", kw, "depth", m.depth, "causal OK")
from models import recfore
for kw in ({"kv": "unet"}, {"kv": "top"}):
    m = recfore.Model(16384, 512, d=64, layers=4, heads=2, **kw)
    for p in m.parameters(): p.data += .05 * torch.randn_like(p)
    E.check_causal(m, codec, text, "cpu"); print("recfore", kw, "causal OK")
m = mergeemb.Model(16384, 512, d=64, layers=2, heads=2, reinject=1, parents="bytes")
for p in m.parameters(): p.data += .05 * torch.randn_like(p)
E.check_causal(m, codec, text, "cpu"); print("mergeemb bytes causal OK")
from models import tokmoe
for kw in ({"E": 4, "route": "lex"}, {"E": 4, "route": "rand"}, {"E": 1, "tao": 2}):
    m = tokmoe.Model(16384, 512, d=64, layers=2, heads=2, reinject=1, **kw)
    for p in m.parameters(): p.data += .05 * torch.randn_like(p)
    E.check_causal(m, codec, text, "cpu"); print("tokmoe", kw, "causal OK", sum(p.numel() for p in m.parameters()))
eid = tokmoe.assignment(16384, 8, "lex"); f = tokmoe.token_freq(16384) + 1
print("lex expert freq shares", [round(float(f[(eid == e).numpy()].sum() / f.sum()), 3) for e in range(8)])
torch.manual_seed(0); m = tokmoe.Model(16384, 512, d=64, layers=2, heads=2, reinject=1, E=4, route="lex")
x = torch.randint(0, 16384, (2, 128)); tokmoe.Experts.fast = False; a = m(x); tokmoe.Experts.fast = True; b = m(x)
print("fast experts max diff", (a - b).abs().max().item()); assert torch.allclose(a, b, atol=1e-4)
E.check_causal(m, codec, text, "cpu"); print("tokmoe fast causal OK")
from models import r6
for kw in ({"ngram": 1024}, {"vres": True}):
    m = r6.Model(16384, 512, d=64, layers=2, heads=2, reinject=1, **kw)
    for p in m.parameters(): p.data += .05 * torch.randn_like(p)
    E.check_causal(m, codec, text, "cpu"); print("r6", kw, "causal OK")
