import json
import re

import pytest
from conftest import load_scenario_files, non_finite_paths, observed_leg2_platform, run_scenario

from app.engine import check_explain_numbers

SCENARIOS = load_scenario_files()
REQUIRED_IDS = ["fog-morning-ndls", "tight-change-howrah", "last-train-home", "stale-feed"]


def _states_of(scenario_id: str) -> list[str]:
    sc = next(s for s in SCENARIOS if s.id == scenario_id)
    return [exp.state for exp in sc.expected]


def test_ships_at_least_4_scenarios_including_the_four_required_presets():
    assert len(SCENARIOS) >= 4
    ids = [sc.id for sc in SCENARIOS]
    for required in REQUIRED_IDS:
        assert required in ids


def test_every_scenario_carries_label_and_provenance_metadata():
    for sc in SCENARIOS:
        assert sc.label in ("SIMULATED", "REPLAY")
        prov = sc.scenario_provenance
        assert prov is not None, sc.id
        for key in ("source", "licence", "status", "date"):
            value = getattr(prov, key)
            assert isinstance(value, str), f"{sc.id}.{key}"
            assert len(value) > 0, f"{sc.id}.{key}"
        assert re.search(r"SIMULATED|REPLAY|measured|inferred|guessed", prov.status, re.IGNORECASE)
        assert sc.provenance is not None
        assert sc.provenance.ground_truth == prov.ground_truth


def test_includes_at_least_one_replay_ground_truth_scenario_with_per_tick_expected_state():
    replays = [
        sc for sc in SCENARIOS if sc.label == "REPLAY" and sc.scenario_provenance.ground_truth is True
    ]
    assert len(replays) >= 1
    for sc in replays:
        assert len(sc.timeline) >= 4
        assert len(sc.expected) == len(sc.timeline)
    assert "fog-morning-ndls" in [sc.id for sc in replays]


def test_requested_arc_labels_are_covered_by_expected_states():
    assert _states_of("fog-morning-ndls") == [
        "SAFE",
        "WATCH",
        "AT_RISK",
        "AT_RISK",
        "AT_RISK",
        "AT_RISK",
        "MISSED",
    ]
    assert _states_of("tight-change-howrah") == ["WATCH", "AT_RISK", "AT_RISK", "WATCH"]
    assert "MISSED" in _states_of("last-train-home")
    assert _states_of("stale-feed") == [
        "SAFE",
        "WATCH",
        "WATCH",
        "AT_RISK",
        "AT_RISK",
        "AT_RISK",
        "AT_RISK",
        "WATCH",
        "SAFE",
    ]
    assert _states_of("both-legs-late") == ["SAFE", "AT_RISK", "WATCH", "SAFE"]


SCENARIO_PARAMS = pytest.mark.parametrize("sc", SCENARIOS, ids=[sc.id for sc in SCENARIOS])


@SCENARIO_PARAMS
def test_timeline_events_and_expected_entries_line_up_tick_for_tick(sc):
    assert len(sc.expected) == len(sc.timeline)
    for index, exp in enumerate(sc.expected):
        assert exp.at_sec == sc.timeline[index].at_sec, f"expected[{index}].atSec"
        assert exp.note, f"expected[{index}].note"
    for index in range(1, len(sc.timeline)):
        assert sc.timeline[index].at_sec > sc.timeline[index - 1].at_sec


@SCENARIO_PARAMS
def test_engine_state_matches_the_fixture_expected_state_at_every_tick(sc):
    run = run_scenario(sc)
    assert len(run.ticks) == len(sc.expected)
    for exp in sc.expected:
        tick = run.by_at_sec.get(exp.at_sec)
        assert tick is not None, f"no tick at atSec={exp.at_sec}"
        assert tick.decision.state == exp.state, f"{sc.id} @{exp.at_sec}s — {exp.note}"


@SCENARIO_PARAMS
def test_every_tick_is_finite_json_serialisable_with_canonical_provenance_and_clean_explain(sc):
    run = run_scenario(sc)
    for tick in run.ticks:
        d = tick.decision
        assert non_finite_paths(d) == [], f"{sc.id} @{tick.at_sec}s"
        assert d.v == 1
        assert d.provenance.label == sc.label
        assert len(d.provenance.sources) > 0
        for source in d.provenance.sources:
            assert source.name
            assert source.basis in ("measured", "inferred", "guessed")
            assert source.age_sec >= 0
        dumped = d.model_dump(by_alias=True)
        assert json.loads(d.model_dump_json()) == d.model_dump(mode="json")
        assert "confidence" not in dumped
        assert set(dumped.keys()) == {
            "v",
            "state",
            "pMake",
            "pLow",
            "slackSec",
            "sigmaSec",
            "parts",
            "reasons",
            "nextService",
            "alternatives",
            "nextCheckAt",
            "explain",
            "provenance",
        }
        platform = observed_leg2_platform(tick.snapshot.leg2.platform)
        assert check_explain_numbers(d, d.explain, {"platform": platform}) == []
        assert d.next_check_at >= tick.now


def test_howrah_moving_leg2_from_platform_1_to_3_flips_watch_to_at_risk_and_back_to_watch():
    sc = next(s for s in SCENARIOS if s.id == "tight-change-howrah")
    run = run_scenario(sc)
    t0 = run.by_at_sec[0].decision
    t60 = run.by_at_sec[60].decision
    t240 = run.by_at_sec[240].decision
    assert t0.state == "WATCH"  # pLow 0.465 < 0.50
    assert t0.parts.walk == 180  # same platform 1 -> 3 min
    assert t60.state == "AT_RISK"
    assert t60.parts.walk == 420  # 7 min change
    assert t60.slack_sec == 0
    assert "PLATFORM_CHANGE" in [r.rule_id for r in t60.reasons]
    assert t60.provenance.label == "SIMULATED"
    assert t240.state == "WATCH"
    assert any(r.rule_id == "AT_RISK_EXIT" for r in t240.reasons)


