"""
MiniGPT: a small decoder-only Transformer, written out step by step.

Data flow for a batch of token IDs `idx` with shape (B, T):

    idx (B,T)
      │  token embedding      : look up a learned vector for every token ID
      │  + position embedding : add a learned vector for every position 0..T-1
      ▼
    x (B,T,C)                  C = n_embd
      │  N x TransformerBlock:
      │     x = x + Attention(LayerNorm(x))     tokens exchange information
      │     x = x + FeedForward(LayerNorm(x))   each token "thinks" on its own
      ▼
    LayerNorm -> Linear (C -> vocab_size)
      ▼
    logits (B,T,V)             a score for every possible next token

Training: cross-entropy between logits[:, t] and the true token at t+1.
Inference: softmax(logits[:, -1]) is the probability of the next token.

All weights start as small random numbers (see `_init_weights`). Nothing
is downloaded and no pretrained checkpoint is ever loaded by this class.
"""

from __future__ import annotations

import math
from dataclasses import asdict

import torch
import torch.nn as nn
import torch.nn.functional as F

from ..config import ModelConfig


class CausalSelfAttention(nn.Module):
    """
    Multi-head causal self-attention.

    For every token we compute three vectors from its embedding x:
        query q = x Wq   "what am I looking for?"
        key   k = x Wk   "what do I contain?"
        value v = x Wv   "what do I pass on if selected?"

    Attention(Q, K, V) = softmax( Q K^T / sqrt(d_head) + mask ) V

    The causal mask sets scores for FUTURE positions to -inf so that after
    softmax they get weight 0: token t may only look at tokens 0..t.
    Without the mask the model could "cheat" by reading the answer.

    Multi-head: the C dimensions are split into n_head independent heads,
    so different heads can learn different relationships (e.g. one head
    copies numbers, another tracks who is speaking).
    """

    def __init__(self, cfg: ModelConfig) -> None:
        super().__init__()
        self.n_head = cfg.n_head
        self.head_dim = cfg.n_embd // cfg.n_head
        # one Linear computes q, k and v together (3 * C outputs) for speed
        self.qkv = nn.Linear(cfg.n_embd, 3 * cfg.n_embd, bias=cfg.bias)
        self.proj = nn.Linear(cfg.n_embd, cfg.n_embd, bias=cfg.bias)
        self.proj.is_residual_proj = True  # type: ignore[attr-defined]
        self.attn_dropout = nn.Dropout(cfg.dropout)
        self.resid_dropout = nn.Dropout(cfg.dropout)
        # lower-triangular matrix of ones: mask[i, j] = 1 if j <= i
        mask = torch.tril(torch.ones(cfg.block_size, cfg.block_size, dtype=torch.bool))
        self.register_buffer("causal_mask", mask.view(1, 1, cfg.block_size, cfg.block_size), persistent=False)

    def forward(self, x: torch.Tensor, return_attention: bool = False):
        B, T, C = x.shape
        q, k, v = self.qkv(x).split(C, dim=2)
        # (B, T, C) -> (B, n_head, T, head_dim)
        q = q.view(B, T, self.n_head, self.head_dim).transpose(1, 2)
        k = k.view(B, T, self.n_head, self.head_dim).transpose(1, 2)
        v = v.view(B, T, self.n_head, self.head_dim).transpose(1, 2)

        # similarity of every query with every key: (B, h, T, T)
        scores = (q @ k.transpose(-2, -1)) / math.sqrt(self.head_dim)
        scores = scores.masked_fill(~self.causal_mask[:, :, :T, :T], float("-inf"))
        weights = F.softmax(scores, dim=-1)  # each row sums to 1
        weights = self.attn_dropout(weights)

        out = weights @ v  # weighted average of values: (B, h, T, head_dim)
        out = out.transpose(1, 2).contiguous().view(B, T, C)  # re-join heads
        out = self.resid_dropout(self.proj(out))
        return (out, weights) if return_attention else out


class FeedForward(nn.Module):
    """Position-wise MLP: C -> 4C -> GELU -> C. Applied to every token independently."""

    def __init__(self, cfg: ModelConfig) -> None:
        super().__init__()
        hidden = cfg.ffn_mult * cfg.n_embd
        self.fc = nn.Linear(cfg.n_embd, hidden, bias=cfg.bias)
        self.act = nn.GELU()
        self.proj = nn.Linear(hidden, cfg.n_embd, bias=cfg.bias)
        self.proj.is_residual_proj = True  # type: ignore[attr-defined]
        self.dropout = nn.Dropout(cfg.dropout)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return self.dropout(self.proj(self.act(self.fc(x))))


class TransformerBlock(nn.Module):
    """
    Pre-LayerNorm Transformer block with residual connections.

    LayerNorm rescales each token vector to mean 0 / variance 1 (then applies
    a learned scale and shift). It keeps activations in a healthy range.
    The residual "x + ..." lets gradients flow straight through many layers.
    """

    def __init__(self, cfg: ModelConfig) -> None:
        super().__init__()
        self.ln1 = nn.LayerNorm(cfg.n_embd, bias=cfg.bias)
        self.attn = CausalSelfAttention(cfg)
        self.ln2 = nn.LayerNorm(cfg.n_embd, bias=cfg.bias)
        self.ffn = FeedForward(cfg)

    def forward(self, x: torch.Tensor, return_attention: bool = False):
        if return_attention:
            a, w = self.attn(self.ln1(x), return_attention=True)
            x = x + a
            return x + self.ffn(self.ln2(x)), w
        x = x + self.attn(self.ln1(x))
        x = x + self.ffn(self.ln2(x))
        return x


