"""Sector-versus-cluster diversification comparison for one window.

Questions answered with the window's own data:
* How many distinct risk clusters does each sector span?
* How similar are the sector and cluster partitions (adjusted Rand index)?
* How dispersed is volatility within sectors compared with within clusters?
* Average pairwise daily-return correlation within sectors and within clusters.
"""
from __future__ import annotations

import numpy as np
import pandas as pd
from sklearn.metrics import adjusted_rand_score


def _avg_within(groups: pd.Series, corr: pd.DataFrame) -> float | None:
    vals = []
    for _, members in groups.groupby(groups):
        idx = list(members.index)
        if len(idx) < 2:
            continue
        c = corr.loc[idx, idx].to_numpy()
        vals.append(c[np.triu_indices_from(c, k=1)].mean())
    return float(np.mean(vals)) if vals else None


def _pooled_within_std(values: pd.Series, groups: pd.Series) -> float:
    dev = values - values.groupby(groups).transform("mean")
    return float(np.sqrt((dev ** 2).sum() / (len(values) - groups.nunique())))


def compare(features: pd.DataFrame, sectors: dict[str, str | None], returns: pd.DataFrame) -> dict:
    f = features.copy()
    f["sector"] = [sectors.get(t) for t in f.index]
    known = f[f["sector"].notna()]
    corr = returns[known.index].corr()
    span = known.groupby("sector")["Cluster"].agg(lambda s: int(s.nunique()))
    size = known.groupby("sector").size()
    table = pd.crosstab(known["sector"], known["Cluster"])
    return {
        "stocks_with_sector": int(len(known)),
        "stocks_without_sector": [str(t) for t in f.index[f["sector"].isna()]],
        "adjusted_rand_index": float(adjusted_rand_score(known["sector"], known["Cluster"])),
        "multi_member_sectors_spanning_2plus_clusters": int(((span >= 2) & (size >= 2)).sum()),
        "multi_member_sectors": int((size >= 2).sum()),
        "within_sector_vol_dispersion": _pooled_within_std(known["Volatility"], known["sector"]),
        "within_cluster_vol_dispersion": _pooled_within_std(known["Volatility"], known["Cluster"]),
        "avg_within_sector_correlation": _avg_within(known["sector"], corr),
        "avg_within_cluster_correlation": _avg_within(known["Cluster"], corr),
        "sectors": [{"sector": s, "stocks": int(size[s]), "clusters_spanned": int(span[s]),
                     "by_cluster": {int(c): int(n) for c, n in table.loc[s].items() if n}}
                    for s in size.sort_values(ascending=False).index],
    }
