"""COPY-DECK section 3 worked example (21:24 arrival, 21:38 departure, 12 min walk)."""

import math

import pytest
from conftest import make_snapshot

from app.engine import (
    StationParams,
    check_explain_numbers,
    evaluate,
    format_ist_clock,
    hysteresis,
    parse_ist_iso,
    probabilities,
    reach_by_time,
)


def test_copy_deck_worked_example_formula_and_engine():
    arr = parse_ist_iso("2026-12-20T21:24:00+05:30")
    dep = parse_ist_iso("2026-12-20T21:38:00+05:30")
    now = parse_ist_iso("2026-12-20T21:22:00+05:30")

    # COPY-DECK sigma: hypot(95, 80, 40) = 130.48; pMake 0.8211; pLow 0.3593.
    sigma = math.hypot(95, 80, 40)
    assert sigma == pytest.approx(130.48, abs=0.005)
    probs = probabilities(120, sigma)
    assert probs.z == pytest.approx(120 / sigma, abs=1e-12)
    assert probs.p_make == pytest.approx(0.8211, abs=5e-4)
    assert probs.p_low == pytest.approx(0.3593, abs=5e-4)
    assert hysteresis("SAFE", probs.p_make, probs.p_low) == "AT_RISK"

    # Through evaluate: NDLS chg 12 min -> walk 720 s. p90Min is set so sigma_walk = 80 s
    # (the worked example's stated walk uncertainty).
    ndls_worked = StationParams(
        code="NDLS",
        name="New Delhi",
        platforms=16,
        footbridges=3,
        step_free="y",
        chg=12,
        p90_min=12 + (80 * 1.28 / 60),
    )
    snap = make_snapshot(
        now=now,
        sched_arr=arr,
        delay_min=0,
        sched_dep=dep,
        observed_age_sec=360,  # live, 6 min old
        sigma_arr_sec=95,
        sigma_dep_sec=40,
        leg1_platform={"platform": 9},
        leg2_platform={"platform": 14},
        station=ndls_worked,
        next_services=[],
    )
    d = evaluate(snap, now, {"state": "SAFE"})

    assert d.slack_sec == 120  # 21:38 - 21:24 - 12 min = +2 min
    assert d.parts.walk == 720
    assert d.parts.sigma_arr == 95
    assert d.parts.sigma_walk == pytest.approx(80, abs=1e-9)
    assert d.parts.sigma_dep == 40
    assert d.sigma_sec == pytest.approx(130.48, abs=0.005)
    assert d.p_make == pytest.approx(0.8211, abs=5e-4)
    assert d.p_low == pytest.approx(0.3593, abs=5e-4)
    assert d.state == "AT_RISK"  # pLow 35.9% < 0.40 -> AT_RISK entered from SAFE
    assert d.explain[0].rule_id == "STATE_AT_RISK"
    assert "82%" in d.explain[0].sentence
    assert "36%" in d.explain[0].sentence
    assert any(r.rule_id == "AT_RISK_ENTER" for r in d.reasons)

    # Counterfactual: reach-by = depEst - 120 s = 21:36 IST.
    assert reach_by_time(d.parts.dep_est) == d.parts.dep_est - 120
    assert format_ist_clock(reach_by_time(d.parts.dep_est)) == "21:36"
    cf = next(e for e in d.explain if e.rule_id == "COUNTERFACTUAL")
    assert cf.sentence == "If you're on platform 14 by 21:36 IST, you make it."
    assert cf.margin == d.slack_sec - 120
    assert check_explain_numbers(d, d.explain, {"platform": 14}) == []

    # Unknown platform: platform clause omitted.
    unknown_snap = make_snapshot(
        now=now,
        sched_arr=arr,
        delay_min=0,
        sched_dep=dep,
        observed_age_sec=360,
        sigma_arr_sec=95,
        sigma_dep_sec=40,
        leg1_platform={"platform": 9},
        leg2_platform=None,
        station=ndls_worked,
        next_services=[],
    )
    unknown = evaluate(unknown_snap, now, {"state": "SAFE"})
    cf_unknown = next(e for e in unknown.explain if e.rule_id == "COUNTERFACTUAL")
    assert cf_unknown.sentence == "If you're at the station by 21:36 IST, you make it."
    assert "platform" not in cf_unknown.sentence
