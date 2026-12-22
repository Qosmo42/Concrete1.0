import math

import pytest

from app.engine import (
    AIRPORT_BY_STATION,
    FOG_BANDS,
    FogAssessmentInput,
    FogObservation,
    assess_fog,
    assess_fog_at,
    band_for_hour,
    band_index_for_hour,
    band_prior,
    dew_point_factor,
    fog_buffer_minutes,
    fog_prior_table,
    fog_risk_of,
    parse_ist_iso,
    recommends_earlier_service,
    visibility_factor,
)


def test_fog_prior_fixture_has_4_airports_3_months_5_bands_in_unit_interval():
    prior = fog_prior_table()
    assert list(prior["bands"]) == ["00-03", "03-06", "06-09", "09-12", "12-24"]
    assert list(FOG_BANDS) == ["00-03", "03-06", "06-09", "09-12", "12-24"]
    assert sorted(prior["p1k"].keys()) == ["VEPT", "VIAR", "VIDP", "VILK"]
    for airport in prior["p1k"]:
        months = prior["p1k"][airport]
        assert sorted(months.keys()) == ["Dec", "Feb", "Jan"]
        for bands in months.values():
            assert len(bands) == 5
            for p in bands:
                assert 0 <= p <= 1
    assert prior["p1k"]["VIDP"]["Dec"] == [0.411, 0.461, 0.6, 0.494, 0.183]
    assert prior["p1k"]["VILK"]["Dec"] == [0.511, 0.547, 0.636, 0.455, 0.16]
    assert prior["p1k"]["VEPT"]["Dec"] == [0.385, 0.378, 0.517, 0.352, 0.142]
    assert prior["p1k"]["VIAR"]["Dec"] == [0.6, 0.775, 0.857, 0.596, 0.352]
    assert prior["p1k"]["VEPT"]["Feb"] == [0, 0.049, 0.062, 0, 0]
    assert AIRPORT_BY_STATION["NDLS"] == "VIDP"
    assert AIRPORT_BY_STATION["PNBE"] == "VEPT"
    assert AIRPORT_BY_STATION["LKO"] == "VILK"
    assert AIRPORT_BY_STATION["ASR"] == "VIAR"


def test_06_09_is_the_worst_band_at_every_station_month():
    prior = fog_prior_table()
    for months in prior["p1k"].values():
        for bands in months.values():
            assert bands[2] == max(bands)


def test_hour_band_edges():
    assert band_for_hour(0) == "00-03"
    assert band_for_hour(2.99) == "00-03"
    assert band_for_hour(3) == "03-06"
    assert band_for_hour(5.99) == "03-06"
    assert band_for_hour(6) == "06-09"
    assert band_for_hour(8.99) == "06-09"
    assert band_for_hour(9) == "09-12"
    assert band_for_hour(11.99) == "09-12"
    assert band_for_hour(12) == "12-24"
    assert band_for_hour(23.99) == "12-24"


def test_hour_bands_wrap_midnight_and_reject_nan():
    assert band_for_hour(24) == "00-03"
    assert band_for_hour(0) == "00-03"
    assert band_for_hour(-1) == "12-24"
    assert band_for_hour(math.nan) == "00-03"
    assert band_index_for_hour(6) == 2
    assert FOG_BANDS[band_index_for_hour(18)] == "12-24"


def test_midnight_rollover_uses_next_ist_day_and_00_03_band():
    just_after_midnight = parse_ist_iso("2026-12-21T00:05:00+05:30")
    fog = assess_fog_at(
        just_after_midnight,
        FogObservation(airport="VEPT", visibility_m=1500, temp_c=12, dew_point_c=11.5),
    )
    assert fog.available is True
    assert fog.month == "Dec"
    assert fog.band == "00-03"
    assert fog.prior == 0.385
    assert fog.risk == pytest.approx(0.385 * 0.65, abs=1e-12)


def test_visibility_factor_boundaries():
    assert visibility_factor(0) == 1.0
    assert visibility_factor(500) == 1.0
    assert visibility_factor(501) == 0.9
    assert visibility_factor(1000) == 0.9
    assert visibility_factor(1001) == 0.65
    assert visibility_factor(2000) == 0.65
    assert visibility_factor(2001) == 0.35
    assert visibility_factor(5000) == 0.35
    assert visibility_factor(5001) == 0.15
    assert visibility_factor(10000) == 0.15
    assert visibility_factor(10001) == 0.05
    assert visibility_factor(math.inf) == 0.05
    assert visibility_factor(-10) == 1.0
    assert visibility_factor(math.nan) == 1.0


