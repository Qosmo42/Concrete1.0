import math

import pytest
from conftest import platform_fixture_data

from app.engine import (
    P90_TO_SIGMA_DIVISOR,
    SAME_ISLAND_MIN,
    UNKNOWN_PLATFORM_SIGMA_MULTIPLIER,
    UNKNOWN_PLATFORM_WIDEN_MIN,
    UNKNOWN_STATION_CHG_MIN,
    StationParams,
    WalkInput,
    expected_buffer_min,
    is_same_island,
    p90_change_minutes,
    p_platform_change,
    platform_change_minutes,
    platform_walk,
    resolve_platform,
    vertical_penalty_min,
)

_fixture = platform_fixture_data()
stations = [StationParams.model_validate(s) for s in _fixture["stations"]]
alternates = [StationParams.model_validate(s) for s in _fixture["alternates"]]
all_stations = [*stations, *alternates]


def by_code(code: str) -> StationParams:
    for station in all_stations:
        if station.code == code:
            return station
    raise AssertionError(f"station {code} missing from fixture")


def test_platform_fixture_has_15_stations_and_6_alternates_with_provenance_labels():
    assert len(stations) == 15
    assert len(alternates) == 6
    assert [s.code for s in stations] == [
        "NDLS",
        "GZB",
        "ALJN",
        "TDL",
        "CNB",
        "PRYJ",
        "BSB",
        "DDU",
        "PNBE",
        "BJU",
        "MTJ",
        "AGC",
        "VGLJ",
        "UMB",
        "LDH",
    ]
    assert [s.code for s in alternates] == ["KOTA", "SWM", "BPL", "ET", "NGP", "FZR"]
    for record in [*_fixture["stations"], *_fixture["alternates"]]:
        prov = record["provenance"]
        assert prov["platforms"] == "measured"
        assert prov["chg"] in ("inferred", "guessed")
    # JHS is stored under its current code VGLJ.
    assert by_code("VGLJ").platforms == 8
    assert by_code("VGLJ").chg == 9


def test_platform_change_minutes_matches_fixture_chg_for_all_15_stations():
    for station in stations:
        assert platform_change_minutes(station) == station.chg, station.code
    # Spot checks against the table in the brief.
    assert by_code("NDLS").chg == 12
    assert by_code("CNB").chg == 11
    assert by_code("GZB").chg == 9
    assert by_code("PRYJ").chg == 12
    assert by_code("MTJ").chg == 13
    assert by_code("TDL").chg == 10  # corrected: formula gives 10, not 11


def test_platform_change_minutes_for_all_6_alternates():
    for station in alternates:
        assert platform_change_minutes(station) == station.chg, station.code
        assert station.chg == 10


def test_vertical_penalty_v_is_6_stairs_4_step_free_5_unknown():
    assert vertical_penalty_min("n") == 6
    assert vertical_penalty_min("y") == 4
    assert vertical_penalty_min("u") == 5
    assert vertical_penalty_min(None) == 5
    assert vertical_penalty_min("weird") == 5


def test_platform_change_clamps_6_to_25_and_has_fallback_for_missing_station():
    assert platform_change_minutes({"platforms": 100, "footbridges": 2, "stepFree": "u"}) == 25
    assert platform_change_minutes(None) == UNKNOWN_STATION_CHG_MIN
    assert (
        platform_change_minutes({"platforms": 0, "footbridges": 2, "stepFree": "y"})
        == UNKNOWN_STATION_CHG_MIN
    )


def test_tdl_is_corrected_to_10_min_with_f1_and_unknown_step_free():
    tdl = by_code("TDL")
    assert tdl.footbridges == 1
    assert tdl.step_free == "u"
    assert platform_change_minutes({"platforms": 7, "footbridges": 1, "stepFree": "u"}) == 10


def test_p_platform_change_is_1_minus_2_over_p_clamped():
    assert p_platform_change(16) == pytest.approx(0.875, abs=1e-12)
    assert p_platform_change(10) == pytest.approx(0.8, abs=1e-12)
    assert p_platform_change(6) == pytest.approx(2 / 3, abs=1e-12)
    assert p_platform_change(3) == pytest.approx(1 / 3, abs=1e-12)
    assert p_platform_change(2) == 0
    assert p_platform_change(1) == 0
    assert p_platform_change(0) == 0
    assert p_platform_change(None) == 0


