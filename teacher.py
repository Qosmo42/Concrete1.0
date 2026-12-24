"""CPU n-gram teacher (user-approved CPU rule, RESEARCH_PROGRAM.md chapter 1).

build_bigram_topk counts bigrams over exactly the windows the GPU model will train on (same Batches
order, same seed, same number of steps), keeps the top-k next tokens per context token and returns
(ids [V,k], probs [V,k]) with probs renormalised over the kept k. The wall time of this step is
returned and must be counted as GPU time (the GPU idles meanwhile).

Loss term (train.py): lam(f) * mean_t( -sum_k q_k(x_t) * log p_model(id_k | x<=t) ),
lam(f) = lam0 * max(0, 1 - f / until), f = fraction of training done.
"""
import time, numpy as np, torch

def training_windows(data, steps):
    """Start offsets of every window data.get(0..steps-1) will use (same logic as Batches.get)."""
    starts = np.empty(steps * data.B, dtype=np.int64); ep_cur = -1
    for j in range(steps * data.B):
        ep, k = divmod(j, data.n)
        if ep != ep_cur:
            r = np.random.default_rng([data.seed, ep]); perm = r.permutation(data.n); off = int(r.integers(data.T)); ep_cur = ep
        starts[j] = int(perm[k]) * data.T + off
    return starts

def build_bigram_topk(data, steps, vocab, k=32):
    t0 = time.time(); T = data.T
    starts = training_windows(data, steps)
    counts = np.zeros(vocab * vocab, dtype=np.int64)
    for i in range(0, len(starts), 4096):                       # chunks keep memory small
        w = np.stack([data.d[s:s + T + 1] for s in starts[i:i + 4096]]).astype(np.int64)
        counts += np.bincount((w[:, :-1] * vocab + w[:, 1:]).ravel(), minlength=vocab * vocab)
    counts = counts.reshape(vocab, vocab)
    ids = np.argpartition(-counts, k, axis=1)[:, :k]
    c = np.take_along_axis(counts, ids, 1).astype(np.float64)
    probs = c / np.maximum(c.sum(1, keepdims=True), 1)
    n_tokens = int(len(starts) * (T + 1))
    return torch.from_numpy(ids), torch.from_numpy(probs).float(), time.time() - t0, n_tokens

def teacher_loss(logits, x, ids, probs):
    """-sum_k q_k log p(id_k), averaged over positions. logits [B,T,V] (float), x [B,T]."""
    logp = torch.log_softmax(logits, -1)
    tid, tq = ids[x], probs[x]                                  # [B,T,k]
    return -(tq * logp.gather(-1, tid)).sum(-1).mean()
