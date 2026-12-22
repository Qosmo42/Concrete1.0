import json
import math
import re
from pathlib import Path

from conftest import (
    FIXTURES_DIR,
    SCENARIOS_DIR,
    T0,
    load_scenario_files,
    make_snapshot,
    non_finite_paths,
    run_scenario,
)

from app.engine import (
    DecisionState,
    FogObservation,
    LegSnapshot,
    NextCandidate,
    PlatformObservation,
    Snapshot,
    evaluate,
    hysteresis,
    probabilities,
)

SEVERITY: dict[str, int] = {"SAFE": 0, "WATCH": 1, "AT_RISK": 2, "UNKNOWN": 3, "MISSED": 4}
ENGINE_DIR = Path(__file__).resolve().parents[1] / "app" / "engine"
SCENARIOS = load_scenario_files()


def test_p_make_monotone_increasing_in_slack_with_p_low_le_p_make_in_unit_interval():
    for sigma in (1, 60, 100, 245.5, 900):
        prev_make = -1.0
        prev_low = -1.0
        slack = -5000
        while slack <= 5000:
            probs = probabilities(slack, sigma)
            assert math.isfinite(probs.p_make)
            assert math.isfinite(probs.p_low)
            assert 0 <= probs.p_make <= 1
            assert 0 <= probs.p_low <= probs.p_make
            assert probs.p_make >= prev_make
            assert probs.p_low >= prev_low
            prev_make = probs.p_make
            prev_low = probs.p_low
            slack += 37


def test_more_slack_never_lowers_p_make_or_raises_severity_on_fresh_data():
    prev_make = -1.0
    prev_severity = -1
    for dep_offset in range(600, 4201, 60):
        snap = make_snapshot(
            now=T0,
            sched_arr=T0 - 600,
            delay_min=5,
            sched_dep=T0 + dep_offset,
            observed_age_sec=20,
            next_services=[{"trainNo": "20001", "schedDep": T0 + 9000}],
        )
        d = evaluate(snap, T0, None)
        assert d.p_make >= prev_make - 1e-12
        assert SEVERITY[d.state] <= (99 if prev_severity == -1 else prev_severity)
        prev_make = d.p_make
        prev_severity = SEVERITY[d.state]


def test_hysteresis_is_pure_and_never_returns_unknown_or_missed():
    states: tuple[DecisionState | None, ...] = (
        None,
        "SAFE",
        "WATCH",
        "AT_RISK",
        "MISSED",
        "UNKNOWN",
    )
    for prev in states:
        for p_make in (0, 0.2, 0.4, 0.6, 0.75, 0.9, 1):
            for p_low in (0, 0.2, 0.4, 0.6, 0.8, 1):
                state = hysteresis(prev, p_make, p_low)
                assert state in ("SAFE", "WATCH", "AT_RISK")
                assert hysteresis(prev, p_make, p_low) == state


def test_stale_feed_never_raises_at_risk_and_holds_previous_at_risk():
    for prev in (None, "SAFE", "WATCH", "AT_RISK"):
        for age in (601, 700, 900, 2000):
            for delay in (-5, 0, 5, 10, 20, 30, 60):
                snap = make_snapshot(
                    now=T0,
                    sched_arr=T0 - 1200,
                    delay_min=delay,
                    sched_dep=T0 + 600,  # timetable plan is feasible and still ahead
                    observed_age_sec=age,
                    next_services=[{"trainNo": "20001", "schedDep": T0 + 3600}],
                )
                memory = {"state": prev} if prev is not None else None
                d = evaluate(snap, T0, memory)
                assert any(r.rule_id == "STALE_FEED" for r in d.reasons)
                if prev == "AT_RISK":
                    # Stale evidence never clears AT_RISK (freshness is 601..2000 s).
                    assert d.state == "AT_RISK"
                    assert any(r.rule_id == "STALE_HOLD_AT_RISK" for r in d.reasons)
                else:
                    assert d.state in ("SAFE", "WATCH")
                    if d.p_low < 0.40:
                        assert d.state == "WATCH"
                        assert any(r.rule_id == "STALE_CAP_WATCH" for r in d.reasons)


def _expect_finite(label: str, decision) -> None:
    assert non_finite_paths(decision) == [], label
    assert decision.state in ("SAFE", "WATCH", "AT_RISK", "MISSED", "UNKNOWN")
    assert math.isfinite(decision.next_check_at)