def test_fog_morning_ndls_replay_is_a_fresh_safe_watch_at_risk_missed_arc():
    sc = next(s for s in SCENARIOS if s.id == "fog-morning-ndls")
    run = run_scenario(sc)
    t0 = run.by_at_sec[0].decision
    t120 = run.by_at_sec[120].decision
    t240 = run.by_at_sec[240].decision
    t2940 = run.by_at_sec[2940].decision
    t3000 = run.by_at_sec[3000].decision

    assert t0.state == "SAFE"
    assert t0.parts.fog == pytest.approx(0.6, abs=1e-12)
    assert t0.parts.walk == 1836
    assert t0.parts.stale_sec == 20
    assert t0.provenance.label == "REPLAY"
    assert any(e.rule_id == "FOG_EARLIER_SERVICE" for e in t0.explain)
    assert not any(r.rule_id == "STALE_FEED" for r in t0.reasons)

    assert t120.state == "WATCH"
    assert any(r.rule_id == "WATCH_ENTER" for r in t120.reasons)
    assert not any(r.rule_id == "STALE_CAP_WATCH" for r in t120.reasons)
    assert not any(r.rule_id == "STALE_FEED" for r in t120.reasons)
    assert t120.parts.stale_sec == 20
    assert t120.parts.sigma_arr == 90
    assert t120.p_low < 0.50 and t120.p_low >= 0.40

    assert t240.state == "AT_RISK"
    assert any(r.rule_id == "AT_RISK_ENTER" for r in t240.reasons)
    assert t240.parts.stale_sec == 20

    assert t2940.state == "AT_RISK"  # 06:49, one minute before departure
    assert t3000.state == "MISSED"
    assert t3000.parts.dep_est == run.by_at_sec[3000].now
    assert "This connection has left" in t3000.explain[0].sentence


def test_last_train_home_midnight_rollover_and_last_service_escalation_before_missed():
    sc = next(s for s in SCENARIOS if s.id == "last-train-home")
    run = run_scenario(sc)
    t480 = run.by_at_sec[480].decision
    t900 = run.by_at_sec[900].decision
    t2040 = run.by_at_sec[2040].decision
    t2100 = run.by_at_sec[2100].decision

    # 00:00 next-day arrival against a 00:05 next-day departure, same platform: slack = 120 s
    assert t480.parts.arr_est < t480.parts.dep_est
    assert t480.slack_sec == 120
    assert t480.state == "AT_RISK"

    assert t900.p_make < 0.55
    assert t900.next_service is None
    assert t900.alternatives == []
    assert "LAST_SERVICE_ESCALATION" in [r.rule_id for r in t900.reasons]
    assert any(e.rule_id == "LAST_SERVICE_ESCALATION" for e in t900.explain)

    assert t2040.state == "AT_RISK"  # 00:04 next day
    assert t2100.state == "MISSED"  # 00:05:00 exactly


def test_stale_feed_never_raises_at_risk_and_never_clears_at_risk():
    sc = next(s for s in SCENARIOS if s.id == "stale-feed")
    run = run_scenario(sc)
    by_sec = {tick.at_sec: tick.decision for tick in run.ticks}

    t60 = by_sec[60]
    assert t60.state == "WATCH"  # fresh pLow 0.477 in the WATCH band
    assert any(r.rule_id == "WATCH_ENTER" for r in t60.reasons)

    capped = by_sec[660]
    assert capped.state == "WATCH"
    assert "STALE_CAP_WATCH" in [r.rule_id for r in capped.reasons]
    assert capped.p_low < 0.4  # raw state would have been AT_RISK

    t720 = by_sec[720]
    assert t720.state == "AT_RISK"

    held = by_sec[1380]
    assert held.state == "AT_RISK"
    assert held.p_make > 0.99  # raw state would have been SAFE
    assert "STALE_HOLD_AT_RISK" in [r.rule_id for r in held.reasons]
    assert "STALE_CAP_WATCH" not in [r.rule_id for r in held.reasons]

    cleared = by_sec[1500]
    assert cleared.state == "WATCH"  # fresh evidence exits AT_RISK -> WATCH (pLow ~1.0 > 0.50)
    assert "AT_RISK_EXIT" in [r.rule_id for r in cleared.reasons]
    assert cleared.parts.stale_sec == 15

    settled = by_sec[1560]
    assert settled.state == "SAFE"  # next fresh tick exits WATCH -> SAFE (pLow > 0.60)
    assert "WATCH_EXIT" in [r.rule_id for r in settled.reasons]


def test_both_legs_late_uses_deltas_and_exits_at_risk_in_two_steps():
    sc = next(s for s in SCENARIOS if s.id == "both-legs-late")
    run = run_scenario(sc)
    by_sec = {tick.at_sec: tick.decision for tick in run.ticks}
    assert by_sec[120].state == "AT_RISK"
    assert by_sec[120].slack_sec == 60
    assert by_sec[240].state == "WATCH"
    assert by_sec[240].slack_sec == 780
    assert "AT_RISK_EXIT" in [r.rule_id for r in by_sec[240].reasons]
    assert by_sec[360].state == "SAFE"
    assert "WATCH_EXIT" in [r.rule_id for r in by_sec[360].reasons]