class MiniGPT(nn.Module):
    def __init__(self, cfg: ModelConfig) -> None:
        super().__init__()
        cfg.validate()
        self.config = cfg
        self.tok_emb = nn.Embedding(cfg.vocab_size, cfg.n_embd)  # token ID  -> vector
        self.pos_emb = nn.Embedding(cfg.block_size, cfg.n_embd)  # position  -> vector
        self.drop = nn.Dropout(cfg.dropout)
        self.blocks = nn.ModuleList([TransformerBlock(cfg) for _ in range(cfg.n_layer)])
        self.ln_f = nn.LayerNorm(cfg.n_embd, bias=cfg.bias)
        self.lm_head = nn.Linear(cfg.n_embd, cfg.vocab_size, bias=False)  # vector -> score per token
        if cfg.tie_weights:
            # weight tying: the same matrix maps tokens->vectors and vectors->tokens
            self.lm_head.weight = self.tok_emb.weight
        self.apply(self._init_weights)

    # ---------------------------------------------------- random initialisation
    def _init_weights(self, module: nn.Module) -> None:
        """
        Random initialisation (GPT-2 style):
          * Linear / Embedding weights ~ Normal(mean=0, std=0.02)
          * biases = 0, LayerNorm scale = 1
          * projections that write into the residual stream get a smaller
            std = 0.02 / sqrt(2 * n_layer) so the sum over layers stays stable.
        """
        if isinstance(module, nn.Linear):
            std = 0.02
            if getattr(module, "is_residual_proj", False):
                std = 0.02 / math.sqrt(2 * self.config.n_layer)
            nn.init.normal_(module.weight, mean=0.0, std=std)
            if module.bias is not None:
                nn.init.zeros_(module.bias)
        elif isinstance(module, nn.Embedding):
            nn.init.normal_(module.weight, mean=0.0, std=0.02)
        elif isinstance(module, nn.LayerNorm):
            nn.init.ones_(module.weight)
            if module.bias is not None:
                nn.init.zeros_(module.bias)

    # ------------------------------------------------------------- forward
    def forward(self, idx: torch.Tensor, targets: torch.Tensor | None = None):
        B, T = idx.shape
        if T > self.config.block_size:
            raise ValueError(f"Sequence length {T} exceeds block_size {self.config.block_size}")
        pos = torch.arange(T, device=idx.device)
        x = self.drop(self.tok_emb(idx) + self.pos_emb(pos))  # (B,T,C)
        for block in self.blocks:
            x = block(x)
        logits = self.lm_head(self.ln_f(x))  # (B,T,V)

        loss = None
        if targets is not None:
            # cross-entropy = -log p(correct next token), averaged over positions;
            # targets equal to -100 (masked) are skipped.
            loss = F.cross_entropy(logits.reshape(-1, logits.size(-1)), targets.reshape(-1), ignore_index=-100)
        return logits, loss

    @torch.no_grad()
    def attention_maps(self, idx: torch.Tensor) -> list[torch.Tensor]:
        """Return attention weights of every layer, each (B, n_head, T, T). For visualisation."""
        T = idx.shape[1]
        x = self.tok_emb(idx) + self.pos_emb(torch.arange(T, device=idx.device))
        maps = []
        for block in self.blocks:
            x, w = block(x, return_attention=True)
            maps.append(w)
        return maps

    # ------------------------------------------------------------ utilities
    def num_parameters(self, exclude_embeddings: bool = False) -> int:
        params = {id(p): p for p in self.parameters()}  # de-duplicate tied weights
        n = sum(p.numel() for p in params.values())
        if exclude_embeddings:
            n -= self.tok_emb.weight.numel() + self.pos_emb.weight.numel()
        return n

    def parameter_breakdown(self) -> dict[str, int]:
        c = self.config
        per_block = sum(p.numel() for p in self.blocks[0].parameters())
        return {
            "token_embedding": self.tok_emb.weight.numel(),
            "position_embedding": self.pos_emb.weight.numel(),
            "transformer_blocks": per_block * c.n_layer,
            "per_block": per_block,
            "final_layernorm": sum(p.numel() for p in self.ln_f.parameters()),
            "lm_head": 0 if c.tie_weights else self.lm_head.weight.numel(),
            "total": self.num_parameters(),
        }

    def configure_optimizer(self, lr: float, weight_decay: float, betas: tuple[float, float], device: torch.device):
        """
        AdamW with weight decay only on matrices (Linear & Embedding weights).
        Biases and LayerNorm parameters (1-D tensors) are not decayed.
        """
        params = {n: p for n, p in self.named_parameters() if p.requires_grad}
        decay = [p for p in params.values() if p.dim() >= 2]
        no_decay = [p for p in params.values() if p.dim() < 2]
        groups = [
            {"params": decay, "weight_decay": weight_decay},
            {"params": no_decay, "weight_decay": 0.0},
        ]
        use_fused = device.type == "cuda"
        return torch.optim.AdamW(groups, lr=lr, betas=betas, fused=use_fused) if use_fused else torch.optim.AdamW(
            groups, lr=lr, betas=betas
        )

    def config_dict(self) -> dict:
        return asdict(self.config)