def test_expected_buffer_formula_and_named_stations():
    assert expected_buffer_min(16, 12) == pytest.approx((2 / 16) * 3 + (14 / 16) * 12, abs=1e-12)
    assert expected_buffer_min(16, 12) == pytest.approx(10.875, abs=1e-10)
    assert expected_buffer_min(10, 11) == pytest.approx((2 / 10) * 3 + (8 / 10) * 11, abs=1e-12)
    assert expected_buffer_min(10, 11) == pytest.approx(9.4, abs=1e-10)
    assert expected_buffer_min(6, 9) == pytest.approx((2 / 6) * 3 + (4 / 6) * 9, abs=1e-12)
    assert expected_buffer_min(6, 9) == pytest.approx(7.0, abs=1e-10)
    assert expected_buffer_min(10, 12) == pytest.approx((2 / 10) * 3 + (8 / 10) * 12, abs=1e-12)
    assert expected_buffer_min(10, 12) == pytest.approx(10.2, abs=1e-10)

    assert expected_buffer_min(by_code("NDLS").platforms, by_code("NDLS").chg) == pytest.approx(
        10.875, abs=1e-10
    )
    assert expected_buffer_min(by_code("CNB").platforms, by_code("CNB").chg) == pytest.approx(
        9.4, abs=1e-10
    )
    assert expected_buffer_min(by_code("GZB").platforms, by_code("GZB").chg) == pytest.approx(
        7.0, abs=1e-10
    )
    assert expected_buffer_min(by_code("PRYJ").platforms, by_code("PRYJ").chg) == pytest.approx(
        10.2, abs=1e-10
    )


def test_fixture_pchange_and_expected_buffer_match_formula_for_every_station():
    for record, station in zip(
        [*_fixture["stations"], *_fixture["alternates"]], all_stations, strict=True
    ):
        assert p_platform_change(station.platforms) == pytest.approx(
            record["pChange"], abs=1e-3
        ), station.code
        assert expected_buffer_min(station.platforms, station.chg) == pytest.approx(
            record["expectedBufferMin"], abs=1e-3
        ), station.code


def test_same_platform_or_listed_island_is_3_min_180_s():
    assert is_same_island(5, 5, None) is True
    assert is_same_island(1, 3, None) is False
    ndls = by_code("NDLS")
    with_islands = ndls.model_copy(update={"islands": [[1, 2], [3, 4]]})
    assert is_same_island(1, 2, with_islands) is True
    assert is_same_island(1, 3, with_islands) is False

    same = platform_walk(
        WalkInput(
            leg1_platform={"platform": 5},
            leg2_platform={"platform": 5},
            station=ndls,
            fog_risk=0,
        )
    )
    assert same.same_island is True
    assert same.kind == "same_island"
    assert same.walk_sec == SAME_ISLAND_MIN * 60
    assert same.walk_sec == 180
    assert same.sigma_walk_sec == 0
    assert same.inferred is False

    island = platform_walk(
        WalkInput(
            leg1_platform={"platform": 1},
            leg2_platform={"platform": 2},
            station=with_islands,
            fog_risk=0.5,
        )
    )
    assert island.kind == "same_island"
    assert island.walk_sec == 180  # still 3 min, no fog stretch or fog buffer
    assert island.fog_buffer_min == 0


def test_observed_different_platforms_use_station_chg_p90_sigma_and_fog_stretch():
    ndls = by_code("NDLS")
    walk = platform_walk(
        WalkInput(
            leg1_platform={"platform": 3},
            leg2_platform={"platform": 12},
            station=ndls,
            fog_risk=0.6,
        )
    )
    assert walk.kind == "change_known"
    assert walk.change_minutes == 12
    assert walk.fog_buffer_min == 15  # round(25 * 0.6)
    assert walk.walk_sec == 12 * 60 * (1 + 0.5 * 0.6) + 15 * 60
    assert walk.walk_sec == 1836
    assert walk.sigma_walk_sec == pytest.approx((3 / 1.28) * 60, abs=1e-9)
    assert walk.inferred is False

    no_fog = platform_walk(
        WalkInput(
            leg1_platform={"platform": 3},
            leg2_platform={"platform": 12},
            station=ndls,
            fog_risk=0,
        )
    )
    assert no_fog.walk_sec == 720
    assert no_fog.fog_buffer_min == 0


