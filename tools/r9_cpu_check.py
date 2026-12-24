"""python tools/r9_cpu_check.py : CPU checks for the round-9 code (small configs, no GPU).

Per model variant: loss finite and decreasing over a few steps, causality (changing future tokens leaves earlier
logits unchanged, train and eval mode). Prefix tree: exact normalisation and tree_ce == -log P(y). Int8 kernel:
matches an independent fake-quant reference (forward, input gradient, weight gradient), stochastic rounding is
unbiased; speed cannot be measured on CPU (checked on the GPU by tools/r9_gpu_check.py). Fused linear-CE: loss
and gradients equal to F.cross_entropy(F.linear(...)). Label smoothing tables, online PPMI worker (against a
pure-torch reference), weight averaging and the embedding lr schedule.
"""
import os, sys, time, math, torch, torch.nn.functional as F
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
torch.manual_seed(0); torch.set_num_threads(2)
FAIL = []
def check(name, ok, info=""):
    print(("PASS " if ok else "FAIL ") + name + (f"  ({info})" if info else ""), flush=True)
    if not ok: FAIL.append(name)

def main():
    from models import r9
    V, T = 16384, 64
    def make(**kw):
        torch.manual_seed(0)
        m = r9.Model(V, T, d=64, layers=2, heads=2, reinject=1, parents="merge", vres=True, **kw)
        if kw.get("prior_r"): m.set_prior(torch.randn(V, 64))
        return m

    def lossf(m, x, y):
        z = m(x).float()
        return m.tree_ce(z, y) if m.out_tree else F.cross_entropy(z.flatten(0, 1), y.flatten())

    g = torch.Generator().manual_seed(1)
    xy = torch.randint(0, 2000, (2, T + 1), generator=g); x, y = xy[:, :-1], xy[:, 1:]
    variants = {"base": {}, "relu2": dict(mlp="relu2"), "couple": dict(out_couple=True), "tree": dict(out_tree=True),
                "prior": dict(prior_r=8), "all": dict(mlp="relu2", out_couple=True, prior_r=8)}
    for name, kw in variants.items():
        t0 = time.time(); m = make(**kw); m.train()
        opt = torch.optim.AdamW(m.parameters(), lr=3e-3); ls = []
        for _ in range(12):
            l = lossf(m, x, y); l.backward(); opt.step(); opt.zero_grad(); ls.append(l.item())
        check(f"{name}: loss finite and decreasing", all(math.isfinite(v) for v in ls) and ls[-1] < ls[0] - 0.05,
              f"{ls[0]:.3f} -> {ls[-1]:.3f}, {time.time() - t0:.0f}s")
        x2 = x.clone(); x2[:, 40:] = torch.randint(0, 2000, (2, T - 40), generator=g)
        for mode in ("train", "eval"):
            m.train(mode == "train")
            with torch.no_grad(): d = (m(x)[:, :40] - m(x2)[:, :40]).abs().max().item()
            check(f"{name}: causal ({mode})", d < 1e-5, f"max diff before t=40: {d:.2e}")

    m = make()
    n_sw = sum(p.numel() for b in m.blocks for p in (b.up.weight, b.down.weight))
    m2 = make(mlp="relu2"); n_r2 = sum(p.numel() for b in m2.blocks for p in (b.up.weight, b.down.weight))
    check("relu2: same MLP parameter count as SwiGLU", abs(n_r2 - n_sw) / n_sw < 0.01, f"{n_sw} vs {n_r2}")
    mc = make(out_couple=True); z = torch.randn(2, 3, V)
    check("couple: identity at init (a=0)", torch.equal(mc.couple(z), z))

    mt = make(out_tree=True)
    with torch.no_grad():
        mt.tree_stop.normal_(); mt.train(); z = mt(x).float(); mt.eval(); lp = mt(x).float()
        s = lp.logsumexp(-1)
        check("tree: log P normalised", (s.abs().max() < 1e-4).item(), f"max |logsumexp| {s.abs().max():.2e}")
        tce = mt.tree_ce(z, y); ref = -lp.gather(-1, y.unsqueeze(-1)).mean()
        check("tree: tree_ce == -log P(y)", abs(tce.item() - ref.item()) < 1e-4, f"{tce.item():.5f} vs {ref.item():.5f}")
        check("tree: eval mode skips the evaluator's log_softmax effect", torch.allclose(F.log_softmax(lp, -1), lp, atol=1e-4))

    # ---- int8 kernel ----
    from fastops import Int8Linear, _Int8Lin, quant_rows, fused_linear_ce
    def fq(x, dim):   # independent fake-quant reference: symmetric int8, absmax scale along dim
        s = x.abs().amax(dim, keepdim=True) / 127; return (x / s).round().clamp(-127, 127) * s
    M, K, N = 96, 64, 48
    xx = torch.randn(M, K, dtype=torch.float64).float(); ww = torch.randn(N, K) * 0.1; gg = torch.randn(M, N)
    xx.requires_grad_(); ww.requires_grad_()
    yk = _Int8Lin.apply(xx, ww, False); yk.backward(gg)
    yref = fq(xx.detach(), 1) @ fq(ww.detach(), 1).t()
    check("int8: forward matches fake-quant reference", torch.allclose(yk, yref, rtol=1e-5, atol=1e-5), f"max {(yk - yref).abs().max():.2e}")
    gxref = fq(gg, 1) @ fq(ww.detach(), 0)
    check("int8: input gradient (round-to-nearest) matches reference", torch.allclose(xx.grad, gxref, rtol=1e-5, atol=1e-5), f"max {(xx.grad - gxref).abs().max():.2e}")
    gwref = gg.t() @ fq(xx.detach(), 1)
    check("int8: weight gradient (16-bit path) matches reference", torch.allclose(ww.grad, gwref, rtol=1e-5, atol=1e-5))
    v = torch.randn(1, 512); acc = torch.zeros_like(v); n = 4000
    for _ in range(n): q, s_ = quant_rows(v, sr=True); acc += q.float() * s_
    err = (acc / n - v).abs().max().item(); sd = (v.abs().max() / 127 / 2 / math.sqrt(n)).item()
    check("int8: stochastic rounding unbiased", err < 6 * sd, f"max err {err:.2e}, 6 sigma {6 * sd:.2e}")
    lin = Int8Linear(K, N, bias=False); ref = torch.nn.Linear(K, N, bias=False); ref.weight.data.copy_(lin.weight.data)
    xi = torch.randn(4, 24, K, requires_grad=True); xr = xi.detach().clone().requires_grad_()
    gy = torch.randn(4, 24, N); lin(xi).backward(gy); ref(xr).backward(gy)
    cs = F.cosine_similarity(xi.grad.flatten(), xr.grad.flatten(), 0).item()
    cw = F.cosine_similarity(lin.weight.grad.flatten(), ref.weight.grad.flatten(), 0).item()
    check("int8: Int8Linear gradients close to float linear", cs > 0.99 and cw > 0.99, f"cos dx {cs:.4f}, dW {cw:.4f}")
    print("NOTE int8 speed: not measurable on CPU (CPU path uses exact float64 integer products); see r9_gpu_check.py")

    # ---- fused linear-CE ----
    h = torch.randn(1000, 32, requires_grad=True); W = torch.randn(300, 32, requires_grad=True); b = torch.randn(300, requires_grad=True)
    yt = torch.randint(0, 300, (1000,))
    l1 = fused_linear_ce(h, W, b, yt, chunk=128); l1.backward(); g1 = (h.grad.clone(), W.grad.clone(), b.grad.clone())
    h.grad = W.grad = b.grad = None
    l2 = F.cross_entropy(F.linear(h, W, b), yt); l2.backward()
    ok = abs(l1.item() - l2.item()) < 1e-5 and all(torch.allclose(a, c, atol=1e-5) for a, c in zip(g1, (h.grad, W.grad, b.grad)))
    check("fused_ce: loss and gradients equal plain CE", ok, f"{l1.item():.6f} vs {l2.item():.6f}")

    # ---- label smoothing ----
    from r9aux import build_lsmooth, ls_loss, OnlinePPMI, ppmi_sample_reference, WeightAverager, emb_lr_mult
    tri = [(4, 0, 1), (5, 0, 2), (6, 4, 3), (7, 0, 3)]; Vs = 10
    ni = torch.tensor([[(i + k + 1) % Vs for k in range(4)] for i in range(Vs)]); nv = torch.rand(Vs, 4); nv[2] = 0
    li, lw = build_lsmooth(Vs, tri, ni, nv, torch.arange(Vs).float(), 3, 2)
    rs = lw.sum(1)
    check("lsmooth: rows sum to 1 (or 0)", bool((((rs - 1).abs() < 1e-6) | (rs == 0)).all()), str(rs.tolist()))
    check("lsmooth: merge relatives of 5 = parents 0,2 and sibling", set(li[5, :3].tolist()) >= {0, 2} and 5 not in li[5].tolist())
    zz = torch.randn(3, 7, Vs, requires_grad=True); yy = torch.randint(0, Vs, (3, 7))
    check("lsmooth: eps=0 equals CE", abs(ls_loss(zz, yy, li, lw, 0.0).item() - F.cross_entropy(zz.flatten(0, 1), yy.flatten()).item()) < 1e-5)
    l3 = ls_loss(zz, yy, li, lw, 0.1); l3.backward()
    check("lsmooth: eps=0.1 finite with gradient", math.isfinite(l3.item()) and zz.grad is not None)

    # ---- R9 3판: shallow head + token selection ----
    from r9aux import token_weights
    ms = make(shead=1); ms.train()
    z0, zs0 = ms.forward_sel(x)
    with torch.no_grad():
        za, zsa = ms.forward_sel(x); zb, zsb = ms.forward_sel(x2)
    d1 = (za[:, :40] - zb[:, :40]).abs().max().item(); d2 = (zsa[:, :40] - zsb[:, :40]).abs().max().item()
    check("shead: forward_sel causal (final and shallow logits)", d1 < 1e-5 and d2 < 1e-5, f"{d1:.1e}, {d2:.1e}")
    check("shead: forward_sel final logits == forward()", torch.allclose(z0, ms(x), atol=1e-5))
    F.cross_entropy(zs0.float().flatten(0, 1), y.flatten()).backward()
    leak = [n for n, p_ in ms.named_parameters() if not n.startswith("sh_") and p_.grad is not None and p_.grad.abs().sum() > 0]
    got = [n for n, p_ in ms.named_parameters() if n.startswith("sh_") and p_.grad is not None and p_.grad.abs().sum() > 0]
    check("shead: shallow loss reaches only sh_* parameters", not leak and len(got) >= 2, f"leak={leak[:3]}, sh grads={got}")
    # B == A at equal bytes: same init, same data, plain CE vs (main + shallow) with sh_* excluded from clipping
    def train_copy(with_head, steps=8):
        mm = make(shead=1) if with_head else make(); mm.train()
        main_p = [p_ for n, p_ in mm.named_parameters() if not n.startswith("sh_")]
        opt = torch.optim.AdamW(mm.parameters(), lr=3e-3)
        for st in range(steps):
            b = torch.randint(0, 2000, (2, T + 1), generator=torch.Generator().manual_seed(100 + st)); xx_, yy_ = b[:, :-1], b[:, 1:]
            if with_head:
                z_, zs_ = mm.forward_sel(xx_)
                lf_ = F.cross_entropy(z_.float().flatten(0, 1), yy_.flatten(), reduction="none")
                lsh_ = F.cross_entropy(zs_.float().flatten(0, 1), yy_.flatten(), reduction="none")
                w_, _ = token_weights(None, 1.0, lf_.detach(), lsh_.detach(), tuple(yy_.shape))
                ((w_ * lf_).sum() / w_.sum() + lsh_.mean()).backward()
            else:
                F.cross_entropy(mm(xx_).float().flatten(0, 1), yy_.flatten()).backward()
            torch.nn.utils.clip_grad_norm_(main_p, 1.0); opt.step(); opt.zero_grad()
        return {n: p_.detach().clone() for n, p_ in mm.named_parameters() if not n.startswith("sh_")}
    pa, pb = train_copy(False), train_copy(True)
    dmax = max((pa[n] - pb[n]).abs().max().item() for n in pa)
    check("shead: B (head attached, no selection) == A after 8 steps at equal bytes", set(pa) == set(pb) and dmax < 1e-5, f"max param diff {dmax:.1e}")
    gq = torch.Generator().manual_seed(3); lf_t = torch.rand(4096, generator=gq) * 5; ls_t = lf_t + torch.rand(4096, generator=gq)
    wd, fd = token_weights("depth", 0.5, lf_t, ls_t, (4, 1024), 0.3, 0.1, 0.1)
    gain = ls_t - lf_t
    exp_m = (gain <= torch.quantile(gain, 0.3)) & (lf_t >= torch.quantile(lf_t, 0.9))
    check("tsel depth: drops exactly the low-gain & high-loss set", torch.equal(wd == 0, exp_m), f"dropped {fd:.3f}")
    wr_, fr = token_weights("random", 0.5, lf_t, ls_t, (4, 1024), 0.3, 0.1, 0.1)
    check("tsel random: drops the same number of tokens", int((wr_ == 0).sum()) == int(exp_m.sum()))
    we, fe_ = token_weights("eslm", 0.5, lf_t, ls_t, (16, 256), alpha=0.1)   # 16 sequences as in the real batch
    kept = we.view(16, 256)
    check("tsel eslm: keeps the high proxy-loss tokens (~(1-a)^2 of tokens)", 0.75 < 1 - fe_ < 0.85 and
          ls_t.view(16, 256)[kept.bool()].mean() > ls_t.mean(), f"kept {1 - fe_:.3f}")
    w0, f0 = token_weights("depth", 0.05, lf_t, ls_t, (4, 1024), warm=0.1)
    check("tsel: no selection before warm-up", bool((w0 == 1).all()) and f0 == 0.0)

    # ---- online PPMI worker ----
    Vp = 64; wins = [torch.randint(0, Vp, (4, 33)).numpy() for _ in range(3)]
    op = OnlinePPMI(Vp, lam=0.1, scale2=1.0, window=4, pairs=64, warm=1, seed=0)
    op.push(wins[0]); smp = op.get(block=True, timeout=60)
    if smp is None: check("online PPMI: worker produced a sample", False)
    else:
        i, j, t = (torch.as_tensor(a) for a in smp)
        ref = ppmi_sample_reference(wins[:1], Vp, 4, i.long(), j.long()).float()
        check("online PPMI: targets equal reference PPMI", torch.allclose(t, ref, atol=1e-4), f"max {(t - ref).abs().max():.2e}, n={len(t)}")
        Ee = torch.randn(Vp, 8, requires_grad=True); lo = op.loss(Ee, smp); lo.backward()
        check("online PPMI: loss finite with gradient", math.isfinite(lo.item()) and Ee.grad.abs().sum() > 0)
    op.push(wins[1]); op.push(wins[2]); time.sleep(2)
    op.close(); check("online PPMI: worker closes", not op.proc.is_alive())

    # ---- weight averaging, embedding lr ----
    p = torch.nn.Parameter(torch.zeros(3)); wa = WeightAverager([p], "mean")
    for v_ in (1.0, 2.0, 6.0):
        p.data.fill_(v_); wa.update()
    wa.copy_to(); check("wavg: running mean", torch.allclose(p.data, torch.full((3,), 3.0)))
    p.data.fill_(0); wa = WeightAverager([p], "ema", 0.5); wa.update(); p.data.fill_(4); wa.update(); wa.copy_to()
    check("wavg: ema", torch.allclose(p.data, torch.full((3,), 2.0)))
    check("emb_lr_mult: hold then ramp", [emb_lr_mult(s, 2, 4) for s in range(7)] == [0.0, 0.0, 0.25, 0.5, 0.75, 1.0, 1.0])

    print("\n" + ("ALL PASSED" if not FAIL else f"{len(FAIL)} FAILED: {FAIL}"))
    sys.exit(1 if FAIL else 0)


if __name__ == "__main__":
    main()
