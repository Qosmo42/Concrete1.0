"""Round 9 training-side helpers (R9_CANDIDATES.md 2판).

OnlinePPMI      : candidate 1. A separate CPU process (spawn; pod vCPUs work in parallel with the GPU, so by the CPU
                  rule its time is not GPU time) keeps symmetric co-occurrence counts (offsets 1..window, weight 1/o)
                  over the windows the model has ALREADY trained on (the harness pushes each batch after its step).
                  It keeps sending pair samples (half co-occurring pairs from the latest batch, half unigram-random
                  pairs) with their current PPMI. The GPU adds lam * mean((E_i . E_j / scale2 - PPMI_ij)^2) on the base
                  embedding, where scale2 = c^2 from the PPMI-SVD init (E0 E0^T ~ c^2 P). If no sample is ready the
                  step skips the term (never waits).
build_lsmooth / ls_loss : candidate 2. Structured label smoothing: the target's merge relatives (BPE parents, then
                  siblings = tokens with the same left parent, by frequency) and its PPMI top neighbours share eps of
                  the target mass (half each when both exist). Tables are built once from the PPMI init statistics.
WeightAverager  : baseline bundle. EMA (or running mean) of the parameters over the last part of training; the
                  averaged weights are evaluated.
emb_lr_mult     : candidate 4. PPMI-init protection: embedding learning-rate multiplier 0 for `hold` steps, then a
                  linear ramp over `ramp` steps.
"""
import multiprocessing as mp, queue
import torch

def _worker(V, window, pairs, warm, inq, outq, seed):
    import numpy as np
    C = np.zeros((V, V), np.float32); r = np.zeros(V, np.float64); tot = 0.0; n = 0
    rng = np.random.default_rng(seed)
    while True:
        a = inq.get()
        if a is None: return
        a = np.asarray(a, dtype=np.int64)
        for o in range(1, window + 1):
            x, y = a[:, :-o].ravel(), a[:, o:].ravel(); w = 1.0 / o
            np.add.at(C, (x, y), np.float32(w)); np.add.at(C, (y, x), np.float32(w))
            np.add.at(r, x, w); np.add.at(r, y, w); tot += 2 * w * x.size
        n += 1
        if n < warm: continue
        P = pairs // 2; Bn, Tn = a.shape
        o = rng.integers(1, window + 1, P); b = rng.integers(0, Bn, P); t = rng.integers(0, Tn - o)
        i = np.concatenate([a[b, t], a.ravel()[rng.integers(0, a.size, P)]])
        j = np.concatenate([a[b, t + o], a.ravel()[rng.integers(0, a.size, P)]])
        c = C[i, j].astype(np.float64)
        tgt = np.where(c > 0, np.log(np.maximum(c, 1e-30) * tot / np.maximum(r[i] * r[j], 1e-30)), 0.0)
        try: outq.put_nowait((i, j, np.maximum(tgt, 0.0).astype(np.float32)))
        except queue.Full: pass

def ppmi_sample_reference(windows, V, window, i, j):
    """Pure-torch PPMI for given pairs from a list of [B,T+1] windows (CPU check of the worker)."""
    C = torch.zeros(V, V, dtype=torch.float64)
    for a in windows:
        a = torch.as_tensor(a, dtype=torch.long)
        for o in range(1, window + 1):
            x, y = a[:, :-o].reshape(-1), a[:, o:].reshape(-1)
            C.index_put_((x, y), torch.full_like(x, 1.0 / o, dtype=torch.float64), accumulate=True)
            C.index_put_((y, x), torch.full_like(x, 1.0 / o, dtype=torch.float64), accumulate=True)
    r = C.sum(1); tot = C.sum(); c = C[i, j]
    t = torch.where(c > 0, torch.log(c.clamp(min=1e-30) * tot / (r[i] * r[j]).clamp(min=1e-30)), torch.zeros_like(c))
    return t.clamp(min=0)

class OnlinePPMI:
    def __init__(s, V, lam, scale2, window=4, pairs=4096, warm=20, seed=0, qsize=256):
        ctx = mp.get_context("spawn")
        s.inq, s.outq = ctx.Queue(maxsize=qsize), ctx.Queue(maxsize=4)
        s.proc = ctx.Process(target=_worker, args=(V, window, pairs, warm, s.inq, s.outq, seed), daemon=True); s.proc.start()
        s.lam, s.scale2, s.dropped, s.used, s.skipped = lam, scale2, 0, 0, 0

    def push(s, a):
        try: s.inq.put_nowait(a)
        except queue.Full: s.dropped += 1

    def get(s, block=False, timeout=None):
        try: return s.outq.get(block, timeout)
        except queue.Empty: return None

    def loss(s, E, sample=None):
        sample = sample if sample is not None else s.get()
        if sample is None: s.skipped += 1; return None
        i, j, t = (torch.as_tensor(v).to(E.device, non_blocking=True) for v in sample)
        pred = (E[i].float() * E[j].float()).sum(-1) / s.scale2
        s.used += 1
        return s.lam * (pred - t).pow(2).mean()

    def close(s):
        try: s.inq.put(None, timeout=5)
        except Exception: pass
        s.proc.join(timeout=10)
        if s.proc.is_alive(): s.proc.terminate()

