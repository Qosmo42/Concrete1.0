"""python3 tools/r9_plan.py STAGE : round-9 queue planner (QUEUE_R9.md). Standard library only (runs locally).

Writes configs/r9/<id>.yaml for a stage and prints their paths, one per line, in run order. Decisions read the
local results.tsv (pulled after every run).
  A      phase A, baseline bundle probes at the base budget: ctrl, int8, fused_ce, relu2, wavg
  eqtA   equal-time reruns for phase-A probes whose gpu_seconds differ from ctrl by more than 3%
  B      strong baseline (= ctrl + adopted bundle items) and the new candidates on top of it
  eqtB   equal-time reruns for phase-B candidates
  T      R9 3판 token selection, B arm: r9t_head (observe-only shallow head after block 2, no selection) at the
         SAME BYTES as r9b_ctrl (the A arm) -> bug check (tools/r9_bcheck.py) and the head's step-time cost
  T2     C/D/E arms at EQUAL GPU TIME with r9b_ctrl: budget = strong budget x ctrl secs / r9t_head secs
         r9t_depth (C, depth-gain rule), r9t_rand (D, same number dropped at random), r9t_eslm (E, ESLM VaR rule)
  eqtT   equal-time reruns for T2 arms more than 3% off the control's time
  C      seeds 1 and 2 for the strong baseline and the (at most 2) best phase-B candidates that passed screening,
         plus r9c_depth/r9c_rand seeds when the depth rule passed screening
  report decision table (markdown) on stdout
Decision rules (one seed SD at 34M ~ 0.0013 bpb):
  bundle item adopted     : equal-time delta vs ctrl <= -0.0015
  candidate passes screen : equal-time delta vs strong ctrl <= -0.0015
  candidate adopted       : mean paired delta over seeds 0,1,2 <= -0.0020 and all three paired deltas < 0
  token selection C passes: C - A <= -0.0015 AND C - D <= -0.0015 AND C - E <= -0.0015 (equal time, seed 0)
  token selection adopted : C passes, seeds 0-2 mean C - A <= -0.002 with all three < 0, and mean C - D <= -0.0015
"""
import os, sys, json
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); OUT = os.path.join(ROOT, "configs", "r9")
BASE_BYTES = 683_000_000
BASE = dict(model="r9", model_args=dict(d=512, layers=8, heads=8, reinject=4, parents="merge", vres=True),
            optimizer="muon_fast", lr=0.02, batch=16, warmup=0.02, adam_lr=0.003, compile=True, init="ppmi", init_window=4)
BUNDLE = {  # phase A probes: (harness keys, model_args)
    "int8": (dict(int8_kernel=True), {}), "fce": (dict(fused_ce=True), {}), "relu2": ({}, dict(mlp="relu2")),
    "wavg": (dict(wavg="ema", wavg_start=0.8, wavg_decay=0.999), {}),
}
CANDS = {   # phase B (R9_CANDIDATES.md 2판 rank)
    "preg": (dict(ppmi_reg=0.05), {}), "lsm": (dict(lsmooth=0.1), {}), "couple": ({}, dict(out_couple=True)),
    "tree": ({}, dict(out_tree=True)), "hold": (dict(emb_hold=200, emb_ramp=300), {}), "prior": ({}, dict(prior_r=16)),
}
EXCL = {"fce": {"lsm", "couple", "tree"}}   # fused CE only supports the plain head
SHEAD = 2   # observe-only head after block 2 of 8 (R9 3판 default); X=30%, Y=10%, warm-up 10%, ESLM alpha 0.1
TSEL = {"head": dict(), "depth": dict(tsel="depth", tsel_x=0.3, tsel_y=0.1, tsel_warm=0.1),
        "rand": dict(tsel="random", tsel_x=0.3, tsel_y=0.1, tsel_warm=0.1), "eslm": dict(tsel="eslm", tsel_alpha=0.1, tsel_warm=0.1)}

