import math

import pytest
from conftest import T0, make_snapshot, non_finite_paths

from app.engine import (
    AT_RISK_ENTER_PLOW,
    AT_RISK_EXIT_PLOW,
    DEFAULT_STALE_AFTER_SEC,
    LAST_SERVICE_THRESHOLD,
    SIGMA_FLOOR_SEC,
    WATCH_ENTER_PLOW,
    WATCH_EXIT_PLOW,
    EvaluateMemory,
    LegSnapshot,
    apply_stale_cap,
    combine_sigma,
    escalate_for_last_service,
    evaluate,
    hysteresis,
    is_missed,
    is_stale,
    next_check_delay_sec,
    parse_ist_iso,
    probabilities,
    sigma_arr_effective_sec,
    sigma_stale_sec,
    slack_seconds,
)

# ---------------------------------------------------------------------------
# sigma wiring
# ---------------------------------------------------------------------------


def test_sigma_stale_is_min_360_hypot_60_half_staleness_306_at_10min_and_360_at_710s():
    assert sigma_stale_sec(0) == 60
    assert sigma_stale_sec(-50) == 60
    assert sigma_stale_sec(600) == pytest.approx(306, abs=0.5)  # 305.94 s at 10 min
    assert sigma_stale_sec(600) == pytest.approx(math.hypot(60, 0.5 * 600), abs=1e-10)
    assert sigma_stale_sec(600) < 306.5
    assert sigma_stale_sec(709) < 360
    assert sigma_stale_sec(710) == 360  # hypot(60, 355) = 360.03 -> capped
    assert sigma_stale_sec(720) == 360
    assert sigma_stale_sec(100000) == 360


def test_sigma_floor_is_60s():
    assert SIGMA_FLOOR_SEC == 60
    assert combine_sigma(0, 0, 0) == 60
    assert combine_sigma(30, 20, 10) == 60
    assert combine_sigma(90, 140.625, 180) == pytest.approx(
        math.hypot(90, 140.625, 180), abs=1e-10
    )
    assert combine_sigma(90, 140.625, 180) == pytest.approx(245.51, abs=0.05)
    assert combine_sigma(math.nan, 0, 0) == 60


def test_effective_arrival_sigma_base_fresh_and_sigma_stale_when_stale():
    assert DEFAULT_STALE_AFTER_SEC == 600
    assert is_stale(600) is False
    assert is_stale(600.001) is True
    assert sigma_arr_effective_sec(90, 0) == 90
    assert sigma_arr_effective_sec(90, 600) == 90
    assert sigma_arr_effective_sec(90, 601) == sigma_stale_sec(601)
    assert sigma_arr_effective_sec(0, 700) == sigma_stale_sec(700)


def test_default_sigma_is_larger_for_scheduled_than_observed_and_overrides_win():
    scheduled_arr = evaluate(make_snapshot(leg1_type="scheduled", observed_age_sec=30), T0, None)
    assert scheduled_arr.parts.sigma_arr == 240
    observed_arr = evaluate(make_snapshot(leg1_type="observed", observed_age_sec=30), T0, None)
    assert observed_arr.parts.sigma_arr == 90

    scheduled_dep = evaluate(make_snapshot(leg2_type="scheduled"), T0, None)
    assert scheduled_dep.parts.sigma_dep == 180
    observed_dep = evaluate(make_snapshot(leg2_type="observed"), T0, None)
    assert observed_dep.parts.sigma_dep == 60
    # A present depDelayMin (even 0) implies observed leg-2 data when type is unset.
    inferred_observed_dep = evaluate(make_snapshot(dep_delay_min=0), T0, None)
    assert inferred_observed_dep.parts.sigma_dep == 60

    overridden = evaluate(
        make_snapshot(leg1_type="scheduled", sigma_arr_sec=123, sigma_dep_sec=45), T0, None
    )
    assert overridden.parts.sigma_arr == 123
    assert overridden.parts.sigma_dep == 45


def test_evaluate_wires_parts_sigma_arr_and_stale_sec():
    same_platform = {"leg1_platform": {"platform": 5}, "leg2_platform": {"platform": 5}}

    # Exactly at the limit: not stale, base sigma (0) is kept and the 60 s floor applies.
    fresh = evaluate(
        make_snapshot(**same_platform, observed_age_sec=600, sigma_arr_sec=0, sigma_dep_sec=0),
        T0,
        None,
    )
    assert fresh.parts.stale_sec == 600
    assert fresh.parts.sigma_arr == 0
    assert fresh.sigma_sec == 60
    assert not any(r.rule_id == "STALE_FEED" for r in fresh.reasons)

    # 601 s: stale, base sigma replaced by sigmaStale (306.4 s).
    just_stale = evaluate(
        make_snapshot(**same_platform, observed_age_sec=601, sigma_arr_sec=0, sigma_dep_sec=0),
        T0,
        None,
    )
    assert just_stale.parts.stale_sec == 601
    assert just_stale.parts.sigma_arr == pytest.approx(sigma_stale_sec(601), abs=1e-9)
    assert just_stale.parts.sigma_arr == pytest.approx(306.43, abs=0.05)
    assert just_stale.parts.sigma_arr > 306
    assert just_stale.sigma_sec == pytest.approx(sigma_stale_sec(601), abs=1e-9)
    assert any(r.rule_id == "STALE_FEED" for r in just_stale.reasons)

    # 720 s: sigma_stale hits the 360 s cap even with a 90 s base sigma.
    capped = evaluate(
        make_snapshot(**same_platform, observed_age_sec=720, sigma_arr_sec=90, sigma_dep_sec=0),
        T0,
        None,
    )
    assert capped.parts.sigma_arr == 360
    assert capped.sigma_sec == 360


