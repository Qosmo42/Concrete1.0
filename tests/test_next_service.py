import math

import pytest
from conftest import T0, make_snapshot, non_finite_paths

from app.engine import (
    BOARDING_BUFFER_SEC,
    NEXT_SERVICE_CATCH_THRESHOLD,
    NextServiceOptions,
    evaluate,
    parse_ist_iso,
    rank_next_services,
)

BASE_OPTS = {
    "arrEst": 1000,
    "walkSec": 180,
    "sigmaArrSec": 0,
    "sigmaWalkSec": 0,
    "now": 0,
    "threshold": NEXT_SERVICE_CATCH_THRESHOLD,
}


def opts(**overrides):
    return NextServiceOptions.model_validate({**BASE_OPTS, **overrides})


def test_threshold_0_55_catchable_at_or_above_and_cant_make_it_below():
    assert NEXT_SERVICE_CATCH_THRESHOLD == 0.55
    assert BOARDING_BUFFER_SEC == 120
    # sigma = 1000 s, arrEst + walk + 120 = 1300
    just_below = {"trainNo": "A", "schedDep": 1300, "sigmaDepSec": 1000}
    # dep 1300 -> slack = 120 -> z = 0.12 -> pMake = 0.5478 < 0.55
    r_below = rank_next_services([just_below], opts())
    assert len(r_below.listed) == 1
    assert r_below.listed[0].p_make == pytest.approx(0.5478, abs=5e-4)
    assert r_below.listed[0].status == "cant_make_it"
    assert r_below.earliest_catchable is None
    assert r_below.catchable_count == 0

    just_above = {"trainNo": "B", "schedDep": 1300, "sigmaDepSec": 1000}
    # dep 1300, walk 80 -> slack 220 -> z 0.22 -> pMake 0.5871 >= 0.55
    r_above = rank_next_services([just_above], opts(walkSec=80))
    assert r_above.listed[0].p_make == pytest.approx(0.5871, abs=5e-4)
    assert r_above.listed[0].status == "catchable"
    assert r_above.earliest_catchable is not None
    assert r_above.earliest_catchable.train_no == "B"


def test_boarding_buffer_120s_only_here_requires_dep_ge_arr_est_plus_walk_plus_120():
    too_early = {"trainNo": "EARLY", "schedDep": 1299}
    exact = {"trainNo": "EXACT", "schedDep": 1300}
    r = rank_next_services([too_early, exact], opts())
    assert [x.train_no for x in r.listed] == ["EXACT"]
    assert r.listed[0].buffer_min == 2  # 120 s slack before boarding
    assert r.eligible_count == 1


def test_skips_cancelled_same_train_already_departed_and_unusable_candidates():
    candidates = [
        {"trainNo": "CANCELLED", "schedDep": 3000, "cancelled": True},
        {"trainNo": "SAME", "schedDep": 3000},
        {"trainNo": "DEPARTED", "schedDep": 500, "delayMin": 0},
        {"trainNo": "OK", "schedDep": 3000},
        {"trainNo": "NODEP"},
    ]
    r = rank_next_services(candidates, opts(now=1000, excludeTrainNo="SAME"))
    assert [x.train_no for x in r.listed] == ["OK"]


def test_uses_delay_and_expected_departure_and_skips_departed_trains():
    r = rank_next_services(
        [
            {"trainNo": "DELAYED", "schedDep": 3000, "delayMin": 20},  # dep 4200
            {"trainNo": "CANCELLED_LATE", "schedDep": 3000, "delayMin": 500, "cancelled": True},
            {"trainNo": "EXPDEP", "expDep": 3600},
        ],
        opts(now=1000),
    )
    assert [(x.train_no, x.dep) for x in r.listed] == [("EXPDEP", 3600), ("DELAYED", 4200)]


def test_lists_up_to_3_catchable_first_then_cant_make_it_by_departure():
    candidates = [
        # dep = 1300 each with sigma 100000 -> pMake ~0.5005 (< 0.55): cant_make_it
        {"trainNo": "T1", "schedDep": 1300, "sigmaDepSec": 100000},
        {"trainNo": "T2", "schedDep": 1300, "sigmaDepSec": 100000},
        {"trainNo": "C1", "schedDep": 5000},
        {"trainNo": "C2", "schedDep": 4000},
        {"trainNo": "C3", "schedDep": 3000},
        {"trainNo": "C4", "schedDep": 6000},
    ]
    r = rank_next_services(candidates, opts(now=0))
    assert r.eligible_count == 6
    assert r.catchable_count == 4
    assert len(r.listed) == 3
    assert [x.train_no for x in r.listed] == ["C3", "C2", "C1"]
    assert all(x.status == "catchable" for x in r.listed)
    assert r.earliest_catchable is not None
    assert r.earliest_catchable.train_no == "C3"
    assert r.earliest_catchable.dep == 3000
    assert r.earliest_catchable.buffer_min == pytest.approx((3000 - 1000 - 180) / 60, abs=0.05)

    tight = rank_next_services(
        [
            {"trainNo": "TIGHT", "schedDep": 1300, "sigmaDepSec": 100000},
            {"trainNo": "LATER", "schedDep": 1301, "sigmaDepSec": 100000},
        ],
        opts(),
    )
    assert [(x.train_no, x.status) for x in tight.listed] == [
        ("TIGHT", "cant_make_it"),
        ("LATER", "cant_make_it"),
    ]
    assert tight.earliest_catchable is None


