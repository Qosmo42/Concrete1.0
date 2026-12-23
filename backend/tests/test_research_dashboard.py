from fastapi.testclient import TestClient

from app.main import app


client = TestClient(app)


def test_public_dashboard_is_served_from_root():
    response = client.get("/")
    assert response.status_code == 200
    assert "MITMA LAB DZ" in response.text
    assert "Mode recherche uniquement" in response.text
    assert "/app.js" in response.text


def test_dashboard_assets_are_served():
    script = client.get("/app.js")
    styles = client.get("/styles.css")
    assert script.status_code == 200
    assert "api/v1/ai/analyze-synthetic" in script.text
    assert "api/v1/ai/research-model" in script.text
    assert styles.status_code == 200
    assert ".metrics-grid" in styles.text


def test_dashboard_uses_only_synthetic_analysis_endpoints():
    routes = {route.path for route in app.routes}
    assert "/api/v1/ai/analyze-synthetic" in routes
    assert "/api/v1/ai/evaluation-synthetic" in routes
    assert "/api/v1/ai/research-model" in routes
    assert not any("/admin" in path for path in routes)