# ---------------------------------------------------------------------------
# slack and probabilities
# ---------------------------------------------------------------------------


def test_slack_is_dep_est_minus_arr_est_minus_walk_in_seconds():
    assert slack_seconds(1000, 1600, 180) == 420
    assert slack_seconds(1600, 1000, 0) == -600


def test_midnight_rollover_23_54_to_00_05_next_day_is_plus_11_min():
    arr = parse_ist_iso("2026-12-20T23:54:00+05:30")
    dep = parse_ist_iso("2026-12-21T00:05:00+05:30")
    assert dep - arr == 660
    assert slack_seconds(arr, dep, 0) == 660
    assert slack_seconds(arr, dep, 0) / 60 == 11


def test_probabilities_bounded_monotone_p_low_le_p_make_and_never_nan():
    prev = -1.0
    for slack in range(-3000, 3001, 100):
        probs = probabilities(slack, 245.5)
        assert 0 <= probs.p_make <= 1
        assert 0 <= probs.p_low <= probs.p_make
        assert probs.p_make >= prev
        prev = probs.p_make
    huge = probabilities(-10_000_000, 60)
    assert huge.p_make == 0
    assert math.isfinite(huge.p_low)
    big = probabilities(10_000_000, 60)
    assert big.p_make == 1
    assert big.p_low == 1
    # sigma below the floor is clamped to 60 s
    assert probabilities(60, 0).p_make == pytest.approx(probabilities(60, 60).p_make, abs=1e-12)
    assert probabilities(math.nan, math.nan).p_make == 0.5


def test_at_risk_entry_corresponds_to_p_make_about_0_848():
    # z = 1.28 + Phi^-1(0.40) = 1.28 - 0.253347 = 1.026653 -> pMake ~ 0.848
    at = probabilities(102.6, 100)
    assert at.p_low < AT_RISK_ENTER_PLOW
    assert at.p_low == pytest.approx(AT_RISK_ENTER_PLOW, abs=5e-4)
    assert at.p_make == pytest.approx(0.848, abs=5e-4)
    assert hysteresis("SAFE", at.p_make, at.p_low) == "AT_RISK"

    below = probabilities(102, 100)
    assert below.p_make == pytest.approx(0.8461, abs=5e-4)
    assert below.p_low < AT_RISK_ENTER_PLOW
    assert hysteresis(None, below.p_make, below.p_low) == "AT_RISK"

    above = probabilities(104, 100)
    assert above.p_make == pytest.approx(0.8508, abs=5e-4)
    assert above.p_low > AT_RISK_ENTER_PLOW
    assert above.p_low < WATCH_ENTER_PLOW
    # Corrected machine: pLow in (0.40, 0.50) is the WATCH band, not SAFE.
    assert hysteresis(None, above.p_make, above.p_low) == "WATCH"


# ---------------------------------------------------------------------------
# corrected canonical hysteresis state machine (all bands in pLow)
# ---------------------------------------------------------------------------


def test_hysteresis_thresholds_are_all_in_p_low():
    assert AT_RISK_ENTER_PLOW == 0.40
    assert AT_RISK_EXIT_PLOW == 0.50
    assert WATCH_ENTER_PLOW == 0.50
    assert WATCH_EXIT_PLOW == 0.60
    assert LAST_SERVICE_THRESHOLD == 0.55


