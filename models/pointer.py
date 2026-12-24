"""H2 strong form, diagnosis 1: attention-free model whose only long-range mixing is a sparse
pointer to positions chosen by exact suffix match (not learned).

For each n in ns, q_n(t) = j_n(t) + 1 where j_n(t) < t is the latest earlier end of the n-token
suffix ending at t (q_n(t) <= t, so causal). Each block mixes
  local : causal depthwise conv (width 8) with a SiLU gate
  pointer: values v = W_v h gathered at q_n(t); combined with softmax over n of
           (W_q h_t . W_k h_{q_n}) / sqrt(d) + b_n   (content=True)  or  learned per-n weights (content=False)
The candidate-token input feature of models/copyfeat.py is kept (it gave -0.08 bpb in p1_copy_noattn).
pointer=False reduces this to models/copyfeat.py with attn=False.
Diagnosis 3: ks gives several latest matches per suffix length (fuzzier recall via content scores).
Diagnosis 2: ema=True adds a per-channel learned-decay EMA (long causal convolution via FFT) to the
local mixer, for fuzzy long context; cand=False removes the candidate-token input feature.
"""
import torch, torch.nn as nn, torch.nn.functional as F

P = 0x9E3779B97F4A7C15 - (1 << 64)

@torch.no_grad()
def suffix_positions(idx, ns, ks=None):
    """-> pos [B,T,sum(ks)]: q = j+1 for the ks[i] latest earlier matches of suffix length ns[i], -1 if none."""
    ks = ks or [1] * len(ns)
    B, T = idx.shape; dev = idx.device; x = idx.long() + 1
    pos = torch.arange(T, device=dev); before = pos[None, :] < pos[:, None]
    h = torch.zeros_like(x); out = []; done = 0
    for n, k in zip(ns, ks):
        while done < n: h = h * P + F.pad(x, (done, 0))[:, :T]; done += 1
        valid = pos >= n - 1
        eq = (h[:, :, None] == h[:, None, :]) & before & valid[None, None, :] & valid[None, :, None]
        j = torch.where(eq, pos, -1)
        j = j.amax(-1, keepdim=True) if k == 1 else j.topk(k, -1).values      # latest first
        out.append(torch.where(j >= 0, j + 1, -1))
    return torch.cat(out, -1)

class Take(torch.autograd.Function):
    """z[flat] with an index_add_ backward (the default advanced-indexing backward sorts and was
    90 ms of a 209 ms step)."""
    @staticmethod
    def forward(ctx, z, flat):
        ctx.save_for_backward(flat); ctx.n = z.size(0); return z[flat]
    @staticmethod
    def backward(ctx, g):
        flat, = ctx.saved_tensors
        return torch.zeros(ctx.n, g.size(-1), device=g.device).index_add_(0, flat, g.float()).to(g.dtype), None

