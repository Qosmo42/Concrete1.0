"""Muse FA2 verify for 32 query heads, two KV heads, head size 128."""

import torch
import triton
import triton.language as tl

from vllm.vllm_flash_attn.flash_attn_interface import flash_attn_varlen_func


SHORT = 4096


@triton.jit
def _pack(Q, Starts, Lens, Packed, Used, SQ: tl.constexpr, SH: tl.constexpr,
          S: tl.constexpr, WIDTH: tl.constexpr, LIMIT: tl.constexpr):
    part = tl.program_id(0)
    b = part // S
    t = tl.program_id(1)
    start = tl.load(Starts + b)
    count = tl.load(Starts + b + 1) - start
    length = tl.load(Lens + b)
    prefix = tl.where(length > LIMIT, length - count, 0)
    used = tl.minimum(WIDTH, tl.maximum(0, prefix - part % S * WIDTH))
    if t == 0:
        tl.store(Used + part, tl.where(count > 0, used, 0))
    if (used > 0) & (t < count):
        h = tl.arange(0, 32)
        d = tl.arange(0, 128)
        x = tl.load(Q + (start + t) * SQ + h[:, None] * SH + d[None, :])
        row = (part * 16 + t) * 32 + (h % 16) * 2 + h // 16
        tl.store(Packed + row[:, None] * 128 + d[None, :], x)


@triton.jit
def _merge(Q, K, V, Table, Starts, Lens, Partial, LSE, Out, scale,
           SQ: tl.constexpr, SH: tl.constexpr, SK: tl.constexpr,
           ST: tl.constexpr, SKH: tl.constexpr, SB: tl.constexpr,
           SO: tl.constexpr, SOH: tl.constexpr, BS: tl.constexpr,
           S: tl.constexpr, PAD: tl.constexpr, WIDTH: tl.constexpr,
           TOTAL: tl.constexpr, LIMIT: tl.constexpr):
    b = tl.program_id(0)
    t = tl.program_id(1)
    h = tl.program_id(2)
    start = tl.load(Starts + b)
    count = tl.load(Starts + b + 1) - start
    prefix = tl.load(Lens + b) - count
    if (t >= count) | (prefix + count <= LIMIT):
        return

    # One program per query head and token. Only load the visible causal tail.
    d = tl.arange(0, 128)
    j = tl.arange(0, 16)
    pos = prefix + j
    block = tl.load(Table + b * SB + pos // BS, j <= t, 0)
    offset = block.to(tl.int64) * SK + pos % BS * ST + (h // 16) * SKH
    ptr = offset[:, None] + d[None, :]
    q = tl.load(Q + (start + t) * SQ + h * SH + d)
    k = tl.load(K + ptr, j[:, None] <= t, 0)
    scores = tl.sum(k.to(tl.float32) * q[None, :].to(tl.float32), 1) * scale
    scores = tl.where(j <= t, scores, -float("inf"))

    # FA2 packs LSE as [kv_head, total_rows]. Empty chunks can have
    # undefined output and +inf LSE. Never include either in the reduction.
    s = tl.arange(0, PAD)
    live = (s < S) & (s * WIDTH < prefix)
    row = ((b * S + s) * 16 + t) * 16 + h % 16
    lse = tl.load(LSE + (h // 16) * TOTAL + row, live, -float("inf"))
    m = tl.maximum(tl.max(scores, 0), tl.max(lse, 0))
    a = tl.exp(scores - m)
    w = tl.exp(lse - m)
    v = tl.load(V + ptr, j[:, None] <= t, 0)
    part = tl.load(Partial + (row * 2 + h // 16)[:, None] * 128 + d[None, :],
                   live[:, None], 0)
    acc = tl.sum(a[:, None] * v.to(tl.float32), 0)
    acc += tl.sum(w[:, None] * part.to(tl.float32), 0)
    tl.store(Out + (start + t) * SO + h * SOH + d, acc / (tl.sum(a, 0) + tl.sum(w, 0)))


def packed_decode(q, k, v, table, starts, lens, scale, out):
    n = starts.shape[0] - 1
    bs = k.shape[1]
    blocks = 32768 // bs
    splits = triton.cdiv(table.shape[1], blocks)
    pad = splits * blocks - table.shape[1]
    table = table[:n]
    if pad:
        table = torch.nn.functional.pad(table, (0, pad))
    # Preserve stock BF16 rounding on short contexts, including empty
    # prefixes. The per-request choice stays on device during graph replay.
    # Long requests read at most one tile here, then _merge replaces them.
    short_lens = torch.where(lens <= SHORT, lens, 16)
    flash_attn_varlen_func(
        q, k, v, 16, starts, SHORT, seqused_k=short_lens, block_table=table,
        softmax_scale=scale, causal=True, out=out, fa_version=2,
    )
    rows = n * splits * 256
    packed = q.new_empty((rows, 2, 128))
    used = lens.new_empty(n * splits)
    cu = torch.arange(0, rows + 1, 256, dtype=torch.int32, device=q.device)
    _pack[(n * splits, 16)](q, starts, lens, packed, used, *q.stride()[:2],
                             splits, blocks * bs, SHORT)
    # In this FA2 build, zero-length KV sequences can overwrite other
    # sequences' LSE. Give them one dummy token on page zero. _merge masks
    # them by true prefix length. Never dereference stale graph padding.
    pages = torch.where(used[:, None] > 0, table.reshape(n * splits, blocks), 0)
    partial, lse = flash_attn_varlen_func(
        packed, k, v, 256, cu, blocks * bs, seqused_k=used.clamp_min(1),
        block_table=pages, softmax_scale=scale,
        causal=False, return_softmax_lse=True, fa_version=2,
    )
    _merge[(n, 16, 32)](
        q, k, v, table, starts, lens, partial, lse, out, scale,
        *q.stride()[:2], *k.stride()[:3], table.stride(0), *out.stride()[:2],
        bs, splits, triton.next_power_of_2(splits), blocks * bs, rows, SHORT,
    )
    return out