def test_dew_point_factor_is_exp_minus_0_18_times_excess_over_1():
    assert dew_point_factor(-3) == 1
    assert dew_point_factor(0) == 1
    assert dew_point_factor(1) == 1
    assert dew_point_factor(2) == pytest.approx(math.exp(-0.18), abs=1e-12)
    assert dew_point_factor(11) == pytest.approx(math.exp(-1.8), abs=1e-12)
    assert dew_point_factor(11) == pytest.approx(0.1653, abs=5e-5)


def test_patna_0700_dec_is_0_336_with_8_min_buffer_and_earlier_service():
    fog = assess_fog(
        FogAssessmentInput(
            airport="VEPT",
            month_key="Dec",
            hour=7,
            visibility_m=1500,
            temp_c=12.0,
            dew_point_c=11.5,
        )
    )
    assert fog.available is True
    assert fog.band == "06-09"
    assert fog.prior == 0.517
    assert fog.visibility_factor == 0.65
    assert fog.dew_point_factor == 1.0
    assert fog.risk == pytest.approx(0.517 * 0.65 * 1.0, abs=1e-12)
    assert fog.risk == pytest.approx(0.336, abs=5e-4)
    assert fog.buffer_add_min == 8
    assert fog.recommend_earlier_service is True


def test_delhi_0700_dec_is_0_035_with_no_earlier_service():
    fog = assess_fog(
        FogAssessmentInput(
            airport="VIDP",
            month_key="Dec",
            hour=7,
            visibility_m=4000,
            temp_c=12.0,
            dew_point_c=1.0,
        )
    )
    assert fog.available is True
    assert fog.prior == 0.6
    assert fog.visibility_factor == 0.35
    assert fog.dew_point_factor == pytest.approx(0.1653, abs=5e-5)
    assert fog.risk == pytest.approx(0.6 * 0.35 * math.exp(-1.8), abs=1e-12)
    assert fog.risk == pytest.approx(0.035, abs=5e-4)
    assert fog.buffer_add_min == 1
    assert fog.recommend_earlier_service is False


def test_band_prior_uses_ist_hour_band_and_season():
    assert band_prior("VEPT", "Dec", 6) == 0.517
    assert band_prior("VEPT", "Dec", 8) == 0.517
    assert band_prior("VEPT", "Dec", 9) == 0.352
    assert band_prior("VIDP", "Dec", 7) == 0.6
    assert band_prior("VIAR", "Dec", 8) == 0.857
    assert band_prior("VIDP", "Jun", 7) == 0
    assert band_prior("XXXX", "Dec", 7) == 0


def test_buffer_minutes_round_25_fogrisk_and_earlier_service_threshold_0_30():
    assert fog_buffer_minutes(0) == 0
    assert fog_buffer_minutes(0.035) == 1
    assert fog_buffer_minutes(0.3) == 8  # 7.5 rounds up (JS Math.round)
    assert fog_buffer_minutes(0.336) == 8
    assert fog_buffer_minutes(1) == 25
    assert recommends_earlier_service(0.3) is True
    assert recommends_earlier_service(0.2999) is False
    assert recommends_earlier_service(0.336) is True


def test_fogrisk_clamps_and_missing_off_season_unknown_airport_return_zero():
    assert fog_risk_of(1.5, 450, 0.5) == 1
    assert fog_risk_of(0.517, 1500, 0.5) == pytest.approx(0.33605, abs=1e-6)

    no_data = assess_fog(
        {
            "airport": "VEPT",
            "monthKey": "Dec",
            "hour": 7,
            "visibilityM": None,
            "tempC": 12,
            "dewPointC": 11,
        }
    )
    assert no_data.available is False
    assert no_data.risk == 0
    assert no_data.buffer_add_min == 0
    assert no_data.reason == "NO_FOG_DATA"

    off_season = assess_fog(
        FogAssessmentInput(
            airport="VEPT",
            month_key="Jun",
            hour=7,
            visibility_m=1500,
            temp_c=12,
            dew_point_c=11.5,
        )
    )
    assert off_season.available is False
    assert off_season.risk == 0
    assert off_season.reason == "OUTSIDE_FOG_SEASON"

    unknown_airport = assess_fog(
        FogAssessmentInput(
            airport="ZZZZ",
            month_key="Dec",
            hour=7,
            visibility_m=1500,
            temp_c=12,
            dew_point_c=11.5,
        )
    )
    assert unknown_airport.available is False
    assert unknown_airport.risk == 0
    assert unknown_airport.reason == "AIRPORT_NOT_IN_PRIOR"

    no_airport = assess_fog(
        FogAssessmentInput(
            airport=None,
            month_key="Dec",
            hour=7,
            visibility_m=1500,
            temp_c=12,
            dew_point_c=11.5,
        )
    )
    assert no_airport.available is False
    assert no_airport.risk == 0
