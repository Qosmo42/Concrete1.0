"""Deterministic watchlist of material peer-risk changes between consecutive windows."""
from __future__ import annotations

import pandas as pd

RULES = {
    "escalated_to_top_tier": "Moved into the highest risk tier from a lower tier",
    "tier_jump_2plus": "Risk tier rose by two or more levels",
    "volatility_up_25pct": "Annualised volatility rose by more than 25% (relative)",
    "drawdown_beyond_25pct": "Maximum drawdown in the window deeper than -25%",
}


def build(prev: pd.DataFrame, cur: pd.DataFrame, k: int) -> list[dict]:
    """``prev`` / ``cur``: per-stock frames with columns tier, Volatility, Max Drawdown."""
    rows = []
    for stock in cur.index.intersection(prev.index):
        p, c = prev.loc[stock], cur.loc[stock]
        reasons = []
        if c["tier"] == k and p["tier"] < k:
            reasons.append("escalated_to_top_tier")
        if c["tier"] - p["tier"] >= 2:
            reasons.append("tier_jump_2plus")
        if c["Volatility"] / p["Volatility"] - 1 > 0.25:
            reasons.append("volatility_up_25pct")
        if c["Max Drawdown"] < -0.25:
            reasons.append("drawdown_beyond_25pct")
        if reasons:
            rows.append({"stock": stock, "reasons": reasons, "tier_prev": int(p["tier"]), "tier": int(c["tier"]),
                         "volatility_prev": float(p["Volatility"]), "volatility": float(c["Volatility"]),
                         "max_drawdown": float(c["Max Drawdown"]), "sharpe": float(c["Sharpe Ratio"])})
    rows.sort(key=lambda r: (-len(r["reasons"]), -(r["tier"] - r["tier_prev"]), -r["volatility"]))
    return rows
