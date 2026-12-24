import sys, time, torch; sys.path.insert(0, ".")
from models import mergeemb
for par in ("merge", "random"):
    m = mergeemb.Model(16384, 1024, d=384, layers=6, heads=6, reinject=3, parents=par).cuda()
    with torch.no_grad(): m.emb_g.uniform_(.5, 1.5)
    m.sparse = True; a = m.table(); m.sparse = False; b = m.table()
    print(par, "max diff sparse vs levels", (a - b).abs().max().item(), "levels", len(m.levels))
    for sp in (True, False):
        m.sparse = sp; torch.cuda.synchronize(); t = time.time()
        for _ in range(20): m.table().sum().backward()
        torch.cuda.synchronize(); print("  sparse" if sp else "  levels", f"{(time.time() - t) / 20 * 1000:.1f} ms fwd+bwd")
