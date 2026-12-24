"""train.py --config configs/x.yaml : same data, budget and evaluation for every model.

A model is models/<name>.py with class Model(vocab, max_len, **model_args), following the
contract in eval/evaluate.py. Optional: loss(idx, targets) for another training objective.
SIGTERM (game mode) saves a checkpoint; running the same config again resumes it.
"""
import argparse, datetime, fcntl, importlib, json, math, os, signal, subprocess, sys, time
import numpy as np, torch, yaml
import torch.nn.functional as F
FROZEN = os.environ.get("ARCHLAB_FROZEN", "./frozen")
if not os.path.isdir(FROZEN + "/eval"): sys.exit(f"{FROZEN}/eval is missing")
sys.path.insert(0, FROZEN + "/eval")
from evaluate import evaluate
DATA = FROZEN + "/data"; ROOT = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(1, ROOT)
COLS = "id date commit model tokenizer params train_bytes flops gpu_seconds seed val_bpb val_se long_bpb tok_per_s infer_tok_per_s peak_mem_gb status note".split()
DEF = dict(tokenizer="bpe16k", seq_len=1024, batch=32, optimizer="adamw", lr=1e-3, adam_lr=None, warmup=0.02, min_lr=0.05,
           weight_decay=0.05, clip=1.0, seed=0, compile=False, model_args={}, note="",
           teacher=None, teacher_lam=0.5, teacher_until=0.3, teacher_k=32, fp8=False, init=None, init_frac=0.1, init_window=1, warm=False, init_shuffle=False, qk_tie_init=False, short_frac=0.0, short_div=4, quant=None,
           int8_kernel=False, int8_sr=True, fused_ce=False, ce_chunk=2048, wavg=None, wavg_start=0.8, wavg_decay=0.999,
           ppmi_reg=0.0, ppmi_reg_pairs=4096, ppmi_reg_warm=20, lsmooth=0.0, ls_kmerge=4, ls_kppmi=4, emb_hold=0, emb_ramp=0,
           tsel=None, tsel_x=0.3, tsel_y=0.1, tsel_warm=0.1, tsel_alpha=0.1, extra_eval=None)

class Batches:
    """Every window once per epoch, in an order fixed by the seed, addressable by step."""
    def __init__(s, kind, T, B, seed):
        s.d = np.memmap(f"{DATA}/train.bytes", np.uint8, "r") if kind == "byte" else np.memmap(f"{DATA}/train.bpe16k.u16", np.uint16, "r")
        s.T, s.B, s.seed, s.n, s.ep = T, B, seed, (len(s.d) - T - 1) // T, -1
    def get(s, step):
        idx = []
        for j in range(step * s.B, (step + 1) * s.B):
            ep, k = divmod(j, s.n)
            if ep != s.ep:
                r = np.random.default_rng([s.seed, ep]); s.perm = r.permutation(s.n); s.off = int(r.integers(s.T)); s.ep = ep
            idx.append(int(s.perm[k]) * s.T + s.off)
        a = np.stack([s.d[i:i + s.T + 1] for i in idx]).astype(np.int64); s.last = a
        return torch.from_numpy(a).pin_memory().cuda(non_blocking=True)

def optimizers(m, c):
    hidden = [p for n, p in m.named_parameters() if p.ndim == 2 and "emb" not in n and "head" not in n]
    other = [p for n, p in m.named_parameters() if p.ndim != 2 or "emb" in n or "head" in n]
    if c["optimizer"] == "adamw":
        return [torch.optim.AdamW([dict(params=hidden, weight_decay=c["weight_decay"]), dict(params=other, weight_decay=0.)],
                                  lr=c["lr"], betas=(.9, .95), fused=True)]
    if c["optimizer"] == "muon":
        return [torch.optim.Muon(hidden, lr=c["lr"], weight_decay=c["weight_decay"], momentum=.95, nesterov=True),
                torch.optim.AdamW(other, lr=c["adam_lr"] or 1e-3, betas=(.9, .95), weight_decay=0., fused=True)]
    if c["optimizer"] == "muon_fast":   # same rule as "muon", batched Newton-Schulz (fastmuon.py)
        from fastmuon import BatchedMuon
        if c.get("emb_hold") or c.get("emb_ramp"):   # round 9 cand. 4: the base embedding gets its own group (lr multiplier)
            emb = [m.emb.weight]; rest = [p for p in other if p is not m.emb.weight]
            groups = [dict(params=rest), dict(params=emb, emb=True)]
        else: groups = other
        return [BatchedMuon(hidden, lr=c["lr"], weight_decay=c["weight_decay"], momentum=.95, nesterov=True),
                torch.optim.AdamW(groups, lr=c["adam_lr"] or 1e-3, betas=(.9, .95), weight_decay=0., fused=True)]
    raise ValueError(c["optimizer"])