def test_hysteresis_safe_or_fresh_start_enters_at_risk_below_0_40_and_watch_below_0_50():
    assert hysteresis(None, 0.99, 0.95) == "SAFE"
    assert hysteresis("SAFE", 0.99, 0.95) == "SAFE"
    assert hysteresis("SAFE", 0.95, 0.60) == "SAFE"
    assert hysteresis("SAFE", 0.94, 0.50) == "SAFE"  # strict < for WATCH entry
    assert hysteresis("SAFE", 0.93, 0.499) == "WATCH"
    assert hysteresis("SAFE", 0.90, 0.45) == "WATCH"  # SAFE -> WATCH at pLow < 0.50
    assert hysteresis("SAFE", 0.86, 0.40) == "WATCH"  # pLow == 0.40 is not < 0.40
    assert hysteresis("SAFE", 0.86, 0.399) == "AT_RISK"  # direct SAFE -> AT_RISK
    assert hysteresis("SAFE", 0.7, 0.225) == "AT_RISK"
    assert hysteresis(None, 0.7, 0.225) == "AT_RISK"
    # UNKNOWN / MISSED are fresh starts.
    assert hysteresis("UNKNOWN", 0.7, 0.2) == "AT_RISK"
    assert hysteresis("UNKNOWN", 0.90, 0.45) == "WATCH"
    assert hysteresis("MISSED", 0.95, 0.99) == "SAFE"
    assert hysteresis("MISSED", 0.90, 0.45) == "WATCH"


def test_hysteresis_watch_enters_at_risk_below_0_40_exits_safe_only_above_0_60():
    # prev WATCH -> AT_RISK at pLow < 0.40
    assert hysteresis("WATCH", 0.7, 0.225) == "AT_RISK"
    assert hysteresis("WATCH", 0.80, 0.399) == "AT_RISK"
    # pLow == 0.40 stays WATCH
    assert hysteresis("WATCH", 0.86, 0.40) == "WATCH"
    # The hysteresis gap: pLow in (0.40, 0.50) keeps a previous WATCH in WATCH.
    assert hysteresis("WATCH", 0.90, 0.45) == "WATCH"
    assert hysteresis("WATCH", 0.899, 0.499) == "WATCH"
    # pLow in (0.50, 0.60] still stays WATCH (exit needs strictly > 0.60).
    assert hysteresis("WATCH", 0.95, 0.55) == "WATCH"
    assert hysteresis("WATCH", 0.937, 0.60) == "WATCH"
    # prev WATCH -> SAFE only when pLow > 0.60
    assert hysteresis("WATCH", 0.938, 0.601) == "SAFE"
    assert hysteresis("WATCH", 0.97, 0.70) == "SAFE"
    # Pure branch check mirroring the old pMake test: pLow >= 0.40 escalates/enters correctly.
    p88 = probabilities(117.5, 100)
    assert p88.p_make == pytest.approx(0.88, abs=5e-3)
    assert hysteresis("WATCH", p88.p_make, p88.p_low) == "WATCH"
    p905 = probabilities(134.1, 100)
    assert p905.p_make == pytest.approx(0.91, abs=5e-3)
    assert p905.p_low == pytest.approx(0.524, abs=5e-3)
    assert p905.p_low < WATCH_EXIT_PLOW  # pLow 0.524 <= 0.60: still WATCH under the corrected rule
    assert hysteresis("WATCH", p905.p_make, p905.p_low) == "WATCH"
    p94 = probabilities(160, 100)
    assert p94.p_make == pytest.approx(0.945, abs=5e-3)
    assert p94.p_low > WATCH_EXIT_PLOW
    assert hysteresis("WATCH", p94.p_make, p94.p_low) == "SAFE"


def test_hysteresis_at_risk_exits_only_to_watch_above_0_50_and_never_directly_to_safe():
    # pLow <= 0.50 stays AT_RISK
    assert hysteresis("AT_RISK", 0.6, 0.40) == "AT_RISK"
    assert hysteresis("AT_RISK", 0.55, 0.12) == "AT_RISK"
    assert hysteresis("AT_RISK", 0.85, 0.45) == "AT_RISK"
    assert hysteresis("AT_RISK", 0.90, 0.50) == "AT_RISK"  # strict > for exit
    # pLow > 0.50 exits to WATCH (not SAFE, even at pLow 0.99)
    assert hysteresis("AT_RISK", 0.901, 0.501) == "WATCH"
    assert hysteresis("AT_RISK", 0.99, 0.90) == "WATCH"
    assert hysteresis("AT_RISK", 0.99, 0.99) == "WATCH"


def test_hysteresis_does_not_flap_inside_the_band():
    # In pLow in (0.40, 0.50): previous AT_RISK stays AT_RISK, previous WATCH stays WATCH.
    for p_low in (0.401, 0.42, 0.45, 0.48, 0.499):
        assert hysteresis("AT_RISK", 0.86, p_low) == "AT_RISK"
        assert hysteresis("WATCH", 0.86, p_low) == "WATCH"
    # In pLow in (0.50, 0.60): previous AT_RISK and WATCH both settle in WATCH (no re-escalation).
    for p_low in (0.501, 0.53, 0.55, 0.599):
        assert hysteresis("AT_RISK", 0.94, p_low) == "WATCH"
        assert hysteresis("WATCH", 0.94, p_low) == "WATCH"


