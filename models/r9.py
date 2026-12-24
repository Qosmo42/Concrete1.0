"""Round 9 model (R9_CANDIDATES.md 2판) on top of r6 (re-injection + merge-tree embeddings + value residual).

mlp="relu2"     : baseline bundle. 2-GEMM squared-ReLU MLP with hidden 1.5x the SwiGLU hidden (same parameters).
out_couple=True : candidate 3 (G6). Merge-tree logit coupling: z'_v = z_v + a_v * min(z_L(v), z_R(v)) for every merged
                  token v with BPE parents (L, R); a_v learned per token, init 0 (starts as the plain head).
out_tree=True   : candidate 3 (hierarchical variant). Prefix-tree normalisation over the left-parent tree
                  (parent(v) = L(v), roots = unmerged tokens). Every node a holds a softmax over {stop at a} U children(a);
                  log P(v) = sum over the path of (z_c - lse_parent(c)) + (z_v + s_v - lse_v). Exactly normalised.
                  Training uses tree_ce (only the target's path is gathered); eval-mode forward returns the full
                  log P (the evaluator's log_softmax leaves it unchanged). Same head GEMM as before (no cost cut).
prior_r=r       : candidate 6 (S4). PPMI attention prior: q/k get r extra fixed dims, f_t = PPMI-SVD vector of token t
                  (set by the harness from the PPMI init via set_prior), q side scaled by a learned per-layer,
                  per-head gain. v is zero-padded and the output sliced, so the value path is unchanged.
features(idx)   : (normed hidden, tied table, output bias) for the fused head + CE (fastops.fused_linear_ce).
shead=k         : R9 3판 candidate "얕은 층 머리로 배울 토큰 고르기". An observe-only early-exit head after block k:
                  logits_s = (sh_proj(sh_norm(x_k.detach()))) @ E.detach()^T (+ detached output bias). The input and the
                  tied table are detached, so the head never changes the main model (B == A at equal bytes); only its
                  own d x d map (tuned-lens style, identity init) and norm learn (shead_train=True). forward_sel(idx)
                  returns (final logits, shallow logits) for the harness's token selection (train.py tsel).
All extras act per position, so the model stays causal.
"""
import torch, torch.nn as nn, torch.nn.functional as F
from models import r6, mergeemb
from models.gpt import rms, rotate