def build_lsmooth(V, tri, nbr_idx, nbr_val, unigram, k_merge=4, k_ppmi=4):
    """-> (idx [V, k_merge + k_ppmi] long, w [V, K] float); rows sum to 1, or 0 for tokens with no relatives."""
    L, R = [-1] * V, [-1] * V
    for c, a, b in tri: L[c], R[c] = a, b
    kids = {}
    for c in range(V):
        if L[c] >= 0: kids.setdefault(L[c], []).append(c)
    uni = [float(u) for u in unigram]; ni, nv = nbr_idx.tolist(), nbr_val.tolist()
    K = k_merge + k_ppmi; idx = torch.zeros(V, K, dtype=torch.long); w = torch.zeros(V, K)
    for v in range(V):
        rel = []
        if L[v] >= 0:
            rel = [L[v], R[v]] + sorted((c for c in kids.get(L[v], []) if c != v), key=lambda c: -uni[c])
        seen, m = {v}, []
        for c in rel:
            if c not in seen: seen.add(c); m.append(c)
        m = m[:k_merge]
        p = [j for j, val in zip(ni[v], nv[v]) if val > 0 and j not in seen][:k_ppmi]
        gm = (0.5 if p else 1.0) if m else 0.0; gp = (0.5 if m else 1.0) if p else 0.0
        for n_, c in enumerate(m): idx[v, n_] = c; w[v, n_] = gm / len(m)
        for n_, c in enumerate(p): idx[v, k_merge + n_] = c; w[v, k_merge + n_] = gp / len(p)
    return idx, w

def ls_loss(logits, y, idx, w, eps):
    """(1 - eps) CE + eps * CE against the relatives' distribution; tokens without relatives keep plain CE."""
    z = logits.float(); lse = z.logsumexp(-1)
    ce = lse - z.gather(-1, y.unsqueeze(-1)).squeeze(-1)
    I, W = idx[y], w[y]
    ls = (W * (lse.unsqueeze(-1) - z.gather(-1, I))).sum(-1)
    has = (W.sum(-1) > 0).to(z.dtype)
    return ((1 - eps * has) * ce + eps * ls).mean()

class WeightAverager:
    def __init__(s, params, mode="ema", decay=0.999):
        s.p = [p for p in params if p.requires_grad]; s.mode, s.decay, s.avg, s.n = mode, decay, None, 0

    @torch.no_grad()
    def update(s):
        s.n += 1
        if s.avg is None: s.avg = [p.detach().float().clone() for p in s.p]; return
        wt = (1 - s.decay) if s.mode == "ema" else 1.0 / s.n
        torch._foreach_lerp_(s.avg, [p.detach().float() for p in s.p], wt)

    @torch.no_grad()
    def copy_to(s):
        for p, a in zip(s.p, s.avg): p.copy_(a.to(p.dtype))

def emb_lr_mult(step, hold, ramp):
    if step < hold: return 0.0
    return 1.0 if ramp <= 0 else min(1.0, (step - hold + 1) / ramp)


# ---- R9 3판: 얕은 층 머리로 배울 토큰 고르기 (token selection) ------------------------------------------
def token_weights(mode, f, lf, ls, shape, x=0.3, y=0.1, warm=0.1, alpha=0.1):
    """Per-token loss weights (0/1), flattened like lf. lf = final per-token CE, ls = shallow-head per-token CE (both
    detached), shape = (B, T). Before `warm` (fraction of training) every weight is 1.
      depth  (C): drop tokens with depth gain (ls - lf) in the bottom x of the batch AND final loss in the top y.
      random (D): drop the same number of tokens as `depth` would, chosen uniformly at random.
      eslm   (E): ESLM (Bal, Cevher, Muehlebach 2025, Algorithm 1) with the shallow head as the early-exit proxy and
                  the per-token loss as the risk: keep sequences whose mean proxy loss >= VaR_alpha (top 1-alpha),
                  then inside them keep tokens with proxy loss >= VaR_alpha. Keeps HIGH-loss tokens (no reference
                  model). The loss is the mean over kept tokens (paper Section 3; the CVaR-loss form is not used).
    Returns (weights, dropped fraction)."""
    w = torch.ones_like(lf)
    if mode is None or f < warm: return w, 0.0
    if mode in ("depth", "random"):
        gain = ls - lf
        m = (gain <= torch.quantile(gain, x)) & (lf >= torch.quantile(lf, 1 - y))
        if mode == "depth": w[m] = 0
        else:
            k = int(m.sum()); w[torch.randperm(lf.numel(), device=lf.device)[:k]] = 0
    elif mode == "eslm":
        sc = ls.view(shape); inst = sc.mean(1)
        keep_i = inst >= torch.quantile(inst, alpha)
        thr = torch.quantile(sc[keep_i].flatten(), alpha)
        w = (keep_i[:, None] & (sc >= thr)).to(lf.dtype).flatten()
    else: raise ValueError(mode)
    return w, 1.0 - w.mean().item()

def reasoning_eval(model, cfg):
    """Placeholder for the separate reasoning problem set (R9 3판). The source is not decided (external data is not
    allowed without the user's approval), so nothing is evaluated yet."""
    return {"status": "not configured", "why": "reasoning problem-set source not decided (QUEUE_R9.md)"}