def record(row):
    p = ROOT + "/results.tsv"
    with open(p, "a+") as f:
        fcntl.flock(f, fcntl.LOCK_EX); f.seek(0, 2)
        if f.tell() == 0: f.write("\t".join(COLS) + "\n")
        f.write("\t".join(str(row.get(k, "")).replace("\t", " ").replace("\n", " ") for k in COLS) + "\n")

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--config", required=True); a = ap.parse_args()
    raw = yaml.safe_load(open(a.config)); c = {**DEF, **raw}
    if bad := set(c) - set(DEF) - {"id", "model", "budget_bytes"}: sys.exit(f"unknown config keys: {bad}")
    out = f"{ROOT}/runs/{c['id']}"; os.makedirs(out, exist_ok=True); ck = out + "/latest.pt"
    if os.path.exists(out + "/result.json"): sys.exit(f"{c['id']} is already finished; use a new id")
    git = lambda *x: subprocess.run(["git", "-C", ROOT, *x], capture_output=True, text=True).stdout.strip()
    row = dict(id=c["id"], date=datetime.datetime.now().isoformat(timespec="seconds"), model=c["model"], tokenizer=c["tokenizer"],
               commit=git("rev-parse", "--short", "HEAD") + ("+dirty" if git("status", "--porcelain", "-uno", "--", "*.py") else ""),
               seed=c["seed"], note=c["note"])
    try: row |= run(c, out, ck); row["status"] = "ok"
    except KeyboardInterrupt: raise
    except Exception as e:
        row |= dict(status="failed", note=f"{c['note']} [{type(e).__name__}: {str(e)[:200]}]"); record(row); raise
    record(row)