class Model(r6.Model):
    def __init__(s, vocab, max_len, mlp="swiglu", out_couple=False, out_tree=False, prior_r=0, shead=0, shead_train=True, **kw):
        super().__init__(vocab, max_len, **kw); d = s.emb.weight.size(1); s.mlp = mlp
        s.out_couple, s.out_tree, s.prior_r = out_couple, out_tree, prior_r
        if mlp == "relu2":
            for b in s.blocks:
                h2 = b.down.in_features * 3 // 2
                b.up, b.down = nn.Linear(d, h2, bias=False), nn.Linear(h2, d, bias=False)
                nn.init.normal_(b.up.weight, std=d ** -.5); nn.init.zeros_(b.down.weight)
        if out_couple or out_tree:
            L = torch.full((vocab,), -1, dtype=torch.long); R = L.clone()
            for c, a, b_ in mergeemb.merge_parents(vocab): L[c], R[c] = a, b_
        if out_couple:
            m = L >= 0
            s.register_buffer("cp_idx", m.nonzero().squeeze(1), persistent=False)
            s.register_buffer("cp_l", L[m], persistent=False); s.register_buffer("cp_r", R[m], persistent=False)
            s.couple_a = nn.Parameter(torch.zeros(int(m.sum())))           # 1-D -> AdamW
        if out_tree:
            s.tree_stop = nn.Parameter(torch.zeros(vocab))                   # learned stop bias s_v, 1-D -> AdamW
            depth = torch.zeros(vocab, dtype=torch.long)
            for v in range(vocab):
                if L[v] >= 0: depth[v] = depth[L[v]] + 1                     # L(v) < v (checked in merge_parents)
            child = (L >= 0).nonzero().squeeze(1)
            s.register_buffer("t_par", L.clone(), persistent=False)                     # -1 for roots
            s.register_buffer("t_child", child, persistent=False)
            s.register_buffer("t_child_par", L[child], persistent=False)
            s.register_buffer("t_roots", (L < 0).nonzero().squeeze(1), persistent=False)
            D = int(depth.max()) + 1; anc = torch.zeros(vocab, D, dtype=torch.long); msk = torch.zeros(vocab, D)
            for v in range(vocab):                                           # path root-level .. v
                p, u = [], v
                while u >= 0: p.append(u); u = int(L[u])
                p.reverse(); anc[v, :len(p)] = torch.tensor(p); msk[v, :len(p)] = 1
            s.register_buffer("t_anc", anc, persistent=False); s.register_buffer("t_msk", msk, persistent=False)
            s.t_levels = []
            for k in range(1, D):
                nodes = (depth == k).nonzero().squeeze(1)
                s.register_buffer(f"t_lv{k}n", nodes, persistent=False); s.register_buffer(f"t_lv{k}p", L[nodes], persistent=False)
                s.t_levels.append(k)
        if prior_r:
            H = s.blocks[0].h; hd = d // H
            s.register_buffer("prior", torch.zeros(vocab, prior_r))          # filled by set_prior (PPMI init)
            s.prior_g = nn.Parameter(torch.full((len(s.blocks) * H,), float(hd) ** .5))   # 1-D -> AdamW (not Muon)
        s._prior_set = False
        s.shead, s.shead_train = shead, shead_train
        if shead:
            assert 1 <= shead < len(s.blocks), "shead must tap an inner block"
            s.sh_norm = nn.RMSNorm(d, eps=1e-6); s.sh_proj = nn.Linear(d, d, bias=False)
            nn.init.eye_(s.sh_proj.weight)
            if not shead_train:
                for p_ in (*s.sh_norm.parameters(), s.sh_proj.weight): p_.requires_grad_(False)

    # ---- candidate 6 -------------------------------------------------------------------------------
    @torch.no_grad()
    def set_prior(s, E0):
        f = E0[:, :s.prior_r].float()
        s.prior.copy_(f / f.norm(dim=1).mean().clamp(min=1e-8)); s._prior_set = True

    # ---- blocks ------------------------------------------------------------------------------------
    def block(s, i, b, x, rot, v1, f=None):
        B, T, D = x.shape; H = b.h; hd = D // H
        q, k, v = b.qkv(b.n1(x)).view(B, T, 3, H, hd).permute(2, 0, 3, 1, 4)
        if s.vres:
            if v1 is None: v1 = v
            else: v = v + s.vres_lam[i].to(v.dtype) * v1
        q, k = rotate(rms(q), rot), rotate(rms(k), rot); q = q * (b.qs / hd ** .5).to(q.dtype)
        q, k = q.to(v.dtype), k.to(v.dtype)
        if f is None:
            y = F.scaled_dot_product_attention(q, k, v, is_causal=True)
        else:
            fe = f.unsqueeze(1).to(v.dtype)                                    # B,1,T,r
            g = s.prior_g.view(-1, H)[i].view(1, H, 1, 1).to(v.dtype)
            q = torch.cat([q, (g * fe).expand(B, H, T, -1)], -1)
            k = torch.cat([k, fe.expand(B, H, T, -1)], -1)
            y = F.scaled_dot_product_attention(q, k, F.pad(v, (0, s.prior_r)), is_causal=True, scale=hd ** -.5)[..., :hd]
        x = x + b.o(y.transpose(1, 2).reshape(B, T, D))
        if s.mlp == "relu2":
            return x + b.down(F.relu(b.up(b.n2(x))).square()), v1
        a, c = b.up(b.n2(x)).chunk(2, -1)
        return x + b.down(F.silu(a) * c), v1

    def trunk(s, idx, tap=False):
        E = s.table(); e = F.embedding(idx, E) * s.in_scale
        if s.S:
            h2, h3 = s.hashes(idx); e = e + (s.ng2_emb(h2) + s.ng3_emb(h3)) * s.in_scale
        f = s.prior[idx] if s.prior_r else None
        x = e; rot = s.cos[:idx.size(1)], s.sin[:idx.size(1)]; v1 = None; xs = None
        for i, b in enumerate(s.blocks):
            if i == s.reinject: x = x + s.wr(e)
            x, v1 = s.block(i, b, x, rot, v1, f)
            if tap and i == s.shead - 1: xs = x
        return (s.norm(x), E, xs) if tap else (s.norm(x), E)

    def features(s, idx):
        h, E = s.trunk(idx); return h, E, s.out_bias_emb

    def forward_sel(s, idx):
        """(final logits, shallow-head logits); the shallow path is cut off from the main model's gradients."""
        h, E, xs = s.trunk(idx, tap=True); z = F.linear(h, E, s.out_bias_emb)
        if s.out_couple: z = s.couple(z)
        b = s.out_bias_emb.detach() if s.out_bias_emb is not None else None
        with torch.set_grad_enabled(torch.is_grad_enabled() and s.shead_train):
            zs = F.linear(s.sh_proj(s.sh_norm(xs.detach())), E.detach(), b)
        return z, zs

    def forward(s, idx):
        h, E = s.trunk(idx); z = F.linear(h, E, s.out_bias_emb)
        if s.out_couple: z = s.couple(z)
        if s.out_tree and not s.training: return s.tree_logp(z.float())
        return z

    # ---- candidate 3: merge-tree logit coupling ---------------------------------------------------
    def couple(s, z):
        add = torch.minimum(z.index_select(-1, s.cp_l), z.index_select(-1, s.cp_r)) * s.couple_a.to(z.dtype)
        return z.index_add(-1, s.cp_idx, add)

    # ---- candidate 3: prefix-tree normalisation --------------------------------------------------
    def tree_lse(s, z):
        m = z.amax(-1, keepdim=True); e = (z - m).exp()
        S = (e * s.tree_stop.exp()).index_add(-1, s.t_child_par, e.index_select(-1, s.t_child))
        sroot = e.index_select(-1, s.t_roots).sum(-1, keepdim=True)
        return m + S.log(), m + sroot.log()

    def tree_ce(s, z, y):
        """mean -log P(y) under the prefix tree; z [..., V] float logits, y [...]."""
        z = z.float(); lse, lroot = s.tree_lse(z)
        anc, msk = s.t_anc[y], s.t_msk[y]                                     # [..., D]
        par = s.t_par[anc]
        lp = torch.where(par >= 0, lse.gather(-1, par.clamp(min=0)), lroot.expand_as(par).to(lse.dtype))
        edge = ((z.gather(-1, anc) - lp) * msk).sum(-1)
        yy = y.unsqueeze(-1)
        stop = (z.gather(-1, yy) - lse.gather(-1, yy)).squeeze(-1) + s.tree_stop[y]
        return -(edge + stop).mean()

    def tree_logp(s, z):
        lse, lroot = s.tree_lse(z)
        pl = torch.where(s.t_par >= 0, lse.index_select(-1, s.t_par.clamp(min=0)), lroot.expand_as(z))
        cum = z - pl                                                          # edge term into every node
        for k in s.t_levels:                                                  # add the parent's path sum, by depth
            n, p = getattr(s, f"t_lv{k}n"), getattr(s, f"t_lv{k}p")
            cum = cum.index_copy(-1, n, cum.index_select(-1, n) + cum.index_select(-1, p))
        return cum + z + s.tree_stop - lse
