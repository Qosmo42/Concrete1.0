"""Spectral (PPMI-SVD) initialisation of the tied embedding (round 7, new direction).

Bigram co-occurrence (left and right neighbour) over the first `frac` of the model's own training
windows (same Batches order/seed; CPU-rule: only tokens the model trains on), PPMI on GPU, rank-d
randomized SVD, E0 = U sqrt(S) rescaled to the model's embedding std. Returns elapsed seconds,
which the harness adds to GPU time.
"""
import time, numpy as np, torch
from teacher import training_windows

@torch.no_grad()
def ppmi_embedding(data, steps, vocab, d, std, frac=0.1, window=1, full=False, topk=8):
    """full=True (round 9) returns a dict with E, secs, the PPMI top-k neighbours (diagonal excluded), the
    init scale c (E0 E0^T ~ c^2 P) and unigram counts of the same windows, all inside the timed region."""
    t0 = time.time(); T = data.T; uni = torch.zeros(vocab, device="cuda")
    starts = training_windows(data, max(1, int(steps * frac)))
    C = torch.zeros(vocab * vocab, dtype=torch.float32, device="cuda")
    for i in range(0, len(starts), 2048):
        w = torch.from_numpy(np.stack([data.d[s:s + T + 1] for s in starts[i:i + 2048]]).astype(np.int64)).cuda()
        for o in range(1, window + 1):                                  # offsets 1..window, weight 1/o
            a, b = w[:, :-o].reshape(-1), w[:, o:].reshape(-1)
            C += torch.bincount(a * vocab + b, minlength=vocab * vocab).float() / o
        if full: uni += torch.bincount(w[:, :-1].reshape(-1), minlength=vocab).float()
    C = C.view(vocab, vocab); C = C + C.T                                   # left + right context
    tot = C.sum(); r = C.sum(1, keepdim=True); c = C.sum(0, keepdim=True)
    P = torch.log(C * tot / (r * c).clamp(min=1)).clamp(min=0)              # PPMI
    P[C == 0] = 0; del C
    if full:
        dg = P.diagonal().clone(); P.diagonal().zero_(); nv, ni = torch.topk(P, topk, dim=1); P.diagonal().copy_(dg)
    U, S, _ = torch.svd_lowrank(P, q=d, niter=2); del P
    E = U * S.sqrt(); c = std / E.std(); E = E * c
    torch.cuda.synchronize()
    if full: return dict(E=E, secs=time.time() - t0, nbr_idx=ni.cpu(), nbr_val=nv.cpu(), scale=float(c), unigram=uni.cpu())
    return E, time.time() - t0


@torch.no_grad()
def bigram_warm(data, steps, model, frac=0.1):
    """Round 8 'closed-form bigram warm start'. With zero-init block outputs, the untrained model's
    logits are norm(e + W_r e) . E^T (e = scaled tied embedding, W_r = re-injection map). Fit W_r by
    least squares so that these logits approximate the *directional* next-token PPMI of the model's own
    first `frac` training windows: per token x, h_x = argmin |E h - PPMI(x, .)| (normal equations), then
    W_r = argmin sum_x n_x |e_x + W_r e_x - c h_x|^2 (frequency weighted, c matches rms). Time is returned
    and counted as GPU time. Prints first-window CE before/after as a sanity check."""
    t0 = time.time(); T = data.T; V = model.emb.weight.size(0)
    starts = training_windows(data, max(1, int(steps * frac)))
    C = torch.zeros(V * V, dtype=torch.float32, device="cuda")
    for i in range(0, len(starts), 2048):
        w = torch.from_numpy(np.stack([data.d[s:s + T + 1] for s in starts[i:i + 2048]]).astype(np.int64)).cuda()
        C += torch.bincount(w[:, :-1].reshape(-1) * V + w[:, 1:].reshape(-1), minlength=V * V).float()
    C = C.view(V, V); n = C.sum(1); tot = C.sum(); col = C.sum(0)
    P = torch.log(C * tot / (n[:, None] * col[None, :]).clamp(min=1)).clamp(min=0); P[C == 0] = 0; del C
    E = model.table().float()                                     # V x d, effective tied table
    G = E.T @ E + 1e-6 * torch.eye(E.size(1), device="cuda")
    H = torch.linalg.solve(G, (P @ E).T).T; del P                # V x d targets (direction of desired residual)
    e = E * model.in_scale
    H = H / H.pow(2).mean(1, keepdim=True).sqrt().clamp(min=1e-8) * e.pow(2).mean(1, keepdim=True).sqrt()
    wt = (n + 1).sqrt()[:, None]                                 # frequency weighting (sqrt counts)
    A, Y = e * wt, (H - e) * wt
    Wt = torch.linalg.lstsq(A, Y).solution                       # d x d, e @ Wt ~ H - e
    def ce(Wm):
        w = torch.from_numpy(np.stack([data.d[s:s + T + 1] for s in starts[:64]]).astype(np.int64)).cuda()
        x = e[w[:, :-1]]; x = x + x @ Wm
        z = model.norm(x) @ E.T
        return torch.nn.functional.cross_entropy(z.reshape(-1, V), w[:, 1:].reshape(-1)).item()
    before = ce(torch.zeros_like(Wt)); after = ce(Wt)
    model.wr.weight.copy_(Wt.T.to(model.wr.weight.dtype))
    torch.cuda.synchronize(); dt = time.time() - t0
    print(f"init: bigram warm start CE {before:.3f} -> {after:.3f} (nats/token)", flush=True)
    return dt
