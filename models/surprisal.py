"""H1 surprisal feedback (IDEAS.md): the model sees how surprised it was by each input token.

After block k, an early head (tied embedding, own norm) gives p_k(. | x<=t-1) at position t-1.
At position t the observed token x_t is known, so s_t = -log p_k(x_t) and the entropy H_{t-1}
are causal inputs for blocks k+1.. . They enter as a Fourier expansion -> linear -> residual add.

Switches for ablations:
  feedback=False : the features are zeros (same early head and FLOPs, no information)
  aux>0          : extra cross-entropy on the early head (deep supervision); 0 disables it
  detach=True    : no gradient from the feedback path into the lower blocks / early head
"""
import math, torch, torch.nn as nn, torch.nn.functional as F
from models.gpt import Block

class Model(nn.Module):
    def __init__(s, vocab, max_len, d=512, layers=8, heads=8, mult=4, emb_std=0.02, k=None,
                 feedback=True, aux=0.1, detach=False, nfreq=8):
        super().__init__(); s.max_len = max_len
        s.k = layers // 2 if k is None else k; s.feedback, s.aux, s.detach = feedback, aux, detach
        s.emb = nn.Embedding(vocab, d); s.blocks = nn.ModuleList(Block(d, heads, mult) for _ in range(layers))
        s.norm, s.enorm = nn.RMSNorm(d, eps=1e-6), nn.RMSNorm(d, eps=1e-6)
        for m in s.modules():
            if isinstance(m, nn.Linear): nn.init.normal_(m.weight, std=d ** -.5)
        nn.init.normal_(s.emb.weight, std=emb_std); s.in_scale = 1 / emb_std
        for b in s.blocks: nn.init.zeros_(b.o.weight); nn.init.zeros_(b.down.weight)
        s.register_buffer("freq", 2.0 ** torch.arange(nfreq) * math.pi / 16, persistent=False)
        s.feat = nn.Linear(3 * 2 * nfreq + 3, d, bias=False); nn.init.zeros_(s.feat.weight)
        h = d // heads // 2; f = 10000.0 ** (-torch.arange(h) / h); t = torch.outer(torch.arange(max_len), f)
        s.register_buffer("cos", t.cos(), persistent=False); s.register_buffer("sin", t.sin(), persistent=False)

    def _run(s, idx):
        x = s.emb(idx) * s.in_scale; rot = s.cos[:idx.size(1)], s.sin[:idx.size(1)]
        for b in s.blocks[:s.k]: x = b(x, rot)
        early = F.linear(s.enorm(x), s.emb.weight).float()             # [B,T,V] predicts t+1
        lp = F.log_softmax(early, -1)
        src = lp.detach() if s.detach else lp
        sur = -src[:, :-1].gather(-1, idx[:, 1:, None])[..., 0]         # surprise of x_t, t>=1
        ent = -(src[:, :-1].exp() * src[:, :-1]).sum(-1)               # entropy of p_k at t-1
        z = torch.zeros_like(sur[:, :1])
        sur, ent = torch.cat([z, sur], 1), torch.cat([z, ent], 1)      # position 0 has no past
        if not s.feedback: sur, ent = torch.zeros_like(sur), torch.zeros_like(ent)
        u = torch.stack([sur, ent, sur - ent], -1)                    # [B,T,3]
        a = u[..., None] * s.freq                                     # [B,T,3,F]
        f = torch.cat([a.sin().flatten(-2), a.cos().flatten(-2), u / 10], -1)
        x = x + s.feat(f.to(x.dtype))
        for b in s.blocks[s.k:]: x = b(x, rot)
        return F.linear(s.norm(x), s.emb.weight), early

    def forward(s, idx): return s._run(idx)[0]

    def loss(s, x, y):
        logits, early = s._run(x)
        l = F.cross_entropy(logits.float().flatten(0, 1), y.flatten())
        if s.aux: l = l + s.aux * F.cross_entropy(early.flatten(0, 1), y.flatten())
        return l
