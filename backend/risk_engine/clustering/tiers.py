"""Explicit, transparent risk-tier mapping.

Cluster ids from K-means are arbitrary. Within each window, clusters are ranked by a
risk score that uses only RISK characteristics of their members:

    score = mean( z(avg volatility), z(-avg max drawdown) )

where z standardises across the k clusters of that window. The lowest score is Tier 1
and the highest is Tier k. Returns, Sharpe and the MA ratio are reported but do not
enter the tier. Tiers are relative to the universe in that window, not absolute risk
levels.
"""
from __future__ import annotations

import pandas as pd

TIER_LABELS = {1: "Lower risk", 2: "Moderate risk", 3: "Elevated risk", 4: "High risk"}
RULE = ("Clusters ranked within each window by the mean of the standardised average member "
        "volatility and standardised average member max-drawdown depth; Tier 1 = lowest.")


def _z(s: pd.Series) -> pd.Series:
    sd = s.std(ddof=0)
    return (s - s.mean()) / sd if sd > 0 else s * 0


def tier_map(features_with_cluster: pd.DataFrame) -> pd.DataFrame:
    g = features_with_cluster.groupby("Cluster")
    vol = g["Volatility"].mean()
    dd = g["Max Drawdown"].mean()
    score = (_z(vol) + _z(-dd)) / 2
    order = score.sort_values(kind="mergesort").index
    tier = pd.Series(range(1, len(order) + 1), index=order)
    out = pd.DataFrame({"avg_volatility": vol, "avg_max_drawdown": dd, "risk_score": score,
                        "tier": tier.reindex(vol.index)})
    out["tier_label"] = out["tier"].map(lambda t: TIER_LABELS.get(int(t), f"Tier {t}"))
    return out


def describe(row: pd.Series, stats: pd.Series) -> str:
    """Deterministic plain-language description of a cluster."""
    return (f"{int(stats['Stock_Count'])} stocks; average annualised volatility {row['avg_volatility']:.1%}, "
            f"average max drawdown {row['avg_max_drawdown']:.1%}, average annualised return "
            f"{stats['Mean Returns|mean']:.1%}, average Sharpe {stats['Sharpe Ratio|mean']:.2f}.")
