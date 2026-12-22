"""Cross-window label alignment, for DISPLAY CONTINUITY ONLY.

Each yearly model is estimated independently, so label 2 in one year has no relation to
label 2 in the next. To keep colours stable across years, the clusters of window t are
matched one-to-one to the display ids of window t-1. The matching minimises the total
distance between cluster mean feature vectors (standardised with pooled cluster-mean
statistics) using the Hungarian algorithm. Original labels are never changed. The
display id is an extra field.
"""
from __future__ import annotations

import numpy as np
import pandas as pd
from scipy.optimize import linear_sum_assignment

from .features import FEATURES


def _means(f: pd.DataFrame) -> pd.DataFrame:
    return f.groupby("Cluster")[FEATURES].mean()


def align(windows: list[pd.DataFrame]) -> list[dict[int, int]]:
    """For each window, a map original cluster label -> display id (1..k)."""
    means = [_means(f) for f in windows]
    pooled = pd.concat(means)
    mu, sd = pooled.mean(), pooled.std(ddof=0).replace(0, 1)
    std = [(m - mu) / sd for m in means]
    maps = [{int(c): int(c) for c in std[0].index}]
    for prev, cur in zip(std[:-1], std[1:]):
        prev_ids = [maps[-1][int(c)] for c in prev.index]
        cost = np.linalg.norm(cur.to_numpy()[:, None, :] - prev.to_numpy()[None, :, :], axis=2)
        rows, cols = linear_sum_assignment(cost)
        maps.append({int(cur.index[r]): int(prev_ids[c]) for r, c in zip(rows, cols)})
    return maps
