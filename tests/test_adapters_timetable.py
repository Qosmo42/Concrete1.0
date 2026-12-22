import pytest

from app.adapters import timetable
from app.adapters.errors import UnknownTripInput
from app.engine import parse_ist_iso

NOW = parse_ist_iso("2026-12-20T04:00:00+05:30")
DAY = "2026-12-20"


def _payload(**overrides):
    leg1 = {
        "trainNo": "12952",
        "from": "GZB",
        "to": "NDLS",
        "departureDate": DAY,
        "departureTime": "05:40",
    }
    leg2 = {
        "trainNo": "12002",
        "from": "NDLS",
        "to": "BPL",
        "departureDate": DAY,
        "departureTime": "06:50",
    }
    data = {"legs": [leg1, leg2], "changeStation": "NDLS"}
    for key, value in overrides.items():
        if key in ("leg1", "leg2"):
            data["legs"][0 if key == "leg1" else 1].update(value)
        else:
            data[key] = value
    return data


def test_fixture_is_labelled_simulated_and_has_the_demo_trains_and_stations():
    raw = timetable.load_timetable()
    assert "SIMULATED" in raw["_provenance"]["status"]
    for code in ("NDLS", "GZB", "BPL", "HWH", "KGP", "MCA", "PRYJ", "BSB", "CNB"):
        assert code in raw["stations"]
    numbers = {str(train["trainNo"]) for train in raw["trains"]}
    for number in ("12952", "12002", "12837", "12840", "12560", "12562", "12345", "12347"):
        assert number in numbers


def test_resolve_fog_morning_ndls_trip_matches_scenario_times():
    resolved = timetable.resolve_trip(_payload(), NOW)
    leg1, leg2 = resolved["legs"]
    assert leg1["trainNo"] == "12952"
    assert leg1["schedDep"] == parse_ist_iso("2026-12-20T05:40:00+05:30")
    assert leg1["schedArr"] == parse_ist_iso("2026-12-20T06:10:00+05:30")
    assert leg2["schedDep"] == parse_ist_iso("2026-12-20T06:50:00+05:30")
    assert leg2["schedArr"] == parse_ist_iso("2026-12-20T15:20:00+05:30")
    assert leg1["arrivalDate"] == "2026-12-20"
    assert leg1["arrivalTime"] == "06:10"
    assert leg2["departureTime"] == "06:50"
    assert resolved["changeStation"] == "NDLS"
    assert resolved["changeStationName"] == "New Delhi"
    assert [c["trainNo"] for c in resolved["candidates"]] == ["12004", "12006", "12008", "12010"]
    assert all(c["schedDep"] > leg2["schedDep"] for c in resolved["candidates"])
    assert resolved["lastService"] is False


def test_resolve_last_train_home_across_midnight():
    payload = _payload(
        leg1={"departureTime": "23:20"},
        leg2={"departureDate": "2026-12-21", "departureTime": "00:05"},
    )
    resolved = timetable.resolve_trip(
        payload, parse_ist_iso("2026-12-20T22:00:00+05:30")
    )
    leg1, leg2 = resolved["legs"]
    assert leg1["schedArr"] == parse_ist_iso("2026-12-20T23:50:00+05:30")
    assert leg2["schedDep"] == parse_ist_iso("2026-12-21T00:05:00+05:30")
    assert leg2["schedArr"] > leg2["schedDep"]
    # Next services roll to the next day because 07:45 has passed relative to 00:05? No:
    # 07:45 is later the same IST day as leg 2's departure (2026-12-21).
    assert all(c["schedDep"] > leg2["schedDep"] for c in resolved["candidates"])


def test_resolve_other_scenario_pairs():
    howrah = timetable.resolve_trip(
        _payload(
            leg1={"trainNo": "12837", "from": "KGP", "to": "HWH", "departureTime": "21:20"},
            leg2={"trainNo": "12840", "from": "HWH", "to": "MCA",
                  "departureDate": "2026-12-20", "departureTime": "21:58"},
            changeStation="HWH",
        ),
        parse_ist_iso("2026-12-20T20:00:00+05:30"),
    )
    assert howrah["changeStationName"] == "Howrah Jn"
    assert howrah["legs"][0]["schedArr"] == parse_ist_iso("2026-12-20T21:50:00+05:30")
    assert [c["trainNo"] for c in howrah["candidates"]] == ["12842", "12844"]

    bsb = timetable.resolve_trip(
        _payload(
            leg1={"trainNo": "12560", "from": "PRYJ", "to": "BSB", "departureTime": "16:00"},
            leg2={"trainNo": "12562", "from": "BSB", "to": "NDLS", "departureTime": "18:30"},
            changeStation="BSB",
        ),
        parse_ist_iso("2026-12-20T10:00:00+05:30"),
    )
    assert bsb["legs"][0]["schedArr"] == parse_ist_iso("2026-12-20T18:00:00+05:30")

    cnb = timetable.resolve_trip(
        _payload(
            leg1={"trainNo": "12345", "from": "PRYJ", "to": "CNB", "departureTime": "07:00"},
            leg2={"trainNo": "12347", "from": "CNB", "to": "NDLS", "departureTime": "10:40"},
            changeStation="CNB",
        ),
        parse_ist_iso("2026-12-20T06:00:00+05:30"),
    )
    assert cnb["legs"][0]["schedArr"] == parse_ist_iso("2026-12-20T10:00:00+05:30")
    assert [c["trainNo"] for c in cnb["candidates"]] == ["12349", "12351", "12353"]


