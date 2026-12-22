"""Compare the installed packed path against FA2 under graph replay."""

from vllm.v1.attention.backends.thor_decode import packed_decode, flash_attn_varlen_func
import torch

torch.manual_seed(321)
torch.set_default_device("cuda")
torch.cuda.set_stream(torch.cuda.Stream())


def run(n, cols):
    pages = 260
    cache = torch.randn((n * pages, 2, 256, 256), dtype=torch.bfloat16)
    k, v = cache.transpose(1, 2).split(128, dim=-1)
    # Use a strided table, with invalid page numbers beyond the valid length.
    table = torch.full((n, cols + 16), -1, dtype=torch.int32)[:, :cols]
    origin = torch.randperm(n * pages, dtype=torch.int32).view(n, pages)
    starts = torch.arange(n + 1, dtype=torch.int32) * 16
    lens = torch.full((n,), 4096, dtype=torch.int32)
    table[:, :16] = origin[:, :16]
    q = torch.randn(n * 16, 34, 128, dtype=torch.bfloat16)[:, :32]
    ref = torch.empty((n * 16, 32, 128), dtype=torch.bfloat16)
    out = torch.empty_like(ref)

    def pair():
        flash_attn_varlen_func(
            q,
            k,
            v,
            16,
            starts,
            cols * 256,
            seqused_k=lens,
            block_table=table,
            causal=True,
            softmax_scale=128**-0.5,
            out=ref,
            fa_version=2,
        )
        packed_decode(q, k, v, table, starts, lens, 128**-0.5, out)

    for _ in range(3):
        pair()
    graph = torch.cuda.CUDAGraph()
    with torch.cuda.graph(graph, stream=torch.cuda.current_stream()):
        pair()
    high = 0
    short = 0
    cases = [
        1,
        15,
        16,
        255,
        256,
        257,
        4095,
        4096,
        4097,
        4111,
        4112,
        32767,
        32768,
        32769,
        32783,
        32784,
        32785,
        65535,
        65536,
        65537,
        65552,
        65553,
    ]
    for i in range(3 * len(cases)):
        lengths = [cases[(i + j * 8) % len(cases)] for j in range(n)]
        counts = [
            min(ctx, [1, 7, 16][(i // len(cases) + j) % 3])
            for j, ctx in enumerate(lengths)
        ]
        if n > 1 and i % 7 == 0:
            counts[-1] = lengths[-1] = 0
        lens.copy_(torch.tensor(lengths, dtype=torch.int32))
        starts[1:].copy_(torch.tensor(counts).cumsum(0))
        table[:, :pages].copy_(
            torch.where(torch.arange(pages)[None, :] * 256 < lens[:, None], origin, -1)
        )
        out.fill_(float("nan"))
        ref.fill_(float("nan"))
        graph.replay()
        pos = 0
        for count, ctx in zip(counts, lengths):
            if not count:
                continue
            err = (
                (out[pos : pos + count].float() - ref[pos : pos + count].float())
                .abs()
                .max()
                .item()
            )
            if ctx <= 4096:
                short = max(short, err)
            high = max(high, err)
            if not err <= (0 if ctx <= 4096 else 0.0011):
                raise AssertionError((n, cols, ctx, count, err))
            pos += count
    print("RESULT", n, cols, i + 1, high, short, flush=True)


for n in (1, 2, 3, 4):
    run(n, 4096)
run(4, 261)