def run(c, out, ck):
    torch.manual_seed(c["seed"]); torch.set_float32_matmul_precision("high")
    bpt = 1.0 if c["tokenizer"] == "byte" else json.load(open(DATA + "/meta.json"))["bytes_per_token"]
    vocab = 256 if c["tokenizer"] == "byte" else 16384; T, B = c["seq_len"], c["batch"]
    raw = importlib.import_module("models." + c["model"]).Model(vocab, T, **c["model_args"]).cuda(); raw.max_len = T
    tinit = 0.0
    if c["init"] == "ppmi":   # spectral embedding init (spectral.py); its time counts as GPU time
        from spectral import ppmi_embedding
        nsteps = max(1, round(c["budget_bytes"] / (B * T * bpt)))
        need = c["lsmooth"] > 0 or c["ppmi_reg"] > 0 or getattr(raw, "prior_r", 0)
        st9 = ppmi_embedding(Batches(c["tokenizer"], T, B, c["seed"]), nsteps, vocab, raw.emb.weight.size(1), raw.emb.weight.std().item(), c["init_frac"], c["init_window"], full=bool(need), topk=c["ls_kppmi"] * 2)
        E0, tinit = (st9["E"], st9["secs"]) if need else st9
        if c["init_shuffle"]:   # ablation: keep spectrum/row norms, destroy token correspondence
            g = torch.Generator(device="cpu").manual_seed(c["seed"] + 77); E0 = E0[torch.randperm(E0.size(0), generator=g).to(E0.device)]
        with torch.no_grad(): raw.emb.weight.copy_(E0)
        print(f"init: ppmi-svd embedding in {tinit:.1f}s", flush=True)
        if getattr(raw, "prior_r", 0): raw.set_prior(E0); print(f"init: PPMI attention prior r={raw.prior_r}", flush=True)
    for need9 in ("lsmooth", "ppmi_reg"):
        if c[need9] > 0 and c["init"] != "ppmi": sys.exit(f"{need9} needs init: ppmi (PPMI statistics come from the init)")
    if getattr(raw, "prior_r", 0) and c["init"] != "ppmi": sys.exit("prior_r needs init: ppmi")
    lsm = None
    if c["lsmooth"] > 0:   # round 9 cand. 2: structured label smoothing tables (time counts as GPU time)
        t1 = time.time(); from r9aux import build_lsmooth; from models.mergeemb import merge_parents
        li, lw = build_lsmooth(vocab, merge_parents(vocab), st9["nbr_idx"], st9["nbr_val"], st9["unigram"], c["ls_kmerge"], c["ls_kppmi"])
        lsm = (li.cuda(), lw.cuda()); tinit += time.time() - t1
        print(f"init: label-smoothing tables in {time.time() - t1:.1f}s ({int((lw.sum(1) > 0).sum())} tokens with relatives)", flush=True)
    if c["int8_kernel"]:   # baseline bundle: real int8 GEMMs (fastops.py)
        from fastops import int8_linears
        print(f"int8 kernel on {int8_linears(raw, c['int8_sr'])} linears (sr={c['int8_sr']})", flush=True)
    if c["warm"]:   # closed-form bigram warm start of the re-injection map (spectral.bigram_warm); time counts
        from spectral import bigram_warm
        nsteps = max(1, round(c["budget_bytes"] / (B * T * bpt)))
        tw = bigram_warm(Batches(c["tokenizer"], T, B, c["seed"]), nsteps, raw, c["init_frac"]); tinit += tw
        print(f"init: bigram warm start in {tw:.1f}s", flush=True)
    if getattr(raw, "out_bias_emb", None) is not None:   # log-unigram output bias from the first init_frac of own windows
        t1 = time.time(); from teacher import training_windows
        dd = Batches(c["tokenizer"], T, B, c["seed"]); st = training_windows(dd, max(1, round(c["budget_bytes"] / (B * T * bpt) * c["init_frac"])))
        cnt = np.zeros(vocab)
        for i in range(0, len(st), 4096): cnt += np.bincount(np.concatenate([dd.d[s0:s0 + T] for s0 in st[i:i + 4096]]), minlength=vocab)[:vocab]
        with torch.no_grad(): lp = torch.from_numpy(np.log((cnt + 1) / (cnt + 1).sum())).float(); raw.out_bias_emb.copy_((lp - lp.mean()).cuda())
        tinit += time.time() - t1; print(f"init: log-unigram output bias in {time.time() - t1:.1f}s", flush=True)
    if c["qk_tie_init"]:   # mimetic-style: W_k := W_q at init (q.k ~ e_i.e_j, with PPMI embeddings ~ PPMI similarity)
        with torch.no_grad():
            for b in raw.blocks: D = b.qkv.weight.size(1); b.qkv.weight[D:2 * D].copy_(b.qkv.weight[:D])
    if c["quant"]:   # QAT fake-quant of block linears (quant.py): ternary / int8 / int8_full
        from quant import quantize_linears
        print(f"quant: {c['quant']} on {quantize_linears(raw, c['quant'])} linears", flush=True)
    if c["fp8"]:   # torchao float8 training for nn.Linear inside blocks (tied head / embeddings stay bf16)
        from torchao.float8 import convert_to_float8_training
        convert_to_float8_training(raw, module_filter_fn=lambda mod, fqn: isinstance(mod, torch.nn.Linear)
                                   and mod.in_features % 16 == 0 and mod.out_features % 16 == 0)
    params = sum(p.numel() for p in raw.parameters()); opts = optimizers(raw, c)
    base = [[g["lr"] for g in o.param_groups] for o in opts]
    data = Batches(c["tokenizer"], T, B, c["seed"]); step_bytes = B * T * bpt; total = max(1, round(c["budget_bytes"] / step_bytes))
    tch = None
    if c["teacher"] == "bigram":   # CPU n-gram teacher (teacher.py); its build time counts as GPU time
        from teacher import build_bigram_topk, teacher_loss
        tids, tprobs, tpre, ttok = build_bigram_topk(Batches(c["tokenizer"], T, B, c["seed"]), total, vocab, c["teacher_k"])
        tch = (tids.cuda(), tprobs.cuda()); print(f"teacher: bigram top-{c['teacher_k']} over {ttok} training tokens in {tpre:.1f}s", flush=True)
    if c["fused_ce"]:
        from fastops import fused_linear_ce
        assert not (c["lsmooth"] or getattr(raw, "out_tree", False) or getattr(raw, "out_couple", False)), "fused_ce: plain head only"
    if c["lsmooth"]: from r9aux import ls_loss
    if c["lsmooth"] and getattr(raw, "out_tree", False): sys.exit("lsmooth with out_tree is not defined")
    preg = None
    if c["ppmi_reg"] > 0:   # round 9 cand. 1: online PPMI process on the pod's vCPUs (parallel to the GPU)
        from r9aux import OnlinePPMI
        preg = OnlinePPMI(vocab, c["ppmi_reg"], st9["scale"] ** 2, c["init_window"], c["ppmi_reg_pairs"], c["ppmi_reg_warm"], c["seed"])
    fe = fsel = None
    shead = getattr(raw, "shead", 0); tst = dict(main=None, drop=0.0, n=0, gain=0.0)
    if c["tsel"] and not shead: sys.exit("tsel needs model_args.shead (observe-only shallow head)")
    if shead: assert not (c["fused_ce"] or c["lsmooth"] or getattr(raw, "out_tree", False) or hasattr(raw, "loss")), "shead: plain CE head only"
    if shead: from r9aux import token_weights
    def loss_of(m, xy, f=1.0):
        x, y = xy[:, :-1], xy[:, 1:]
        if f < c["short_frac"]:   # sequence-length warmup: same tokens, windows cut into short_div pieces
            n = c["short_div"]; x, y = x.reshape(x.size(0) * n, -1), y.reshape(y.size(0) * n, -1)
        with torch.autocast("cuda", dtype=torch.bfloat16):
            if hasattr(raw, "loss"): return raw.loss(x, y)
            if shead:   # R9 3판: observe-only shallow head + token selection (r9aux.token_weights)
                z, zs = (fsel or raw.forward_sel)(x)
                lf = F.cross_entropy(z.float().flatten(0, 1), y.flatten(), reduction="none")
                lsh = F.cross_entropy(zs.float().flatten(0, 1), y.flatten(), reduction="none")
                w, dr = token_weights(c["tsel"], f, lf.detach(), lsh.detach(), tuple(y.shape), c["tsel_x"], c["tsel_y"], c["tsel_warm"], c["tsel_alpha"])
                main = (w * lf).sum() / w.sum().clamp(min=1.0)
                tst["main"] = main.detach()
                if f >= c["tsel_warm"]: tst["drop"] += dr; tst["n"] += 1; tst["gain"] += (lsh - lf).detach().mean()
                l = main + (lsh.mean() if raw.shead_train else 0.0)   # head grads stay inside sh_* (detached input/table)
            elif c["fused_ce"]:
                h, E, b = (fe or raw.features)(x)
                l = fused_linear_ce(h.flatten(0, 1), E, b, y.flatten(), c["ce_chunk"])
            else:
                logits = m(x).float()
                if getattr(raw, "out_tree", False): l = raw.tree_ce(logits, y)
                elif lsm is not None: l = ls_loss(logits, y, *lsm, c["lsmooth"])
                else: l = F.cross_entropy(logits.flatten(0, 1), y.flatten())
            if preg is not None:
                lr_ = preg.loss(raw.emb.weight)
                if lr_ is not None: l = l + lr_
            lam = c["teacher_lam"] * max(0.0, 1 - f / c["teacher_until"]) if tch else 0.0
            if lam > 0: l = l + lam * teacher_loss(logits, x, *tch)
            return l
    from torch.utils.flop_counter import FlopCounterMode
    with FlopCounterMode(display=False) as fc: loss_of(raw, data.get(0)[:1]).backward()
    raw.zero_grad(set_to_none=True); flops = fc.get_total_flops() * B * total
    step, secs = 0, (tpre if tch else 0.0) + tinit
    if os.path.exists(ck):
        s = torch.load(ck, map_location="cuda", weights_only=True); raw.load_state_dict(s["model"])
        for o, d in zip(opts, s["opts"]): o.load_state_dict(d)
        step, secs = s["step"], s["secs"]; torch.set_rng_state(s["rng"].cpu()); torch.cuda.set_rng_state(s["crng"].cpu()); del s
        print(f"resumed at step {step}", flush=True)
    def save():
        torch.save(dict(model=raw.state_dict(), opts=[o.state_dict() for o in opts], step=step, secs=secs,
                        rng=torch.get_rng_state(), crng=torch.cuda.get_rng_state()), ck + ".tmp"); os.replace(ck + ".tmp", ck)
    stop = []; signal.signal(signal.SIGTERM, lambda *_: stop.append(1))
    m = torch.compile(raw) if c["compile"] and not hasattr(raw, "loss") else raw
    if c["fused_ce"] and c["compile"]: fe = torch.compile(raw.features)
    if shead and c["compile"]: fsel = torch.compile(raw.forward_sel)
    clip_params = [p for n, p in raw.named_parameters() if not n.startswith("sh_")]   # the shallow head must not change clipping
    wav = None
    if c["wavg"]:
        from r9aux import WeightAverager; wav = WeightAverager(raw.parameters(), c["wavg"], c["wavg_decay"])
    if c["emb_hold"] or c["emb_ramp"]: from r9aux import emb_lr_mult
    print(f"{c['id']}: {params/1e6:.2f}M params, {total} steps, {flops:.3g} FLOPs", flush=True)
    torch.cuda.reset_peak_memory_stats(); log = open(out + "/log.tsv", "a"); tok = last = saved = time.time(); warm = None
    while step < total:
        f = step / total; w = c["warmup"]
        k = (f + 1 / total) / w if f < w else c["min_lr"] + (1 - c["min_lr"]) * .5 * (1 + math.cos(math.pi * (f - w) / (1 - w)))
        em = emb_lr_mult(step, c["emb_hold"], c["emb_ramp"]) if (c["emb_hold"] or c["emb_ramp"]) else 1.0
        for o, b in zip(opts, base):
            for g, lr in zip(o.param_groups, b): g["lr"] = lr * min(k, 1.) * (em if g.get("emb") else 1.0)
        loss = loss_of(m, data.get(step), f); loss.backward()
        gn = torch.nn.utils.clip_grad_norm_(clip_params, c["clip"])
        if shead: torch.nn.utils.clip_grad_norm_([p for n, p in raw.named_parameters() if n.startswith("sh_")], c["clip"])
        for o in opts: o.step(); o.zero_grad(set_to_none=True)
        if preg is not None: preg.push(data.last)                    # only windows the model has trained on
        if wav is not None and f >= c["wavg_start"]: wav.update()
        step += 1
        if step % 20 == 0 or step == total or stop:
            l = (tst["main"] if tst["main"] is not None else loss).item(); now = time.time(); secs += now - last; last = now
            if warm is None: warm = (step, secs)  # throughput excludes compilation
            if not math.isfinite(l): raise RuntimeError(f"loss became {l} at step {step}")
            log.write(f"{step}\t{secs:.1f}\t{l:.5f}\t{gn.item():.4f}\n"); log.flush()
            if step % 200 == 0 or step == total: print(f"step {step}/{total} loss {l:.4f} grad {gn.item():.2f} {secs:.0f}s", flush=True)
            if stop: save(); print("SIGTERM: checkpoint saved", flush=True); sys.exit(143)
            if now - saved > 600: save(); saved = last = time.time()
    peak = torch.cuda.max_memory_allocated() / 2**30
    tps = (step - warm[0]) * B * T / (secs - warm[1]) if step > warm[0] else 0
    if wav is not None and wav.avg is not None: wav.copy_to(raw); print(f"weight average ({c['wavg']}) over {wav.n} steps", flush=True)
    if preg is not None: print(f"online PPMI: used {preg.used}, skipped {preg.skipped}, dropped {preg.dropped}", flush=True); preg.close()
    r = evaluate(raw, c["tokenizer"], DATA)
    x = torch.randint(0, vocab, (1, T), device="cuda")
    with torch.no_grad(), torch.autocast("cuda", dtype=torch.bfloat16):
        for i in range(25):
            if i == 5: torch.cuda.synchronize(); t = time.time()
            raw(x)
        torch.cuda.synchronize(); inf = 20 * T / (time.time() - t)
    torch.save(raw.state_dict(), out + "/final.pt")
    if os.path.exists(ck): os.remove(ck)
    res = dict(params=params, train_bytes=round(step * step_bytes), flops=f"{flops:.4g}", gpu_seconds=round(secs), val_bpb=round(r["bpb"], 5),
               val_se=round(r["bpb_se"], 5), long_bpb=json.dumps({k: round(v, 4) for k, v in r["long_bpb"].items()}),
               tok_per_s=round(tps), infer_tok_per_s=round(inf), peak_mem_gb=round(peak, 2))
    extra = dict(ms_per_step=round(1000 * (secs - warm[1]) / max(1, step - warm[0]), 2) if warm else None)
    if shead:
        extra["tsel"] = dict(mode=c["tsel"], shead=shead, dropped_frac=round(tst["drop"] / max(1, tst["n"]), 4),
                             mean_depth_gain=round(float(tst["gain"]) / max(1, tst["n"]), 4), steps_selected=tst["n"])
        print("tsel:", extra["tsel"], flush=True)
    if c["extra_eval"] == "reasoning" or shead:
        from r9aux import reasoning_eval; extra["reasoning"] = reasoning_eval(raw, c)
    print(f"ms/step {extra['ms_per_step']}", flush=True)
    json.dump(dict(config=c, **res, chunk_bpb=r["chunk_bpb"], **extra), open(out + "/result.json", "w")); print(res, flush=True)
    return res

if __name__ == "__main__": main()