def test_missing_optional_fields_never_produce_nan():
    def no_station(s):
        s.station = None

    def no_leg1_platform(s):
        s.leg1.platform = None

    def no_leg2_platform(s):
        s.leg2.platform = None

    def empty_platform_objects(s):
        s.leg1.platform = PlatformObservation()
        s.leg2.platform = PlatformObservation()

    def nan_platform(s):
        s.leg1.platform = PlatformObservation.model_validate({"platform": math.nan})

    def tentative_platform(s):
        s.leg2.platform = PlatformObservation(platform=4, tentative=True)

    def no_fog(s):
        s.fog = None

    def empty_fog(s):
        s.fog = FogObservation()

    def nan_fog(s):
        s.fog = FogObservation(airport="VIDP", visibility_m=math.nan, temp_c=5, dew_point_c=4)

    def no_next_services(s):
        s.next_services = None

    def junk_next_services(s):
        s.next_services = [NextCandidate(train_no="X"), None]

    def no_station_no_platforms(s):
        s.station = None
        s.leg1.platform = None
        s.leg2.platform = None

    def leg1_observed_at_null(s):
        s.leg1.observed_at = None
        s.observed_at = None

    def leg2_dep_delay_null(s):
        s.leg2.dep_delay_min = None

    def options_null(s):
        s.options = None

    def provenance_null(s):
        s.provenance = None

    def all_optional_gone(s):
        s.station = None
        s.leg1.platform = None
        s.leg2.platform = None
        s.fog = None
        s.next_services = None
        s.provenance = None
        s.options = None
        s.label = None
        s.evidence_seq = None

    mutations = [
        ("no station", no_station),
        ("no leg1 platform", no_leg1_platform),
        ("no leg2 platform", no_leg2_platform),
        ("platform object empty", empty_platform_objects),
        ("platform NaN", nan_platform),
        ("tentative platform", tentative_platform),
        ("no fog", no_fog),
        ("fog empty", empty_fog),
        ("fog NaN", nan_fog),
        ("no nextServices", no_next_services),
        ("nextServices with junk", junk_next_services),
        ("no station and no platforms", no_station_no_platforms),
        ("leg1 observedAt null", leg1_observed_at_null),
        ("leg2 depDelayMin null", leg2_dep_delay_null),
        ("options null", options_null),
        ("provenance null", provenance_null),
        ("all optional gone", all_optional_gone),
    ]
    for label, mutate in mutations:
        snap = make_snapshot()
        mutate(snap)
        _expect_finite(label, evaluate(snap, T0, None))


def test_missing_required_leg_data_yields_unknown_not_nan():
    no_arr = make_snapshot(delay_min=None)
    assert evaluate(no_arr, T0, None).state == "UNKNOWN"

    no_dep = make_snapshot()
    no_dep.leg2 = LegSnapshot()
    d2 = evaluate(no_dep, T0, None)
    assert d2.state == "UNKNOWN"
    _expect_finite("missing leg2", d2)

    empty = Snapshot()
    d3 = evaluate(empty, T0, None)
    assert d3.state == "UNKNOWN"
    _expect_finite("empty snapshot", d3)

    nan_now = evaluate(make_snapshot(), math.nan, None)
    _expect_finite("NaN now", nan_now)

    null_snap = evaluate(None, T0, None)
    assert null_snap.state == "UNKNOWN"
    _expect_finite("null snapshot", null_snap)

    empty_dict = evaluate({}, T0, None)
    assert empty_dict.state == "UNKNOWN"
    _expect_finite("empty dict snapshot", empty_dict)


def test_delay_600_min_gives_p_make_near_zero_never_nan():
    d = evaluate(make_snapshot(delay_min=600), T0, None)
    assert d.p_make < 0.001
    assert d.p_make >= 0
    _expect_finite("delay 600", d)
    assert d.state == "AT_RISK"


def test_engine_files_never_call_wall_clock_randomness_network_or_io_apis():
    files = sorted(ENGINE_DIR.rglob("*.py"))
    assert len(files) >= 9
    forbidden = [
        (r"\bdatetime\s*\.\s*(now|utcnow|today)\s*\(", "datetime.now/utcnow/today"),
        (r"\bdate\s*\.\s*today\s*\(", "date.today"),
        (r"\btime\s*\.\s*(time|time_ns|monotonic|monotonic_ns|perf_counter|process_time|localtime|gmtime|ctime|sleep)\s*\(", "time.* wall clock"),
        (r"\b(datetime|date)\s*\.\s*(utcnow|utcfromtimestamp|fromtimestamp|now|today)\s*\(", "timestamp from clock"),
        (r"\bfromtimestamp\s*\(", "fromtimestamp"),
        (r"\brandom\s*\.|\bsecrets\s*\.|\bos\.urandom\b", "randomness"),
        (r"\bfetch\s*\(|\bhttpx\b|\brequests\s*\.|\burllib\b|\bsocket\s*\.", "network"),
        (r"\bfastapi\b|\bmangum\b|\bboto3\b", "server/AWS import in engine"),
        (r"\bopen\s*\(", "file I/O"),
    ]
    for file in files:
        code = file.read_text(encoding="utf-8")
        for pattern, label in forbidden:
            assert re.search(pattern, code) is None, f"{file.name}: forbidden {label}"


