"""H3 probe: online geometric mixing of predictors inside each document window, on a trained model.

python tools/eval_mix.py RUN_ID [--fit-only]
Predictors: z0 = trained model log-probs, z1 = suffix-match copy distribution, z2 = in-context
unigram cache. logits_t = sum_i w_{t,i} z_{t,i}, with w_t = w0 - eta * sum_{tau < t} grad_tau,
grad_tau = d(-log p_tau(x_{tau+1}))/dw evaluated at w0 (linearised online gradient, so it is
parallel and causal: grad_tau needs x_{tau+1}, which is an input at position tau+1 <= t).
w0 and eta are chosen on a slice of TRAIN data; validation is evaluated once with the frozen
evaluator, alongside the plain model on the same call.
"""
import json, os, sys, numpy as np, torch, torch.nn as nn, torch.nn.functional as F, yaml
FROZEN = os.environ.get("ARCHLAB_FROZEN", "./frozen"); sys.path[:0] = [FROZEN + "/eval", "."]
import evaluate as E
from models.copyfeat import suffix_matches
from importlib import import_module

class Mix(nn.Module):
    def __init__(s, base, w0, eta, ns=(1, 2, 3, 4, 6, 8)):
        super().__init__(); s.base, s.max_len, s.ns = base, base.max_len, ns
        s.register_buffer("w0", torch.tensor(w0, dtype=torch.float32)); s.eta = eta
    def preds(s, idx):
        V = s.base.emb.weight.size(0); B, T = idx.shape
        z0 = F.log_softmax(s.base(idx).float(), -1)
        c = suffix_matches(idx, s.ns); q = torch.full((B, T, V), 1e-3, device=idx.device)
        for k, n in enumerate(s.ns):
            q.scatter_add_(-1, c[..., k:k + 1].clamp(min=0), (c[..., k:k + 1] >= 0).float() * n)
        z1 = torch.log(q / q.sum(-1, keepdim=True))
        cnt = torch.zeros(B, T, V, device=idx.device).scatter_(-1, idx[..., None], 1.).cumsum(1)
        z2 = torch.log((cnt + .05) / (cnt.sum(-1, keepdim=True) + .05 * V))
        return torch.stack([z0, z1, z2], 2)                           # [B,T,3,V]
    def forward(s, idx):
        z = s.preds(idx); w0 = s.w0
        lp = F.log_softmax((z * w0[:, None]).sum(2), -1)               # at w0
        p = lp.exp()
        # grad at position tau of -log p(x_{tau+1}) wrt w_i = -(z_i[y] - E_p z_i)
        y = idx[:, 1:]
        zy = z[:, :-1].gather(-1, y[:, :, None, None].expand(-1, -1, 3, 1))[..., 0]
        ez = (z[:, :-1] * p[:, :-1, None]).sum(-1)
        g = -(zy - ez)                                                 # [B,T-1,3] for tau=0..T-2
        G = F.pad(g.cumsum(1), (0, 0, 1, 0))                           # position t sums tau<t
        w = w0 - s.eta * G / (1 + torch.arange(idx.size(1), device=idx.device))[None, :, None] ** .5
        return (z * w[..., None]).sum(2)

def main():
    rid = sys.argv[1]; D = FROZEN + "/data"; dev = "cuda"
    cfg = json.load(open(f"runs/{rid}/result.json"))["config"]
    base = import_module("models." + cfg["model"]).Model(16384, cfg["seq_len"], **cfg["model_args"]).to(dev)
    base.load_state_dict(torch.load(f"runs/{rid}/final.pt", map_location=dev, weights_only=True)); base.eval()
    # choose w0, eta on train windows (512 tokens x 64 windows from the start of the train stream)
    tr = np.memmap(D + "/train.bpe16k.u16", np.uint16, "r"); L = 512; rng = np.random.default_rng(7)
    starts = rng.integers(0, len(tr) - L - 1, 64)
    X = torch.from_numpy(np.stack([tr[a:a + L + 1] for a in starts]).astype(np.int64)).to(dev)
    def nll(m):
        tot = 0.
        with torch.no_grad(), torch.autocast("cuda", dtype=torch.bfloat16):
            for i in range(0, 64, 8):
                x = X[i:i + 8]; tot += F.cross_entropy(m(x[:, :-1]).float().flatten(0, 1), x[:, 1:].flatten(), reduction="sum").item()
        return tot / (64 * L)
    best = (nll(Mix(base, [1, 0, 0], 0.).to(dev)), [1, 0, 0], 0.); print("train nll base", best[0], flush=True)
    for a in (0, .05, .1, .2):
        for b in (0, .05, .1):
            for eta in (0, .03, .1, .3):
                r = nll(Mix(base, [1, a, b], eta).to(dev))
                if r < best[0]: best = (r, [1, a, b], eta)
    print("best on train", best, flush=True)
    if "--fit-only" in sys.argv: return
    out = {}
    for name, m in (("base", Mix(base, [1, 0, 0], 0.).to(dev)), ("mix", Mix(base, best[1], best[2]).to(dev)), ("static", Mix(base, best[1], 0.).to(dev))):
        r = E.evaluate(m, "bpe16k", D); out[name] = dict(bpb=r["bpb"], se=r["bpb_se"], long=r["long_bpb"]); print(name, out[name], flush=True)
    out["w0"], out["eta"] = best[1], best[2]
    json.dump(out, open(f"runs/{rid}/mix_eval.json", "w"), indent=1)

if __name__ == "__main__": main()