def test_r7_flapping_pmake_070_080_070_causes_only_one_transition():
    # pMake 0.70 -> pLow ~0.225; pMake 0.80 -> pLow ~0.331.
    p70 = probabilities(52.44, 100)
    p80 = probabilities(84.16, 100)
    assert p70.p_make == pytest.approx(0.70, abs=5e-3)
    assert p80.p_make == pytest.approx(0.80, abs=5e-3)
    assert p70.p_low < AT_RISK_ENTER_PLOW
    assert p80.p_low < AT_RISK_ENTER_PLOW  # pLow ~0.331: still below the AT_RISK entry threshold
    assert p80.p_low < AT_RISK_EXIT_PLOW

    transitions = 0
    state = hysteresis("SAFE", p70.p_make, p70.p_low)
    if state != "SAFE":
        transitions += 1
    assert state == "AT_RISK"
    for probs in (p80, p70, p80, p70):
        nxt = hysteresis(state, probs.p_make, probs.p_low)
        if nxt != state:
            transitions += 1
        state = nxt
    assert transitions == 1
    assert state == "AT_RISK"


def test_hysteresis_walk_through_states_without_re_escalating_or_flapping():
    state = hysteresis(None, 0.90, 0.45)
    assert state == "WATCH"
    state = hysteresis(state, 0.90, 0.45)
    assert state == "WATCH"
    state = hysteresis(state, 0.80, 0.39)
    assert state == "AT_RISK"
    state = hysteresis(state, 0.86, 0.45)  # gap keeps AT_RISK
    assert state == "AT_RISK"
    state = hysteresis(state, 0.94, 0.55)  # exits to WATCH
    assert state == "WATCH"
    state = hysteresis(state, 0.86, 0.45)  # gap keeps WATCH (no re-escalation)
    assert state == "WATCH"
    state = hysteresis(state, 0.95, 0.65)  # WATCH exits to SAFE
    assert state == "SAFE"


# ---------------------------------------------------------------------------
# stale cap / hold
# ---------------------------------------------------------------------------


def test_apply_stale_cap_pure_rule():
    assert apply_stale_cap("AT_RISK", "SAFE", True, False) == "WATCH"
    assert apply_stale_cap("AT_RISK", None, True, False) == "WATCH"
    assert apply_stale_cap("AT_RISK", "WATCH", True, False) == "WATCH"
    assert apply_stale_cap("AT_RISK", "AT_RISK", True, False) == "AT_RISK"
    assert apply_stale_cap("SAFE", "AT_RISK", True, False) == "AT_RISK"
    assert apply_stale_cap("WATCH", "AT_RISK", True, False) == "AT_RISK"
    assert apply_stale_cap("SAFE", "SAFE", True, False) == "SAFE"
    assert apply_stale_cap("WATCH", "WATCH", True, False) == "WATCH"
    # not stale, or timetable-infeasible: no cap
    assert apply_stale_cap("AT_RISK", "SAFE", False, False) == "AT_RISK"
    assert apply_stale_cap("AT_RISK", "SAFE", True, True) == "AT_RISK"
    assert apply_stale_cap("SAFE", "AT_RISK", True, True) == "SAFE"


def test_evaluate_stale_raw_at_risk_from_safe_is_capped_to_watch_with_reason_and_explain():
    snap = make_snapshot(
        now=T0,
        sched_arr=T0 - 1200,  # 20 min ago
        delay_min=20,  # arrEst = now
        sched_dep=T0 + 900,  # 15 min from now
        station_code="NDLS",  # chg 12 -> walk 720 s
        leg1_platform={"platform": 1},
        leg2_platform={"platform": 3},
        observed_age_sec=700,  # stale (> 600 s)
        next_services=[{"trainNo": "20001", "schedDep": T0 + 3600}],
    )
    d = evaluate(snap, T0, None)
    assert d.parts.sigma_arr == pytest.approx(sigma_stale_sec(700), abs=1e-9)
    assert d.slack_sec == 180
    assert d.p_low < AT_RISK_ENTER_PLOW
    assert d.p_make > 0.6
    assert d.state == "WATCH"
    assert any(r.rule_id == "STALE_CAP_WATCH" for r in d.reasons)
    assert not any(r.rule_id == "STALE_HOLD_AT_RISK" for r in d.reasons)
    rec = next(e for e in d.explain if e.rule_id == "STALE_CAP_WATCH")
    assert rec.margin == pytest.approx(700 - 600, abs=1e-9)
    assert "stale data caps the state at WATCH" in rec.sentence


