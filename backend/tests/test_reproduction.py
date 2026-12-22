"""Published research results, recomputed by the REFACTORED pipeline.

The original code is run by ``reproduce.py`` (see test_original_code.py). These tests
check that the refactored modules produce the same published figures, using the
tolerances implied by the published precision.
"""
import numpy as np
import pytest

pytestmark = pytest.mark.slow


def _bt(res, model, level=0.99):
    return next(b for b in res.backtests if b["model"] == model and b["level"] == level)


def test_garch_avg_breach_rate(margin_results):
    rate = np.mean([_bt(r, "garch_t")["breach_rate_pct"] for r in margin_results.values()])
    assert abs(rate - 1.28) <= 0.005


def test_ewma_avg_breach_rate(margin_results):
    rate = np.mean([_bt(r, "ewma")["breach_rate_pct"] for r in margin_results.values()])
    assert abs(rate - 1.97) <= 0.005


def test_pass_counts(margin_results):
    assert sum(_bt(r, "garch_t")["pass_both"] for r in margin_results.values()) == 4
    assert sum(_bt(r, "ewma")["pass_both"] for r in margin_results.values()) == 1


def test_same_denominator(margin_results):
    days = {(_bt(r, m)["days"]) for r in margin_results.values() for m in ("garch_t", "ewma")}
    assert days == {979}


def test_qlike_gain_vs_hist(margin_results):
    gain = np.mean([r.accuracy["vs_hist21"]["qlike_gain_pct"] for r in margin_results.values()])
    assert abs(gain - 4.9) <= 0.05


def test_kmeans_sharpe_owner_decision_a(peer_results):
    sharpe = peer_results.stats[-1]["Sharpe Ratio|mean"].max()
    assert peer_results.windows[-1].name == "2024"
    assert abs(sharpe - 3.07) <= 0.01  # owner-approved bound (docs/reproduction_report.md section 4)
    assert round(sharpe, 4) == 3.0628
