"""python tools/step_breakdown.py CONFIG : where does one training step's time go?

Mirrors train.py's step: data.get (numpy windows -> pinned -> cuda), forward+loss under bf16
autocast, backward, grad clip, optimizer steps. Each phase is timed with cuda synchronisation,
so the numbers add up to a slightly slower step than the real (overlapped) loop.
"""
import importlib, os, sys, time, yaml, torch
sys.path.insert(0, "."); os.environ.setdefault("ARCHLAB_FROZEN", "./frozen")
import train
c = {**train.DEF, **yaml.safe_load(open(sys.argv[1]))}; B, T = c["batch"], c["seq_len"]
m = importlib.import_module("models." + c["model"]).Model(16384, T, **c["model_args"]).cuda(); m.max_len = T
if c.get("fp8"):
    from torchao.float8 import convert_to_float8_training
    convert_to_float8_training(m, module_filter_fn=lambda mod, fqn: isinstance(mod, torch.nn.Linear) and mod.in_features % 16 == 0 and mod.out_features % 16 == 0)
opts = train.optimizers(m, c); data = train.Batches(c["tokenizer"], T, B, 0)
f = torch.compile(m) if c["compile"] and not hasattr(m, "loss") else m
import torch.nn.functional as F
def loss_of(xy):
    x, y = xy[:, :-1], xy[:, 1:]
    with torch.autocast("cuda", dtype=torch.bfloat16):
        if hasattr(m, "loss"): return m.loss(x, y)
        return F.cross_entropy(f(x).float().flatten(0, 1), y.flatten())
tot = {k: 0.0 for k in ("data", "forward", "backward", "clip", "muon", "adamw")}; n = 0
for step in range(80 if c["compile"] else 60):
    torch.cuda.synchronize(); t0 = time.time(); xy = data.get(step); torch.cuda.synchronize(); t1 = time.time()
    l = loss_of(xy); torch.cuda.synchronize(); t2 = time.time()
    l.backward(); torch.cuda.synchronize(); t3 = time.time()
    torch.nn.utils.clip_grad_norm_(m.parameters(), c["clip"]); torch.cuda.synchronize(); t4 = time.time()
    opts[0].step(); torch.cuda.synchronize(); t5 = time.time()
    for o in opts[1:]: o.step()
    torch.cuda.synchronize(); t6 = time.time()
    for o in opts: o.zero_grad(set_to_none=True)
    if step >= (30 if c["compile"] else 10):
        n += 1
        for k, a, b in (("data", t0, t1), ("forward", t1, t2), ("backward", t2, t3), ("clip", t3, t4), ("muon", t4, t5), ("adamw", t5, t6)):
            tot[k] += b - a
s = sum(tot.values())
print(sys.argv[1], f"{s / n * 1000:.1f} ms/step (phases timed separately)")
for k, v in tot.items(): print(f"  {k:9s} {v / n * 1000:7.2f} ms  {100 * v / s:5.1f}%")
