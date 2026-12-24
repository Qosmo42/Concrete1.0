"""Transformer causal con reutilización opcional de toda la pila."""
import torch
from torch import nn
from torch.nn import functional as F


class Block(nn.Module):
    def __init__(self, d, heads, width):
        super().__init__()
        self.heads = heads
        self.att_norm = nn.RMSNorm(d, eps=1e-6)
        self.qkv = nn.Linear(d, 3*d, bias=False)
        self.out = nn.Linear(d, d, bias=False)
        self.ff_norm = nn.RMSNorm(d, eps=1e-6)
        self.up = nn.Linear(d, 2*width, bias=False)
        self.down = nn.Linear(width, d, bias=False)

    def forward(self, h, cos, sin):
        batch, length, d = h.shape

        def rotate(t):
            a, b = t.chunk(2, -1)
            return torch.cat((a*cos-b*sin, b*cos+a*sin), dim=-1)

        q, k, v = self.qkv(self.att_norm(h)).view(
            batch, length, 3, self.heads, d//self.heads).permute(2, 0, 3, 1, 4)
        att = F.scaled_dot_product_attention(
            rotate(q), rotate(k), v, is_causal=True)
        h = h + self.out(att.transpose(1, 2).reshape(batch, length, d))
        gate, value = self.up(self.ff_norm(h)).chunk(2, -1)
        return h + self.down(F.silu(gate)*value)


class Nano(nn.Module):
    def __init__(self, vocab=8192, d=384, heads=6, width=1024, depth=6):
        super().__init__()
        if d % (2*heads):
            raise ValueError("Cada cabeza necesita una dimensión par")
        self.size = d//heads
        self.embedding = nn.Embedding(vocab, d)
        nn.init.normal_(self.embedding.weight, std=.02)
        self.blocks = nn.ModuleList(Block(d, heads, width) for _ in range(depth))
        self.norm = nn.RMSNorm(d, eps=1e-6)

    def forward(self, ids, passes=1):
        if passes not in range(1, 5) or ids.size(1) > 512:
            raise ValueError("Fuera del presupuesto de contexto o profundidad")
        h = self.embedding(ids)
        freq = 10000. ** (-torch.arange(0, self.size, 2, device=h.device).float()/self.size)
        phase = torch.outer(torch.arange(ids.size(1), device=h.device).float(), freq)
        dtype = torch.get_autocast_dtype(h.device.type) if torch.is_autocast_enabled(
            h.device.type) else h.dtype
        cos, sin = phase.cos().to(dtype), phase.sin().to(dtype)
        for _ in range(passes):
            for block in self.blocks:
                h = block(h, cos, sin)
        return F.linear(self.norm(h), self.embedding.weight)


def mini():
    return Nano(vocab=13, d=32, heads=4, width=64, depth=2)
