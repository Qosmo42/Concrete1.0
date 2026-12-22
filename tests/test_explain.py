import math
import re

from conftest import T0, load_scenario_files, make_snapshot, observed_leg2_platform, run_scenario

from app.engine import (
    BOARDING_BUFFER_SEC,
    ExplainRecord,
    allowed_number_tokens,
    build_explain,
    check_explain_numbers,
    clamp01,
    evaluate,
    extract_numbers,
    format_ist_clock,
    reach_by_time,
    round_half_up,
)

SCENARIOS = load_scenario_files()


def _pct(p: float) -> str:
    return str(int(round_half_up(clamp01(p) * 100)))


def test_every_number_in_every_scenario_sentence_is_an_engine_output():
    checked = 0
    for sc in SCENARIOS:
        res = run_scenario(sc)
        for tick in res.ticks:
            ctx = {"platform": observed_leg2_platform(tick.snapshot.leg2.platform)}
            violations = check_explain_numbers(tick.decision, tick.decision.explain, ctx)
            assert violations == [], f"{sc.id} @{tick.at_sec}s: {violations}"
            assert len(tick.decision.explain) > 0
            for rec in tick.decision.explain:
                assert isinstance(rec.rule_id, str) and rec.rule_id
                assert math.isfinite(rec.margin)
                assert len(rec.sentence) > 0
                checked += 1
    assert checked > 50


def test_never_uses_guarantee_language_like_you_will_miss():
    for sc in SCENARIOS:
        for tick in run_scenario(sc).ticks:
            for rec in tick.decision.explain:
                lower = rec.sentence.lower()
                assert "you will miss" not in lower
                assert "guarantee" not in lower


def test_state_sentence_percentages_match_the_decision():
    for sc in SCENARIOS:
        for tick in run_scenario(sc).ticks:
            d = tick.decision
            state_rec = d.explain[0]
            assert state_rec.rule_id == f"STATE_{d.state}"
            if d.state != "UNKNOWN" and d.state != "MISSED":
                assert f"{_pct(d.p_make)}%" in state_rec.sentence
                assert f"{_pct(d.p_low)}%" in state_rec.sentence


def test_slack_sentence_interpolates_departure_arrival_walk_slack_and_sigma():
    pattern = re.compile(
        r"^Slack = departure (\d\d:\d\d) − expected arrival (\d\d:\d\d) − platform change "
        r"(-?[\d.]+) min = (-?[\d.]+) min; uncertainty sigma (-?[\d.]+) min\.$"
    )
    for sc in SCENARIOS:
        for tick in run_scenario(sc).ticks:
            d = tick.decision
            if d.state == "UNKNOWN":
                continue
            rec = next(e for e in d.explain if e.rule_id == "SLACK_ARITHMETIC")
            match = pattern.match(rec.sentence)
            assert match is not None, rec.sentence
            assert match.group(1) == format_ist_clock(d.parts.dep_est)
            assert match.group(2) == format_ist_clock(d.parts.arr_est)
            assert float(match.group(3)) == round_half_up((d.parts.walk / 60) * 10) / 10
            assert float(match.group(4)) == round_half_up((d.slack_sec / 60) * 10) / 10
            assert float(match.group(5)) == round_half_up((d.sigma_sec / 60) * 10) / 10
            assert rec.margin == d.slack_sec


def test_counterfactual_reach_by_is_dep_est_minus_120_and_platform_only_when_observed():
    assert BOARDING_BUFFER_SEC == 120
    # Howrah tick 0: leg 2 observed on platform 1, depEst 21:58 -> reach by 21:56 IST
    howrah_sc = next(s for s in SCENARIOS if s.id == "tight-change-howrah")
    howrah = run_scenario(howrah_sc).ticks[0]
    d = howrah.decision
    assert reach_by_time(d.parts.dep_est) == d.parts.dep_est - 120
    cf = next(e for e in d.explain if e.rule_id == "COUNTERFACTUAL")
    assert cf.sentence == (
        f"If you're on platform 1 by {format_ist_clock(d.parts.dep_est - 120)} IST, you make it."
    )
    assert cf.sentence == "If you're on platform 1 by 21:56 IST, you make it."
    assert cf.margin == d.slack_sec - 120

    # Unknown platform: the platform clause is omitted.
    unknown = evaluate(
        make_snapshot(now=T0, leg2_platform=None, next_services=[{"trainNo": "20001", "schedDep": T0 + 3600}]),
        T0,
        None,
    )
    cf_unknown = next(e for e in unknown.explain if e.rule_id == "COUNTERFACTUAL")
    assert cf_unknown.sentence == (
        f"If you're at the station by {format_ist_clock(unknown.parts.dep_est - 120)} IST, you make it."
    )
    assert check_explain_numbers(unknown, unknown.explain, {"platform": None}) == []

    # Tentative platform is not trusted for the counterfactual.
    tentative = evaluate(
        make_snapshot(
            now=T0,
            leg2_platform={"platform": 9, "tentative": True},
            next_services=[{"trainNo": "20001", "schedDep": T0 + 3600}],
        ),
        T0,
        None,
    )
    cf_tentative = next(e for e in tentative.explain if e.rule_id == "COUNTERFACTUAL")
    assert "platform 9" not in cf_tentative.sentence
    assert "at the station by" in cf_tentative.sentence


