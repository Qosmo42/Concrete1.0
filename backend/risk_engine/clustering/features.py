"""Per-stock features for one yearly window (original ``run_kmeans_for_window``).

Units: Mean Returns and Volatility are annualised decimals (0.12 = 12%). Sharpe has no
risk-free rate. Max Drawdown is a negative decimal. MA ratio is dimensionless.
"""
from __future__ import annotations

import numpy as np
import pandas as pd

from .. import config

FEATURES = ["Mean Returns", "Volatility", "Sharpe Ratio", "Max Drawdown", "Rolling_50_200_Ratio"]


def window_prices(panel: pd.DataFrame, start: str, end: str) -> pd.DataFrame:
    """Close prices from ``start`` to ``end`` INCLUSIVE (label slicing, as the original)."""
    return panel.loc[start:end]


def window_returns(prices: pd.DataFrame) -> pd.DataFrame:
    """Simple daily returns, as in the original.

    pandas 2.2 ``pct_change()`` forward-fills gaps before differencing (deprecated
    default), and that is written out explicitly here. Then any date with a missing value
    is dropped, followed by any ticker with a missing value.
    """
    return prices.ffill().pct_change(fill_method=None).dropna().dropna(axis=1)


def window_features(prices: pd.DataFrame, trading_days: int = config.TRADING_DAYS) -> pd.DataFrame:
    returns = window_returns(prices)
    out = pd.DataFrame(index=returns.columns)
    out["Mean Returns"] = returns.mean() * trading_days
    out["Volatility"] = returns.std() * np.sqrt(trading_days)
    out["Sharpe Ratio"] = out["Mean Returns"] / out["Volatility"]
    cum = (1 + returns).cumprod()
    out["Max Drawdown"] = (cum / cum.cummax() - 1).min()
    ratio = {}
    for ticker in prices.columns:
        if ticker not in out.index:
            continue
        ma50 = prices[ticker].rolling(50).mean()
        ma200 = prices[ticker].rolling(200).mean()
        if (not ma200.empty and not ma50.empty and ma200.iloc[-1] and ma50.iloc[-1]
                and not np.isnan(ma200.iloc[-1]) and not np.isnan(ma50.iloc[-1])):
            ratio[ticker] = ma50.iloc[-1] / ma200.iloc[-1]
    out["Rolling_50_200_Ratio"] = pd.Series(ratio, dtype=float)
    return out.dropna()


def minmax_1_10(features: pd.DataFrame) -> pd.DataFrame:
    """Per-feature min-max scaling to [1, 10]."""
    return (features - features.min()) / (features.max() - features.min()) * 9 + 1