def test_evaluate_stale_safe_stays_safe_and_stale_watch_stays_watch():
    # prev WATCH, stale, pLow ~0.44 -> raw WATCH, no cap applied
    snap = make_snapshot(
        now=T0,
        sched_arr=T0 - 1200,
        delay_min=20,  # arrEst = now
        sched_dep=T0 + 1200,  # slack = 1200 - 720 = 480 s
        observed_age_sec=700,
        next_services=[{"trainNo": "20001", "schedDep": T0 + 3600}],
    )
    d = evaluate(snap, T0, {"state": "WATCH"})
    assert d.p_make > 0.8
    assert d.p_low > AT_RISK_ENTER_PLOW
    assert d.state == "WATCH"
    assert not any(r.rule_id == "STALE_CAP_WATCH" for r in d.reasons)
    assert any(r.rule_id == "STALE_FEED" for r in d.reasons)

    # prev SAFE, stale, benign -> raw SAFE stays SAFE
    benign = make_snapshot(
        now=T0,
        sched_arr=T0 - 1200,
        delay_min=0,
        sched_dep=T0 + 1800,
        observed_age_sec=900,
        next_services=[{"trainNo": "20001", "schedDep": T0 + 3600}],
    )
    d2 = evaluate(benign, T0, {"state": "SAFE"})
    assert d2.state == "SAFE"
    assert any(r.rule_id == "STALE_FEED" for r in d2.reasons)
    assert not any(r.rule_id == "STALE_CAP_WATCH" for r in d2.reasons)


def test_evaluate_previous_at_risk_stale_stays_at_risk_and_fresh_evidence_clears_it():
    now = T0
    stale_snap = make_snapshot(
        now=now,
        sched_arr=now - 1200,
        delay_min=0,  # looks on time
        sched_dep=now + 1800,  # slack 2280 s -> raw SAFE
        observed_age_sec=700,
        evidence_seq=11,
        next_services=[{"trainNo": "20001", "schedDep": now + 3600}],
    )
    # The raw state would be SAFE (prev AT_RISK exits at pLow ~1.0).
    mem0 = EvaluateMemory(state="AT_RISK", evidence_seq=10, last_observed_at=now - 900)
    held = evaluate(stale_snap, now, mem0)
    assert held.p_make > 0.99
    assert held.state == "AT_RISK"
    assert any(r.rule_id == "STALE_HOLD_AT_RISK" for r in held.reasons)
    assert not any(r.rule_id == "STALE_CAP_WATCH" for r in held.reasons)
    rec = next(e for e in held.explain if e.rule_id == "STALE_HOLD_AT_RISK")
    assert "AT_RISK is held until fresh data arrives" in rec.sentence

    # Another stale evaluation: still held.
    from app.engine import advance_memory

    mem1 = advance_memory(mem0, stale_snap, held)
    stale_snap_12 = stale_snap.model_copy(update={"evidence_seq": 12})
    still_held = evaluate(stale_snap_12, now + 60, mem1)
    assert still_held.state == "AT_RISK"
    assert mem1.stale_streak == 1
    assert advance_memory(mem1, stale_snap_12, still_held).stale_streak == 2

    # Fresh evidence: same numbers, age 30 s -> AT_RISK exits to WATCH (new hysteresis).
    fresh_snap = make_snapshot(
        now=now + 60,
        sched_arr=now - 1200,
        delay_min=0,
        sched_dep=now + 1800,
        observed_age_sec=30,
        evidence_seq=13,
        next_services=[{"trainNo": "20001", "schedDep": now + 3600}],
    )
    mem2 = advance_memory(mem1, stale_snap_12, still_held)
    cleared = evaluate(fresh_snap, now + 60, mem2)
    assert cleared.state == "WATCH"
    assert any(r.rule_id == "AT_RISK_EXIT" for r in cleared.reasons)
    assert not any(r.rule_id == "STALE_HOLD_AT_RISK" for r in cleared.reasons)
    assert mem2.stale_streak == 2
    mem3 = advance_memory(mem2, fresh_snap, cleared)
    assert mem3.stale_streak == 0
    # A second fresh evaluation clears WATCH -> SAFE.
    fresh_next = fresh_snap.model_copy(update={"evidence_seq": 14})
    fully_cleared = evaluate(fresh_next, now + 120, mem3)
    assert fully_cleared.state == "SAFE"
    assert any(r.rule_id == "WATCH_EXIT" for r in fully_cleared.reasons)


def test_evaluate_stale_plus_missing_data_is_unknown_even_when_previous_state_is_at_risk():
    snap = make_snapshot(
        now=T0,
        delay_min=None,  # no arrival estimate
        observed_age_sec=700,
        evidence_seq=21,
    )
    d = evaluate(snap, T0, {"state": "AT_RISK", "evidenceSeq": 20, "lastObservedAt": T0 - 800})
    assert d.state == "UNKNOWN"
    assert non_finite_paths(d) == []


def test_evaluate_stale_timetable_infeasible_plan_may_still_raise_at_risk():
    # Scheduled departure (now - 60 s) is already gone by the timetable itself.
    snap = make_snapshot(
        now=T0,
        sched_arr=T0 - 300,
        delay_min=5,  # arrEst = now
        sched_dep=T0 - 60,
        observed_age_sec=700,
        next_services=[{"trainNo": "20001", "schedDep": T0 + 3600}],
    )
    d = evaluate(snap, T0, None)
    assert d.p_low < AT_RISK_ENTER_PLOW
    assert d.state == "AT_RISK"
    assert any(r.rule_id == "STALE_PLANNED_INFEASIBLE" for r in d.reasons)
    assert not any(r.rule_id == "STALE_CAP_WATCH" for r in d.reasons)


