"""One-day Value-at-Risk. Positive VaR = loss in % of position value."""
from __future__ import annotations

import math

import numpy as np
import pandas as pd
from scipy import stats


def std_t_ppf(q: float, nu: float) -> float:
    """Quantile of a Student-t rescaled to unit variance (the arch convention)."""
    return float(stats.t.ppf(q, nu) * math.sqrt((nu - 2) / nu))


def garch_t_var(mu: pd.Series, variance: pd.Series, nu: pd.Series, level: float) -> pd.Series:
    """VaR = -(mu + sigma * z_t(1-level; nu)), with mu, sigma and nu from the rolling fit."""
    z = nu.apply(lambda v: std_t_ppf(1 - level, v))
    return -(mu + np.sqrt(variance) * z)


def normal_var(variance: pd.Series, level: float, mu: float | pd.Series = 0.0) -> pd.Series:
    """VaR = -(mu + sigma * Phi^-1(1-level)). Zero mean for EWMA (RiskMetrics)."""
    return -(mu + stats.norm.ppf(1 - level) * np.sqrt(variance))


def breaches(returns_pct: pd.Series, var_pct: pd.Series) -> pd.Series:
    """True where the realised return is strictly below -VaR on the same date."""
    aligned_r, aligned_v = returns_pct.align(var_pct, join="inner")
    return (aligned_r < -aligned_v).rename("breach")
