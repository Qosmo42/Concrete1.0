import pytest
from fastapi.testclient import TestClient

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


@pytest.fixture()
def client(monkeypatch):
    monkeypatch.setenv("FOGMODE_ENV", "dev")
    for name in ENV_TO_CLEAR:
        monkeypatch.delenv(name, raising=False)
    reset_store()
    with TestClient(app) as test_client:
        yield test_client
    reset_store()


def test_health_shape_has_no_secrets(client):
    response = client.get("/api/health")
    assert response.status_code == 200
    body = response.json()
    assert body == {
        "ok": True,
        "env": "dev",
        "store": "memory",
        "engineVersion": "1.0.0",
    }


def test_meta_shape_presets_and_honesty(client):
    response = client.get("/api/meta")
    assert response.status_code == 200
    body = response.json()
    assert body["region"] == "ap-south-1"
    assert body["fogSeason"] == "Dec 1 – Feb 28"
    presets = body["presets"]
    assert len(presets) == 5
    assert [preset["id"] for preset in presets] == [
        "fog-morning-ndls",
        "tight-change-howrah",
        "last-train-home",
        "stale-feed",
        "both-legs-late",
    ]
    for preset in presets:
        assert set(preset) == {"id", "title", "blurb"}
        assert preset["title"] and preset["blurb"]

    honesty = body["honesty"]
    assert len(honesty) == 12
    for row in honesty:
        assert set(row) == {"claim", "basis", "source"}
        assert row["basis"] in ("measured", "inferred", "guessed")
        assert row["claim"] and row["source"]
    text = " ".join(row["claim"] + " " + row["source"] for row in honesty).lower()
    for needle in (
        "dec 2025",
        "3 winter days",
        "airport",
        "visibility is not delay minutes",
        "uncalibrated",
        "railradar",
        "replay/simulated",
        "indian railways",
        "irctc",
        "ntes",
        "timetable",
        "platform",
    ):
        assert needle in text, needle
    assert {row["basis"] for row in honesty} == {"measured", "inferred", "guessed"}


def test_meta_region_follows_aws_region_env(client, monkeypatch):
    monkeypatch.setenv("AWS_REGION", "us-east-1")
    assert client.get("/api/meta").json()["region"] == "us-east-1"


def test_demo_presets_are_idempotent_and_carry_trip_ids_and_tokens(client):
    first = client.get("/api/demo")
    assert first.status_code == 200
    body = first.json()
    assert len(body["presets"]) == 5
    assert len(body["honesty"]) == 12
    for preset in body["presets"]:
        assert set(preset) == {"id", "title", "blurb", "tripId", "token"}
        assert preset["tripId"] == f"demo-{preset['id']}"
        assert len(preset["token"]) >= 16

    # Second call keeps stable ids/tokens and does not reset the seeded trip state.
    trip_before = client.get("/api/trips/demo-fog-morning-ndls").json()
    second = client.get("/api/demo").json()
    assert [(p["tripId"], p["token"]) for p in second["presets"]] == [
        (p["tripId"], p["token"]) for p in body["presets"]
    ]
    trip_after = client.get("/api/trips/demo-fog-morning-ndls").json()
    assert trip_after["trip"]["startedAt"] == trip_before["trip"]["startedAt"]
    assert trip_after["trip"]["tickIndex"] == trip_before["trip"]["tickIndex"] == 1
    assert [e["decision"]["state"] for e in trip_after["timeline"]] == [
        "SAFE",
        "WATCH",
        "AT_RISK",
        "AT_RISK",
        "AT_RISK",
        "AT_RISK",
        "MISSED",
    ]


def test_demo_trip_is_readable_without_token_and_exposes_client_fields(client):
    client.get("/api/demo")
    response = client.get("/api/trips/demo-tight-change-howrah")
    assert response.status_code == 200
    body = response.json()
    trip = body["trip"]
    assert trip["id"] == "demo-tight-change-howrah"
    assert trip["title"] == "Tight change at Howrah"
    assert trip["changeStation"] == "HWH"
    assert trip["changeStationName"] == "Howrah Jn"
    assert trip["changePlatform"] == 1
    assert trip["changePlatformTentative"] is False
    assert len(trip["legs"]) == 2
    assert trip["legs"][0]["trainNo"] == "12837"
    assert trip["legs"][1]["trainNo"] == "12840"
    assert trip["legs"][0]["arrivalTime"] == "21:50"
    assert trip["legs"][1]["departureTime"] == "21:58"
    assert trip["lastService"] is False
    assert trip["priors"]["platformChange"]["minutes"] == 7
    assert body["decision"]["state"] == "WATCH"
    assert len(body["timeline"]) == 4
    assert "token" not in trip


