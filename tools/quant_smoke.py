"""python tools/quant_smoke.py : QAT modes compile, train 5 steps, and stay causal (future tokens don't change past logits)."""
import sys, torch, torch.nn.functional as F
sys.path.insert(0, "."); from models import r6; from quant import quantize_linears
for mode in ("ternary", "int8", "int8_full"):
    torch.manual_seed(0)
    m = r6.Model(16384, 1024, d=512, layers=8, heads=8, reinject=4, parents="merge", vres=True).cuda()
    n = quantize_linears(m, mode); mc = torch.compile(m)
    opt = torch.optim.AdamW(m.parameters(), lr=1e-3); x = torch.randint(0, 16384, (4, 1025), device="cuda")
    for _ in range(5):
        with torch.autocast("cuda", dtype=torch.bfloat16):
            l = F.cross_entropy(mc(x[:, :-1]).float().flatten(0, 1), x[:, 1:].flatten())
        l.backward(); opt.step(); opt.zero_grad()
    with torch.no_grad(), torch.autocast("cuda", dtype=torch.bfloat16):
        a = m(x[:1, :512]).float(); y = x[:1, :512].clone(); y[:, 300:] = torch.randint(0, 16384, (1, 212), device="cuda")
        b = m(y).float()
    print(mode, n, "linears, loss", round(l.item(), 3), "causal max diff before 300:", (a[:, :300] - b[:, :300]).abs().max().item())
