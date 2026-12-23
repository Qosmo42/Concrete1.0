"""Request execution: methods, bodies, auth, timeouts, size limits, history."""

from __future__ import annotations

import json

import pytest

from backend.core.database import get_settings
from backend.core.errors import InvalidTargetError, RequestExecutionError, UnsafeTargetError, ValidationError
from backend.models.entities import AuthConfig, HeaderItem, RequestSpec
from backend.services.http_client import build_outbound, execute_request


def _spec(url: str, method: str = "GET", **kwargs) -> RequestSpec:
    return RequestSpec(method=method, url=url, **kwargs)


# ---------------------------------------------------------------------------
# build_outbound
# ---------------------------------------------------------------------------


def test_build_outbound_merges_query_auth_and_body():
    spec = RequestSpec(
        method="POST",
        url="https://api.example.test/v1/orders?existing=1",
        headers=[HeaderItem(key="X-Trace", value="abc"), HeaderItem(key="X-Off", value="no", enabled=False)],
        query=[HeaderItem(key="limit", value="5"), HeaderItem(key="skip", value="x", enabled=False)],
        body='{"a": 1}',
        body_type="json",
        auth=AuthConfig(type="bearer", token="secret-token"),
    )
    url, headers, content = build_outbound(spec)
    assert url == "https://api.example.test/v1/orders?existing=1&limit=5"
    assert headers == {"X-Trace": "abc", "Authorization": "Bearer secret-token", "Content-Type": "application/json"}
    assert content == b'{"a": 1}'

    basic = RequestSpec(method="GET", url="https://api.example.test/", auth=AuthConfig(type="basic", username="ada", password="pw"))
    _, basic_headers, _ = build_outbound(basic)
    assert basic_headers["Authorization"].startswith("Basic ")

    key_query = RequestSpec(method="GET", url="https://api.example.test/x", auth=AuthConfig(type="api_key", api_key_name="api_key", api_key_value="k1", api_key_in="query"))
    url, headers, _ = build_outbound(key_query)
    assert url == "https://api.example.test/x?api_key=k1"
    assert "api_key" not in headers

    key_header = RequestSpec(method="GET", url="https://api.example.test/x", auth=AuthConfig(type="api_key", api_key_name="X-Key", api_key_value="k2"))
    _, headers, _ = build_outbound(key_header)
    assert headers["X-Key"] == "k2"

    form_obj = RequestSpec(method="POST", url="https://api.example.test/x", body='{"a": "1", "b": 2}', body_type="form")
    _, headers, content = build_outbound(form_obj)
    assert content == b"a=1&b=2"
    assert headers["Content-Type"] == "application/x-www-form-urlencoded"

    head = RequestSpec(method="HEAD", url="https://api.example.test/x", body="ignored", body_type="raw")
    assert build_outbound(head)[2] is None

    with pytest.raises(ValidationError):
        build_outbound(RequestSpec(method="POST", url="https://api.example.test/x", body="{broken", body_type="json"))
    with pytest.raises(ValidationError):
        build_outbound(RequestSpec(method="POST", url="https://api.example.test/x", body="nonsense", body_type="form"))


def test_request_spec_validates_method_and_url():
    from pydantic import ValidationError as SpecValidationError

    # RequestSpec is a pydantic model; the API layer turns these into 422 envelopes.
    with pytest.raises(SpecValidationError):
        RequestSpec(method="TRACE", url="https://api.example.test")
    with pytest.raises(SpecValidationError):
        RequestSpec(method="GET", url="   ")


# ---------------------------------------------------------------------------
# Execution against the local test server
# ---------------------------------------------------------------------------


def test_execute_get_json_and_headers(local_server):
    result = execute_request(_spec(f"{local_server}/json"), allow_private=True, timeout=5)
    assert result.status_code == 200
    assert result.json_body == {"ok": True, "items": [1, 2, 3]}
    assert result.size_bytes > 0
    assert result.duration_ms > 0
    assert result.truncated is False
    headers = {h.key.lower(): h.value for h in result.headers}
    assert headers["content-type"].startswith("application/json")
    assert headers["x-test"] == "yes"


def test_execute_sends_method_headers_auth_and_json_body(local_server):
    spec = RequestSpec(
        method="POST",
        url=f"{local_server}/created",
        headers=[HeaderItem(key="X-Custom", value="hello"), HeaderItem(key="X-Off", value="no", enabled=False)],
        query=[HeaderItem(key="dry_run", value="1")],
        body='{"name": "Ada"}',
        body_type="json",
        auth=AuthConfig(type="bearer", token="tok-123"),
    )
    result = execute_request(spec, allow_private=True, timeout=5)
    assert result.status_code == 201
    echo = result.json_body
    assert echo["method"] == "POST"
    assert echo["path"] == "/created?dry_run=1"
    assert echo["headers"]["x-custom"] == "hello"
    assert "x-off" not in echo["headers"]
    assert echo["headers"]["authorization"] == "Bearer tok-123"
    assert echo["headers"]["content-type"] == "application/json"
    assert json.loads(echo["body"]) == {"name": "Ada"}
    # Response headers returned to the client are masked where sensitive.
    assert any(h.key.lower() == "content-type" for h in result.headers)


