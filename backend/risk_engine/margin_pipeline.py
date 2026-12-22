"""Module A pipeline: volatility models, VaR, backtests, forecast accuracy, margin proxy.

Every output frame is indexed by the date the forecast or VaR applies to. A VaR
dated t uses information up to t-1 only.
"""
from __future__ import annotations

from dataclasses import dataclass, field

import pandas as pd

from . import config
from .backtesting import tests as bt
from .backtesting import var as v
from .data import returns as rt
from .data import snapshot
from .diagnostics import forecast as fc
from .diagnostics import procyclicality as pc
from .ewma.model import ewma_variance
from .garch import model as gm
from .historical.model import hist_variance, historical_simulation_var

MODELS = {
    "garch_t": {"label": "GARCH(1,1)-t", "origin": "original", "distribution": "Student-t (fitted nu)"},
    "ewma": {"label": "EWMA (RiskMetrics, λ=0.94)", "origin": "original", "distribution": "Normal"},
    "hist21": {"label": "Historical vol (21-day)", "origin": "new", "distribution": "Normal"},
    "hs500": {"label": "Historical simulation (500-day)", "origin": "new", "distribution": "Empirical"},
}


@dataclass
class InstrumentResult:
    name: str
    ticker: str
    returns: pd.Series                    # full sample, %
    full_fit: gm.FullSampleFit
    jumps: pd.DataFrame
    ewma_var_full: pd.Series             # %^2, full sample (pre-OOS values seeded with look-ahead)
    hist_var_full: pd.Series             # %^2
    oos: pd.DataFrame                    # out-of-sample frame
    var: dict = field(default_factory=dict)        # (model, level) -> Series (%)
    breach: dict = field(default_factory=dict)     # (model, level) -> bool Series
    backtests: list = field(default_factory=list)
    accuracy: dict = field(default_factory=dict)
    margin: dict = field(default_factory=dict)     # model -> margin proxy Series
    margin_metrics: dict = field(default_factory=dict)
    margin_events: dict = field(default_factory=dict)


def oos_frame(r: pd.Series, g: pd.DataFrame, ewma_var: pd.Series, hist_var: pd.Series) -> pd.DataFrame:
    df = pd.DataFrame(index=g.index)
    df["ret"] = r.loc[g.index]
    df["garch_var"] = g["var"]
    df["mu"] = g["mu"]
    df["nu"] = g["nu"]
    df["ewma_var"] = ewma_var.loc[g.index]
    df["hist_var"] = hist_var.loc[g.index]
    # Same sample rule as the original: drop days where any of the three forecasts is missing.
    return df.dropna(subset=["garch_var", "ewma_var", "hist_var"])


def var_series(df: pd.DataFrame, r: pd.Series, level: float) -> dict[str, pd.Series]:
    hs = historical_simulation_var(r, level).reindex(df.index)
    return {
        "garch_t": v.garch_t_var(df["mu"], df["garch_var"], df["nu"], level),
        "ewma": v.normal_var(df["ewma_var"], level),
        "hist21": v.normal_var(df["hist_var"], level),
        "hs500": hs,
    }


def run_instrument(name: str, prices: pd.Series, rolling: pd.DataFrame | None = None) -> InstrumentResult:
    r = rt.log_returns_pct(prices)
    fit = gm.fit_full_sample(r)
    g = rolling if rolling is not None else gm.rolling_forecast(r)
    ewma_full, hist_full = ewma_variance(r), hist_variance(r)
    df = oos_frame(r, g, ewma_full, hist_full)
    res = InstrumentResult(name=name, ticker=snapshot.GARCH_TICKERS.get(name, name), returns=r, full_fit=fit,
                           jumps=rt.flag_jumps(r, config.JUMP_THRESHOLD), ewma_var_full=ewma_full,
                           hist_var_full=hist_full, oos=df)

    for level in config.VAR_LEVELS:
        q = 1 - level
        for model, s in var_series(df, r, level).items():
            res.var[(model, level)] = s
            ok = s.notna()
            b = v.breaches(df["ret"][ok], s[ok])
            res.breach[(model, level)] = b
            k, c, cc = bt.kupiec(b, q), bt.christoffersen_independence(b), bt.conditional_coverage(b, q)
            res.backtests.append({
                "model": model, "level": level, "days": int(len(b)), "expected_breaches": q * len(b),
                "breaches": int(b.sum()), "breach_rate_pct": float(100 * b.mean()),
                "kupiec": k.to_dict(), "christoffersen": c.to_dict(), "conditional_coverage": cc.to_dict(),
                "pass_both": bool(k.passed and c.passed),
            })

    losses = {m: fc.losses(df["ret"], df[col]) for m, col in
              (("garch_t", "garch_var"), ("ewma", "ewma_var"), ("hist21", "hist_var"))}
    res.accuracy = {"mse": {m: float(l[0].mean()) for m, l in losses.items()},
                    "qlike": {m: float(l[1].mean()) for m, l in losses.items()}}
    for bench in ("ewma", "hist21"):
        stat, p = fc.diebold_mariano(losses["garch_t"][1], losses[bench][1])
        res.accuracy[f"vs_{bench}"] = {"qlike_gain_pct": fc.qlike_gain_pct(losses["garch_t"][1], losses[bench][1]),
                                       "dm_stat": stat, "dm_p": p, "significant_5pct": bool(stat < 0 and p < 0.05)}

    for model in MODELS:
        m = pc.margin_proxy(res.var[(model, 0.99)])
        res.margin[model] = m
        met = pc.procyclicality_metrics(m)
        met["corr_margin5d_prior_return5d"] = pc.margin_return_correlation(m, r)
        res.margin_metrics[model] = met
        res.margin_events[model] = pc.sharp_increase_events(m)
    return res


def run_all(rolling: dict[str, pd.DataFrame] | None = None,
            vintage: str = "reference") -> dict[str, InstrumentResult]:
    prices = snapshot.garch_prices(vintage)
    return {n: run_instrument(n, p, (rolling or {}).get(n)) for n, p in prices.items()}