# ---------------------------------------------------------------------------
# MISSED rule
# ---------------------------------------------------------------------------


def test_is_missed_now_ge_dep_est_and_arr_est_gt_dep_est():
    assert is_missed(100, 100, 101) is True  # exactly at departure
    assert is_missed(101, 100, 101) is True
    assert is_missed(99.999, 100, 101) is False  # one tick before
    assert is_missed(100, 100, 100) is False  # arrived exactly at departure
    assert is_missed(150, 100, 90) is False  # arrived before departure


def test_evaluate_transition_to_missed_happens_at_exactly_now_equals_dep_est():
    sched_arr = T0 + 500
    sched_dep = T0 + 600
    delay_min = 5  # arrEst = T0 + 800 > depEst
    before = evaluate(
        make_snapshot(
            now=T0 + 599,
            sched_arr=sched_arr,
            delay_min=delay_min,
            sched_dep=sched_dep,
            observed_age_sec=20,
            next_services=[{"trainNo": "20001", "schedDep": T0 + 3600}],
        ),
        T0 + 599,
        {"state": "AT_RISK"},
    )
    assert before.state != "MISSED"
    at = evaluate(
        make_snapshot(
            now=T0 + 600,
            sched_arr=sched_arr,
            delay_min=delay_min,
            sched_dep=sched_dep,
            observed_age_sec=20,
            next_services=[{"trainNo": "20001", "schedDep": T0 + 3600}],
        ),
        T0 + 600,
        {"state": "AT_RISK"},
    )
    assert at.state == "MISSED"
    assert at.parts.dep_est == T0 + 600
    assert any(r.rule_id == "MISSED_DEPARTURE_PASSED" for r in at.reasons)


def test_evaluate_arr_est_gt_dep_est_but_now_lt_dep_est_is_at_risk_not_missed():
    snap = make_snapshot(
        now=T0,
        sched_arr=T0 - 600,
        delay_min=20,  # arrEst = T0 + 600
        sched_dep=T0 + 500,
        observed_age_sec=20,
        next_services=[{"trainNo": "20001", "schedDep": T0 + 3600}],
    )
    d = evaluate(snap, T0, None)
    assert d.parts.arr_est == T0 + 600
    assert d.state == "AT_RISK"


def test_evaluate_leg2_departure_estimate_is_clamped_to_now_with_reason():
    snap = make_snapshot(
        now=T0,
        sched_arr=T0 - 1200,
        delay_min=0,  # arrEst = T0 - 1200 <= depEst
        sched_dep=T0 - 300,
        observed_age_sec=20,
        next_services=[{"trainNo": "20001", "schedDep": T0 + 3600}],
    )
    d = evaluate(snap, T0, None)
    assert d.parts.dep_est == T0
    assert d.state != "MISSED"
    assert any(r.rule_id == "DEP_CLAMPED_TO_NOW" for r in d.reasons)


def test_negative_delay_gives_early_arrival_and_early_departure_is_clamped_to_now():
    early_arrival = evaluate(
        make_snapshot(
            now=T0,
            sched_arr=T0,
            delay_min=-10,  # arrival 10 min early
            sched_dep=T0 + 1800,
            observed_age_sec=20,
            next_services=[],
        ),
        T0,
        None,
    )
    assert early_arrival.parts.arr_est == T0 - 600
    assert early_arrival.slack_sec == 1800 + 600 - 720

    early_departure = evaluate(
        make_snapshot(
            now=T0,
            sched_arr=T0 - 1200,
            delay_min=0,
            sched_dep=T0 + 600,
            dep_delay_min=-20,  # expected departure 20 min early = T0 - 600, clamped to now
            observed_age_sec=20,
            next_services=[],
        ),
        T0,
        None,
    )
    assert early_departure.parts.dep_est == T0
    assert early_departure.state != "MISSED"
    assert any(r.rule_id == "DEP_CLAMPED_TO_NOW" for r in early_departure.reasons)


def test_future_or_skewed_observed_at_is_clamped_to_zero_staleness():
    d = evaluate(make_snapshot(now=T0, observed_age_sec=-120), T0, None)
    assert d.parts.stale_sec == 0
    assert not any(r.rule_id == "STALE_FEED" for r in d.reasons)


def test_diverted_and_short_terminated_legs_are_unknown():
    for status, rule_id in (
        ("diverted", "LEG1_INVALID_DIVERTED"),
        ("short-terminated", "LEG1_INVALID_SHORT_TERMINATED"),
        ("cancelled", "LEG1_INVALID_CANCELLED"),
    ):
        d = evaluate(make_snapshot(leg1_status=status), T0, None)
        assert d.state == "UNKNOWN"
        assert rule_id in [r.rule_id for r in d.reasons]
        assert non_finite_paths(d) == []
    leg2 = evaluate(make_snapshot(leg2_status="diverted"), T0, None)
    assert leg2.state == "UNKNOWN"
    assert "LEG2_INVALID_DIVERTED" in [r.rule_id for r in leg2.reasons]


