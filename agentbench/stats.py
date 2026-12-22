"""Paired comparisons on the 34 Polyglot exercises.

usage: python3 stats.py [results/agents/polyglot.csv]
Pass/fail: exact McNemar test. Time: ratio of total wall time with a 10,000-sample
bootstrap over exercises (seed 0).
"""
import csv, math, random, statistics, sys

path = sys.argv[1] if len(sys.argv) > 1 else "results/agents/polyglot.csv"
by = {}
for r in csv.DictReader(open(path)):
    by.setdefault(r["config"], {})[r["exercise"]] = r
wall = lambda r: float(r["wall_s"])
ok = lambda r: r["passed"] == "True"


def paired(a, b, label):
    if a not in by or b not in by:
        return
    A, B = by[a], by[b]
    ex = sorted(set(A) & set(B))
    if not ex:
        return
    d1 = sum(ok(A[e]) and not ok(B[e]) for e in ex)
    d2 = sum(ok(B[e]) and not ok(A[e]) for e in ex)
    n = d1 + d2
    p = min(1, 2 * sum(math.comb(n, i) for i in range(min(d1, d2) + 1)) / 2**n) if n else 1.0
    ta, tb = sum(wall(A[e]) for e in ex), sum(wall(B[e]) for e in ex)
    rng = random.Random(0)
    boots = sorted(
        sum(wall(B[e]) for e in s) / sum(wall(A[e]) for e in s)
        for s in ([rng.choice(ex) for _ in ex] for _ in range(10000))
    )
    logr = [math.log(wall(B[e]) / wall(A[e])) for e in ex]
    print(f"{label}: n={len(ex)}; passed {sum(ok(A[e]) for e in ex)} vs {sum(ok(B[e]) for e in ex)} "
          f"(exact McNemar p={p:.4f}); total {ta/60:.1f} vs {tb/60:.1f} min; time ratio {tb/ta:.2f}x "
          f"[95% CI {boots[250]:.2f}-{boots[9750]:.2f}]; median per-exercise ratio {math.exp(statistics.median(logr)):.2f}x; "
          f"second slower on {sum(x > 0 for x in logr)}/{len(ex)}")


paired("stock-dual-pi", "qwen-pi", "Pi: Muse (mixed) vs Qwen4")
paired("stock-dual-claude", "stock-marlin-claude", "Claude Code: mixed vs Marlin-only")
paired("stock-dual-claude", "abl-dual-claude", "Claude Code: stock vs edited weights")
paired("stock-dual-pi", "stock-dual-claude", "Muse mixed: Pi vs Claude Code")
paired("abl-tuned-claude", "abl-dual-claude", "Claude Code, edited weights: Thor defaults vs mixed")
paired("abl-tuned-pi", "stock-dual-pi", "Pi: Thor defaults (edited) vs mixed (stock)")
