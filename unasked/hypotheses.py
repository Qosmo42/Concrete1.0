"""The one rule that turns a pooled signal into a sealed hypothesis (used identically by backtest and live runs)."""
import numpy as np
from .analyze import signals, key_context, mark_novel

Q = 0.05
MIN_TRIALS = 2


def hypotheses(df, comps, cond, mesh, q=Q, min_k=MIN_TRIALS):
    """Off-indication, FDR-significant, seen in >= min_k independent trials, and outside every indication the
    agent/class was ever trialed for. Duplicate class rows that rest on exactly the same trials are collapsed."""
    sig = mark_novel(signals(df, mesh), key_context(df, comps, cond, mesh), mesh)
    h = sig[(sig.q < q) & sig.novel & (sig.k >= min_k)].copy()
    ingredient = h.key.str.startswith("IN:")
    # a class claim must rest on >= 2 different ingredients, otherwise it is just the ingredient claim again
    h = h[ingredient | (h.agents.str.count(",") >= 1)].copy()
    h["level"] = np.where(h.key.str.startswith("IN:"), 0, 1)
    h = h.sort_values(["level", "p"]).drop_duplicates(["concept", "agents", "direction"]).drop(columns="level")
    return h.sort_values("p"), sig