def yml(d, ind=""):
    out = []
    for k, v in d.items():
        if isinstance(v, dict): out.append(f"{ind}{k}:"); out.append(yml(v, ind + "  "))
        elif isinstance(v, bool): out.append(f"{ind}{k}: {'true' if v else 'false'}")
        elif isinstance(v, str): out.append(f'{ind}{k}: "{v}"' if k == "note" else f"{ind}{k}: {v}")
        else: out.append(f"{ind}{k}: {v}")
    return "\n".join(out)

def write(id_, harness, margs, budget, seed, note):
    c = {"id": id_, **{k: v for k, v in BASE.items() if k != "model_args"}, "model_args": {**BASE["model_args"], **margs},
         "budget_bytes": int(budget), "seed": seed, **harness, "note": note}
    os.makedirs(OUT, exist_ok=True); p = os.path.join(OUT, id_ + ".yaml")
    open(p, "w").write(yml({"id": c.pop("id"), **c}) + "\n"); return os.path.relpath(p, ROOT)

def results():
    r = {}
    for line in open(os.environ.get("R9_RESULTS", os.path.join(ROOT, "results.tsv"))):
        f = line.rstrip("\n").split("\t")
        if len(f) > 16 and f[0].startswith("r9") and f[16] == "ok": r[f[0]] = dict(secs=float(f[8]), bpb=float(f[10]), bytes=float(f[6]))
    return r

def merge(*parts):
    h, m = {}, {}
    for ph, pm in parts: h.update(ph); m.update(pm)
    return h, m

def eq(res, probe, ctrl):
    """equal-time result of a probe: its eqt rerun if one exists, else the probe itself when within 3% of ctrl time."""
    if probe + "_eqt" in res: return res[probe + "_eqt"]
    if probe in res and ctrl in res and abs(res[probe]["secs"] / res[ctrl]["secs"] - 1) <= 0.03: return res[probe]
    return None

def adopted(res):
    out = []
    for k in BUNDLE:
        e = eq(res, f"r9a_{k}", "r9a_ctrl")
        if e and "r9a_ctrl" in res and e["bpb"] - res["r9a_ctrl"]["bpb"] <= -0.0015: out.append(k)
    return out

def strong_budget(res, ad):
    f = 1.0
    for k in ad:
        p = res.get(f"r9a_{k}")
        if p and "r9a_ctrl" in res: f *= res["r9a_ctrl"]["secs"] / p["secs"]   # speed factors multiply (forecast)
    return BASE_BYTES * f

def cand_cfg(k, ad, bh, bm):
    """bundle + candidate k; head-changing candidates drop fused_ce (it only supports the plain head)."""
    if any(k in EXCL.get(a, ()) for a in ad): bh = {x: y for x, y in bh.items() if x != "fused_ce"}
    return merge((bh, bm), CANDS[k])

def tsel_cfg(k, ad, bh, bm):
    """bundle (without fused_ce: selection needs per-token logits) + shallow head + rule k."""
    h = {x: y for x, y in bh.items() if x != "fused_ce"}; h.update(TSEL[k])
    return h, {**bm, "shead": SHEAD}

def depth_passes(res):
    a = res.get("r9b_ctrl")
    C = eq(res, "r9t_depth", "r9b_ctrl"); D = eq(res, "r9t_rand", "r9b_ctrl"); E_ = eq(res, "r9t_eslm", "r9b_ctrl")
    if not (a and C and D): return False
    ok = C["bpb"] - a["bpb"] <= -0.0015 and C["bpb"] - D["bpb"] <= -0.0015
    return ok and (E_ is None or C["bpb"] - E_["bpb"] <= -0.0015)

