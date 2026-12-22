from __future__ import annotations

from pathlib import Path

import httpx

from tests.conftest import Identity
from tests.helpers import assert_error, assert_success


def test_health_reports_database_readiness(client: httpx.Client) -> None:
    response = client.get(
        "/health",
        headers={"X-Request-ID": "health-request-0001"},
    )

    data = assert_success(response)
    assert data["status"] == "ok"
    assert data["database"] == "ok"
    assert data["checked_at"]
    assert response.headers["X-Request-ID"] == "health-request-0001"


def test_ready_reports_database_readiness(client: httpx.Client) -> None:
    data = assert_success(client.get("/ready"))

    assert data["status"] == "ok"
    assert data["database"] == "ok"


def test_runtime_status_reports_redacted_digital_avatar_dependencies(
    client: httpx.Client,
) -> None:
    before = assert_success(client.get("/api/v1/runtime/status"))
    assert before["worker_available"] is False
    assert_success(client.post("/api/v1/runtime/worker-heartbeat"))
    data = assert_success(client.get("/api/v1/runtime/status"))

    assert data["knowledge_vault_available"] is True
    assert data["worker_available"] is True
    assert data["mimo_asr_configured"] is False
    assert data["mimo_llm_configured"] is False
    assert data["mimo_tts_configured"] is False
    assert data["digital_avatar_authorization_available"] is True
    assert "token" not in str(data).lower()
    assert "api_key" not in str(data).lower()


def test_version_uses_runtime_settings(client: httpx.Client) -> None:
    data = assert_success(client.get("/version"))

    assert data == {
        "service": "Knowledge Vault Test Service",
        "version": "9.8.7",
        "api_version": "v1",
        "build_sha": "test-build-sha",
        "environment": "test",
    }


def test_request_validation_error_uses_unified_envelope(
    client: httpx.Client,
    api_prefix: str,
    identity: Identity,
) -> None:
    response = client.post(
        f"{api_prefix}/meetings",
        headers=identity.owner_headers(request_id="validation-request-01"),
        json={
            "source_type": "meeting",
            "started_at": "2026-07-29T09:00:00",
            "source_timezone": "Not/A-Timezone",
            "classification": "L2",
            "capture_device_id": "test-recorder-01",
            "client_version": "1.2.3",
        },
    )

    error = assert_error(response, 422, "VALIDATION_ERROR")
    assert error["retryable"] is False
    assert isinstance(error["details"], list)
    assert any(item["field"].startswith("body") for item in error["details"])
    assert response.headers["X-Request-ID"] == "validation-request-01"


def test_not_found_uses_unified_envelope(client: httpx.Client) -> None:
    response = client.get(
        "/route-that-does-not-exist",
        headers={"X-Request-ID": "missing-route-0001"},
    )

    error = assert_error(response, 404, "RESOURCE_NOT_FOUND")
    assert error["message"] == "请求的资源不存在"
    assert response.headers["X-Request-ID"] == "missing-route-0001"


def test_env_example_contains_only_placeholders() -> None:
    content = (
        Path(__file__).resolve().parents[1] / ".env.example"
    ).read_text(encoding="utf-8")

    assert "MODEL_API_KEY=\n" in content
    assert "change_me" in content
    assert "sk-" not in content
    assert "-----BEGIN" not in content
