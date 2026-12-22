import math

import numpy as np
import pandas as pd
import pytest

from risk_engine.clustering import alignment, migration, tiers, watchlist
from risk_engine.clustering.features import minmax_1_10, window_returns
from risk_engine.diagnostics import procyclicality as pc
from risk_engine.stress import windows as sw


def test_margin_proxy_scaling():
    s = pd.Series([2.0, 3.0])
    assert pc.margin_proxy(s, 2).tolist() == pytest.approx([2 * math.sqrt(2), 3 * math.sqrt(2)])


def test_procyclicality_metrics_and_events():
    idx = pd.bdate_range("2024-01-01", periods=12)
    m = pd.Series([1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 2], index=idx, dtype=float)
    met = pc.procyclicality_metrics(m)
    assert met["peak_to_trough"] == 2 and met["max_5d_increase"] == pytest.approx(1.0)
    assert met["sharp_increase_days"] == 5
    ev = pc.sharp_increase_events(m)
    assert len(ev) == 1 and ev.iloc[0]["days"] == 5


def test_procyclicality_empty_is_null_not_zero():
    met = pc.procyclicality_metrics(pd.Series([np.nan, np.nan]))
    assert all(v is None for v in met.values())


def test_stress_extract_never_fabricates():
    idx = pd.bdate_range("2021-01-01", periods=10)
    s = pd.Series(range(10), index=idx)
    covid = next(w for w in sw.STRESS_WINDOWS if w.key == "covid19")
    assert sw.extract(s, covid).empty
    assert sw.coverage(idx, covid) == {"observations": 0, "first": None, "last": None}


def test_window_returns_drop_rules():
    idx = pd.bdate_range("2024-01-01", periods=4)
    p = pd.DataFrame({"A": [1.0, 1.1, 1.21, 1.331], "B": [np.nan, 2.0, 2.2, 2.42]}, index=idx)
    r = window_returns(p)
    assert list(r.columns) == ["A", "B"] and len(r) == 2  # first two dates dropped (NaN in B)


def test_minmax_range():
    f = pd.DataFrame({"x": [0.0, 5.0, 10.0]})
    assert minmax_1_10(f)["x"].tolist() == [1.0, 5.5, 10.0]


def _feat(labels, vols, dds):
    return pd.DataFrame({"Cluster": labels, "Volatility": vols, "Max Drawdown": dds,
                         "Mean Returns": 0.1, "Sharpe Ratio": 0.5, "Rolling_50_200_Ratio": 1.0},
                        index=[f"S{i}" for i in range(len(labels))])


def test_tiers_invariant_to_label_permutation():
    f = _feat([1, 1, 2, 2, 3, 4], [0.2, 0.22, 0.5, 0.6, 0.3, 0.15], [-0.1, -0.1, -0.5, -0.6, -0.2, -0.05])
    t = tiers.tier_map(f)
    perm = f.copy()
    perm["Cluster"] = perm["Cluster"].map({1: 3, 2: 1, 3: 4, 4: 2})
    tp = tiers.tier_map(perm)
    by_stock = f["Cluster"].map(t["tier"])
    by_stock_perm = perm["Cluster"].map(tp["tier"])
    assert (by_stock == by_stock_perm).all()
    assert t.loc[2, "tier"] == 4 and t.loc[4, "tier"] == 1  # highest vol/drawdown cluster is Tier 4


def test_alignment_is_a_permutation_and_recovers_relabelling():
    a = _feat([1, 1, 2, 2, 3, 3, 4, 4], [0.1, 0.1, 0.3, 0.3, 0.5, 0.5, 0.7, 0.7], [-0.1] * 2 + [-0.2] * 2 + [-0.3] * 2 + [-0.4] * 2)
    b = a.copy()
    b["Cluster"] = b["Cluster"].map({1: 4, 2: 3, 3: 2, 4: 1})
    maps = alignment.align([a, b])
    assert sorted(maps[1].values()) == [1, 2, 3, 4]
    assert maps[1] == {4: 1, 3: 2, 2: 3, 1: 4}


def test_transition_matrix_counts_only_common_stocks():
    prev = pd.Series({"A": 1, "B": 2, "C": 4})
    cur = pd.Series({"A": 2, "B": 2, "D": 1})
    m = migration.transition_matrix(prev, cur, 4)
    assert m.to_numpy().sum() == 2 and m.loc[1, 2] == 1 and m.loc[2, 2] == 1


def test_watchlist_rules():
    prev = pd.DataFrame({"tier": [2, 4], "Volatility": [0.3, 0.3], "Max Drawdown": [-0.1, -0.1],
                         "Sharpe Ratio": [1, 1]}, index=["X", "Y"])
    cur = pd.DataFrame({"tier": [4, 4], "Volatility": [0.6, 0.31], "Max Drawdown": [-0.5, -0.1],
                        "Sharpe Ratio": [0, 1]}, index=["X", "Y"])
    items = watchlist.build(prev, cur, 4)
    assert len(items) == 1 and set(items[0]["reasons"]) == set(watchlist.RULES)


def test_peer_universe_and_windows(peer_results):
    assert len(peer_results.universe) == 50
    assert [w.name for w in peer_results.windows] == ["2020", "2021", "2022", "2023", "2024"]
    assert peer_results.windows[-1].data_first.startswith("2023-01")  # window "2024" holds 2023 data
    for t, s in zip(peer_results.tiers, peer_results.stats):
        assert sorted(t["tier"]) == [1, 2, 3, 4] and s["Stock_Count"].sum() == 50
