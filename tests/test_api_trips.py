import json
from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient

from app import trips as trips_mod
from app.adapters import replay
from app.engine import parse_ist_iso
from app.main import app
from app.store import reset_store

ENV_TO_CLEAR = (
    "TABLE_NAME",
    "ALLOWED_ORIGINS",
    "SNS_TOPIC_ARN",
    "RAILRADAR_KEY",
    "PUBLIC_WEB_URL",
    "QUIET_HOURS_IST",
    "AWS_REGION",
    "AWS_DEFAULT_REGION",
)

CANONICAL_KEYS = {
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


@pytest.fixture()
def client(monkeypatch):
    monkeypatch.setenv("FOGMODE_ENV", "dev")
    for name in ENV_TO_CLEAR:
        monkeypatch.delenv(name, raising=False)
    reset_store()
    with TestClient(app) as test_client:
        yield test_client
    reset_store()


def _today_ist() -> str:
    return (datetime.now(UTC) + timedelta(hours=5, minutes=30)).strftime("%Y-%m-%d")


def _trip_payload(**overrides):
    day = _today_ist()
    payload = {
        "legs": [
            {
                "trainNo": "12952",
                "from": "GZB",
                "to": "NDLS",
                "departureDate": day,
                "departureTime": "05:40",
            },
            {
                "trainNo": "12002",
                "from": "NDLS",
                "to": "BPL",
                "departureDate": day,
                "departureTime": "06:50",
            },
        ],
        "changeStation": "NDLS",
    }
    for key, value in overrides.items():
        if key in ("leg1", "leg2"):
            payload["legs"][0 if key == "leg1" else 1].update(value)
        elif key == "legs":
            payload["legs"] = value
        else:
            payload[key] = value
    return payload


@pytest.mark.parametrize(
    ("scenario_id", "trip_id"),
    [
        ("fog-morning-ndls", "demo-fog-morning-ndls"),
        ("tight-change-howrah", "demo-tight-change-howrah"),
        ("last-train-home", "demo-last-train-home"),
        ("stale-feed", "demo-stale-feed"),
        ("both-legs-late", "demo-both-legs-late"),
    ],
)
def test_demo_timeline_matches_fixture_expected_states_via_api(client, scenario_id, trip_id):
    demo = client.get("/api/demo").json()
    preset = next(p for p in demo["presets"] if p["id"] == scenario_id)
    assert preset["tripId"] == trip_id
    expected = replay.run_scenario(scenario_id)

    timeline_response = client.get(f"/api/trips/{trip_id}/timeline")
    assert timeline_response.status_code == 200
    events = timeline_response.json()["events"]
    assert [event["seq"] for event in events] == [tick["seq"] for tick in expected["ticks"]]
    assert [event["atSec"] for event in events] == [
        float(tick["atSec"]) for tick in expected["ticks"]
    ]
    assert [event["decision"]["state"] for event in events] == expected["expectedStates"]
    for event, tick in zip(events, expected["ticks"]):
        assert event["decision"] == tick["decision"]
        assert set(event) == {"seq", "atSec", "decision"}

    trip_response = client.get(f"/api/trips/{trip_id}")
    assert trip_response.status_code == 200
    body = trip_response.json()
    assert body["decision"] == events[-1]["decision"]
    assert body["timeline"] == events
    assert body["trip"]["tripId"] == trip_id
    assert body["trip"]["title"] == expected["title"]
    assert body["trip"]["label"] == expected["label"]

    decision_response = client.get(f"/api/trips/{trip_id}/decision")
    assert decision_response.status_code == 200
    assert decision_response.json() == events[-1]["decision"]


def test_decision_has_canonical_keys_no_confidence_and_singular_next_service(client):
    client.get("/api/demo")
    body = client.get("/api/trips/demo-stale-feed").json()
    for event in body["timeline"]:
        decision = event["decision"]
        assert set(decision) == CANONICAL_KEYS
        assert "confidence" not in json.dumps(decision).lower()
        assert "nextServices" not in decision
        assert "nextService" in decision
        assert isinstance(decision["alternatives"], list)
        assert len(decision["alternatives"]) <= 3
        for alt in decision["alternatives"]:
            assert alt["status"] in ("catchable", "cant_make_it")
            assert "platform" not in alt  # stale-feed candidates have no platform
        service = decision["nextService"]
        if service is not None:
            assert set(service) == {"trainNo", "dep", "pMake", "bufferMin"}
            assert "status" not in service
            assert "platform" not in service
        assert decision["provenance"]["label"] == "SIMULATED"
        for source in decision["provenance"]["sources"]:
            assert source["basis"] in ("measured", "inferred", "guessed")
            assert source["ageSec"] >= 0


def test_howrah_decision_exposes_platform_when_present(client):
    client.get("/api/demo")
    events = client.get("/api/trips/demo-tight-change-howrah/timeline").json()["events"]
    # Tick 0 has no next-service platforms in the scenario; platforms appear on the trip.
    trip = client.get("/api/trips/demo-tight-change-howrah").json()["trip"]
    assert trip["changePlatform"] == 1
    states = [event["decision"]["state"] for event in events]
    assert states == ["WATCH", "AT_RISK", "AT_RISK", "WATCH"]


@pytest.mark.parametrize(
    ("trip_id", "body", "scenario", "label", "first_state", "states"),
    [
        (
            "demo-tight-change-howrah",
            {"scenario": "howrah", "speed": 2},
            "tight-change-howrah",
            "SIMULATED",
            "WATCH",
            ["WATCH", "AT_RISK", "AT_RISK", "WATCH"],
        ),
        (
            "demo-last-train-home",
            {"scenario": "fog-ndls"},
            "fog-morning-ndls",
            "REPLAY",
            "SAFE",
            ["SAFE", "WATCH", "AT_RISK", "AT_RISK", "AT_RISK", "AT_RISK", "MISSED"],
        ),
    ],
)
def test_replay_accepts_aliases_and_resets_timeline(
    client, trip_id, body, scenario, label, first_state, states
):
    client.get("/api/demo")
    response = client.post(f"/api/trips/{trip_id}/replay", json=body)
    assert response.status_code == 200
    result = response.json()
    assert result["id"] == trip_id
    assert result["scenario"] == scenario
    assert result["label"] == label
    assert [event["decision"]["state"] for event in result["events"]] == states
    assert result["decision"] == result["events"][0]["decision"]
    assert result["decision"]["state"] == first_state
    assert all(set(event) == {"seq", "atSec", "decision"} for event in result["events"])

    trip_body = client.get(f"/api/trips/{trip_id}").json()
    trip = trip_body["trip"]
    assert trip["scenarioId"] == scenario
    assert trip["label"] == label
    assert trip["tickIndex"] == 1
    assert trip["tickCount"] == len(states)
    assert trip["state"] == first_state
    assert trip["dueAt"] == trip["startedAt"] + result["events"][1]["atSec"]
    assert [event["decision"]["state"] for event in client.get(
        f"/api/trips/{trip_id}/timeline"
    ).json()["events"]] == states
    assert trip_body["decision"]["state"] == states[-1]


def test_replay_without_scenario_uses_trips_current_scenario(client):
    client.get("/api/demo")
    result = client.post("/api/trips/demo-fog-morning-ndls/replay", json={})
    assert result.status_code == 200
    assert result.json()["scenario"] == "fog-morning-ndls"
    assert result.json()["label"] == "REPLAY"
    assert result.json()["decision"]["state"] == "SAFE"

    # No body at all is accepted the same way.
    result = client.post("/api/trips/demo-stale-feed/replay")
    assert result.status_code == 200
    assert result.json()["scenario"] == "stale-feed"
    assert result.json()["decision"]["state"] == "SAFE"


@pytest.mark.parametrize(
    ("body", "field", "code"),
    [
        ({"scenario": "does-not-exist"}, "scenario", "UNKNOWN_SCENARIO"),
        ({"scenario": 123}, "scenario", "UNKNOWN_SCENARIO"),
        ({"scenario": "fog-ndls", "speed": 3}, "speed", "INVALID_SPEED"),
        ({"scenario": "fog-ndls", "speed": 0}, "speed", "INVALID_SPEED"),
        ({"scenario": "fog-ndls", "speed": True}, "speed", "INVALID_SPEED"),
        ({"scenario": "fog-ndls", "speed": "fast"}, "speed", "INVALID_SPEED"),
    ],
)
def test_replay_validation_errors(client, body, field, code):
    client.get("/api/demo")
    response = client.post("/api/trips/demo-fog-morning-ndls/replay", json=body)
    assert response.status_code == 422
    error = response.json()
    assert error["field"] == field
    assert error["code"] == code
    assert error["message"]


def test_replay_non_object_body_is_rejected(client):
    client.get("/api/demo")
    response = client.post("/api/trips/demo-fog-morning-ndls/replay", json=["nope"])
    assert response.status_code == 422
    assert response.json()["code"] == "INVALID_BODY"


def test_replay_unknown_trip_is_404(client):
    response = client.post("/api/trips/trip-missing/replay", json={"scenario": "fog-ndls"})
    assert response.status_code == 404
    assert response.json() == {"code": "NOT_FOUND", "message": "Trip not found."}


VALIDATION_CASES = [
    ("empty", lambda p: p.clear(), "legs", "TWO_LEGS_REQUIRED"),
    ("one_leg", lambda p: p.update({"legs": p["legs"][:1]}), "legs", "TWO_LEGS_REQUIRED"),
    ("missing_train1", lambda p: p["legs"][0].update({"trainNo": ""}),
     "legs[0].trainNo", "MISSING_TRAIN"),
    ("missing_train2", lambda p: p["legs"][1].update({"trainNo": " "}),
     "legs[1].trainNo", "MISSING_TRAIN"),
    ("same_train", lambda p: p["legs"][1].update({"trainNo": "12952"}),
     "legs[1].trainNo", "SAME_TRAIN"),
    ("missing_from", lambda p: p["legs"][0].update({"from": ""}),
     "legs[0].from", "MISSING_STATION"),
    ("missing_change", lambda p: p.update({"changeStation": ""}),
     "changeStation", "MISSING_STATION"),
    ("missing_to", lambda p: p["legs"][1].update({"to": ""}),
     "legs[1].to", "MISSING_STATION"),
    ("same_from_change", lambda p: p["legs"][0].update({"from": "NDLS"}),
     "changeStation", "SAME_STATION"),
    ("same_change_to", lambda p: p["legs"][1].update({"to": "NDLS"}),
     "legs[1].to", "SAME_STATION"),
    ("bad_train", lambda p: p["legs"][0].update({"trainNo": "99999"}),
     "legs[0].trainNo", "UNKNOWN_TRAIN"),
    ("bad_train2", lambda p: p["legs"][1].update({"trainNo": "11111"}),
     "legs[1].trainNo", "UNKNOWN_TRAIN"),
    ("unknown_station_from", lambda p: p["legs"][0].update({"from": "ZZZZ"}),
     "legs[0].from", "UNKNOWN_STATION"),
    ("unknown_station_change", lambda p: p.update({"changeStation": "ZZZZ"}),
     "changeStation", "UNKNOWN_STATION"),
    ("unknown_station_to", lambda p: p["legs"][1].update({"to": "ZZZZ"}),
     "legs[1].to", "UNKNOWN_STATION"),
    ("change_mismatch_leg1", lambda p: p["legs"][0].update({"to": "BPL"}),
     "legs[0].to", "CHANGE_MISMATCH"),
    ("change_mismatch_leg2", lambda p: p["legs"][1].update({"from": "GZB"}),
     "legs[1].from", "CHANGE_MISMATCH"),
    ("bad_date", lambda p: p["legs"][0].update({"departureDate": "20-12-2026"}),
     "legs[0].departureDate", "INVALID_DATE"),
    ("bad_time", lambda p: p["legs"][1].update({"departureTime": "6:5"}),
     "legs[1].departureTime", "INVALID_TIME"),
    ("past_date", lambda p: p["legs"][0].update({"departureDate": "2020-01-01"}),
     "legs[0].departureDate", "PAST_DATE"),
    ("leg2_before_leg1", lambda p: p["legs"][1].update({"departureTime": "06:05"}),
     "legs[1].departureTime", "LEG2_BEFORE_LEG1"),
]


@pytest.mark.parametrize(
    ("mutate", "field", "code"),
    [case[1:] for case in VALIDATION_CASES],
    ids=[case[0] for case in VALIDATION_CASES],
)
def test_create_trip_validation_errors(client, mutate, field, code):
    payload = _trip_payload()
    mutate(payload)
    response = client.post("/api/trips", json=payload)
    assert response.status_code == 422
    body = response.json()
    assert body["field"] == field
    assert body["code"] == code
    assert isinstance(body["message"], str) and body["message"]
    assert response.headers["access-control-allow-origin"] == "*"


def test_create_trip_happy_path_fetch_authorize_and_delete(client):
    created = client.post("/api/trips", json=_trip_payload())
    assert created.status_code == 201
    created_body = created.json()
    assert set(created_body) == {"id", "token"}
    trip_id = created_body["id"]
    token = created_body["token"]
    assert trip_id.startswith("trip-")
    assert len(token) >= 24
    assert "token" not in created_body.get("trip", {})

    # Authorization: user trips need the exact token.
    for path in (
        f"/api/trips/{trip_id}",
        f"/api/trips/{trip_id}/decision",
        f"/api/trips/{trip_id}/timeline",
    ):
        missing = client.get(path)
        assert missing.status_code == 403
        assert missing.json()["code"] == "BAD_TOKEN"
        wrong = client.get(path, params={"token": "wrong-token"})
        assert wrong.status_code == 403
        assert wrong.json()["code"] == "BAD_TOKEN"

    fetched = client.get(f"/api/trips/{trip_id}", params={"token": token})
    assert fetched.status_code == 200
    body = fetched.json()
    trip = body["trip"]
    assert trip["id"] == trip_id
    assert trip["mode"] == "live"
    assert trip["isDemo"] is False
    assert trip["title"] == "12952 → 12002 via NDLS"
    assert trip["changeStation"] == "NDLS"
    assert trip["changeStationName"] == "New Delhi"
    assert trip["label"] == "SIMULATED"
    assert trip["legs"][0]["schedArr"] == trip["legs"][0]["schedDep"] + 30 * 60
    assert trip["legs"][1]["schedDep"] == parse_ist_iso(
        f"{trip['legs'][1]['departureDate']}T{trip['legs'][1]['departureTime']}:00+05:30"
    )
    assert trip["priors"]["platformChange"]["minutes"] == 12
    assert trip["tickIndex"] == 0
    assert trip["dueAt"] is not None

    decision = body["decision"]
    assert set(decision) == CANONICAL_KEYS
    assert decision["state"] == "UNKNOWN"
    assert decision["provenance"]["label"] == "SIMULATED"
    # Scheduled-only snapshot: leg 1 has no arrival estimate yet -> UNKNOWN, no next service.
    assert decision["nextService"] is None
    assert decision["alternatives"] == []
    assert decision["reasons"][0]["ruleId"] == "MISSING_LEG1_ARRIVAL_ESTIMATE"
    assert trip["lastService"] is False  # 12004/12006/12008/12010 exist in the timetable
    assert len(body["timeline"]) == 1
    assert body["timeline"][0]["seq"] == 1
    assert token not in fetched.text

    decision_response = client.get(f"/api/trips/{trip_id}/decision", params={"token": token})
    assert decision_response.status_code == 200
    assert decision_response.json() == decision
    timeline_response = client.get(f"/api/trips/{trip_id}/timeline", params={"token": token})
    assert timeline_response.status_code == 200
    assert timeline_response.json() == {"events": body["timeline"]}

    # Replay needs the token on a user trip.
    assert client.post(f"/api/trips/{trip_id}/replay", json={"scenario": "fog-ndls"}).status_code == 403

    # Delete: wrong/missing token rejected, right token deletes, repeat is idempotent.
    assert client.delete(f"/api/trips/{trip_id}").status_code == 403
    assert client.delete(f"/api/trips/{trip_id}", params={"token": "nope"}).status_code == 403
    deleted = client.delete(f"/api/trips/{trip_id}", params={"token": token})
    assert deleted.status_code == 204
    assert deleted.content == b""
    assert client.get(f"/api/trips/{trip_id}", params={"token": token}).status_code == 404
    assert client.delete(f"/api/trips/{trip_id}", params={"token": token}).status_code == 204
    assert client.get(f"/api/trips/{trip_id}/decision", params={"token": token}).status_code == 404


def test_create_trip_without_body_is_a_422(client):
    response = client.post("/api/trips")
    assert response.status_code == 422
    assert response.json()["code"] in ("INVALID_BODY", "VALIDATION_ERROR")
    assert response.json()["message"]


def test_demo_trips_cannot_be_deleted(client):
    demo = client.get("/api/demo").json()
    preset = demo["presets"][0]
    without_token = client.delete(f"/api/trips/{preset['tripId']}")
    assert without_token.status_code == 403
    assert without_token.json()["code"] == "DEMO_TRIP"
    with_token = client.delete(
        f"/api/trips/{preset['tripId']}", params={"token": preset["token"]}
    )
    assert with_token.status_code == 403
    assert with_token.json()["code"] == "DEMO_TRIP"
    assert client.get(f"/api/trips/{preset['tripId']}").status_code == 200


def test_replay_on_user_trip_requires_token_and_switches_to_replay_mode(client):
    created = client.post("/api/trips", json=_trip_payload()).json()
    trip_id, token = created["id"], created["token"]
    response = client.post(
        f"/api/trips/{trip_id}/replay",
        params={"token": token},
        json={"scenario": "fog-ndls", "speed": 4},
    )
    assert response.status_code == 200
    result = response.json()
    assert result["scenario"] == "fog-morning-ndls"
    assert result["label"] == "REPLAY"
    assert len(result["events"]) == 7

    trip = client.get(f"/api/trips/{trip_id}", params={"token": token}).json()["trip"]
    assert trip["mode"] == "replay"
    assert trip["scenarioId"] == "fog-morning-ndls"
    assert trip["isDemo"] is False
    assert trip["title"] == "Fog morning at NDLS"
    assert trip["tickIndex"] == 1
    assert trip["legs"][0]["trainNo"] == "12952"
    assert trip["legs"][1]["trainNo"] == "12002"


def test_created_trip_label_is_live_when_railradar_key_is_configured(client, monkeypatch):
    monkeypatch.setenv("RAILRADAR_KEY", "SECRETVALUE-ABC-123")
    created = client.post("/api/trips", json=_trip_payload())
    assert created.status_code == 201
    token = created.json()["token"]
    trip_id = created.json()["id"]
    response = client.get(f"/api/trips/{trip_id}", params={"token": token})
    assert response.status_code == 200
    body = response.json()
    assert body["trip"]["label"] == "LIVE"
    assert body["decision"]["provenance"]["label"] == "LIVE"
    assert body["decision"]["state"] == "UNKNOWN"
    assert "SECRETVALUE" not in response.text
    assert "SECRETVALUE" not in created.text


def test_demo_presets_listing_matches_replay_summaries():
    summaries = replay.preset_summaries()
    demo_list = trips_mod.demo_preset_list()
    assert [ (item["id"], item["title"], item["blurb"]) for item in demo_list ] == [
        (item["id"], item["title"], item["blurb"]) for item in summaries
    ]
