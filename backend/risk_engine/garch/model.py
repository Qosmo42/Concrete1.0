"""GARCH(1,1) with constant mean and Student-t innovations (arch package).

Clean re-implementation of the original notebook's cells 7 and 10. Variances are
in %^2 because returns are in %.
"""
from __future__ import annotations

import math
import warnings
from dataclasses import dataclass

import numpy as np
import pandas as pd
from arch import arch_model
from arch.utility.exceptions import StartingValueWarning

from .. import config


@dataclass(frozen=True)
class FullSampleFit:
    omega: float
    alpha: float
    beta: float
    mu: float
    nu: float | None
    p_alpha: float
    p_beta: float
    persistence: float
    half_life_days: float | None
    long_run_vol_ann_pct: float | None
    converged: bool
    conditional_vol_pct: pd.Series  # in-sample (uses full-sample parameters)
    result: object


def _model(r: pd.Series, dist: str):
    return arch_model(r, mean="Constant", vol="GARCH", p=1, q=1, dist=dist)


def fit_full_sample(r: pd.Series, dist: str = config.DIST) -> FullSampleFit:
    res = _model(r, dist).fit(disp="off")
    a, b = float(res.params["alpha[1]"]), float(res.params["beta[1]"])
    pers = a + b
    half_life = math.log(0.5) / math.log(pers) if 0 < pers < 1 else None
    long_run = (math.sqrt(res.params["omega"] / (1 - pers)) * math.sqrt(config.TRADING_DAYS)
                if pers < 1 else None)
    return FullSampleFit(
        omega=float(res.params["omega"]), alpha=a, beta=b, mu=float(res.params["mu"]),
        nu=float(res.params["nu"]) if "nu" in res.params else None,
        p_alpha=float(res.pvalues["alpha[1]"]), p_beta=float(res.pvalues["beta[1]"]),
        persistence=pers, half_life_days=half_life, long_run_vol_ann_pct=long_run,
        converged=res.convergence_flag == 0,
        conditional_vol_pct=res.conditional_volatility, result=res,
    )


def rolling_forecast(r: pd.Series, window: int = config.WINDOW, refit_every: int = config.REFIT_EVERY,
                     dist: str = config.DIST) -> pd.DataFrame:
    """One-step-ahead forecasts with no look-ahead.

    For each position i >= window, the model is estimated on r[i-window:i] (the
    window trading days strictly before date i). The forecast for date i is stored
    at date i. Parameters are refitted every ``refit_every`` days and warm-started
    from the previous estimate, as in the original.

    Returns columns: var (%^2), mu (%), nu (t degrees of freedom).
    """
    idx, var_f, mu_f, nu_f = [], [], [], []
    params = None
    for k, i in enumerate(range(window, len(r))):
        am = _model(r.iloc[i - window:i], dist)
        if params is None or k % refit_every == 0:
            # arch ignores warm-start values that violate its constraints and falls back to its
            # own starting values; the original suppressed this warning globally.
            with warnings.catch_warnings():
                warnings.simplefilter("ignore", StartingValueWarning)
                res = am.fit(disp="off", starting_values=params)
            params = res.params
        else:
            res = am.fix(params)
        f = res.forecast(horizon=1, reindex=False)
        idx.append(r.index[i])
        var_f.append(f.variance.iloc[-1, 0])
        mu_f.append(params["mu"])
        nu_f.append(params.get("nu", np.nan))
    return pd.DataFrame({"var": var_f, "mu": mu_f, "nu": nu_f}, index=pd.DatetimeIndex(idx, name="date"))


def term_structure(fit: FullSampleFit, horizon: int = 14) -> np.ndarray:
    """Annualised volatility path (%) for 1..horizon days ahead from the full-sample fit."""
    f = fit.result.forecast(horizon=horizon, reindex=False)
    return np.sqrt(f.variance.iloc[-1].to_numpy()) * math.sqrt(config.TRADING_DAYS)
