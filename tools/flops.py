"""python tools/flops.py MODEL 'json model_args' : training FLOPs per token (fwd+bwd), same counter as train.py."""
import importlib, json, sys, torch, torch.nn.functional as F
sys.path.insert(0, "."); from torch.utils.flop_counter import FlopCounterMode
m = importlib.import_module("models." + sys.argv[1]).Model(16384, 1024, **json.loads(sys.argv[2])).cuda()
x = torch.randint(0, 16384, (1, 1025), device="cuda")
with FlopCounterMode(display=False) as fc, torch.autocast("cuda", dtype=torch.bfloat16):
    l = m.loss(x[:, :-1], x[:, 1:]) if hasattr(m, "loss") else F.cross_entropy(m(x[:, :-1]).float().flatten(0, 1), x[:, 1:].flatten())
    l.backward()
print(sys.argv[1], sys.argv[2], fc.get_total_flops() / 1024)