@pytest.mark.parametrize(
    ("mutate", "field", "code"),
    [
        (lambda p: p.update({"legs": []}), "legs", "TWO_LEGS_REQUIRED"),
        (lambda p: p.update({"legs": p["legs"][:1]}), "legs", "TWO_LEGS_REQUIRED"),
        (lambda p: p["legs"][0].update({"trainNo": ""}), "legs[0].trainNo", "MISSING_TRAIN"),
        (lambda p: p["legs"][1].update({"trainNo": "  "}), "legs[1].trainNo", "MISSING_TRAIN"),
        (lambda p: p["legs"][1].update({"trainNo": "12952"}), "legs[1].trainNo", "SAME_TRAIN"),
        (lambda p: p["legs"][0].update({"from": ""}), "legs[0].from", "MISSING_STATION"),
        (lambda p: p.update({"changeStation": ""}), "changeStation", "MISSING_STATION"),
        (lambda p: p["legs"][1].update({"to": ""}), "legs[1].to", "MISSING_STATION"),
        (lambda p: p["legs"][0].update({"from": "NDLS"}), "changeStation", "SAME_STATION"),
        (lambda p: p["legs"][1].update({"to": "NDLS"}), "legs[1].to", "SAME_STATION"),
        (lambda p: p["legs"][0].update({"departureDate": "2026/12/20"}),
         "legs[0].departureDate", "INVALID_DATE"),
        (lambda p: p["legs"][0].update({"departureDate": "2026-02-30"}),
         "legs[0].departureDate", "INVALID_DATE"),
        (lambda p: p["legs"][0].update({"departureTime": "25:00"}),
         "legs[0].departureTime", "INVALID_TIME"),
        (lambda p: p["legs"][1].update({"departureDate": "2020-01-01"}),
         "legs[1].departureDate", "PAST_DATE"),
        (lambda p: p["legs"][0].update({"trainNo": "99999"}), "legs[0].trainNo", "UNKNOWN_TRAIN"),
        (lambda p: p["legs"][1].update({"trainNo": "88888"}), "legs[1].trainNo", "UNKNOWN_TRAIN"),
        (lambda p: p["legs"][0].update({"from": "ZZZZ"}), "legs[0].from", "UNKNOWN_STATION"),
        (lambda p: p.update({"changeStation": "ZZZZ"}), "changeStation", "UNKNOWN_STATION"),
        (lambda p: p["legs"][1].update({"to": "ZZZZ"}), "legs[1].to", "UNKNOWN_STATION"),
        (lambda p: p["legs"][0].update({"to": "BPL"}), "legs[0].to", "CHANGE_MISMATCH"),
        (lambda p: p["legs"][1].update({"from": "GZB"}), "legs[1].from", "CHANGE_MISMATCH"),
        (lambda p: p["legs"][1].update({"departureTime": "06:05"}),
         "legs[1].departureTime", "LEG2_BEFORE_LEG1"),
        # 12002 does not stop at GZB
        (lambda p: p["legs"][1].update({"to": "GZB"}), "legs[1].trainNo", "STATION_NOT_ON_ROUTE"),
        (lambda p: p["legs"][0].update({"from": "NDLS", "to": "GZB"})
         or p["legs"][1].update({"from": "GZB"})
         or p.update({"changeStation": "GZB"}),
         "legs[0].trainNo", "STATION_NOT_ON_ROUTE"),
    ],
)
def test_resolve_trip_validation_errors(mutate, field, code):
    payload = _payload()
    mutate(payload)
    with pytest.raises(UnknownTripInput) as info:
        timetable.resolve_trip(payload, NOW)
    assert info.value.field == field
    assert info.value.code == code
    assert info.value.message


def test_resolve_trip_rejects_non_object_payload():
    with pytest.raises(UnknownTripInput) as info:
        timetable.resolve_trip(["not", "an", "object"], NOW)
    assert info.value.code == "INVALID_BODY"


def test_next_services_after_rolls_over_to_next_day_and_excludes():
    after = parse_ist_iso("2026-12-20T23:00:00+05:30")
    candidates = timetable.next_services_after("ndls", "bpl", after)
    assert [c["trainNo"] for c in candidates] == ["12004", "12006", "12008", "12010"]
    for candidate in candidates:
        expected = parse_ist_iso("2026-12-21T" + ("07:45" if candidate["trainNo"] == "12004"
                                                  else "08:20" if candidate["trainNo"] == "12006"
                                                  else "09:00" if candidate["trainNo"] == "12008"
                                                  else "09:40") + ":00+05:30")
        assert candidate["schedDep"] == expected

    subset = timetable.next_services_after(
        "NDLS", "BPL", parse_ist_iso("2026-12-20T06:50:00+05:30"), exclude_train_no="12004"
    )
    assert [c["trainNo"] for c in subset] == ["12006", "12008", "12010"]
    assert timetable.next_services_after("NDLS", "XXX", after) == []
