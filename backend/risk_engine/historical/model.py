"""Historical volatility (original) and historical-simulation VaR (NEW)."""
from __future__ import annotations

import pandas as pd

from .. import config


def hist_variance(r: pd.Series, window: int = config.HIST_WINDOW) -> pd.Series:
    """Rolling sample variance of the previous ``window`` returns, in %^2 (original ``hist_forecast``)."""
    return (r.rolling(window).std() ** 2).shift(1).rename("hist_var")


def historical_simulation_var(r: pd.Series, level: float, window: int = config.HS_WINDOW) -> pd.Series:
    """NEW. One-day historical-simulation VaR in % (positive = loss).

    Empirical (1 - level) quantile of the previous ``window`` returns (linear
    interpolation), shifted so that the VaR for date t uses returns up to t-1 only.
    """
    q = r.rolling(window).quantile(1 - level, interpolation="linear")
    return (-q).shift(1).rename(f"hs_var_{int(level * 100)}")