def test_platform_fields_pass_through_only_when_number_exists_and_unknown_omits_both():
    r = rank_next_services(
        [
            {"trainNo": "P1", "schedDep": 3000, "platform": 5},
            {"trainNo": "P2", "schedDep": 3100, "platform": 7, "platformTentative": True},
            {"trainNo": "P3", "schedDep": 3200, "platform": None},
            {"trainNo": "P4", "schedDep": 3300},
        ],
        opts(limit=5),
    )
    by_no = {x.train_no: x for x in r.listed}
    dumps = {x.train_no: x.model_dump(by_alias=True) for x in r.listed}
    assert by_no["P1"].platform == 5
    assert "platformTentative" not in dumps["P1"]
    assert by_no["P2"].platform == 7
    assert by_no["P2"].platform_tentative is True
    assert dumps["P2"]["platformTentative"] is True
    assert "platform" not in dumps["P3"]
    assert "platformTentative" not in dumps["P3"]
    assert "platform" not in dumps["P4"]
    assert "platformTentative" not in dumps["P4"]


def test_handles_empty_null_candidate_lists_and_non_finite_inputs_without_nan():
    assert rank_next_services(None, opts()).listed == []
    assert rank_next_services([], opts()).earliest_catchable is None
    r = rank_next_services(
        [
            {"trainNo": "X", "schedDep": math.nan},
            {"trainNo": "Y", "schedDep": 3000},
        ],
        opts(),
    )
    assert [x.train_no for x in r.listed] == ["Y"]
    assert non_finite_paths(r) == []


def test_next_service_search_rolls_over_midnight_and_respects_the_boarding_buffer():
    arr = parse_ist_iso("2026-12-20T23:50:00+05:30")
    now = parse_ist_iso("2026-12-20T23:38:00+05:30")
    next_day = parse_ist_iso("2026-12-21T00:05:00+05:30")
    same_day = parse_ist_iso("2026-12-20T23:55:00+05:30")
    too_early = parse_ist_iso("2026-12-20T23:54:00+05:30")
    r = rank_next_services(
        [
            {"trainNo": "EARLY", "schedDep": too_early},
            {"trainNo": "EXACT", "schedDep": same_day},
            {"trainNo": "NEXTDAY", "schedDep": next_day},
        ],
        {
            "arrEst": arr,
            "walkSec": 180,
            "sigmaArrSec": 90,
            "sigmaWalkSec": 0,
            "now": now,
        },
    )
    assert r.listed[0].train_no == "EXACT"
    assert r.listed[0].buffer_min == 2.0  # 120 s slack before boarding
    assert r.earliest_catchable is not None
    assert r.earliest_catchable.train_no == "EXACT"
    assert [x.train_no for x in r.listed] == ["EXACT", "NEXTDAY"]
    next_day_entry = next(x for x in r.listed if x.train_no == "NEXTDAY")
    assert next_day_entry.dep == next_day
    assert next_day_entry.status == "catchable"


def test_evaluate_exposes_next_service_and_three_alternatives_omitting_unknown_platforms():
    snap = make_snapshot(
        now=T0,
        sched_arr=T0 - 600,
        delay_min=28,  # arrEst = T0 + 1080, walk 720 -> ready T0 + 1800, +120 buf = T0 + 1920
        sched_dep=T0 + 1800,
        observed_age_sec=20,
        next_services=[
            {"trainNo": "10002", "schedDep": T0 + 3000},  # same train as leg 2 -> excluded
            {"trainNo": "TOO_EARLY", "schedDep": T0 + 1900},
            {"trainNo": "CANCELLED", "schedDep": T0 + 2500, "cancelled": True},
            {"trainNo": "20004", "schedDep": T0 + 6000, "platform": None},
            {"trainNo": "20001", "schedDep": T0 + 3600, "platform": 5, "platformTentative": False},
            {"trainNo": "20002", "schedDep": T0 + 4000, "platform": 7, "platformTentative": True},
            {"trainNo": "20003", "schedDep": T0 + 5000},
        ],
    )
    d = evaluate(snap, T0, None)
    assert d.state == "AT_RISK"
    assert d.next_service is not None
    assert d.next_service.train_no == "20001"
    assert "status" not in d.next_service.model_dump(by_alias=True)
    assert d.next_service.platform == 5
    next_dump = d.next_service.model_dump(by_alias=True)
    assert "platformTentative" not in next_dump
    assert d.next_service.dep == T0 + 3600
    assert d.next_service.buffer_min == pytest.approx((3600 - 1080 - 720) / 60, abs=0.05)

    assert len(d.alternatives) == 3
    assert [a.train_no for a in d.alternatives] == ["20001", "20002", "20003"]
    assert [a.status for a in d.alternatives] == ["catchable", "catchable", "catchable"]
    assert d.alternatives[1].platform == 7
    assert d.alternatives[1].platform_tentative is True
    alt2_dump = d.alternatives[2].model_dump(by_alias=True)
    assert "platform" not in alt2_dump
    assert "platformTentative" not in alt2_dump
    assert non_finite_paths(d) == []


def test_next_service_is_null_when_no_candidate_is_catchable_and_alternatives_keep_the_badge():
    snap = make_snapshot(
        now=T0,
        sched_arr=T0 - 600,
        delay_min=28,  # ready + buffer = T0 + 1920
        sched_dep=T0 + 1800,
        observed_age_sec=20,
        next_services=[{"trainNo": "TIGHT", "schedDep": T0 + 1920, "sigmaDepSec": 100000}],
    )
    d = evaluate(snap, T0, None)
    assert d.next_service is None
    assert len(d.alternatives) == 1
    assert d.alternatives[0].train_no == "TIGHT"
    assert d.alternatives[0].status == "cant_make_it"
    assert d.alternatives[0].p_make < 0.55
    # Unknown platform is omitted from the canonical serialisation.
    alt_dump = d.alternatives[0].model_dump(by_alias=True)
    assert "platform" not in alt_dump
    assert "platformTentative" not in alt_dump