def stage(name):
    res = results(); paths = []
    if name == "A":
        paths.append(write("r9a_ctrl", {}, {}, BASE_BYTES, 0, "R9 phase A control (final baseline, r9 model)"))
        for k, (h, m) in BUNDLE.items(): paths.append(write(f"r9a_{k}", h, m, BASE_BYTES, 0, f"R9 phase A bundle probe {k}, same bytes"))
    elif name in ("eqtA", "eqtB", "eqtT"):
        ph, ctrl = {"eqtA": ("a", "r9a_ctrl"), "eqtB": ("b", "r9b_ctrl"), "eqtT": ("t", "r9b_ctrl")}[name]
        items = BUNDLE if ph == "a" else CANDS if ph == "b" else {k: v for k, v in TSEL.items() if k != "head"}
        if ctrl not in res: sys.exit(f"{ctrl} missing in results.tsv")
        ad = adopted(res) if ph in ("b", "t") else []
        sb = strong_budget(res, ad) if ph in ("b", "t") else BASE_BYTES
        bh, bm = merge(*(BUNDLE[k] for k in ad)) if ad else ({}, {})
        for k, v in items.items():
            h, m = v if isinstance(v, tuple) else (v, {})
            p = res.get(f"r9{ph}_{k}")
            if p and abs(p["secs"] / res[ctrl]["secs"] - 1) > 0.03 and f"r9{ph}_{k}_eqt" not in res:
                hh, mm = cand_cfg(k, ad, bh, bm) if ph == "b" else tsel_cfg(k, ad, bh, bm) if ph == "t" else merge((bh, bm), (h, m))
                paths.append(write(f"r9{ph}_{k}_eqt", hh, mm, p["bytes"] * res[ctrl]["secs"] / p["secs"], 0,
                                   f"R9 phase {ph.upper()} {k} at equal GPU time (budget scaled by measured time ratio)"))
    elif name == "B":
        ad = adopted(res); sb = strong_budget(res, ad); bh, bm = merge(*(BUNDLE[k] for k in ad)) if ad else ({}, {})
        tag = "+".join(ad) or "none"
        paths.append(write("r9b_ctrl", bh, bm, sb, 0, f"R9 phase B strong baseline (bundle: {tag})"))
        for k in CANDS:
            hh, mm = cand_cfg(k, ad, bh, bm)
            paths.append(write(f"r9b_{k}", hh, mm, sb, 0, f"R9 phase B candidate {k} on strong baseline ({tag})"))
    elif name in ("T", "T2"):
        if "r9b_ctrl" not in res: sys.exit("r9b_ctrl (the A arm) missing")
        ad = adopted(res); sb = strong_budget(res, ad); bh, bm = merge(*(BUNDLE[k] for k in ad)) if ad else ({}, {})
        if name == "T":
            hh, mm = tsel_cfg("head", ad, bh, bm)
            paths.append(write("r9t_head", hh, mm, sb, 0, "R9 3판 B arm: observe-only shallow head, no selection, same bytes as r9b_ctrl"))
        else:
            if "r9t_head" not in res: sys.exit("r9t_head missing")
            bud = sb * res["r9b_ctrl"]["secs"] / res["r9t_head"]["secs"]
            for k, arm in (("depth", "C"), ("rand", "D"), ("eslm", "E")):
                hh, mm = tsel_cfg(k, ad, bh, bm)
                paths.append(write(f"r9t_{k}", hh, mm, bud, 0, f"R9 3판 {arm} arm ({k}) at equal GPU time with r9b_ctrl"))
    elif name == "C":
        if "r9b_ctrl" not in res: sys.exit("r9b_ctrl missing")
        ad = adopted(res); sb = strong_budget(res, ad); bh, bm = merge(*(BUNDLE[k] for k in ad)) if ad else ({}, {})
        passed = []
        for k in CANDS:
            e = eq(res, f"r9b_{k}", "r9b_ctrl")
            if e and e["bpb"] - res["r9b_ctrl"]["bpb"] <= -0.0015: passed.append((e["bpb"] - res["r9b_ctrl"]["bpb"], k))
        passed = [k for _, k in sorted(passed)[:2]]
        dp = depth_passes(res)
        for s in (1, 2):
            paths.append(write(f"r9c_ctrl_s{s}", bh, bm, sb, s, f"R9 phase C strong baseline seed {s}"))
            if dp:
                for k in ("depth", "rand"):
                    src = res.get(f"r9t_{k}_eqt") or res[f"r9t_{k}"]; hh, mm = tsel_cfg(k, ad, bh, bm)
                    paths.append(write(f"r9c_{k}_s{s}", hh, mm, src["bytes"], s, f"R9 phase C token selection {k} seed {s}"))
            for k in passed:
                hh, mm = cand_cfg(k, ad, bh, bm)
                p = res.get(f"r9b_{k}"); budget = sb * (res["r9b_ctrl"]["secs"] / p["secs"] if f"r9b_{k}_eqt" in res else 1.0)
                paths.append(write(f"r9c_{k}_s{s}", hh, mm, budget, s, f"R9 phase C {k} seed {s}"))
    elif name == "report":
        ad = adopted(res); print("| run | GPU s | bpb | Δ vs ctrl (equal time) | decision |\n|---|---|---|---|---|")
        for ph, items, ctrl, thr in (("a", BUNDLE, "r9a_ctrl", -0.0015), ("b", CANDS, "r9b_ctrl", -0.0015)):
            if ctrl not in res: continue
            print(f"| {ctrl} | {res[ctrl]['secs']:.0f} | {res[ctrl]['bpb']:.5f} | — | control |")
            for k in items:
                e = eq(res, f"r9{ph}_{k}", ctrl)
                if not e: print(f"| r9{ph}_{k} | — | — | — | not run / no equal-time result |"); continue
                d = e["bpb"] - res[ctrl]["bpb"]
                print(f"| r9{ph}_{k} | {e['secs']:.0f} | {e['bpb']:.5f} | {d:+.4f} | {'adopt' if ph == 'a' and d <= thr else 'pass screen' if d <= thr else 'reject'} |")
        for k in CANDS:
            ds = []
            for s in (0, 1, 2):
                c_ = res.get("r9b_ctrl" if s == 0 else f"r9c_ctrl_s{s}"); e = eq(res, f"r9b_{k}", "r9b_ctrl") if s == 0 else res.get(f"r9c_{k}_s{s}")
                if c_ and e: ds.append(e["bpb"] - c_["bpb"])
            if len(ds) == 3:
                ok = sum(ds) / 3 <= -0.002 and all(d < 0 for d in ds)
                print(f"\n{k}: paired deltas {[round(d, 4) for d in ds]}, mean {sum(ds) / 3:+.4f} -> {'ADOPT' if ok else 'reject'}")
        if "r9b_ctrl" in res and "r9t_head" in res:
            a, b = res["r9b_ctrl"], res["r9t_head"]
            print(f"\ntoken selection B check (same bytes): bpb {b['bpb']:.5f} vs A {a['bpb']:.5f} (diff {b['bpb'] - a['bpb']:+.4f}), "
                  f"step time x{b['secs'] / a['secs']:.3f}")
            for k, arm in (("depth", "C"), ("rand", "D"), ("eslm", "E")):
                e = eq(res, f"r9t_{k}", "r9b_ctrl")
                print(f"  {arm} r9t_{k}: " + (f"{e['bpb']:.5f} ({e['secs']:.0f}s), vs A {e['bpb'] - a['bpb']:+.4f}" if e else "no equal-time result"))
            print(f"  C passes screen (beats A, D, E by >= 0.0015): {depth_passes(res)}")
            ds = [(res.get(f"r9c_depth_s{s_}") or {}).get("bpb", None) for s_ in (1, 2)]
            if all(ds) and depth_passes(res):
                C0 = eq(res, "r9t_depth", "r9b_ctrl")["bpb"]; D0 = eq(res, "r9t_rand", "r9b_ctrl")["bpb"]
                pa_ = [C0 - a["bpb"]] + [res[f"r9c_depth_s{s_}"]["bpb"] - res[f"r9c_ctrl_s{s_}"]["bpb"] for s_ in (1, 2)]
                pd_ = [C0 - D0] + [res[f"r9c_depth_s{s_}"]["bpb"] - res[f"r9c_rand_s{s_}"]["bpb"] for s_ in (1, 2)]
                ok = sum(pa_) / 3 <= -0.002 and all(v < 0 for v in pa_) and sum(pd_) / 3 <= -0.0015
                print(f"  seeds: C-A {[round(v, 4) for v in pa_]}, C-D {[round(v, 4) for v in pd_]} -> {'ADOPT' if ok else 'reject'}")
        print(f"\nbundle adopted: {ad or 'none'}")
        return
    else: sys.exit(__doc__)
    print("\n".join(paths))

if __name__ == "__main__": stage(sys.argv[1] if len(sys.argv) > 1 else "")
