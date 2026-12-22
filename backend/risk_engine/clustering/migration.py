"""Year-on-year migration between risk tiers (and aligned display clusters)."""
from __future__ import annotations

import pandas as pd


def transition_matrix(prev: pd.Series, cur: pd.Series, k: int) -> pd.DataFrame:
    """Counts of stocks moving from state i (rows, previous window) to j (columns).

    Only stocks present in both windows are counted. States are 1..k.
    """
    both = pd.concat([prev.rename("prev"), cur.rename("cur")], axis=1, join="inner")
    m = pd.crosstab(both["prev"], both["cur"]).reindex(index=range(1, k + 1), columns=range(1, k + 1),
                                                       fill_value=0)
    return m.astype(int)
