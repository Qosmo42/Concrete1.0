"""Random vs committee vs conformance probing on mutated hidden machines.
Writes results_conformance.md and results_conformance.png (deterministic)."""
import random, statistics as st
import matplotlib; matplotlib.use("Agg")
import matplotlib.pyplot as plt
from probe import TOOLS, run_strategy, rand_word
from conformance import flip_mutants, extra_state_mutants, w_suite, first_detection

BUDGET, SEEDS = 200, 8
STRATS = ("random", "disagree", "conformance")
COLS = {"random": "#888", "disagree": "#1f5fa8", "conformance": "#c4572a"}

def planted(mk):
    """One flipped-output and one extra-state mutant per tool, picked with a fixed seed."""
    t = mk()
    return {"flip": random.Random(1).choice(list(flip_mutants(t))),
            "extra": random.Random(2).choice(list(extra_state_mutants(t)))}

def med(xs, n):  # median over seeds, censored values count as BUDGET; ">" if over half failed
    done = [x for x in xs if x]
    m = st.median(done) if len(done) > n / 2 else f">{BUDGET}"
    return f"{m} ({n - len(done)}/{n})"

def learning_table():
    rows = ["| hidden machine | strategy | probes to exact (median, fails) | probes to first counterexample (median, never) |", "|---|---|---|---|"]
    bars = {}
    for name, mk in TOOLS.items():
        for kind, mut in planted(mk).items():
            for s in STRATS:
                ex, cx = [], []
                for seed in range(SEEDS):
                    info = {}
                    curve = run_strategy(mut, s, BUDGET, seed, info=info)
                    ex.append(next((p for p, e, _ in curve if e), None)); cx.append(info["first_cex"])
                rows.append(f"| {name}+{kind} | {s} | {med(ex, SEEDS)} | {med(cx, SEEDS)} |")
                bars[(f"{name}\n+{kind}", s)] = (st.median(x or BUDGET for x in ex), st.median(x or BUDGET for x in cx))
    return rows, bars

def detection_table():
    """W suite (k=1) built from each spec vs random words: all single-fault mutants of the spec."""
    rows = ["| tool | single-fault mutants | W-suite words | W-suite detects | probes to detect (mean): W suite | random |", "|---|---|---|---|---|---|"]
    for name, mk in TOOLS.items():
        spec = mk(); words = w_suite({s: dict(r) for s, r in spec.table.items()}, spec.alphabet, 1)
        muts = list(flip_mutants(spec)) + list(extra_state_mutants(spec))
        w_hit = [first_detection(spec, m, words) for m in muts]
        r_hit = []
        for i, m in enumerate(muts):
            rng = random.Random(i)
            r_hit.append(first_detection(spec, m, (rand_word(rng, spec.alphabet, 12) for _ in range(3000))))
        det = [h for h in w_hit if h]
        rd = [h or 3000 for h in r_hit]
        rows.append(f"| {name} | {len(muts)} | {len(words)} | {len(det)}/{len(muts)} | {st.mean(det):.1f} | {st.mean(rd):.1f} (cap 3000, {sum(h is None for h in r_hit)} missed) |")
    return rows

if __name__ == "__main__":
    lrows, bars = learning_table(); drows = detection_table()
    labels = list(dict.fromkeys(k[0] for k in bars))
    fig, axes = plt.subplots(1, 2, figsize=(12, 3.8), sharey=True)
    for ax, i, title in zip(axes, (0, 1), ("probes to exact equivalence", "probes to first counterexample")):
        for j, s in enumerate(STRATS):
            ax.bar([x + 0.27 * (j - 1) for x in range(len(labels))], [bars[(l, s)][i] for l in labels], 0.27, color=COLS[s], label=s)
        ax.set_xticks(range(len(labels))); ax.set_xticklabels(labels, fontsize=7); ax.set_title(title, fontsize=10)
    axes[0].set_ylabel(f"median probes (failures capped at {BUDGET})"); axes[0].legend()
    plt.tight_layout(); plt.savefig("results_conformance.png", dpi=130)
    out = "\n".join(lrows) + "\n\n" + "\n".join(drows) + "\n"
    open("results_conformance.md", "w").write(out); print(out)
