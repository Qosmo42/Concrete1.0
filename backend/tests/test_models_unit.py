import math

import numpy as np
import pandas as pd
import pytest
from scipy import stats

from risk_engine.backtesting import tests as bt
from risk_engine.backtesting import var as v
from risk_engine.data.returns import flag_jumps, log_returns_pct
from risk_engine.diagnostics import forecast as fc
from risk_engine.ewma.model import ewma_variance
from risk_engine.garch.model import rolling_forecast
from risk_engine.historical.model import hist_variance, historical_simulation_var


@pytest.fixture
def r():
    rng = np.random.default_rng(7)
    idx = pd.bdate_range("2020-01-01", periods=700)
    return pd.Series(rng.standard_t(5, len(idx)) * 1.2, index=idx)


def test_log_returns_units_and_no_imputation():
    p = pd.Series([100.0, 110.0, np.nan, 121.0], index=pd.bdate_range("2024-01-01", periods=4))
    rr = log_returns_pct(p)
    assert rr.iloc[0] == pytest.approx(100 * math.log(1.1))
    assert len(rr) == 1  # NaN prices are not filled; returns touching them are dropped


def test_flag_jumps():
    rr = pd.Series([1.0, -26.44, 3.0], index=pd.bdate_range("2020-03-20", periods=3))
    j = flag_jumps(rr, 20)
    assert list(j.index) == [rr.index[1]] and j["price_ratio"].iloc[0] == pytest.approx(math.exp(-0.2644))


def test_kupiec_exact_rate_has_zero_stat():
    b = pd.Series([True] * 10 + [False] * 990)
    res = bt.kupiec(b, 0.01)
    assert res.statistic == pytest.approx(0, abs=1e-9) and res.p_value == pytest.approx(1.0) and res.passed


def test_kupiec_rejects_too_many_breaches():
    b = pd.Series([True] * 30 + [False] * 970)
    res = bt.kupiec(b, 0.01)
    assert not res.passed and res.p_value < 1e-6
    assert res.p_value == pytest.approx(1 - stats.chi2.cdf(res.statistic, 1))


def test_christoffersen_detects_clustering():
    clustered = pd.Series([False] * 400 + [True] * 6 + [False] * 594)
    spread = pd.Series(([True] + [False] * 99) * 10)
    assert not bt.christoffersen_independence(clustered).passed
    assert bt.christoffersen_independence(spread).passed
    assert bt.transition_counts(pd.Series([0, 1, 1, 0])) == (0, 1, 1, 1)


def test_conditional_coverage_is_sum():
    b = pd.Series(([True] + [False] * 60) * 16)
    cc = bt.conditional_coverage(b, 0.01)
    assert cc.statistic == pytest.approx(bt.kupiec(b, 0.01).statistic + bt.christoffersen_independence(b).statistic)
    assert cc.df == 2


def test_std_t_quantile_has_unit_variance_scaling():
    nu = 5.0
    z = v.std_t_ppf(0.01, nu)
    assert z == pytest.approx(stats.t.ppf(0.01, nu) / math.sqrt(nu / (nu - 2)))


def test_var_sign_and_breach_rule():
    var = v.normal_var(pd.Series([4.0]), 0.99)
    assert var.iloc[0] == pytest.approx(2 * 2.3263478740, rel=1e-6)  # positive number = loss
    idx = pd.bdate_range("2024-01-01", periods=3)
    b = v.breaches(pd.Series([-5.0, -4.0, 1.0], index=idx), pd.Series([4.0, 4.0, 4.0], index=idx))
    assert b.tolist() == [True, False, False]  # strict inequality, as in the original


def _assert_no_lookahead(fn, r, t):
    base = fn(r)
    perturbed = r.copy()
    perturbed.iloc[t:] = perturbed.iloc[t:] * 5 + 3
    alt = fn(perturbed)
    pd.testing.assert_series_equal(base.iloc[: t + 1], alt.iloc[: t + 1])


def test_ewma_no_lookahead(r):
    _assert_no_lookahead(lambda x: ewma_variance(x, seed_window=50), r, 300)


def test_hist_no_lookahead(r):
    _assert_no_lookahead(hist_variance, r, 300)


def test_hs_var_no_lookahead(r):
    _assert_no_lookahead(lambda x: historical_simulation_var(x, 0.99, window=100), r, 300)


def test_garch_rolling_no_lookahead(r):
    short = r.iloc[:330]
    base = rolling_forecast(short, window=300)
    alt_r = short.copy()
    alt_r.iloc[315:] = alt_r.iloc[315:] * 4
    alt = rolling_forecast(alt_r, window=300)
    pd.testing.assert_frame_equal(base.iloc[:16], alt.iloc[:16])  # forecasts up to date 315 use data < 315
    assert base.index[0] == short.index[300]


def test_qlike_excludes_zero_returns():
    idx = pd.bdate_range("2024-01-01", periods=3)
    _, q = fc.losses(pd.Series([0.0, 1.0, 2.0], index=idx), pd.Series([1.0, 1.0, 4.0], index=idx))
    assert len(q) == 2 and q.iloc[0] == pytest.approx(0) and q.iloc[1] == pytest.approx(0)


def test_dm_sign():
    rng = np.random.default_rng(1)
    l1 = pd.Series(rng.random(500))
    stat, p = fc.diebold_mariano(l1, l1 + 0.5)
    assert stat < 0 and p < 1e-6
