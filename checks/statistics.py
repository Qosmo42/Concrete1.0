"""Paired statistics on the archived validation runs. Needs NumPy and SciPy."""
from pathlib import Path
import numpy as np
from scipy.stats import binomtest, wilcoxon

root = Path(__file__).resolve().parent.parent


def bootstrap(control, treated, draws=20000):
    """95% interval for the median of the paired differences."""
    diff = treated - control
    rng = np.random.default_rng(0)
    medians = np.median(diff[rng.integers(0, len(diff), (draws, len(diff)))], axis=1)
    return np.median(diff), *np.percentile(medians, [2.5, 97.5])


def compare(name, control, treated):
    c, t = control[:, 0], treated[:, 0]
    lower = int((t < c).sum())
    hc, ht = control[:, 1] >= 3, treated[:, 1] >= 3
    only_c, only_t = int((hc & ~ht).sum()), int((ht & ~hc).sum())
    d, lo, hi = bootstrap(c, t)
    print(f"{name}")
    print(f"  median peak        {np.median(c):.2f} -> {np.median(t):.2f} mm, mean {c.mean():.2f} -> {t.mean():.2f} mm")
    print(f"  paired difference  {d:+.2f} mm, 95% bootstrap interval [{lo:+.2f}, {hi:+.2f}]")
    print(f"  lower peak in      {lower}/{len(c)} pairs, sign test p = {binomtest(lower, len(c)).pvalue:.2g}, Wilcoxon p = {wilcoxon(c, t).pvalue:.2g}")
    print(f"  high splashes      {hc.sum()} -> {ht.sum()}, discordant {only_c} vs {only_t}, exact McNemar p = {binomtest(only_c, only_c + only_t).pvalue:.2g}")


with np.load(root / "part-1-bowls/data/study.npz") as data:
    v = data["val"]
compare("Part I: Wide basin vs Custom #18", v[0], v[1])
with np.load(root / "part-2-paper/study-paper.npz") as data:
    v = data["val"]
compare("Part II: no paper vs 1 sheet", v[0], v[1])
compare("Part II: no paper vs 2 sheets", v[0], v[2])
compare("Part II: 1 sheet vs 2 sheets", v[1], v[2])
