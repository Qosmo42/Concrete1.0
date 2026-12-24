"""FROZEN evaluation. Do not edit: see RESEARCH_PROGRAM.md, chapter 0.

Model contract: model(idx: LongTensor[B, T]) -> logits[B, T, V], where logits[:, t]
predicts token t+1 from tokens 0..t only. model.max_len is the longest input it accepts.
Token 0 is the document separator and also the start token, for both tokenizers.
The evaluator normalises the logits itself, and rejects models that see the future
or mix information between batch rows.
"""
import json, os
import numpy as np, torch
import torch.nn.functional as F

HERE = os.path.dirname(os.path.abspath(__file__))
MAIN_CHUNK, MAIN_N = 4096, 2048
LONG_CHUNK, LONG_N = 16384, 256
BUCKETS = [0, 1024, 2048, 4096, 8192, 16384]

class Codec:
    def __init__(self, kind, data_dir):
        self.kind = kind
        if kind == "byte":
            self.vocab, self.lens = 256, np.ones(256, dtype=np.int64)
        elif kind == "bpe16k":
            from tokenizers import Tokenizer
            self.tok = Tokenizer.from_file(f"{data_dir}/tokenizer.json")
            v = self.tok.get_vocab(); self.vocab = len(v)
            self.lens = np.zeros(self.vocab, dtype=np.int64)
            for s, i in v.items(): self.lens[i] = len(s)  # ByteLevel: one character per byte
            self.lens[0] = 1
        else: raise ValueError(kind)
    def encode(self, b):
        if self.kind == "byte": ids = np.frombuffer(b, dtype=np.uint8).astype(np.int64)
        else:
            a = []
            for i, p in enumerate(b.split(b"\0")):
                if i: a.append(0)
                a += self.tok.encode(p.decode("utf-8"), add_special_tokens=False).ids
            ids = np.asarray(a, dtype=np.int64)
        assert self.lens[ids].sum() == len(b), "tokenizer lost bytes"
        return ids

def chunks(stream, size, count, start=0):
    out, p = [], start
    for _ in range(count):
        e = p + size
        if e >= len(stream): raise ValueError("split too small")
        while (stream[e] & 0xC0) == 0x80: e -= 1  # never cut inside a UTF-8 character
        out.append(stream[p:e]); p = e
    return out, p

def _logp(model, idx, amp):
    with torch.autocast("cuda", dtype=torch.bfloat16, enabled=amp):
        return F.log_softmax(model(idx).float(), dim=-1)

def check_causal(model, codec, text, device, trials=8):
    """Total variation distance between predictions that must be identical. Full precision,
    on random tokens and on real text. TV catches leaks spread thinly over many tokens."""
    V = codec.vocab; T = min(model.max_len, 512); g = torch.Generator().manual_seed(1234)
    real = torch.from_numpy(codec.encode(text))
    def sample(kind):
        if kind: return torch.randint(0, V, (2, T), generator=g)
        o = torch.randint(0, len(real) - T, (2,), generator=g).tolist()
        return torch.stack([real[i:i + T] for i in o])
    for t in range(trials):
        a, b = sample(t % 2), sample(t % 2)
        c = int(torch.randint(T // 8, T - 1, (1,), generator=g))
        b[0, :c] = a[0, :c]  # row 0: same past, different future; row 1: entirely different
        with torch.no_grad():
            p, q = (_logp(model, x.to(device), False)[0, :c].exp() for x in (a, b))
            d = (.5 * (p - q).abs().sum(-1)).max().item()
        if not d < 1e-3: raise RuntimeError(f"model is not causal or mixes batch rows (distance {d:.4f} before position {c})")

def token_nll(model, seqs, device, amp, batch_tokens=8192):
    """Negative log-likelihood in nats per token. Long sequences use half-overlapping windows."""
    L = model.max_len; jobs = []
    for i, s in enumerate(seqs):
        x = np.concatenate([[0], s]); n = len(s); p = 0; scored = 0
        while scored < n:
            e = min(p + L, n); jobs.append((i, p, e, scored)); scored = e; p = e - L // 2
            if e < n: p = min(p, n - 1)
    out = [np.zeros(len(s), dtype=np.float64) for s in seqs]
    xs = [np.concatenate([[0], s]) for s in seqs]
    jobs.sort(key=lambda j: (j[2] - j[1], j[0], j[1])); k = 0
    while k < len(jobs):
        bs = max(1, batch_tokens // max(1, jobs[min(k + 63, len(jobs) - 1)][2] - jobs[min(k + 63, len(jobs) - 1)][1]))
        js = jobs[k:k + min(bs, 64)]; k += len(js); T = max(e - p for _, p, e, _ in js)
        idx = torch.zeros(len(js), T, dtype=torch.long); tgt = torch.zeros(len(js), T, dtype=torch.long)
        for r, (i, p, e, _) in enumerate(js):
            idx[r, :e - p] = torch.from_numpy(xs[i][p:e]); tgt[r, :e - p] = torch.from_numpy(xs[i][p + 1:e + 1])
        with torch.no_grad():
            nll = -_logp(model, idx.to(device), amp).gather(-1, tgt.to(device)[..., None])[..., 0]
        nll = nll.double().cpu().numpy()
        for r, (i, p, e, sc) in enumerate(js): out[i][sc:e] = nll[r, sc - p:e - p]
    return out

def evaluate(model, kind, data_dir, split="val", device="cuda", amp=True, quick=False):
    was = model.training; model.eval()
    try:
        codec = Codec(kind, data_dir)
        with open(f"{data_dir}/{split}.bytes", "rb") as f: stream = f.read()
        main, p = chunks(stream, MAIN_CHUNK, MAIN_N)
        check_causal(model, codec, b"".join(main[:4]), device)
        if quick: main = main[::16]
        nll = token_nll(model, [codec.encode(c) for c in main], device, amp)
        bits = np.array([x.sum() for x in nll]) / np.log(2); size = np.array([len(c) for c in main])
        res = dict(bpb=float(bits.sum() / size.sum()), bpb_se=float((bits / size).std(ddof=1) / len(size) ** .5),
                   chunk_bpb=(bits / size).tolist())
        if not np.isfinite(res["bpb"]): raise RuntimeError("non-finite loss")
        if not quick:
            long, _ = chunks(stream, LONG_CHUNK, LONG_N, p); ids = [codec.encode(c) for c in long]
            num, den = np.zeros(len(BUCKETS) - 1), np.zeros(len(BUCKETS) - 1)
            for i, x in zip(ids, token_nll(model, ids, device, amp)):
                ln = codec.lens[i]; b = np.searchsorted(BUCKETS, np.cumsum(ln) - ln, side="right") - 1
                np.add.at(num, b, x / np.log(2)); np.add.at(den, b, ln)
            res["long_bpb"] = {f"{BUCKETS[j]}-{BUCKETS[j+1]}": float(num[j] / den[j]) for j in range(len(num))}
        return res
    finally: model.train(was)