def test_fog_sentences_carry_only_engine_fog_numbers():
    fog_sc = next(s for s in SCENARIOS if s.id == "fog-morning-ndls")
    d = run_scenario(fog_sc).ticks[0].decision
    stretch = next(e for e in d.explain if e.rule_id == "FOG_STRETCH")
    assert stretch.sentence == (
        f"Fog risk {_pct(d.parts.fog)}%: the platform change is stretched and "
        f"{int(round_half_up(25 * d.parts.fog))} min is added to the walk."
    )
    earlier = next(e for e in d.explain if e.rule_id == "FOG_EARLIER_SERVICE")
    assert f"{_pct(d.parts.fog)}%" in earlier.sentence
    assert earlier.rule_id == "FOG_EARLIER_SERVICE"
    assert check_explain_numbers(d, d.explain, {"platform": 12}) == []


def test_next_service_and_stale_sentences_are_engine_derived():
    fog_sc = next(s for s in SCENARIOS if s.id == "fog-morning-ndls")
    d = run_scenario(fog_sc).ticks[0].decision
    next_rec = next(e for e in d.explain if e.rule_id == "NEXT_SERVICE")
    assert d.next_service is not None
    assert d.next_service.train_no in next_rec.sentence
    assert format_ist_clock(d.next_service.dep) in next_rec.sentence
    assert f"{_pct(d.next_service.p_make)}%" in next_rec.sentence

    stale_sc = next(s for s in SCENARIOS if s.id == "stale-feed")
    stale_tick = run_scenario(stale_sc).by_at_sec[1380]
    hold = next(e for e in stale_tick.decision.explain if e.rule_id == "STALE_HOLD_AT_RISK")
    assert hold.sentence == (
        f"Latest update is {int(round_half_up(stale_tick.decision.parts.stale_sec / 60))} min old: "
        "AT_RISK is held until fresh data arrives."
    )
    assert hold.margin == stale_tick.decision.parts.stale_sec - 600


def test_flags_fabricated_numbers_that_are_not_engine_outputs():
    howrah_sc = next(s for s in SCENARIOS if s.id == "tight-change-howrah")
    tick = run_scenario(howrah_sc).ticks[1]
    d = tick.decision
    assert d.state == "AT_RISK"
    tampered = [
        *d.explain,
        ExplainRecord(
            rule_id="TAMPERED",
            margin=0,
            sentence="Connection at risk: 99% chance of making it.",
        ),
    ]
    violations = check_explain_numbers(d, tampered, {"platform": 3})
    assert any(v.rule_id == "TAMPERED" and v.token == "99" for v in violations)


def test_build_explain_is_deterministic_and_allowed_tokens_come_from_decision():
    howrah_sc = next(s for s in SCENARIOS if s.id == "tight-change-howrah")
    tick = run_scenario(howrah_sc).ticks[1]
    d = tick.decision
    again = build_explain(d, {"platform": 3})
    assert again == d.explain
    allowed = allowed_number_tokens(d, {"platform": 3})
    assert _pct(d.p_make) in allowed
    assert extract_numbers("If you're on platform 3 by 21:57 IST, you make it.") == ["3", "21", "57"]
    violation = check_explain_numbers(
        d,
        [ExplainRecord(rule_id="X", margin=0, sentence="Slack is 12345 min.")],
        {"platform": 3},
    )
    assert len(violation) == 1
    assert violation[0].token == "12345"
