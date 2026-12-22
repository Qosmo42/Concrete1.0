"""The current snapshot extends the reference one without changing the original analysis."""
import json

import numpy as np
import pandas as pd
import pytest

from risk_engine import config, peer_pipeline
from risk_engine.data import snapshot
from risk_engine.schemas.dashboard import RiskDashboard

pytestmark = pytest.mark.slow


def test_window_definitions_extend_the_original_convention():
    w = config.kmeans_windows("2026-12-18")
    assert [x["name"] for x in w] == [str(y) for y in range(2020, 2028)]
    assert w[0] == {"name": "2020", "start": "2019-01-01", "end": "2020-01-01", "partial": False}
    assert w[-1] == {"name": "2027", "start": "2026-01-01", "end": "2027-01-01", "partial": True}
    assert [x["name"] for x in config.kmeans_windows("2024-01-01")][-1] == "2025"
    assert all({k: v for k, v in a.items() if k != "partial"} == b
               for a, b in zip(config.kmeans_windows("2026-12-18"), config.KMEANS_WINDOWS))


def test_corporate_action_exclusion_only_from_windows_containing_it():
    assert peer_pipeline.excluded_for({"end": "2025-01-01"}) == {}
    assert "TATAMOTORS.NS" in peer_pipeline.excluded_for({"end": "2026-01-01"})


def test_reference_prices_unchanged_in_current_snapshot():
    ref = snapshot.garch_long("reference")
    if not snapshot.has_vintage("current"):
        pytest.skip("current snapshot not present")
    cur = snapshot.garch_long("current")
    m = ref.merge(cur, on=["date", "ticker"], suffixes=("_ref", "_cur"))
    assert len(m) == len(ref)
    assert (m["close_cur"] / m["close_ref"] - 1).abs().max() < 1e-5


def test_no_prices_after_a_corporate_action_break():
    if not snapshot.has_vintage("current"):
        pytest.skip("current snapshot not present")
    long = snapshot.kmeans_long("accepted", "current")
    for t, (d, _) in snapshot.CORPORATE_ACTION_BREAKS.items():
        assert not ((long["ticker"] == t) & (long["date"] >= pd.Timestamp(d))).any()


def test_overlapping_forecasts_match_reference(margin_results, current_margin_results):
    """Prices in the two snapshots differ by < 1e-6 (rounding). EWMA and historical forecasts are
    smooth in the prices and agree tightly. The daily GARCH refit is a numerical optimisation and can
    land on a slightly different solution: observed on 4 of 979 TCS days (up to 5.7%), with no change
    to any breach. The test bounds that sensitivity and requires identical breaches."""
    for name, ref in margin_results.items():
        cur = current_margin_results[name]
        idx = ref.oos.index
        assert cur.oos.index[0] == idx[0] and len(cur.oos) > len(idx)
        np.testing.assert_allclose(cur.oos.loc[idx, "ewma_var"], ref.oos["ewma_var"], rtol=1e-4)
        np.testing.assert_allclose(cur.oos.loc[idx, "hist_var"], ref.oos["hist_var"], rtol=1e-4)
        rel = (cur.oos.loc[idx, "garch_var"] / ref.oos["garch_var"] - 1).abs()
        assert (rel > 1e-3).mean() < 0.01 and rel.max() < 0.10
        for key, b_ref in ref.breach.items():
            assert (cur.breach[key].loc[b_ref.index] == b_ref).all(), (name, key)


def test_original_peer_windows_unchanged(peer_results, current_peer_results):
    for ref, cur in zip(peer_results.members, current_peer_results.members):
        assert ref.index.tolist() == cur.index.tolist()
        assert (ref["tier"] == cur["tier"]).all()
    w = current_peer_results.windows
    assert w[-1].partial and not any(x.partial for x in w[:-1])
    for x in w:
        if pd.Timestamp(x.end) >= pd.Timestamp("2025-10-14"):
            assert "TATAMOTORS.NS" in x.excluded and "TATAMOTORS.NS" not in x.features.index


def test_current_dashboard(dashboard_current):
    raw = json.loads(dashboard_current.read_text())
    d = RiskDashboard.model_validate(raw)
    dd = d.provenance.dashboard_data
    assert dd.vintage == "current" and dd.last_price_date == d.reporting_period.end
    assert d.reporting_period.out_of_sample_days > 979
    assert len(d.peer.windows) > len(config.KMEANS_WINDOWS)
    assert [r.status for r in d.provenance.reproduction if r.status == "FAIL"] == []
    s = raw["margin"]["instruments"][0]["series"]
    first = s["dates"].index(raw["margin"]["oos_start"])
    assert all(x is None for x in s["var99_pct"]["garch_t"][:first])
    assert all(x is not None for x in s["var99_pct"]["garch_t"][first:])
