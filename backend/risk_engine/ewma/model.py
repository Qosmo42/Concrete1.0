"""RiskMetrics EWMA variance (original notebook, ``ewma_forecast``)."""
from __future__ import annotations

import numpy as np
import pandas as pd

from .. import config


def ewma_variance(r: pd.Series, lam: float = config.EWMA_LAMBDA,
                  seed_window: int = config.WINDOW) -> pd.Series:
    """sigma2[t] = lam * sigma2[t-1] + (1 - lam) * r[t-1]^2, zero mean, in %^2.

    The value at date t is the forecast FOR t, built from returns up to t-1.
    The recursion is seeded with the sample variance of the first ``seed_window``
    returns. Values before ``seed_window`` therefore contain look-ahead through the
    seed. They are never used in backtests, which start at index ``seed_window``.
    """
    x = r.to_numpy(dtype=float)
    sig2 = np.empty(len(x))
    sig2[0] = r.iloc[:seed_window].var()
    for t in range(1, len(x)):
        sig2[t] = lam * sig2[t - 1] + (1 - lam) * x[t - 1] ** 2
    return pd.Series(sig2, index=r.index, name="ewma_var")
