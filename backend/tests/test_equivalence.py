"""Refactored modules vs outputs of the ORIGINAL code (backend/data/reference, written by reproduce.py)."""
import numpy as np
import pandas as pd
import pytest

from conftest import REF


@pytest.mark.slow
def test_garch_forecasts_match_original(margin_results):
    ref = pd.read_csv(REF / "garch_original_forecasts.csv", parse_dates=["date"])
    for name, res in margin_results.items():
        o = ref[ref["stock"] == name].set_index("date")
        d = res.oos
        assert list(d.index) == list(o.index)
        for mine, theirs in (("garch_var", "GARCH"), ("ewma_var", "EWMA"), ("hist_var", "Hist21"),
                             ("mu", "mu"), ("nu", "nu"), ("ret", "ret")):
            np.testing.assert_allclose(d[mine].to_numpy(), o[theirs].to_numpy(), rtol=1e-9, atol=1e-9)


@pytest.mark.slow
def test_backtests_match_original(margin_results, reproduction):
    for row in reproduction["garch"]["per_stock"]:
        res = margin_results[row["stock"]]
        g = next(b for b in res.backtests if b["model"] == "garch_t" and b["level"] == 0.99)
        e = next(b for b in res.backtests if b["model"] == "ewma" and b["level"] == 0.99)
        assert g["breaches"] == row["garch_breaches"] and e["breaches"] == row["ewma_breaches"]
        assert g["kupiec"]["p_value"] == pytest.approx(row["garch_kupiec_p"], abs=1e-9)
        assert g["christoffersen"]["p_value"] == pytest.approx(row["garch_christoffersen_p"], abs=1e-9)
        assert e["kupiec"]["p_value"] == pytest.approx(row["ewma_kupiec_p"], abs=1e-9)
        assert e["christoffersen"]["p_value"] == pytest.approx(row["ewma_christoffersen_p"], abs=1e-9)
        assert res.accuracy["vs_hist21"]["qlike_gain_pct"] == pytest.approx(row["qlike_gain_vs_hist21_pct"], abs=1e-6)
        assert res.accuracy["vs_ewma"]["dm_p"] == pytest.approx(row["dm_p_vs_ewma"], abs=1e-6)


@pytest.mark.slow
def test_full_sample_params_match_original(margin_results, reproduction):
    for p in reproduction["garch"]["full_sample_params"]:
        f = margin_results[p["Stock"]].full_fit
        assert f.alpha == pytest.approx(p["alpha"], abs=1e-6)
        assert f.beta == pytest.approx(p["beta"], abs=1e-6)
        assert f.nu == pytest.approx(p["nu (t d.o.f.)"], abs=1e-5)


def test_kmeans_matches_original(peer_results):
    ref = pd.read_csv(REF / "kmeans_original_report.csv")
    for w, m in zip(peer_results.windows, peer_results.members):
        o = ref[ref["Year"].astype(str) == w.name].set_index("Stock").sort_index()
        mine = m.sort_index()
        assert list(mine.index) == list(o.index)
        assert (mine["Cluster"].to_numpy() == o["Cluster"].str.split("_").str[1].astype(int).to_numpy()).all()
        for a, b in (("Mean Returns", "Mean_Returns"), ("Volatility", "Volatility"), ("Sharpe Ratio", "Sharpe_Ratio"),
                     ("Max Drawdown", "Max_Drawdown"), ("Rolling_50_200_Ratio", "MA_50_200_Ratio")):
            np.testing.assert_allclose(mine[a].to_numpy(), o[b].to_numpy(), rtol=1e-9, atol=1e-10)


def test_kmeans_cluster_stats_match_original(peer_results):
    ref = pd.read_csv(REF / "kmeans_original_cluster_stats.csv")
    for w, st in zip(peer_results.windows, peer_results.stats):
        o = ref[ref["Year"].astype(str) == w.name].set_index("Cluster")
        for c, row in st.iterrows():
            r = o.loc[f"Cluster_{c}"]
            assert row["Stock_Count"] == r["Stock_Count"]
            assert row["Sharpe Ratio|mean"] == pytest.approx(r["Sharpe_Ratio_Avg"], abs=1e-9)
