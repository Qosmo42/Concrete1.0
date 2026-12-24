"""Compare torch.optim.Muon and BatchedMuon on the same model/batches for 20 steps."""
import sys, torch, torch.nn.functional as F; sys.path.insert(0, ".")
from fastmuon import BatchedMuon
from models import mergeemb
res = []
for Opt in (torch.optim.Muon, BatchedMuon):
    torch.manual_seed(0); m = mergeemb.Model(16384, 256, d=256, layers=4, heads=4, reinject=2).cuda()
    hid = [p for n, p in m.named_parameters() if p.ndim == 2 and "emb" not in n]
    o = Opt(hid, lr=0.02, weight_decay=0.05, momentum=.95, nesterov=True); g = torch.Generator(device="cuda").manual_seed(1)
    for _ in range(20):
        x = torch.randint(0, 16384, (8, 257), device="cuda", generator=g)
        with torch.autocast("cuda", dtype=torch.bfloat16): l = F.cross_entropy(m(x[:, :-1]).float().flatten(0, 1), x[:, 1:].flatten())
        l.backward(); o.step(); o.zero_grad(set_to_none=True)
    res.append(([p.detach().clone() for p in hid], l.item()))
d = max((a - b).abs().max().item() for a, b in zip(res[0][0], res[1][0])); s = max(a.abs().max().item() for a in res[0][0])
print(f"max param diff {d:.2e} (max |param| {s:.2f}); final loss {res[0][1]:.5f} vs {res[1][1]:.5f}")
