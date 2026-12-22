from fastapi.testclient import TestClient

from app.main import app
from app import main
from app.services import gemini


client = TestClient(app)


def test_health_reports_connector_configuration(monkeypatch):
    monkeypatch.setattr("app.main.settings.gemini_api_key", "test-key")
    monkeypatch.setattr("app.main.settings.magnitude_base_url", "https://data.example.test")

    response = client.get("/api/health")

    assert response.status_code == 200
    assert response.json() == {
        "status": "ok",
        "gemini_configured": True,
        "magnitude_configured": True,
    }


def test_chat_returns_orchestrated_reply(monkeypatch):
    async def fake_generate_reply(messages, settings):
        assert messages[-1].content == "Show last month's revenue"
        return "Revenue was $42,000.", True

    monkeypatch.setattr(main, "generate_reply", fake_generate_reply)

    response = client.post(
        "/api/chat",
        json={"messages": [{"role": "user", "content": "Show last month's revenue"}]},
    )

    assert response.status_code == 200
    assert response.json() == {
        "reply": "Revenue was $42,000.",
        "used_data_connector": True,
    }


def test_chat_reports_missing_gemini_key(monkeypatch):
    async def missing_key(messages, settings):
        raise gemini.GeminiServiceError("Gemini is not configured.")

    monkeypatch.setattr(main, "generate_reply", missing_key)

    response = client.post("/api/chat", json={"messages": [{"role": "user", "content": "Hi"}]})

    assert response.status_code == 503
    assert "not configured" in response.json()["detail"]


def test_data_connection_test_requires_configuration(monkeypatch):
    monkeypatch.setattr(main.settings, "magnitude_base_url", "")

    response = client.post("/api/data/connection/test")

    assert response.status_code == 503
    assert "MAGNITUDE_BASE_URL" in response.json()["detail"]


def test_data_connection_test_checks_configured_connector(monkeypatch):
    monkeypatch.setattr(main.settings, "magnitude_base_url", "https://data.example.test")
    requested_queries = []

    async def fake_fetch_data(query, settings):
        requested_queries.append(query)
        return {"ok": True}

    monkeypatch.setattr(main, "fetch_data", fake_fetch_data)

    response = client.post("/api/data/connection/test")

    assert response.status_code == 200
    assert response.json() == {"connected": True}
    assert requested_queries == ["connection test"]


def test_data_connection_test_reports_unavailable_connector(monkeypatch):
    from app.services.magnitude import MagnitudeConnectorError

    monkeypatch.setattr(main.settings, "magnitude_base_url", "https://data.example.test")

    async def failed_fetch_data(query, settings):
        raise MagnitudeConnectorError("Upstream rejected the request.")

    monkeypatch.setattr(main, "fetch_data", failed_fetch_data)

    response = client.post("/api/data/connection/test")

    assert response.status_code == 502
    assert "Check the configured endpoint" in response.json()["detail"]