def test_execute_form_put_patch_delete_head(local_server):
    form = RequestSpec(method="PUT", url=f"{local_server}/form", body="a=1&b=two+words", body_type="form")
    echo = execute_request(form, allow_private=True).json_body
    assert echo["method"] == "PUT"
    assert echo["headers"]["content-type"] == "application/x-www-form-urlencoded"
    assert echo["body"] == "a=1&b=two+words"

    patch = RequestSpec(method="PATCH", url=f"{local_server}/item", body="raw text", body_type="raw")
    echo = execute_request(patch, allow_private=True).json_body
    assert echo["method"] == "PATCH" and echo["body"] == "raw text"

    deleted = execute_request(_spec(f"{local_server}/item", method="DELETE"), allow_private=True)
    assert deleted.status_code == 204

    head = execute_request(_spec(f"{local_server}/json", method="HEAD"), allow_private=True)
    assert head.status_code == 200
    assert head.body == ""


def test_execute_truncates_large_responses(local_server):
    result = execute_request(_spec(f"{local_server}/big"), allow_private=True, max_response_bytes=1024)
    assert result.truncated is True
    assert result.size_bytes == 1024
    assert len(result.body) == 1024


def test_execute_timeout_raises_typed_error(local_server):
    with pytest.raises(RequestExecutionError) as excinfo:
        execute_request(_spec(f"{local_server}/slow"), allow_private=True, timeout=1)
    assert excinfo.value.code == "timeout"
    assert excinfo.value.status_code == 504


def test_execute_blocks_private_targets_by_default(local_server):
    with pytest.raises(UnsafeTargetError):
        execute_request(_spec(f"{local_server}/json"), allow_private=False)
    with pytest.raises(UnsafeTargetError):
        execute_request(_spec("http://169.254.169.254/latest/meta-data/"), allow_private=False)
    # Non-HTTP schemes stay blocked even when private-network testing is enabled.
    with pytest.raises(UnsafeTargetError):
        execute_request(_spec("file:///etc/passwd"), allow_private=True)
    with pytest.raises(InvalidTargetError):
        execute_request(_spec("api.example.test/no-scheme"), allow_private=True)


def test_execute_connection_error_is_wrapped():
    with pytest.raises(RequestExecutionError) as excinfo:
        execute_request(_spec("http://127.0.0.1:9/"), allow_private=True, timeout=3)
    assert excinfo.value.status_code == 502


# ---------------------------------------------------------------------------
# API route + history
# ---------------------------------------------------------------------------


def test_execute_endpoint_and_history_roundtrip(client, local_server):
    # Private targets are blocked until explicitly enabled.
    response = client.post("/api/requests/execute", json={"method": "GET", "url": f"{local_server}/json"})
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "blocked_target"
    assert client.get("/api/history").json()["total"] == 0  # blocked requests never reach history

    # Enabling requires explicit confirmation.
    response = client.put("/api/settings", json={"allow_private_network": True})
    assert response.status_code == 422
    response = client.put("/api/settings", json={"allow_private_network": True, "confirm_private_network": True})
    assert response.status_code == 200
    assert response.json()["settings"]["allow_private_network"] is True

    response = client.post(
        "/api/requests/execute",
        json={
            "method": "POST",
            "url": f"{local_server}/echo",
            "headers": [{"key": "Authorization", "value": "Bearer super-secret"}, {"key": "X-Off", "value": "no", "enabled": False}],
            "query": [{"key": "api_key", "value": "query-secret"}],
            "body": '{"password": "hunter2", "name": "Ada"}',
            "body_type": "json",
        },
    )
    assert response.status_code == 200
    payload = response.json()
    assert payload["status_code"] == 200
    assert payload["json_body"]["headers"]["authorization"] == "Bearer super-secret"
    assert payload["json_body"]["path"].startswith("/echo?api_key=query-secret")
    assert payload["history_id"] >= 1
    assert "super-secret" not in payload["url"]
    assert payload["url"] == f"{local_server}/echo?api_key=••••••••"

    history = client.get("/api/history").json()
    assert history["total"] == 1
    entry = history["items"][0]
    assert entry["method"] == "POST" and entry["status_code"] == 200 and entry["ok"] is True
    assert "super-secret" not in json.dumps(entry)

    detail = client.get(f"/api/history/{entry['id']}").json()
    assert detail["request"]["headers"][0]["value"] == "Bearer ••••••••"
    # The stored request snapshot and URL never contain credentials.
    request_dump = json.dumps(detail["request"])
    for secret in ("super-secret", "hunter2", "query-secret"):
        assert secret not in request_dump
        assert secret not in detail["url"]
    # The response body is stored as received (the echo server reflects the request).
    assert detail["response_body"]
    assert json.loads(detail["response_body"])["method"] == "POST"

    assert client.delete(f"/api/history/{entry['id']}").status_code == 200
    assert client.get("/api/history").json()["total"] == 0


def test_settings_validation_and_persistence(client, data_dir):
    response = client.put("/api/settings", json={"request_timeout": 0.1})
    assert response.status_code == 422
    response = client.put("/api/settings", json={"request_timeout": 30, "max_response_bytes": 4096})
    assert response.status_code == 200
    settings = response.json()["settings"]
    assert settings["request_timeout"] == 30
    assert settings["max_response_bytes"] == 4096
    assert client.get("/api/settings").json()["settings"]["request_timeout"] == 30

    from backend.core.database import get_conn

    with get_conn() as connection:
        assert get_settings(connection)["max_response_bytes"] == 4096
