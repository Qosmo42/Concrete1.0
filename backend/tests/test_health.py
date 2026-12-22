import duckdb
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.exc import OperationalError

from backend.app.core.config import settings
from backend.app.main import app


@pytest.fixture
def client():
    with TestClient(app) as test_client:
        yield test_client


def test_root_endpoint(client):
    response = client.get("/")

    assert response.status_code == 200
    assert response.json()["application"] == "DataPilot AI"


def test_root_status(client):
    response = client.get("/")

    assert response.json()["status"] == "running"


def test_health_endpoint(client):
    response = client.get("/api/v1/health")

    assert response.status_code == 200
    assert response.json()["status"] == "healthy"


def test_postgresql_health(client):
    response = client.get("/api/v1/health")

    assert response.json()["databases"]["postgresql"] == "healthy"


def test_duckdb_health(client):
    response = client.get("/api/v1/health")

    assert response.json()["databases"]["duckdb"] == "healthy"


def test_health_response_structure(client):
    response = client.get("/api/v1/health")

    expected_fields = {
        "status",
        "application",
        "version",
        "environment",
        "timestamp",
        "databases",
    }

    assert expected_fields.issubset(response.json().keys())


def test_openapi_documentation(client):
    response = client.get("/openapi.json")

    assert response.status_code == 200
    assert "paths" in response.json()


def test_swagger_documentation(client):
    assert client.get("/docs").status_code == 200


def test_redoc_documentation(client):
    assert client.get("/redoc").status_code == 200


def test_invalid_endpoint(client):
    assert client.get("/invalid-endpoint").status_code == 404


def test_degraded_health(client, monkeypatch):

    monkeypatch.setattr(
        "backend.app.api.health.check_database_connection",
        lambda: False,
    )

    response = client.get("/api/v1/health")

    assert response.status_code == 503
    assert response.json()["status"] == "degraded"


def test_cors_configuration(client):
    response = client.options(
        "/api/v1/health",
        headers={
            "Origin": settings.frontend_url,
            "Access-Control-Request-Method": "GET",
        },
    )

    assert response.status_code == 200

    assert response.headers["access-control-allow-origin"] == settings.frontend_url


def test_postgresql_exception(client, monkeypatch):

    def unavailable():
        raise OperationalError(None, None, Exception("Test failure"))

    monkeypatch.setattr(
        "backend.app.api.health.check_database_connection",
        unavailable,
    )

    response = client.get("/api/v1/health")

    assert response.status_code == 503

    assert response.json()["databases"]["postgresql"] == "unavailable"


def test_duckdb_exception(client, monkeypatch):

    def unavailable(*args, **kwargs):
        raise duckdb.ConnectionException("Simulated connection failure")

    monkeypatch.setattr(
        "backend.app.api.health.duckdb.connect",
        unavailable,
    )

    response = client.get("/api/v1/health")

    assert response.status_code == 503

    assert response.json()["databases"]["duckdb"] == "unavailable"


def test_unauthorized_cors_origin(client):

    response = client.options(
        "/api/v1/health",
        headers={
            "Origin": "https://untrusted.example",
            "Access-Control-Request-Method": "GET",
        },
    )

    assert response.status_code == 400
    assert "access-control-allow-origin" not in response.headers


def test_application_directories(client):

    assert settings.upload_dir.is_dir()
    assert settings.processed_dir.is_dir()
    assert settings.reports_dir.is_dir()
