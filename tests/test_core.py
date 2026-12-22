"""Core API tests for Atlas Engine."""

import pytest
from atlas_engine.core import app
from fastapi.testclient import TestClient

client = TestClient(app)


def test_health_endpoint():
    """GET /health returns 200 with status ok."""
    response = client.get("/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ok"
    assert data["service"] == "atlas-engine-145"


def test_root_endpoint():
    """GET / returns 200 with API info."""
    response = client.get("/")
    assert response.status_code == 200
    data = response.json()
    assert data["message"] == "Atlas Engine API"
    assert data["version"] == "0.1.0"
