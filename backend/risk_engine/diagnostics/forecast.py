"""Forecast-accuracy evaluation (original cell 12)."""
from __future__ import annotations

import math

import numpy as np
import pandas as pd
from scipy import stats


def losses(returns_pct: pd.Series, variance_forecast: pd.Series) -> tuple[pd.Series, pd.Series]:
    """MSE and QLIKE loss per day, with the squared return as the realised-variance proxy.

    QLIKE = r^2/h - ln(r^2/h) - 1. It is undefined when r = 0, so those days are excluded.
    """
    proxy = returns_pct ** 2
    h = variance_forecast
    mse = (proxy - h) ** 2
    valid = proxy > 0
    ratio = proxy[valid] / h[valid]
    qlike = ratio - np.log(ratio) - 1
    return mse, qlike


def diebold_mariano(l1: pd.Series, l2: pd.Series) -> tuple[float, float]:
    """DM statistic with Newey-West HAC variance, lag floor(T^(1/3)). Negative = model 1 better."""
    d = (l1 - l2).dropna().to_numpy()
    T = len(d)
    lag = int(np.floor(T ** (1 / 3)))
    d_c = d - d.mean()
    gamma0 = np.dot(d_c, d_c) / T
    lrv = gamma0 + 2 * sum((1 - k / (lag + 1)) * np.dot(d_c[k:], d_c[:-k]) / T for k in range(1, lag + 1))
    stat = d.mean() / math.sqrt(lrv / T)
    return float(stat), float(2 * (1 - stats.norm.cdf(abs(stat))))


def qlike_gain_pct(qlike_model: pd.Series, qlike_bench: pd.Series) -> float:
    """100 * (1 - mean QLIKE_model / mean QLIKE_benchmark)."""
    return float(100 * (1 - qlike_model.mean() / qlike_bench.mean()))
