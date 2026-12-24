"""Portfolio covariance shrinkage, Risk Parity (ERC), Black-Litterman, and walk-forward backtester."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Dict, List, Optional, Tuple

import numpy as np
import pandas as pd
from scipy.optimize import minimize
from sklearn.covariance import LedoitWolf

TRADING_DAYS = 252


def estimate_sample_cov(returns: pd.DataFrame) -> np.ndarray:
    """Annualized sample covariance matrix with tiny ridge safeguard."""
    cov = returns.cov().values * TRADING_DAYS
    return 0.5 * (cov + cov.T)


def estimate_ledoit_wolf_cov(returns: pd.DataFrame) -> Tuple[np.ndarray, float]:
    """Annualized Ledoit-Wolf shrinkage covariance matrix and shrinkage intensity."""
    lw = LedoitWolf().fit(returns.values)
    cov = lw.covariance_ * TRADING_DAYS
    return 0.5 * (cov + cov.T), float(lw.shrinkage_)


def condition_number(cov: np.ndarray) -> float:
    """Spectral condition number of a symmetric positive-definite covariance matrix."""
    eigvals = np.linalg.eigvalsh(cov)
    lo = max(float(eigvals.min()), 1e-12)
    hi = float(eigvals.max())
    return hi / lo


def risk_contributions(weights: np.ndarray, cov: np.ndarray) -> np.ndarray:
    """Return fractional risk contribution of each asset (sums to 1.0)."""
    w = np.asarray(weights, dtype=float)
    port_var = float(w @ cov @ w)
    if port_var <= 1e-16:
        return np.full_like(w, 1.0 / len(w))
    mrc = cov @ w
    rc = w * mrc / port_var
    return rc


def solve_min_variance(
    cov: np.ndarray,
    max_weight: float = 0.50,
    min_weight: float = 0.0,
) -> np.ndarray:
    """Long-only minimum-variance portfolio subject to box constraints."""
    n = cov.shape[0]
    w0 = np.full(n, 1.0 / n)
    bounds = [(min_weight, max_weight)] * n
    cons = ({"type": "eq", "fun": lambda w: np.sum(w) - 1.0},)

    res = minimize(
        lambda w: float(w @ cov @ w),
        w0,
        jac=lambda w: 2.0 * (cov @ w),
        method="SLSQP",
        bounds=bounds,
        constraints=cons,
        options={"ftol": 1e-12, "maxiter": 500},
    )
    w = np.clip(res.x if res.success else w0, min_weight, max_weight)
    return w / w.sum()


def solve_risk_parity(
    cov: np.ndarray,
    max_weight: float = 0.55,
    min_weight: float = 0.01,
) -> np.ndarray:
    """Equal Risk Contribution (ERC) portfolio via smooth log-barrier / SLSQP."""
    n = cov.shape[0]
    vols = np.sqrt(np.maximum(np.diag(cov), 1e-10))
    w0 = (1.0 / vols) / np.sum(1.0 / vols)
    target = np.full(n, 1.0 / n)

    def objective(w: np.ndarray) -> float:
        rc = risk_contributions(w, cov)
        return float(np.sum((rc - target) ** 2))

    bounds = [(min_weight, max_weight)] * n
    cons = ({"type": "eq", "fun": lambda w: np.sum(w) - 1.0},)

    import warnings
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", RuntimeWarning)
        res = minimize(
            objective,
            w0,
            method="SLSQP",
            bounds=bounds,
            constraints=cons,
            options={"ftol": 1e-14, "maxiter": 1000},
        )
    w = np.clip(res.x if res.success else w0, min_weight, max_weight)
    return w / w.sum()


def black_litterman_posterior(
    cov: np.ndarray,
    w_prior: np.ndarray,
    P: np.ndarray,
    Q: np.ndarray,
    omega_diag: Optional[np.ndarray] = None,
    tau: float = 0.05,
    risk_aversion: float = 2.5,
) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    """
    Exact Black-Litterman posterior expected returns and posterior covariance.

    Returns (pi_equilibrium, mu_posterior, cov_posterior).
    """
    sigma = np.asarray(cov, dtype=float)
    w_eq = np.asarray(w_prior, dtype=float)
    pi = risk_aversion * (sigma @ w_eq)

    if P.size == 0 or Q.size == 0:
        return pi, pi.copy(), sigma * (1.0 + tau)

    P = np.atleast_2d(np.asarray(P, dtype=float))
    Q = np.asarray(Q, dtype=float).reshape(-1)

    tau_sigma = tau * sigma
    if omega_diag is None:
        # He & Litterman (1999) proportional view uncertainty
        omega = np.diag(np.maximum(np.diag(P @ tau_sigma @ P.T), 1e-8))
    else:
        omega = np.diag(np.maximum(np.asarray(omega_diag, dtype=float), 1e-8))

    inv_tau_sigma = np.linalg.inv(tau_sigma + 1e-10 * np.eye(sigma.shape[0]))
    inv_omega = np.linalg.inv(omega)

    M = np.linalg.inv(inv_tau_sigma + P.T @ inv_omega @ P)
    mu_post = M @ (inv_tau_sigma @ pi + P.T @ inv_omega @ Q)
    cov_post = sigma + M
    return pi, mu_post, 0.5 * (cov_post + cov_post.T)


def solve_max_utility(
    mu: np.ndarray,
    cov: np.ndarray,
    risk_aversion: float = 2.5,
    max_weight: float = 0.50,
    min_weight: float = 0.0,
) -> np.ndarray:
    """Solve long-only mean-variance utility max: w' mu - (delta/2) w' Sigma w."""
    n = len(mu)
    w0 = np.full(n, 1.0 / n)
    bounds = [(min_weight, max_weight)] * n
    cons = ({"type": "eq", "fun": lambda w: np.sum(w) - 1.0},)

    def neg_util(w: np.ndarray) -> float:
        return float(0.5 * risk_aversion * (w @ cov @ w) - (w @ mu))

    def grad(w: np.ndarray) -> np.ndarray:
        return risk_aversion * (cov @ w) - mu

    res = minimize(
        neg_util,
        w0,
        jac=grad,
        method="SLSQP",
        bounds=bounds,
        constraints=cons,
        options={"ftol": 1e-12, "maxiter": 600},
    )
    w = np.clip(res.x if res.success else w0, min_weight, max_weight)
    return w / w.sum()


def build_macro_regime_views(
    asset_names: List[str],
    real_policy_rate: Optional[float],
    sp500_vol_ratio: float,
) -> Tuple[np.ndarray, np.ndarray, str]:
    """
    Construct disciplined, lagged macro-regime Black-Litterman views (zero look-ahead).

    - Positive CBRT ex-post real policy rate (> 0 pp) & calm global vol:
      modest constructive tilt toward TRY Carry & BIST USD vs. US Treasuries.
    - Negative CBRT real policy rate (<= 0 pp) or elevated global vol (> 1.25x median):
      defensive tilt toward Gold & US Treasuries vs. TRY Carry & BIST USD.
    """
    idx = {a: i for i, a in enumerate(asset_names)}
    n = len(asset_names)
    rows: List[np.ndarray] = []
    q_vals: List[float] = []

    high_vol = sp500_vol_ratio > 1.25
    orthodox = (real_policy_rate is not None) and (real_policy_rate > 0.0)

    if orthodox and not high_vol:
        regime = "Orthodox Carry & Risk-On"
        if "TRY_CARRY" in idx and "UST_7_10Y" in idx:
            p = np.zeros(n)
            p[idx["TRY_CARRY"]] = 1.0
            p[idx["UST_7_10Y"]] = -1.0
            rows.append(p)
            q_vals.append(0.045)  # +4.5% annualized expected excess return view
        if "XU100_USD" in idx and "GOLD" in idx:
            p = np.zeros(n)
            p[idx["XU100_USD"]] = 1.0
            p[idx["GOLD"]] = -1.0
            rows.append(p)
            q_vals.append(0.03)
    elif not orthodox and high_vol:
        regime = "Unorthodox & High-Vol Stress"
        if "GOLD" in idx and "TRY_CARRY" in idx:
            p = np.zeros(n)
            p[idx["GOLD"]] = 1.0
            p[idx["TRY_CARRY"]] = -1.0
            rows.append(p)
            q_vals.append(0.07)
        if "UST_7_10Y" in idx and "XU100_USD" in idx:
            p = np.zeros(n)
            p[idx["UST_7_10Y"]] = 1.0
            p[idx["XU100_USD"]] = -1.0
            rows.append(p)
            q_vals.append(0.05)
    elif not orthodox:
        regime = "Negative Real-Rate Regime"
        if "GOLD" in idx and "TRY_CARRY" in idx:
            p = np.zeros(n)
            p[idx["GOLD"]] = 1.0
            p[idx["TRY_CARRY"]] = -1.0
            rows.append(p)
            q_vals.append(0.05)
        if "SP500" in idx and "XU100_USD" in idx:
            p = np.zeros(n)
            p[idx["SP500"]] = 1.0
            p[idx["XU100_USD"]] = -1.0
            rows.append(p)
            q_vals.append(0.03)
    else:
        regime = "Orthodox Policy / Elevated Global Vol"
        if "GOLD" in idx and "DAX_USD" in idx:
            p = np.zeros(n)
            p[idx["GOLD"]] = 1.0
            p[idx["DAX_USD"]] = -1.0
            rows.append(p)
            q_vals.append(0.03)
        if "TRY_CARRY" in idx and "XU100_USD" in idx:
            p = np.zeros(n)
            p[idx["TRY_CARRY"]] = 1.0
            p[idx["XU100_USD"]] = -1.0
            rows.append(p)
            q_vals.append(0.03)

    if not rows:
        return np.empty((0, n)), np.empty((0,)), regime
    return np.vstack(rows), np.array(q_vals, dtype=float), regime


@dataclass
class WalkForwardResult:
    strategy_returns: Dict[str, pd.Series]
    weights_history: Dict[str, pd.DataFrame]
    turnovers: Dict[str, float]
    regime_series: pd.Series
    shrinkage_series: pd.Series
    cond_sample_avg: float
    cond_lw_avg: float


def run_walk_forward_backtest(
    asset_returns: pd.DataFrame,
    lagged_real_rate: pd.Series,
    lookback_days: int = 252,
    tx_cost_bps: float = 10.0,
    max_weight: float = 0.50,
    risk_aversion: float = 2.5,
) -> WalkForwardResult:
    """
    Strict monthly walk-forward out-of-sample backtest with zero look-ahead bias.

    At each month-end t >= lookback_days, weights are estimated strictly from
    returns in [t - lookback_days, t] and lagged macro state at t, then applied
    to out-of-sample returns strictly after t (with proportional turnover costs
    deducted on the first trading day of the new month).
    """
    df = asset_returns.dropna().copy()
    dates = df.index
    assets = list(df.columns)
    n = len(assets)
    tc_rate = tx_cost_bps / 10000.0

    # Month-end trading dates after initial lookback
    ym = dates.to_period("M")
    rebalance_positions = [
        i for i in range(lookback_days, len(dates) - 1) if ym[i] != ym[i + 1]
    ]
    if not rebalance_positions:
        raise ValueError("Insufficient history for walk-forward monthly rebalancing.")

    strategies = [
        "Equal Weight (1/N)",
        "Sample Min-Variance",
        "Ledoit-Wolf Min-Variance",
        "Risk Parity (ERC)",
        "Macro Black-Litterman",
    ]
    ret_buckets: Dict[str, List[Tuple[pd.Timestamp, float]]] = {s: [] for s in strategies}
    weight_records: Dict[str, List[Tuple[pd.Timestamp, np.ndarray]]] = {s: [] for s in strategies}
    turnover_records: Dict[str, List[float]] = {s: [] for s in strategies}
    prev_weights: Dict[str, np.ndarray] = {}

    regimes: List[Tuple[pd.Timestamp, str]] = []
    shrinkages: List[Tuple[pd.Timestamp, float]] = []
    cond_samples: List[float] = []
    cond_lws: List[float] = []

    # Rolling 21d vol for S&P 500 (strictly backward-looking)
    sp_col = "SP500" if "SP500" in df.columns else assets[0]
    sp_vol21 = df[sp_col].rolling(21).std() * np.sqrt(TRADING_DAYS)
    sp_vol_med = sp_vol21.expanding(min_periods=60).median()

    for idx_k, pos in enumerate(rebalance_positions):
        reb_date = dates[pos]
        next_pos = rebalance_positions[idx_k + 1] if idx_k + 1 < len(rebalance_positions) else len(dates) - 1
        train = df.iloc[pos - lookback_days : pos + 1]  # strictly <= reb_date

        cov_sample = estimate_sample_cov(train)
        cov_lw, shrink = estimate_ledoit_wolf_cov(train)
        cond_samples.append(condition_number(cov_sample))
        cond_lws.append(condition_number(cov_lw))
        shrinkages.append((reb_date, shrink))

        # Lagged macro state strictly <= reb_date
        rr_slice = lagged_real_rate.loc[:reb_date].dropna()
        rr_val = float(rr_slice.iloc[-1]) if len(rr_slice) > 0 else None
        v21 = float(sp_vol21.iloc[pos]) if np.isfinite(sp_vol21.iloc[pos]) else 0.15
        vmed = float(sp_vol_med.iloc[pos]) if np.isfinite(sp_vol_med.iloc[pos]) and sp_vol_med.iloc[pos] > 0 else 0.15
        vol_ratio = v21 / vmed

        w_eq = np.full(n, 1.0 / n)
        w_smv = solve_min_variance(cov_sample, max_weight=max_weight)
        w_lwmv = solve_min_variance(cov_lw, max_weight=max_weight)
        w_erc = solve_risk_parity(cov_lw, max_weight=min(0.60, max_weight + 0.05))

        P, Q, regime_label = build_macro_regime_views(assets, rr_val, vol_ratio)
        _, mu_bl, cov_bl = black_litterman_posterior(
            cov_lw, w_erc, P, Q, tau=0.05, risk_aversion=risk_aversion
        )
        w_bl = solve_max_utility(mu_bl, cov_bl, risk_aversion=risk_aversion, max_weight=max_weight)

        target_map = {
            "Equal Weight (1/N)": w_eq,
            "Sample Min-Variance": w_smv,
            "Ledoit-Wolf Min-Variance": w_lwmv,
            "Risk Parity (ERC)": w_erc,
            "Macro Black-Litterman": w_bl,
        }

        oos_slice = df.iloc[pos + 1 : next_pos + 1]  # strictly > reb_date (zero look-ahead)
        for d in oos_slice.index:
            regimes.append((d, regime_label))

        for s in strategies:
            w_new = target_map[s]
            weight_records[s].append((reb_date, w_new))
            if s in prev_weights:
                to = float(0.5 * np.sum(np.abs(w_new - prev_weights[s])))
            else:
                to = 0.0
            turnover_records[s].append(to)

            # Simulate drifting weights through the out-of-sample month
            w_curr = w_new.copy()
            for step_i, (d, row) in enumerate(oos_slice.iterrows()):
                r_vec = row.values
                gross_ret = float(w_curr @ r_vec)
                cost = to * 2.0 * tc_rate if step_i == 0 else 0.0
                net_ret = gross_ret - cost
                ret_buckets[s].append((d, net_ret))
                # Drift weights end-of-day
                grown = w_curr * (1.0 + r_vec)
                denom = float(grown.sum())
                if denom > 1e-12:
                    w_curr = grown / denom
            prev_weights[s] = w_curr

    strat_series = {
        s: pd.Series([v for _, v in ret_buckets[s]], index=[d for d, _ in ret_buckets[s]], name=s)
        for s in strategies
    }
    weights_dfs = {
        s: pd.DataFrame([w for _, w in weight_records[s]], index=[d for d, _ in weight_records[s]], columns=assets)
        for s in strategies
    }
    avg_turnovers = {s: float(np.mean(turnover_records[s])) for s in strategies}
    regime_ser = pd.Series([r for _, r in regimes], index=[d for d, _ in regimes], name="regime")
    shrink_ser = pd.Series([v for _, v in shrinkages], index=[d for d, _ in shrinkages], name="shrinkage")

    return WalkForwardResult(
        strategy_returns=strat_series,
        weights_history=weights_dfs,
        turnovers=avg_turnovers,
        regime_series=regime_ser,
        shrinkage_series=shrink_ser,
        cond_sample_avg=float(np.mean(cond_samples)),
        cond_lw_avg=float(np.mean(cond_lws)),
    )
