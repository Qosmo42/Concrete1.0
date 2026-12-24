"""python tools/profile.py CONFIG : time fwd+bwd of a config's model and list the top CUDA ops."""
import importlib, os, sys, time, torch, yaml, torch.nn.functional as F
sys.path.insert(0, "."); c = yaml.safe_load(open(sys.argv[1])); B, T = c.get("batch", 32), c.get("seq_len", 1024)
m = importlib.import_module("models." + c["model"]).Model(16384, T, **c["model_args"]).cuda()
x = torch.randint(0, 16384, (B, T + 1), device="cuda")
def step():
    with torch.autocast("cuda", dtype=torch.bfloat16):
        l = F.cross_entropy(m(x[:, :-1]).float().flatten(0, 1), x[:, 1:].flatten())
    l.backward(); m.zero_grad(set_to_none=True)
for _ in range(3): step()
torch.cuda.synchronize(); t = time.time()
for _ in range(10): step()
torch.cuda.synchronize(); print(f"{(time.time() - t) / 10 * 1000:.1f} ms/step")
from torch.profiler import profile, ProfilerActivity
with profile(activities=[ProfilerActivity.CUDA]) as p: step(); torch.cuda.synchronize()
print(p.key_averages().table(sort_by="cuda_time_total", row_limit=14, max_name_column_width=60))