def test_every_scenario_decision_has_finite_numbers_and_canonical_provenance():
    for sc in SCENARIOS:
        for tick in run_scenario(sc).ticks:
            d = tick.decision
            assert non_finite_paths(d) == [], f"{sc.id}@{tick.at_sec}"
            assert d.provenance is not None
            assert d.provenance.label in ("LIVE", "REPLAY", "SIMULATED")
            assert len(d.provenance.sources) > 0
            for source in d.provenance.sources:
                assert isinstance(source.name, str) and source.name
                assert math.isfinite(source.age_sec) and source.age_sec >= 0
                assert source.basis in ("measured", "inferred", "guessed")
                assert source.at is None or isinstance(source.at, str)
            for reason in d.reasons:
                assert isinstance(reason.rule_id, str) and reason.rule_id
                assert isinstance(reason.text, str) and reason.text
            for rec in d.explain:
                assert isinstance(rec.rule_id, str)
                assert math.isfinite(rec.margin)
                assert isinstance(rec.sentence, str)


def test_decision_json_has_canonical_shape_no_confidence_optional_platform_and_aliases():
    expected_keys = sorted(
        [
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
        ]
    )
    expected_part_keys = sorted(
        ["arrEst", "depEst", "walk", "sigmaArr", "sigmaWalk", "sigmaDep", "staleSec", "fog"]
    )
    for sc in SCENARIOS:
        for tick in run_scenario(sc).ticks:
            d = tick.decision
            dumped = d.model_dump(by_alias=True)
            assert sorted(dumped.keys()) == expected_keys
            assert sorted(dumped["parts"].keys()) == expected_part_keys
            assert "confidence" not in dumped
            assert set(dumped["provenance"].keys()) == {"label", "sources"}
            assert all(set(src.keys()) == {"name", "at", "ageSec", "basis"} for src in dumped["provenance"]["sources"])
            for reason in dumped["reasons"]:
                assert "severity" not in reason  # omitted when unset
            assert isinstance(d.alternatives, list)
            assert len(d.alternatives) <= 3
            if d.next_service is not None:
                next_dump = d.next_service.model_dump(by_alias=True)
                assert "status" not in next_dump
                assert set(next_dump.keys()) <= {
                    "trainNo",
                    "dep",
                    "pMake",
                    "bufferMin",
                    "platform",
                    "platformTentative",
                }
            for alt in d.alternatives:
                alt_dump = alt.model_dump(by_alias=True)
                assert alt.status in ("catchable", "cant_make_it")
                assert "status" in alt_dump
                if alt.platform is None:
                    assert "platform" not in alt_dump
                    assert "platformTentative" not in alt_dump
                if "platformTentative" in alt_dump:
                    assert alt_dump["platformTentative"] is True
                    assert "platform" in alt_dump
            assert json.loads(d.model_dump_json()) == d.model_dump(mode="json")


def test_all_fixture_files_carry_provenance_metadata():
    files = [
        *sorted(FIXTURES_DIR.glob("*.json")),
        *sorted(SCENARIOS_DIR.glob("*.json")),
    ]
    assert len(files) >= 8  # 3 data fixtures + >= 4 scenarios
    for file in files:
        data = json.loads(file.read_text(encoding="utf-8"))
        prov = data.get("_provenance")
        assert prov is not None, file.name
        for key in ("source", "licence", "status", "date"):
            assert isinstance(prov.get(key), str), f"{file.name}.{key}"
            assert len(prov[key]) > 0, f"{file.name}.{key}"
        assert re.search(r"measured|inferred|guessed|SIMULATED|REPLAY", str(prov["status"]), re.IGNORECASE)


def test_evaluate_returns_identical_decisions_for_identical_inputs():
    for sc in SCENARIOS:
        first = [tick.decision for tick in run_scenario(sc).ticks]
        second = [tick.decision for tick in run_scenario(sc).ticks]
        assert first == second
