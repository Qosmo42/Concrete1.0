from __future__ import annotations

import hashlib
from typing import Any

import httpx


def sha256(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def assert_success(
    response: httpx.Response,
    expected_status: int = 200,
) -> dict[str, Any]:
    assert response.status_code == expected_status, response.text
    body = response.json()
    assert body["success"] is True
    assert "error" not in body
    assert body["meta"]["request_id"]
    assert body["meta"]["api_version"] == "v1"
    return body["data"]


def assert_error(
    response: httpx.Response,
    expected_status: int,
    expected_code: str,
) -> dict[str, Any]:
    assert response.status_code == expected_status, response.text
    body = response.json()
    assert body["success"] is False
    assert "data" not in body
    assert body["error"]["code"] == expected_code
    assert body["meta"]["request_id"]
    return body["error"]
