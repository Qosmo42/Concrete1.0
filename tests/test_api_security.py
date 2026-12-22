import json
import logging
from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.store import reset_store
from app.worker import alert as alert_worker
from app.worker import evaluate as evaluate_worker

SECRET = "SECRETVALUE-RAILRADAR-98765"


@pytest.fixture()
def client(monkeypatch, caplog):
    monkeypatch.setenv("FOGMODE_ENV", "dev")
    for name in (
        "TABLE_NAME",
        "ALLOWED_ORIGINS",
        "SNS_TOPIC_ARN",
        "RAILRADAR_KEY",
        "PUBLIC_WEB_URL",
        "QUIET_HOURS_IST",
        "AWS_REGION",
        "AWS_DEFAULT_REGION",
    ):
        monkeypatch.delenv(name, raising=False)
    reset_store()
    caplog.set_level(logging.DEBUG)
    with TestClient(app) as test_client:
        yield test_client
    reset_store()


def _today_ist() -> str:
    return (datetime.now(UTC) + timedelta(hours=5, minutes=30)).strftime("%Y-%m-%d")


def _create_payload():
    day = _today_ist()
    return {
        "legs": [
            {"trainNo": "12952", "from": "GZB", "to": "NDLS",
             "departureDate": day, "departureTime": "05:40"},
            {"trainNo": "12002", "from": "NDLS", "to": "BPL",
             "departureDate": day, "departureTime": "06:50"},
        ],
        "changeStation": "NDLS",
    }


def test_railradar_key_never_appears_in_responses_or_logs(client, monkeypatch, caplog):
    monkeypatch.setenv("RAILRADAR_KEY", SECRET)
    monkeypatch.setenv("PUBLIC_WEB_URL", "https://fogmode.example")
    responses = []

    responses.append(client.get("/api/health"))
    responses.append(client.get("/api/meta"))
    responses.append(client.get("/api/demo"))
    responses.append(client.get("/api/trips/demo-fog-morning-ndls"))
    responses.append(client.get("/api/trips/demo-fog-morning-ndls/decision"))
    responses.append(client.get("/api/trips/demo-fog-morning-ndls/timeline"))
    responses.append(
        client.post("/api/trips/demo-fog-morning-ndls/replay", json={"scenario": "fog-ndls"})
    )

    created = client.post("/api/trips", json=_create_payload())
    responses.append(created)
    trip_id = created.json()["id"]
    token = created.json()["token"]
    responses.append(client.get(f"/api/trips/{trip_id}", params={"token": token}))
    responses.append(client.get(f"/api/trips/{trip_id}/decision", params={"token": token}))

    # Worker sweeps/alerts also must not log or echo the key.
    sweep = evaluate_worker.handler({"source": "scheduler", "now": 2_000_000.0})
    assert sweep["ok"] is True
    alert_result = alert_worker.handler(
        {"tripId": "demo-fog-morning-ndls", "force": True, "now": 2_000_000.0}
    )
    assert alert_result["ok"] is True

    for response in responses:
        assert response.status_code < 500
        assert SECRET not in response.text, response.request.url
    assert SECRET not in json.dumps(sweep)
    assert SECRET not in json.dumps(alert_result)
    assert SECRET not in caplog.text

    # The created trip's capability token is returned only by POST /api/trips and never
    # logged by Fog Mode code (the test HTTP client's own access log prints the query string,
    # so app-log assertions look at "fogmode.*" records only).
    app_log_text = "\n".join(
        record.getMessage() for record in caplog.records if record.name.startswith("fogmode")
    )
    assert app_log_text  # the worker/alerts actually logged something
    assert token not in app_log_text
    fetched = client.get(f"/api/trips/{trip_id}", params={"token": token})
    assert token not in fetched.text
    demo_token = "demo-fog-morning-ndls-7Qk3v9Xr2mT8pLw4zNc6"
    assert demo_token not in app_log_text
    assert demo_token not in alert_result.get("reason", "")


def test_token_never_logged_by_alert_worker_body(client, monkeypatch, caplog):
    # Log-only alert includes the manage link in the body; only the subject is logged.
    monkeypatch.setenv("PUBLIC_WEB_URL", "https://fogmode.example")
    demo_token = "demo-fog-morning-ndls-7Qk3v9Xr2mT8pLw4zNc6"
    client.get("/api/demo")
    result = alert_worker.handler(
        {"tripId": "demo-fog-morning-ndls", "state": "AT_RISK", "prevState": "SAFE",
         "force": True, "now": 2_000_000.0}
    )
    assert result == {"ok": True, "sent": False, "reason": "log_only"}
    app_log_text = "\n".join(
        record.getMessage() for record in caplog.records if record.name.startswith("fogmode")
    )
    assert demo_token not in app_log_text
    assert "connection at risk" in app_log_text


def test_user_text_is_validated_and_not_rendered_as_html(client):
    payload = _create_payload()
    payload["legs"][0]["trainNo"] = "<script>alert(1)</script>"
    response = client.post("/api/trips", json=payload)
    assert response.status_code == 422
    assert response.headers["content-type"].startswith("application/json")
    body = response.json()
    assert body["code"] == "UNKNOWN_TRAIN"
    assert body["field"] == "legs[0].trainNo"


def test_huge_inputs_are_rejected_with_bounded_messages(client):
    payload = _create_payload()
    payload["legs"][0]["trainNo"] = "9" * 5000
    response = client.post("/api/trips", json=payload)
    assert response.status_code == 422
    body = response.json()
    assert body["code"] == "UNKNOWN_TRAIN"
    assert len(body["message"]) < 200

    client.get("/api/demo")
    replay_response = client.post(
        "/api/trips/demo-fog-morning-ndls/replay", json={"scenario": "x" * 5000}
    )
    assert replay_response.status_code == 422
    assert replay_response.json()["code"] == "UNKNOWN_SCENARIO"
    assert len(replay_response.json()["message"]) < 300


def test_capability_token_is_not_guessable_or_sequential(client):
    tokens = set()
    ids = set()
    for _ in range(3):
        response = client.post("/api/trips", json=_create_payload())
        assert response.status_code == 201
        body = response.json()
        assert body["id"] not in ids
        assert body["token"] not in tokens
        ids.add(body["id"])
        tokens.add(body["token"])
        assert len(body["token"]) >= 24
