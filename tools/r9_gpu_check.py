"""python tools/r9_gpu_check.py : first thing on the pod (QUEUE_R9.md step 0, ~3 min).

1. torch._int_mm equals the exact float64 integer product at the real shapes (int8 kernel correctness on GPU).
2. Int8Linear on CUDA equals the CPU reference path (forward, input gradient, weight gradient).
3. Causality on GPU for the int8 and prior models (eval mode, bf16 autocast).
4. Compiled step time (fwd+bwd+loss, batch 16x1024, full 34M model) for each round-9 variant, ratio to the plain model.
   This is only a forecast; equal-time budgets are set from the real runs' gpu_seconds.
"""
import os, sys, time, torch, torch.nn.functional as F
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from fastops import _mm_i8, _Int8Lin, int8_linears, fused_linear_ce
from models import r9
torch.manual_seed(0); dev = "cuda"; bad = []
for M, K, N in [(16384, 512, 1536), (16384, 512, 512), (16384, 512, 2816), (16384, 1408, 512), (16384, 1536, 512)]:
    a = torch.randint(-127, 128, (M, K), dtype=torch.int8, device=dev); b = torch.randint(-127, 128, (N, K), dtype=torch.int8, device=dev)
    got = _mm_i8(a, b.t()); ref = (a.double() @ b.double().t()).to(torch.int32)
    ok = torch.equal(got, ref); print(f"_int_mm {M}x{K}x{N}: {'OK' if ok else 'MISMATCH'}"); bad += [] if ok else ["int_mm"]
x = torch.randn(4096, 512, device=dev); w = torch.randn(1536, 512, device=dev) * 0.05; g = torch.randn(4096, 1536, device=dev)
for d in ("cuda", "cpu"):
    xx = x.to(d).requires_grad_(); ww = w.to(d).requires_grad_()
    y = _Int8Lin.apply(xx, ww, False); y.backward(g.to(d))
    if d == "cuda": yc, gxc, gwc = y.detach().cpu(), xx.grad.cpu(), ww.grad.cpu()
    else:
        ok = all(torch.allclose(p, q, rtol=1e-4, atol=1e-3) for p, q in ((yc, y), (gxc, xx.grad), (gwc, ww.grad)))
        print("Int8Linear cuda == cpu reference:", "OK" if ok else "MISMATCH"); bad += [] if ok else ["int8lin"]
def model(**kw):
    torch.manual_seed(0); m = r9.Model(16384, 1024, d=512, layers=8, heads=8, reinject=4, parents="merge", vres=True, **kw).to(dev)
    if kw.get("prior_r"): m.set_prior(torch.randn(16384, 512, device=dev))
    return m
xs = torch.randint(0, 16384, (2, 1024), device=dev); xs2 = xs.clone(); xs2[:, 600:] = torch.randint(0, 16384, (2, 424), device=dev)
for name, kw, i8 in (("int8", {}, True), ("prior", dict(prior_r=16), False), ("tree", dict(out_tree=True), False)):
    m = model(**kw)
    if i8: int8_linears(m)
    m.eval()
    with torch.no_grad(), torch.autocast("cuda", dtype=torch.bfloat16):
        d = (m(xs)[:, :600].float() - m(xs2)[:, :600].float()).abs().max().item()
    print(f"causal {name}: max diff {d:.2e}", "OK" if d < 1e-3 else "FAIL"); bad += [] if d < 1e-3 else [f"causal_{name}"]
xy = torch.randint(0, 16384, (16, 1025), device=dev); x, y = xy[:, :-1], xy[:, 1:]
def step_time(kw, i8=False, fused=False, n=25, sel=False):
    m = model(**kw)
    if i8: int8_linears(m)
    m.train(); mc = torch.compile(m); fe = torch.compile(m.features) if fused else None
    fs = torch.compile(m.forward_sel) if sel else None
    def one():
        with torch.autocast("cuda", dtype=torch.bfloat16):
            if sel:
                z, zs = fs(x)
                l = F.cross_entropy(z.float().flatten(0, 1), y.flatten()) + F.cross_entropy(zs.float().flatten(0, 1), y.flatten())
            elif fused:
                h, E, b = fe(x); l = fused_linear_ce(h.flatten(0, 1), E, b, y.flatten())
            else:
                z = mc(x).float(); l = m.tree_ce(z, y) if m.out_tree else F.cross_entropy(z.flatten(0, 1), y.flatten())
        l.backward(); m.zero_grad(set_to_none=True)
    for _ in range(5): one()
    torch.cuda.synchronize(); t = time.time()
    for _ in range(n): one()
    torch.cuda.synchronize(); return (time.time() - t) / n * 1000
base = step_time({}); print(f"step plain   {base:6.1f} ms")
for name, kw, i8, fu in (("int8", {}, True, False), ("fused_ce", {}, False, True), ("relu2", dict(mlp="relu2"), False, False),
                         ("couple", dict(out_couple=True), False, False), ("tree", dict(out_tree=True), False, False),
                         ("prior16", dict(prior_r=16), False, False), ("int8+fused+relu2", dict(mlp="relu2"), True, True),
                         ("shead2 (B)", dict(shead=2), False, "sel")):
    try: t = step_time(kw, i8, fu is True, sel=fu == "sel"); print(f"step {name:16s} {t:6.1f} ms  x{base / t:.2f} speed")
    except Exception as e: print(f"step {name}: ERROR {type(e).__name__}: {str(e)[:200]}"); bad.append(f"step_{name}")
print("GPU CHECK", "OK" if not bad else f"FAILED {bad}")
sys.exit(1 if bad else 0)
