"""Random vs disagreement probing. Writes results.md and results.png."""
import statistics as st, time
import matplotlib; matplotlib.use("Agg")
import matplotlib.pyplot as plt
from probe import TOOLS, run_strategy

BUDGET, SEEDS = 150, 8
fig, axes = plt.subplots(1, len(TOOLS), figsize=(12, 3.4), sharey=True)
rows = ["| tool | strategy | probes to exact (median, fails) | held-out word acc @60 | @150 |", "|---|---|---|---|---|"]
for ax, (name, mk) in zip(axes, TOOLS.items()):
    for strat, col in (("random", "#888"), ("disagree", "#1f5fa8")):
        curves = [run_strategy(mk(), strat, BUDGET, s) for s in range(SEEDS)]
        n = min(len(c) for c in curves)
        xs = [curves[0][i][0] for i in range(n)]
        ys = [st.mean(c[i][2] for c in curves) for i in range(n)]
        ax.plot(xs, ys, color=col, label=strat)
        first = [next((p for p, ex, _ in c if ex), None) for c in curves]
        done = [f for f in first if f]
        med = st.median(done) if len(done) > len(first) / 2 else f">{BUDGET}"
        at = lambda k: st.mean(next((a for p, _, a in c if p >= k), c[-1][2]) for c in curves)
        rows.append(f"| {name} | {strat} | {med} ({len(first)-len(done)}/{SEEDS}) | {at(60):.2f} | {at(150):.2f} |")
    ax.set_title(name, fontsize=10); ax.set_xlabel("probes sent to tool")
axes[0].set_ylabel("held-out word accuracy"); axes[0].legend()
plt.tight_layout(); plt.savefig("results.png", dpi=130)
open("results.md", "w").write("\n".join(rows) + "\n")
print("\n".join(rows))
