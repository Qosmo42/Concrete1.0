"""Bounded search over binary design decisions. Both objectives are maximized."""
import math
import random


def pareto(points):
    best = -1
    for x, y in sorted(set(points), reverse=True):
        if y > best:
            yield x, y
            best = y


def area(points):
    last = 0
    total = 0
    for x, y in pareto(points):
        total += x * (y - last)
        last = y
    return total


def share(pair):
    return min(9, int(10 * pair[0] / (sum(pair) or 1)))


def search(evaluate, bits, budget, seed=0, method="archive", cell=share):
    """evaluate(mask) returns a nonnegative pair or None. Zero must be feasible.
    Return every (mask, result) in order, including invalid and repeated trials.
    """
    if method not in ("random", "hill", "archive", "hill_unseen", "archive_repeat", "swap"):
        raise ValueError(method)
    if bits < 1 or budget < 1:
        raise ValueError("Positive bits and budget required")
    rng = random.Random(seed)
    trace, cells, seen = [], {}, set()
    blocked = set()
    for i in range(budget):
        source = None
        if not i:
            mask = 0
        elif method == "swap":
            parent = cells[rng.choice(list(pareto(cells)))][0]
            additions = [parent | (1 << j) for j in range(bits) if not parent & (1 << j)]
            moves = additions[:]
            if parent in blocked:
                moves.extend(a ^ (1 << j) for a in additions
                             for j in range(bits) if parent & (1 << j))
            options = [m for m in moves if m not in seen]
            if options:
                mask = rng.choice(options)
                if mask in additions:
                    source = parent
            else:
                mask = rng.randrange(1 << bits)
                if len(seen) < 1 << bits:
                    while mask in seen:
                        mask = rng.randrange(1 << bits)
        elif method == "random":
            mask = rng.randrange(1 << bits)
        else:
            parent = rng.choice(list(cells.values()))[0]
            options = [parent ^ (1 << j) for j in range(bits)]
            if method in ("archive", "hill_unseen"):
                options = [m for m in options if m not in seen] or options
            mask = rng.choice(options)
        seen.add(mask)
        result = evaluate(mask)
        if result is None:
            if source is not None:
                blocked.add(source)
            if not i:
                raise ValueError("Infeasible start")
        else:
            result = tuple(result)
            if len(result) != 2 or not all(math.isfinite(x) and x >= 0 for x in result):
                raise ValueError("Expected two finite nonnegative scores")
            key = cell(result) if method.startswith("archive") else 0
            if method == "swap":
                key = result
            if key not in cells or sum(result) > sum(cells[key][1]):
                cells[key] = (mask, result)
        trace.append((mask, result))
    return trace


def guided(evaluate, items, limit, budget, seed):
    """Use known costs to build anchors, then sample unseen exchanges."""
    from fractions import Fraction
    rng = random.Random(seed)
    bits = len(items)
    results = {}
    def visit(mask):
        if len(results) < budget and mask not in results:
            results[mask] = evaluate(mask)

    visit(0)
    for weight in (0, 8, 4, 2, 6, 1, 3, 5, 7):
        def priority(i):
            cost, a, b = items[i]
            return (cost == 0, Fraction(weight*a + (8-weight)*b, cost or 1))
        mask, left = 0, limit
        for i in sorted(range(bits), key=priority, reverse=True):
            if items[i][0] <= left:
                mask |= 1 << i
                left -= items[i][0]
        visit(mask)
    while len(results) < min(budget, 1 << bits):
        reps = {p: m for m, p in results.items() if p is not None}
        moves = set()
        for point in pareto(reps):
            parent = reps[point]
            inside = [1 << i for i in range(bits) if parent & (1 << i)]
            for j in range(bits):
                if not parent & (1 << j):
                    moves.update((parent ^ bit) | (1 << j) for bit in inside)
        choices = sorted(moves.difference(results))
        if choices:
            visit(rng.choice(choices))
        else:
            mask = rng.randrange(1 << bits)
            while mask in results:
                mask = rng.randrange(1 << bits)
            visit(mask)
    return list(results.items())


def solve(spec, budget=64, seed=0, method="auto"):
    """Select a portfolio from a trusted local JSON-compatible project list."""
    if type(budget) is not int or budget < 1:
        raise ValueError("Positive integer trial count required")
    if not isinstance(spec, dict) or not {"budget", "items"} <= spec.keys():
        raise ValueError("Expected budget and items")
    limit = spec["budget"]
    items = spec["items"]
    if type(limit) is not int or limit < 0 or not isinstance(items, list) or not items:
        raise ValueError("Expected integer budget and a nonempty list")
    if any(not isinstance(row, list) or len(row) != 3 or
           any(type(v) is not int or v < 0 for v in row) for row in items):
        raise ValueError("Expected [cost, benefit, resilience] nonnegative integers")

    def evaluate(mask):
        cost = a = b = 0
        for i, (w, x, y) in enumerate(items):
            if mask & (1 << i):
                cost += w
                a += x
                b += y
        return (a, b) if cost <= limit else None

    size = 1 << len(items)
    if method == "auto":
        method = "exact" if size <= budget else "swap"
    if method == "exact":
        if size > budget:
            raise ValueError("Exhaustive enumeration exceeds trial limit")
        trace = [(m, evaluate(m)) for m in range(size)]
    elif method == "guided":
        trace = guided(evaluate, items, limit, budget, seed)
    else:
        trace = search(evaluate, len(items), min(size, budget), seed, method)
    representatives = {p: m for m, p in trace if p is not None}
    return {"method": method, "exhaustive": len({m for m, _ in trace}) == size,
            "evaluations": len(trace), "unique": len(set(m for m, _ in trace)),
            "frontier": [{"objectives": point,
                          "cost": sum(row[0] for i, row in enumerate(items)
                                      if representatives[point] & (1 << i)),
                          "indices": [
                i for i in range(len(items)) if representatives[point] & (1 << i)]}
                for point in pareto(representatives)]}


if __name__ == "__main__":
    import argparse
    import json
    from pathlib import Path
    cli = argparse.ArgumentParser(description="Explore a two-objective portfolio")
    cli.add_argument("input", type=Path)
    cli.add_argument("--trials", type=int, default=64)
    cli.add_argument("--seed", type=int, default=0)
    cli.add_argument("--method", choices=["auto", "exact", "guided", "random", "hill", "archive", "swap"], default="auto")
    args = cli.parse_args()
    print(json.dumps(solve(json.loads(args.input.read_text()), args.trials,
                           args.seed, args.method), indent=2))