# ---------------------------------------------------------------------------
# midnight rollover through evaluate
# ---------------------------------------------------------------------------


def test_midnight_rollover_23_50_plus_10min_to_00_05_next_day_gives_slack_120s():
    now = parse_ist_iso("2026-12-20T23:38:00+05:30")
    snap = make_snapshot(
        now=now,
        sched_arr=parse_ist_iso("2026-12-20T23:50:00+05:30"),
        delay_min=10,  # arrEst = 2026-12-21 00:00 IST
        sched_dep=parse_ist_iso("2026-12-21T00:05:00+05:30"),
        station_code="NDLS",
        leg1_platform={"platform": 7},
        leg2_platform={"platform": 7},  # same platform: walk 180 s
        observed_age_sec=15,
        next_services=[],
    )
    d = evaluate(snap, now, None)
    assert d.parts.arr_est == parse_ist_iso("2026-12-21T00:00:00+05:30")
    assert d.parts.dep_est == parse_ist_iso("2026-12-21T00:05:00+05:30")
    assert d.slack_sec == 120
    assert d.state == "AT_RISK"  # direct SAFE -> AT_RISK: pLow 0.247 < 0.40
    assert d.explain[0].rule_id == "STATE_AT_RISK"
    slack_rec = next(e for e in d.explain if e.rule_id == "SLACK_ARITHMETIC")
    assert "departure 00:05" in slack_rec.sentence
    assert "expected arrival 00:00" in slack_rec.sentence
    assert "= 2.0 min" in slack_rec.sentence


# ---------------------------------------------------------------------------
# last-service threshold 0.55
# ---------------------------------------------------------------------------


def test_escalate_for_last_service_pure_rule():
    assert LAST_SERVICE_THRESHOLD == 0.55
    assert escalate_for_last_service("SAFE", 0.5, False) == "AT_RISK"
    assert escalate_for_last_service("WATCH", 0.549, False) == "AT_RISK"
    assert escalate_for_last_service("SAFE", 0.55, False) == "SAFE"  # strict <
    assert escalate_for_last_service("SAFE", 0.3, True) == "SAFE"
    assert escalate_for_last_service("AT_RISK", 0.9, True) == "AT_RISK"


def test_evaluate_last_service_below_0_55_records_escalation_and_catchable_alternative_removes_it():
    base = {
        "now": T0,
        "sched_arr": T0 - 600,
        "delay_min": 28,  # arrEst = T0 + 1080; slack = 1800 - 1080 - 720 = 0 s
        "sched_dep": T0 + 1800,
        "observed_age_sec": 20,
    }
    last = evaluate(make_snapshot(**base, next_services=[]), T0, None)
    assert last.p_make == pytest.approx(0.5, abs=1e-6)
    assert last.p_make < LAST_SERVICE_THRESHOLD
    assert last.state == "AT_RISK"
    assert last.next_service is None
    assert last.alternatives == []
    assert any(r.rule_id == "LAST_SERVICE_ESCALATION" for r in last.reasons)
    assert any(e.rule_id == "LAST_SERVICE_ESCALATION" for e in last.explain)

    with_next = evaluate(
        make_snapshot(**base, next_services=[{"trainNo": "20001", "schedDep": T0 + 3600}]),
        T0,
        None,
    )
    assert with_next.state == "AT_RISK"
    assert not any(r.rule_id == "LAST_SERVICE_ESCALATION" for r in with_next.reasons)
    assert with_next.next_service is not None
    assert with_next.next_service.train_no == "20001"
    # Canonical nextService has no status field; the badge lives on alternatives.
    dumped_next = with_next.next_service.model_dump(by_alias=True)
    assert "status" not in dumped_next
    assert with_next.alternatives[0].status == "catchable"


# ---------------------------------------------------------------------------
# nextCheckAt cadence
# ---------------------------------------------------------------------------


def test_state_cadence_and_stale_backoff_2_4_8_10_min_capped():
    assert next_check_delay_sec("SAFE", False) == 300
    assert next_check_delay_sec("WATCH", False) == 120
    assert next_check_delay_sec("AT_RISK", False) == 60
    assert next_check_delay_sec("UNKNOWN", False) == 300
    assert next_check_delay_sec("MISSED", False) == 900
    assert next_check_delay_sec("AT_RISK", True, 1) == 120
    assert next_check_delay_sec("AT_RISK", True, 2) == 240
    assert next_check_delay_sec("AT_RISK", True, 3) == 480
    assert next_check_delay_sec("AT_RISK", True, 4) == 600
    assert next_check_delay_sec("AT_RISK", True, 9) == 600
    assert next_check_delay_sec("AT_RISK", True, 0) == 120


