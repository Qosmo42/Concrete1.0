"""Checks of the evaluation itself. Run: ARCHLAB_FROZEN=<dir> python tests.py"""
import os, sys, math, inspect
F = os.environ.get("ARCHLAB_FROZEN", "./frozen"); sys.path[:0] = [F + "/eval", "."]
import numpy as np, torch, evaluate as E
from models.gpt import Model
D = F + "/data"; torch.manual_seed(0)
class Uniform(torch.nn.Module):
    def __init__(s, v, L): super().__init__(); s.v, s.max_len = v, L
    def forward(s, x): return torch.zeros(*x.shape, s.v, device=x.device)
class Peek(Model):  # leaks the next token
    def forward(s, x): return 20. * torch.nn.functional.one_hot(torch.roll(x, -1, 1), 16384).float()
class RowMix(Model):
    def forward(s, x): y = super().forward(x); return y + 5 * torch.roll(x, 1, 0)[..., None] % 7 * torch.arange(16384, device=x.device) / 16384
class LastTokenHint(Model):  # weak leak: the next token is made only slightly more likely
    def forward(s, x): return super().forward(x) + torch.nn.functional.one_hot(torch.roll(x, -1, 1), 16384) * 6.
class FutureMean(Model):  # leak through a statistic of the whole sequence
    def forward(s, x): return super().forward(x) + .5 * (x.float().mean(1, keepdim=True)[..., None] / 16384) * torch.linspace(-1, 1, 16384, device=x.device)
r = E.evaluate(Uniform(256, 1000), "byte", D, quick=True); print("uniform byte", r["bpb"]); assert abs(r["bpb"] - 8) < 1e-6
c = E.Codec("bpe16k", D); s = open(D + "/val.bytes", "rb").read(); ch, _ = E.chunks(s, E.MAIN_CHUNK, E.MAIN_N)
n = sum(len(c.encode(x)) for x in ch[::16]); want = 14 * n / sum(len(x) for x in ch[::16])
r = E.evaluate(Uniform(16384, 300), "bpe16k", D, quick=True); print("uniform bpe", r["bpb"], "expected", want); assert abs(r["bpb"] - want) < 1e-6
for M in (Peek, RowMix, LastTokenHint, FutureMean):
    try: E.evaluate(M(16384, 512, d=64, layers=1, heads=2).cuda(), "bpe16k", D, quick=True); raise SystemExit(f"{M.__name__} NOT caught")
    except RuntimeError as e: print(M.__name__, "rejected:", e)
m = Model(16384, 1024, d=128, layers=2, heads=4).cuda()
for b in m.blocks: torch.nn.init.normal_(b.o.weight, std=.05); torch.nn.init.normal_(b.down.weight, std=.05)
ids = [c.encode(x) for x in ch[:6]]
one = [E.token_nll(m, [i], "cuda", False)[0].sum() for i in ids]; many = [x.sum() for x in E.token_nll(m, ids, "cuda", False)]
print("batching difference", np.abs(np.array(one) / many - 1).max()); assert np.allclose(one, many, rtol=1e-4)
print("Muon:", inspect.signature(torch.optim.Muon)); print("ALL PASSED")
for k, L in (("bpe16k", 1024), ("byte", 2048)):  # honest models must pass, trained-like weights included
    m = Model(256 if k == "byte" else 16384, L, d=256, layers=4, heads=4).cuda()
    for p in m.parameters(): p.data += .05 * torch.randn_like(p)
    print("honest", k, E.evaluate(m, k, D, quick=True)["bpb"])
print("HONEST PASSED")