class PBlock(nn.Module):
    def __init__(s, d, mult, N, content, pointer, ema=False, width=8):
        super().__init__(); hid = int(d * mult * 2 / 3 + 63) // 64 * 64; s.content, s.pointer, s.ema = content, pointer, ema
        if ema: s.decay = nn.Parameter(torch.linspace(-6, 3, d))   # lambda = sigmoid(decay)**(1/32): init spans ~6..~660 tokens; 1-D -> AdamW
        s.n1, s.n2 = nn.RMSNorm(d, eps=1e-6), nn.RMSNorm(d, eps=1e-6)
        s.inp, s.o = nn.Linear(d, 2 * d, bias=False), nn.Linear(d, d, bias=False)
        s.conv = nn.Conv1d(d, d, width, groups=d, padding=width - 1)
        if pointer:
            s.v = nn.Linear(d, d, bias=False); s.po = nn.Linear(d, d, bias=False)
            if content: s.q, s.k = nn.Linear(d, d // 4, bias=False), nn.Linear(d, d // 4, bias=False)
            s.nbias = nn.Parameter(torch.zeros(N))
        s.up, s.down = nn.Linear(d, 2 * hid, bias=False), nn.Linear(hid, d, bias=False)
    def forward(s, x, ptr):
        B, T, D = x.shape; h = s.n1(x); a, g = s.inp(h).chunk(2, -1)
        a = s.conv(a.transpose(1, 2))[..., :T].transpose(1, 2)
        if s.ema:
            lam = torch.sigmoid(s.decay.float()) ** (1 / 32)   # per-step decay
            k = (1 - lam)[:, None] * lam[:, None] ** torch.arange(T, device=x.device)   # [D,T]
            n = 2 * T; af = torch.fft.rfft(a.float().transpose(1, 2), n); kf = torch.fft.rfft(k, n)
            a = a + torch.fft.irfft(af * kf, n)[..., :T].transpose(1, 2).to(a.dtype)
        x = x + s.o(a * F.silu(g))
        if s.pointer:
            pos, hit = ptr; N = pos.size(-1); flat = (pos.clamp(min=0) + T * torch.arange(B, device=x.device)[:, None, None]).flatten()
            take = lambda z: Take.apply(z.reshape(B * T, -1), flat).view(B, T, N, -1)
            vv = take(s.v(h))                                                    # [B,T,N,D]
            sc = s.nbias.expand(B, T, N)
            if s.content:
                kk = take(s.k(h)); sc = sc + (s.q(h)[:, :, None] * kk).sum(-1) / kk.size(-1) ** .5
            sc = sc.float().masked_fill(~hit, -1e4)
            w = torch.softmax(torch.cat([sc, torch.zeros_like(sc[..., :1])], -1), -1)[..., :N]  # null slot
            x = x + s.po((w.to(vv.dtype)[..., None] * vv).sum(2))
        u, v = s.up(s.n2(x)).chunk(2, -1)
        return x + s.down(F.silu(u) * v)

class Model(nn.Module):
    def __init__(s, vocab, max_len, d=512, layers=8, heads=8, mult=4, emb_std=0.02,
                 ns=(1, 2, 3, 4, 6, 8, 12, 16), content=True, pointer=True, ema=False, cand=True, ks=None):
        super().__init__(); s.max_len = max_len; s.ns = tuple(ns); s.ks = list(ks or [1] * len(ns)); s.cand = cand
        N = sum(s.ks); s.first = [sum(s.ks[:i]) for i in range(len(ns))]   # slot of the latest match per n
        s.emb = nn.Embedding(vocab, d)
        s.blocks = nn.ModuleList(PBlock(d, mult, N, content, pointer, ema) for _ in range(layers))
        s.norm = nn.RMSNorm(d, eps=1e-6)
        s.cand_emb = nn.Embedding(vocab, d); s.found_emb = nn.Embedding(2 ** len(ns), d)
        s.emb_gate = nn.Parameter(torch.zeros(N, d))
        for m in s.modules():
            if isinstance(m, nn.Linear): nn.init.normal_(m.weight, std=d ** -.5)
        nn.init.normal_(s.emb.weight, std=emb_std); s.in_scale = 1 / emb_std
        nn.init.normal_(s.cand_emb.weight, std=emb_std); nn.init.zeros_(s.found_emb.weight)
        for b in s.blocks:
            nn.init.zeros_(b.o.weight); nn.init.zeros_(b.down.weight)
            if pointer: nn.init.zeros_(b.po.weight)

    def forward(s, idx):
        pos = suffix_positions(idx, s.ns, s.ks); hit = pos >= 0
        cand = idx.gather(1, pos.clamp(min=0).flatten(1)).view_as(pos)
        x = s.emb(idx) * s.in_scale
        if s.cand:
            x = x + (s.cand_emb(cand) * s.in_scale * hit[..., None] * s.emb_gate).sum(2)
            x = x + s.found_emb((hit[..., s.first].long() << torch.arange(len(s.ns), device=idx.device)).sum(-1))
        for b in s.blocks: x = b(x, (pos, hit))
        return F.linear(s.norm(x), s.emb.weight)
