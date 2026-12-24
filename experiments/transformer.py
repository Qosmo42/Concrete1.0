"""Comparación A/B diminuta. Solo se alimenta de símbolos."""
import argparse
import json
import time

import torch
from tiny import split
from torch.nn import functional as F

from nexa.core import mini


@torch.no_grad()
def accuracy(net, data, task, k):
    hits = 0
    for x in data.split(100):
        prefix = torch.full_like(x[:, :1], 10+task)
        ids = torch.cat((prefix, x, torch.full_like(prefix, 12)), 1)
        for _ in range(5):
            token = net(ids, k)[:, -1].argmax(-1, keepdim=True)
            ids = torch.cat((ids, token), 1)
        hits += (ids[:, -5:] == (x.flip(1) if task else x)).all(1).sum().item()
    return hits/len(data)


def train(args):
    torch.manual_seed(args.seed)
    torch.set_num_threads(2)
    net = mini().to(args.device)
    opt = torch.optim.AdamW(net.parameters(), lr=.003)
    a, b, dev, test = [torch.tensor(x, device=args.device) for x in split(args.seed)]
    held = test if args.final else dev
    if args.device == "cuda":
        torch.cuda.reset_peak_memory_stats()
    start = time.perf_counter()
    for task, data in enumerate((a, b)):
        for _ in range(args.steps):
            idx = torch.randint(len(data), (40,), device=args.device)
            x = data[idx]
            y = x.flip(1) if task else x.clone()
            tag = torch.full_like(x[:, :1], 10+task)
            if task and args.replay:
                x[:8] = y[:8] = a[idx[:8]]
                tag[:8] = 10
            ids = torch.cat((tag, x, torch.full_like(tag, 12), y[:, :-1]), 1)
            logits = net(ids, args.k)[:, -5:]
            loss = F.cross_entropy(logits.flatten(0, 1), y.flatten())
            opt.zero_grad(set_to_none=True)
            loss.backward()
            torch.nn.utils.clip_grad_norm_(net.parameters(), 1., error_if_nonfinite=True)
            opt.step()
        scores = [accuracy(net, held, t, args.k) for t in range(2)]
        print(json.dumps(dict(vars(args), phase=task, scores=scores,
                              params=sum(p.numel() for p in net.parameters()),
                              seconds=time.perf_counter()-start,
                              peak_bytes=torch.cuda.max_memory_allocated()
                              if args.device == "cuda" else None)))


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--device", choices=["cpu", "cuda"], default="cpu")
    p.add_argument("--steps", type=int, default=100)
    p.add_argument("--seed", type=int, default=11)
    p.add_argument("--k", type=int, choices=[1, 2, 3, 4], default=1)
    p.add_argument("--replay", action="store_true")
    p.add_argument("--final", action="store_true")
    train(p.parse_args())
