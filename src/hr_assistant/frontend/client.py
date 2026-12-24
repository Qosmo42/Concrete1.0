"""HTTP client helpers connecting Streamlit exclusively to the FastAPI backend."""

from __future__ import annotations

import os
from typing import Any

import requests


DEFAULT_TIMEOUT = (5, 120)


def api_base_url() -> str:
    return os.getenv("API_URL", "http://127.0.0.1:8000").rstrip("/")


def safe_error_message(response: requests.Response) -> str:
    detail = ""
    try:
        payload = response.json()
        if isinstance(payload, dict) and payload.get("detail"):
            detail = str(payload["detail"])
    except ValueError:
        detail = ""

    if response.status_code == 401:
        return "Your session is missing or expired. Please sign in again."
    if response.status_code == 403:
        return detail or "Access denied. Your role is not authorized for this request."
    if response.status_code == 404:
        return "This endpoint is not available in the current configuration."
    if response.status_code == 422:
        return "Please check your input parameters and try again."
    if response.status_code == 503:
        return detail or "The handbook index or assistant service is currently unavailable."
    return "The HR service could not complete your request. Please try again."


def api_get(
    path: str,
    *,
    token: str = "",
    params: dict[str, Any] | None = None,
) -> tuple[dict[str, Any] | None, str | None, int]:
    headers = {"X-Demo-User": token} if token else {}
    try:
        response = requests.get(
            f"{api_base_url()}{path}",
            headers=headers,
            params=params,
            timeout=DEFAULT_TIMEOUT,
        )
    except requests.Timeout:
        return None, "The HR service timed out. Please try again.", 0
    except requests.RequestException:
        return None, "Could not reach the local HR API. Verify that the backend is running.", 0

    if not response.ok:
        return None, safe_error_message(response), response.status_code
    try:
        return response.json(), None, response.status_code
    except ValueError:
        return None, "The HR API returned an invalid JSON payload.", response.status_code


def api_post(
    path: str,
    payload: dict[str, Any],
    *,
    token: str = "",
) -> tuple[dict[str, Any] | None, str | None, int]:
    headers = {"X-Demo-User": token} if token else {}
    try:
        response = requests.post(
            f"{api_base_url()}{path}",
            headers=headers,
            json=payload,
            timeout=DEFAULT_TIMEOUT,
        )
    except requests.Timeout:
        return None, "The request timed out. Please try again.", 0
    except requests.RequestException:
        return None, "Could not reach the local HR API. Verify that the backend is running.", 0

    if not response.ok:
        return None, safe_error_message(response), response.status_code
    try:
        return response.json(), None, response.status_code
    except ValueError:
        return None, "The HR API returned an invalid JSON payload.", response.status_code
