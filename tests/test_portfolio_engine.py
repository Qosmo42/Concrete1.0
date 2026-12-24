"""Unit tests verifying mathematical invariants of the portfolio and risk engine."""

from __future__ import annotations

import numpy as np
import pandas as pd

from engine.portfolio import (
    black_litterman_posterior,
    condition_number,
    estimate_ledoit_wolf_cov,
    estimate_sample_cov,
    risk_contributions,
    run_walk_forward_backtest,
    solve_min_variance,
    solve_risk_parity,
)
from engine.risk import (
    cornish_fisher_var,
    historical_var_cvar,
    parametric_var_cvar,
    summarize_performance,
)


def _synthetic_returns(n_days: int = 600, n_assets: int = 5, seed: int = 42) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    dates = pd.bdate_range("2022-01-03", periods=n_days)
    # Correlated factor structure + idiosyncratic noise
    factor = rng.normal(0.0003, 0.01, size=(n_days, 1))
    loadings = np.array([[1.2, 0.9, 0.6, -0.2, 0.3]])
    idio = rng.normal(0.0, [0.018, 0.012, 0.009, 0.006, 0.014], size=(n_days, n_assets))
    cols = ["XU100_USD", "DAX_USD", "SP500", "UST_7_10Y", "TRY_CARRY"]
    return pd.DataFrame(factor @ loadings + idio, index=dates, columns=cols)


def test_ledoit_wolf_improves_conditioning_and_is_spd():
    df = _synthetic_returns(n_days=90, n_assets=5)
    cov_s = estimate_sample_cov(df)
    cov_lw, shrink = estimate_ledoit_wolf_cov(df)
    assert 0.0 <= shrink <= 1.0
    assert np.all(np.linalg.eigvalsh(cov_lw) > 0)
    assert condition_number(cov_lw) <= condition_number(cov_s) + 1e-6


def test_risk_parity_achieves_equal_risk_contributions():
    df = _synthetic_returns(n_days=400, n_assets=5)
    cov_lw, _ = estimate_ledoit_wolf_cov(df)
    w_erc = solve_risk_parity(cov_lw, max_weight=0.80, min_weight=0.01)
    assert np.isclose(w_erc.sum(), 1.0, atol=1e-8)
    rc = risk_contributions(w_erc, cov_lw)
    assert np.allclose(rc, np.full(5, 0.20), atol=1e-3)


def test_min_variance_beats_equal_weight_in_sample():
    df = _synthetic_returns(n_days=400, n_assets=5)
    cov_lw, _ = estimate_ledoit_wolf_cov(df)
    w_mv = solve_min_variance(cov_lw, max_weight=0.60)
    w_eq = np.full(5, 0.20)
    assert float(w_mv @ cov_lw @ w_mv) <= float(w_eq @ cov_lw @ w_eq) + 1e-10


def test_black_litterman_converges_to_prior_without_views_and_tilts_with_views():
    df = _synthetic_returns(n_days=400, n_assets=5)
    cov_lw, _ = estimate_ledoit_wolf_cov(df)
    w_eq = np.full(5, 0.20)

    pi, mu0, _ = black_litterman_posterior(cov_lw, w_eq, np.empty((0, 5)), np.empty((0,)))
    assert np.allclose(pi, mu0, atol=1e-10)

    # Strong positive view on asset 0 over asset 3
    P = np.array([[1.0, 0.0, 0.0, -1.0, 0.0]])
    Q = np.array([0.12])
    _, mu1, _ = black_litterman_posterior(cov_lw, w_eq, P, Q, tau=0.05)
    assert (mu1[0] - mu1[3]) > (pi[0] - pi[3])


def test_var_cvar_invariants_and_cornish_fisher_tail_sensitivity():
    rng = np.random.default_rng(7)
    # Negatively skewed fat-tailed returns
    normal_part = rng.normal(0.0005, 0.01, size=2000)
    crashes = rng.normal(-0.08, 0.02, size=40)
    fat_tail = np.concatenate([normal_part, crashes])

    h_var, h_cvar = historical_var_cvar(fat_tail, alpha=0.99)
    p_var, p_cvar = parametric_var_cvar(fat_tail, alpha=0.99)
    cf_var = cornish_fisher_var(fat_tail, alpha=0.99)

    assert h_cvar >= h_var > 0
    assert p_cvar >= p_var > 0
    # Cornish-Fisher must penalize negative skewness & heavy tails more than Gaussian VaR
    assert cf_var > p_var


def test_walk_forward_backtest_zero_lookahead_and_valid_metrics():
    df = _synthetic_returns(n_days=420, n_assets=5)
    real_rate = pd.Series(5.0, index=df.index)
    wf = run_walk_forward_backtest(df, real_rate, lookback_days=200, tx_cost_bps=10.0)

    for name, ser in wf.strategy_returns.items():
        # Every OOS return date must be strictly after the first rebalance date
        first_reb = wf.weights_history[name].index[0]
        assert ser.index[0] > first_reb
        kpis = summarize_performance(ser, avg_monthly_turnover=wf.turnovers[name])
        assert kpis["hist_cvar_99_pct"] >= kpis["hist_var_99_pct"]
        assert kpis["max_drawdown_pct"] <= 0.0
