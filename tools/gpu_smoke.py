"""python tools/gpu_smoke.py CONFIG : 3 training steps of a config's model on GPU under autocast (catches dtype/device bugs the CPU checks miss)."""
import importlib, sys, torch, yaml, torch.nn.functional as F
sys.path.insert(0, "."); c = yaml.safe_load(open(sys.argv[1]))
m = importlib.import_module("models." + c["model"]).Model(16384, 1024, **c.get("model_args", {})).cuda()
x = torch.randint(0, 16384, (4, 1025), device="cuda")
for _ in range(3):
    with torch.autocast("cuda", dtype=torch.bfloat16):
        l = m.loss(x[:, :-1], x[:, 1:]) if hasattr(m, "loss") else F.cross_entropy(m(x[:, :-1]).float().flatten(0, 1), x[:, 1:].flatten())
    l.backward()
print(sys.argv[1], "OK loss", l.item())
