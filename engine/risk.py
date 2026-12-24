"""Institutional portfolio performance, tail-risk (VaR/CVaR), and crisis replay analytics."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Dict, Iterable, List, Tuple

import numpy as np
import pandas as pd
from scipy.stats import kurtosis, norm, skew

TRADING_DAYS = 252


@dataclass(frozen=True)
class CrisisWindow:
    id: str
    label: str
    start: str
    end: str
    description: str


DEFAULT_CRISES: Tuple[CrisisWindow, ...] = (
    CrisisWindow(
        id="try_shock_2018",
        label="2018 TRY Currency Shock",
        start="2018-07-02",
        end="2018-09-14",
        description="August 2018 Turkish lira liquidity crunch and CBRT 625 bps emergency hike.",
    ),
    CrisisWindow(
        id="covid_2020",
        label="2020 COVID-19 Crash",
        start="2020-02-19",
        end="2020-03-23",
        description="Global equity liquidity shock and rapid flight to sovereign duration and gold.",
    ),
    CrisisWindow(
        id="rate_hike_2022",
        label="2022 Global Rate Hike Shock",
        start="2022-01-03",
        end="2022-10-14",
        description="Simultaneous equity and US Treasury selloff during aggressive Fed/ECB tightening.",
    ),
    CrisisWindow(
        id="turkiye_pivot_2023",
        label="2023 Türkiye Monetary Pivot",
        start="2023-05-29",
        end="2023-12-29",
        description="Post-election return to orthodox CBRT tightening (8.5% to 42.5%) and TRY repricing.",
    ),
)


def compute_drawdown_series(returns: pd.Series) -> pd.Series:
    """Compute percentage drawdown series from daily simple returns."""
    wealth = (1.0 + returns.fillna(0.0)).cumprod()
    running_max = wealth.cummax()
    return wealth / running_max - 1.0


def historical_var_cvar(returns: np.ndarray, alpha: float = 0.99) -> Tuple[float, float]:
    """Return positive 1-day Historical VaR and Expected Shortfall (CVaR) losses."""
    r = np.asarray(returns, dtype=float)
    r = r[np.isfinite(r)]
    if r.size == 0:
        return 0.0, 0.0
    q = float(np.quantile(r, 1.0 - alpha))
    tail = r[r <= q]
    var_loss = max(0.0, -q)
    cvar_loss = max(var_loss, -float(tail.mean())) if tail.size > 0 else var_loss
    return var_loss, cvar_loss


def parametric_var_cvar(returns: np.ndarray, alpha: float = 0.99) -> Tuple[float, float]:
    """Return positive 1-day Gaussian parametric VaR and Expected Shortfall (CVaR)."""
    r = np.asarray(returns, dtype=float)
    r = r[np.isfinite(r)]
    if r.size < 2:
        return 0.0, 0.0
    mu = float(np.mean(r))
    sigma = float(np.std(r, ddof=1))
    z = float(norm.ppf(1.0 - alpha))  # negative
    var_loss = max(0.0, -(mu + z * sigma))
    es_multiplier = float(norm.pdf(z) / (1.0 - alpha))
    cvar_loss = max(var_loss, -(mu - sigma * es_multiplier))
    return var_loss, cvar_loss


def cornish_fisher_var(returns: np.ndarray, alpha: float = 0.99) -> float:
    """Return positive 1-day Cornish-Fisher VaR accounting for skewness and excess kurtosis."""
    r = np.asarray(returns, dtype=float)
    r = r[np.isfinite(r)]
    if r.size < 4:
        return parametric_var_cvar(r, alpha=alpha)[0]
    mu = float(np.mean(r))
    sigma = float(np.std(r, ddof=1))
    s = float(skew(r, bias=False))
    k = float(kurtosis(r, fisher=True, bias=False))  # excess kurtosis
    z = float(norm.ppf(1.0 - alpha))  # negative quantile
    z_cf = (
        z
        + (z**2 - 1.0) * s / 6.0
        + (z**3 - 3.0 * z) * k / 24.0
        - (2.0 * z**3 - 5.0 * z) * (s**2) / 36.0
    )
    # Guard against non-monotonic polynomial inversion in extreme kurtosis regimes
    z_cf = min(z_cf, z * 0.5)
    return max(0.0, -(mu + z_cf * sigma))


def summarize_performance(
    returns: pd.Series,
    rf_annual: float = 0.0,
    avg_monthly_turnover: float = 0.0,
) -> Dict[str, float]:
    """Compute institutional performance & risk KPIs for a daily return series."""
    r = returns.dropna()
    n = len(r)
    if n < 2:
        raise ValueError("Need at least 2 observations to summarize performance.")

    wealth = (1.0 + r).cumprod()
    total_return = float(wealth.iloc[-1] - 1.0)
    years = n / TRADING_DAYS
    cagr = float(wealth.iloc[-1] ** (1.0 / years) - 1.0) if years > 0 else 0.0
    ann_vol = float(r.std(ddof=1) * np.sqrt(TRADING_DAYS))

    rf_daily = (1.0 + rf_annual) ** (1.0 / TRADING_DAYS) - 1.0
    excess = r - rf_daily
    sharpe = float((excess.mean() / r.std(ddof=1)) * np.sqrt(TRADING_DAYS)) if ann_vol > 0 else 0.0

    downside = np.minimum(excess.values, 0.0)
    downside_dev = float(np.sqrt(np.mean(downside**2)) * np.sqrt(TRADING_DAYS))
    sortino = float((excess.mean() * TRADING_DAYS) / downside_dev) if downside_dev > 0 else 0.0

    dd = compute_drawdown_series(r)
    max_dd = float(dd.min())  # negative number
    calmar = float(cagr / abs(max_dd)) if max_dd < -1e-9 else 0.0

    h_var95, h_cvar95 = historical_var_cvar(r.values, alpha=0.95)
    h_var99, h_cvar99 = historical_var_cvar(r.values, alpha=0.99)
    p_var99, p_cvar99 = parametric_var_cvar(r.values, alpha=0.99)
    cf_var99 = cornish_fisher_var(r.values, alpha=0.99)

    return {
        "total_return_pct": round(total_return * 100.0, 2),
        "cagr_pct": round(cagr * 100.0, 2),
        "ann_vol_pct": round(ann_vol * 100.0, 2),
        "sharpe": round(sharpe, 3),
        "sortino": round(sortino, 3),
        "calmar": round(calmar, 3),
        "max_drawdown_pct": round(max_dd * 100.0, 2),
        "skewness": round(float(skew(r.values, bias=False)), 3),
        "excess_kurtosis": round(float(kurtosis(r.values, fisher=True, bias=False)), 3),
        "hist_var_95_pct": round(h_var95 * 100.0, 2),
        "hist_cvar_95_pct": round(h_cvar95 * 100.0, 2),
        "hist_var_99_pct": round(h_var99 * 100.0, 2),
        "hist_cvar_99_pct": round(h_cvar99 * 100.0, 2),
        "param_var_99_pct": round(p_var99 * 100.0, 2),
        "param_cvar_99_pct": round(p_cvar99 * 100.0, 2),
        "cf_var_99_pct": round(cf_var99 * 100.0, 2),
        "avg_monthly_turnover_pct": round(avg_monthly_turnover * 100.0, 2),
    }


def evaluate_crisis_windows(
    strategy_returns: Dict[str, pd.Series],
    asset_returns: pd.DataFrame,
    crises: Iterable[CrisisWindow] = DEFAULT_CRISES,
) -> List[Dict[str, object]]:
    """Replay historical stress windows for all strategies and individual assets."""
    out: List[Dict[str, object]] = []
    for c in crises:
        s_scores: Dict[str, float] = {}
        for name, ser in strategy_returns.items():
            sub = ser.loc[c.start : c.end].dropna()
            if len(sub) > 0:
                s_scores[name] = round(float((1.0 + sub).prod() - 1.0) * 100.0, 2)
        a_scores: Dict[str, float] = {}
        sub_df = asset_returns.loc[c.start : c.end].dropna(how="all")
        if len(sub_df) > 0:
            for col in sub_df.columns:
                a_scores[col] = round(float((1.0 + sub_df[col].fillna(0.0)).prod() - 1.0) * 100.0, 2)
        if s_scores:
            out.append(
                {
                    "id": c.id,
                    "label": c.label,
                    "start": c.start,
                    "end": c.end,
                    "description": c.description,
                    "strategy_returns_pct": s_scores,
                    "asset_returns_pct": a_scores,
                }
            )
    return out