def test_p90_is_chg_plus_3_when_station_has_no_p90min():
    station = StationParams(code="X", platforms=8, footbridges=2, step_free="y", chg=9)
    assert p90_change_minutes(station, 9) == 12
    assert p90_change_minutes(by_code("NDLS"), 12) == 15
    assert p90_change_minutes(by_code("NDLS"), 14) == 15  # p90Min never below chg


def test_tentative_platform_number_is_never_returned_or_cached():
    tentative = {"platform": 5, "tentative": True}
    r1 = resolve_platform(tentative)
    r2 = resolve_platform(tentative)
    assert r1.kind == "tentative"
    assert r1.platform is None
    assert r1.cacheable is False
    assert r1.provenance == "tentative"
    assert r1 is not r2  # fresh object every call, nothing memoised

    ndls = by_code("NDLS")
    walk = platform_walk(
        WalkInput(
            leg1_platform={"platform": 3},
            leg2_platform=tentative,
            station=ndls,
            fog_risk=0,
        )
    )
    assert walk.kind == "tentative_default"
    assert walk.change_minutes == 12  # station chg default, no +3 widening
    assert walk.walk_sec == 720
    assert walk.sigma_walk_sec == pytest.approx((3 / 1.28) * 60, abs=1e-9)
    assert walk.same_island is False
    assert walk.inferred is True

    # Even a tentative number equal to leg 1's platform does NOT count as same island.
    tent_same = platform_walk(
        WalkInput(
            leg1_platform={"platform": 5},
            leg2_platform={"platform": 5, "tentative": True},
            station=ndls,
            fog_risk=0,
        )
    )
    assert tent_same.kind == "tentative_default"
    assert tent_same.same_island is False


def test_unknown_platform_widens_station_default_and_sigma_walk():
    assert resolve_platform(None).kind == "unknown"
    assert resolve_platform(None).cacheable is False
    assert resolve_platform({"platform": None}).kind == "unknown"
    assert resolve_platform({"platform": math.nan}).kind == "unknown"

    ndls = by_code("NDLS")
    walk = platform_walk(
        WalkInput(
            leg1_platform={"platform": 3},
            leg2_platform=None,
            station=ndls,
            fog_risk=0,
        )
    )
    assert walk.kind == "unknown_widened"
    assert walk.change_minutes == 12 + UNKNOWN_PLATFORM_WIDEN_MIN
    assert walk.walk_sec == 15 * 60
    assert walk.sigma_walk_sec == pytest.approx(
        (3 / 1.28) * 60 * UNKNOWN_PLATFORM_SIGMA_MULTIPLIER, abs=1e-9
    )
    assert walk.inferred is True
    assert walk.same_island is False


def test_unknown_station_falls_back_to_guessed_12_min_plus_3_if_platform_unknown():
    known_platforms = platform_walk(
        WalkInput(
            leg1_platform={"platform": 1},
            leg2_platform={"platform": 4},
            station=None,
            fog_risk=0,
        )
    )
    assert known_platforms.kind == "station_fallback"
    assert known_platforms.change_minutes == UNKNOWN_STATION_CHG_MIN
    assert known_platforms.walk_sec == UNKNOWN_STATION_CHG_MIN * 60
    assert known_platforms.inferred is True

    unknown_platform = platform_walk(
        WalkInput(leg1_platform=None, leg2_platform=None, station=None, fog_risk=0)
    )
    assert unknown_platform.kind == "unknown_widened"
    assert unknown_platform.change_minutes == UNKNOWN_STATION_CHG_MIN + 3
    assert unknown_platform.walk_sec == 15 * 60


def test_p90_to_sigma_divisor_constant():
    assert P90_TO_SIGMA_DIVISOR == 1.28