def test_evaluate_next_check_at_is_now_plus_cadence_and_clamped_to_dep_est():
    safe = evaluate(make_snapshot(), T0, None)
    assert safe.state == "SAFE"
    assert safe.next_check_at == T0 + 300

    near_dep = evaluate(
        make_snapshot(
            now=T0,
            sched_arr=T0 - 1200,
            delay_min=12,
            sched_dep=T0 + 50,  # departs in 50 s
            observed_age_sec=20,
            next_services=[{"trainNo": "20001", "schedDep": T0 + 3600}],
        ),
        T0,
        None,
    )
    assert near_dep.state == "AT_RISK"
    assert near_dep.next_check_at == T0 + 50  # clamped to departure (60 s cadence > 50 s)

    stale = evaluate(
        make_snapshot(
            now=T0,
            sched_arr=T0 - 1200,
            delay_min=0,
            sched_dep=T0 + 1800,
            observed_age_sec=700,
            next_services=[{"trainNo": "20001", "schedDep": T0 + 3600}],
        ),
        T0,
        {"state": "SAFE", "staleStreak": 0},
    )
    assert stale.next_check_at == T0 + 120  # first stale check backs off to 2 min


# ---------------------------------------------------------------------------
# UNKNOWN state
# ---------------------------------------------------------------------------


def test_missing_leg1_arrival_estimate_is_unknown_with_finite_zero_numbers():
    snap = make_snapshot(delay_min=None)
    d = evaluate(snap, T0, None)
    assert d.state == "UNKNOWN"
    assert "MISSING_LEG1_ARRIVAL_ESTIMATE" in [r.rule_id for r in d.reasons]
    assert d.p_make == 0
    assert d.p_low == 0
    assert d.slack_sec == 0
    assert d.sigma_sec == 0
    assert d.next_service is None
    assert d.alternatives == []
    assert non_finite_paths(d) == []
    assert d.explain[0].rule_id == "STATE_UNKNOWN"


def test_missing_leg2_departure_estimate_is_unknown():
    snap = make_snapshot()
    snap.leg2 = LegSnapshot(train_no="10002")
    d = evaluate(snap, T0, None)
    assert d.state == "UNKNOWN"
    assert "MISSING_LEG2_DEPARTURE_ESTIMATE" in [r.rule_id for r in d.reasons]
    assert non_finite_paths(d) == []


def test_delay_0_is_evidence_and_null_delay_with_no_expected_arrival_is_unknown():
    zero = evaluate(make_snapshot(delay_min=0), T0, None)
    assert zero.state == "SAFE"
    assert zero.parts.arr_est == T0


def test_missing_optional_fields_never_produce_nan():
    snap = make_snapshot(
        station=None,
        leg1_platform=None,
        leg2_platform=None,
        fog=None,
        next_services=None,
    )
    d = evaluate(snap, T0, None)
    assert d.state in ("SAFE", "WATCH", "AT_RISK", "MISSED", "UNKNOWN")
    assert non_finite_paths(d) == []
    reason_ids = [r.rule_id for r in d.reasons]
    assert "PLATFORM_UNKNOWN_WIDENED" in reason_ids
    assert "NO_FOG_DATA" in reason_ids


def test_cancelled_leg_is_unknown():
    d = evaluate(make_snapshot(leg1_status="cancelled"), T0, None)
    assert d.state == "UNKNOWN"
    assert "LEG1_INVALID_CANCELLED" in [r.rule_id for r in d.reasons]
    assert non_finite_paths(d) == []


# ---------------------------------------------------------------------------
# fog and missing platform flow through evaluate
# ---------------------------------------------------------------------------


def test_fog_stretches_ndls_walk_adds_buffer_and_records_earlier_service():
    now = parse_ist_iso("2026-12-20T07:00:00+05:30")
    snap = make_snapshot(
        now=now,
        sched_arr=parse_ist_iso("2026-12-20T07:20:00+05:30"),
        delay_min=0,
        sched_dep=parse_ist_iso("2026-12-20T08:00:00+05:30"),
        station_code="NDLS",
        leg1_platform={"platform": 3},
        leg2_platform={"platform": 12},
        observed_age_sec=30,
        fog={"airport": "VIDP", "visibilityM": 450, "tempC": 7, "dewPointC": 6.5},
        next_services=[{"trainNo": "20001", "schedDep": parse_ist_iso("2026-12-20T09:00:00+05:30")}],
    )
    d = evaluate(snap, now, None)
    assert d.parts.fog == pytest.approx(0.6, abs=1e-12)
    assert d.parts.walk == 1836
    reason_ids = [r.rule_id for r in d.reasons]
    assert "FOG_STRETCH" in reason_ids
    assert "FOG_EARLIER_SERVICE" in reason_ids
    assert d.state == "SAFE"
