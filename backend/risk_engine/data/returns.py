"""Return construction. Units are explicit in each function name."""
from __future__ import annotations

import numpy as np
import pandas as pd


def log_returns_pct(prices: pd.Series) -> pd.Series:
    """Daily log returns in percent: 100 * ln(P_t / P_{t-1}).

    The return dated t uses prices at t-1 and t. Infinite values become NaN and are
    dropped together with the leading NaN. Nothing is imputed.
    """
    r = 100 * np.log(prices / prices.shift(1))
    return r.replace([np.inf, -np.inf], np.nan).dropna()


def flag_jumps(returns_pct: pd.Series, threshold_pct: float) -> pd.DataFrame:
    """Days with |return| above ``threshold_pct``, with the implied price ratio."""
    big = returns_pct[returns_pct.abs() > threshold_pct]
    return pd.DataFrame({"return_pct": big, "price_ratio": np.exp(big / 100)})
