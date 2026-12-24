"""BatchedMuon: torch.optim.Muon (torch 2.9.1, _single_tensor_muon) with the per-matrix Python loop
replaced by one batched Newton-Schulz per group of same-shaped matrices. Same update rule:
  buf.lerp_(g, 1-mu); u = g.lerp(buf, mu) if nesterov else buf
  O = NS5(u) in bf16 (transpose tall matrices, normalise by Frobenius norm, quintic a,b,c)
  p *= 1 - lr*wd;  p -= lr*sqrt(max(1, A/B)) * O
Only the floating-point order inside the matmuls differs (bmm vs mm).
"""
import math, torch
from collections import defaultdict

class BatchedMuon(torch.optim.Optimizer):
    def __init__(s, params, lr=1e-3, weight_decay=0.1, momentum=0.95, nesterov=True,
                 ns_coefficients=(3.4445, -4.775, 2.0315), eps=1e-7, ns_steps=5):
        super().__init__(params, dict(lr=lr, weight_decay=weight_decay, momentum=momentum, nesterov=nesterov,
                                      ns_coefficients=ns_coefficients, eps=eps, ns_steps=ns_steps))

    @torch.no_grad()
    def step(s, closure=None):
        for g in s.param_groups:
            mu, lr, wd = g["momentum"], g["lr"], g["weight_decay"]; a, b, c = g["ns_coefficients"]
            groups = defaultdict(list)
            for p in g["params"]:
                if p.grad is not None: groups[tuple(p.shape)].append(p)
            for shape, ps in groups.items():
                grads = [p.grad for p in ps]
                bufs = []
                for p in ps:
                    st = s.state[p]
                    if "momentum_buffer" not in st: st["momentum_buffer"] = torch.zeros_like(p)
                    bufs.append(st["momentum_buffer"])
                torch._foreach_lerp_(bufs, grads, 1 - mu)
                U = torch.stack([gr.lerp(bf, mu) for gr, bf in zip(grads, bufs)] if g["nesterov"] else bufs).bfloat16()
                A, B = shape
                if A > B: U = U.transpose(1, 2)
                U = U / U.norm(dim=(1, 2), keepdim=True).clamp(min=g["eps"])
                for _ in range(g["ns_steps"]):
                    gram = torch.bmm(U, U.transpose(1, 2))
                    upd = torch.baddbmm(gram, gram, gram, beta=b, alpha=c)
                    U = torch.baddbmm(U, upd, U, beta=a)
                if A > B: U = U.transpose(1, 2)
                adj = lr * math.sqrt(max(1, A / B))
                torch._foreach_mul_(ps, 1 - lr * wd)
                torch._foreach_add_(ps, list(U.to(ps[0].dtype).unbind(0)), alpha=-adj)
        return None