def test_cors_headers_on_200_404_422_500_and_options(client, monkeypatch):
    ok = client.get("/api/health")
    assert ok.status_code == 200
    assert ok.headers["access-control-allow-origin"] == "*"
    assert ok.headers["access-control-allow-methods"] == "GET, POST, DELETE, OPTIONS"
    assert "Content-Type" in ok.headers["access-control-allow-headers"]
    assert "access-control-allow-credentials" not in ok.headers
    assert "access-control-expose-headers" not in ok.headers

    missing = client.get("/api/does-not-exist")
    assert missing.status_code == 404
    assert missing.json() == {"code": "NOT_FOUND", "message": "Not found."}
    assert missing.headers["access-control-allow-origin"] == "*"

    invalid = client.post("/api/trips", json={"legs": []})
    assert invalid.status_code == 422
    assert invalid.json()["code"] == "TWO_LEGS_REQUIRED"
    assert invalid.headers["access-control-allow-origin"] == "*"

    def boom():
        raise RuntimeError("secret detail that must not leak")

    monkeypatch.setattr("app.api.routes.replay.preset_summaries", boom)
    failed = client.get("/api/meta")
    assert failed.status_code == 500
    assert failed.json() == {"code": "INTERNAL", "message": "Internal server error."}
    assert "secret detail" not in failed.text
    assert failed.headers["access-control-allow-origin"] == "*"

    preflight = client.options(
        "/api/trips",
        headers={
            "Origin": "https://web.example",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type",
        },
    )
    assert preflight.status_code == 204
    assert preflight.headers["access-control-allow-origin"] == "*"
    assert preflight.headers["access-control-allow-methods"] == "GET, POST, DELETE, OPTIONS"
    assert preflight.content == b""

    deep = client.options("/api/trips/demo-fog-morning-ndls/replay")
    assert deep.status_code == 204
    assert deep.headers["access-control-allow-origin"] == "*"


def test_locked_cors_echoes_only_allowed_origins(client, monkeypatch):
    monkeypatch.setenv("ALLOWED_ORIGINS", "https://allowed.example, https://two.example")

    allowed = client.get("/api/health", headers={"Origin": "https://allowed.example"})
    assert allowed.headers["access-control-allow-origin"] == "https://allowed.example"
    assert allowed.headers["vary"] == "Origin"

    evil = client.get("/api/health", headers={"Origin": "https://evil.example"})
    assert "access-control-allow-origin" not in evil.headers
    assert evil.status_code == 200

    evil_preflight = client.options(
        "/api/trips", headers={"Origin": "https://evil.example"}
    )
    assert evil_preflight.status_code == 204
    assert "access-control-allow-origin" not in evil_preflight.headers

    ok_preflight = client.options(
        "/api/trips", headers={"Origin": "https://two.example"}
    )
    assert ok_preflight.headers["access-control-allow-origin"] == "https://two.example"
    assert ok_preflight.headers["vary"] == "Origin"

    missing = client.get("/api/nope", headers={"Origin": "https://evil.example"})
    assert missing.status_code == 404
    assert "access-control-allow-origin" not in missing.headers
    assert missing.json() == {"code": "NOT_FOUND", "message": "Not found."}


def test_validation_error_shape_for_malformed_json(client):
    response = client.post(
        "/api/trips",
        content=b"{not-json",
        headers={"content-type": "application/json"},
    )
    assert response.status_code == 422
    body = response.json()
    assert body["code"] == "INVALID_JSON"
    assert body["field"] == "body"
    assert body["message"]
    assert response.headers["access-control-allow-origin"] == "*"


def test_method_not_allowed_shape(client):
    response = client.put("/api/health")
    assert response.status_code == 405
    assert response.json()["code"] == "METHOD_NOT_ALLOWED"
    assert response.headers["access-control-allow-origin"] == "*"


def test_health_store_reflects_env_selection(client, monkeypatch):
    monkeypatch.setenv("TABLE_NAME", "fog-mode-table")
    monkeypatch.setenv("FOGMODE_ENV", "demo")
    # No AWS call happens on the health route itself; the store is only constructed lazily.
    body = client.get("/api/health").json()
    assert body["store"] == "dynamo"
    assert body["env"] == "demo"
    reset_store()
