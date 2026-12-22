"""NORFIX licensing client — zero-dependency SDK for the /api/client protocol."""

from __future__ import annotations

import hashlib
import json
import platform
import urllib.error
import urllib.request
import uuid
from typing import Any, Optional


class NorfixError(Exception):
    """Raised on any non-2xx or malformed response from the NORFIX API."""

    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status
        self.message = message


def machine_hwid() -> str:
    """SHA-256 of a stable machine identifier — what the server expects as `hwid`."""
    raw = f"{uuid.getnode()}:{platform.node()}:{platform.system()}"
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


class NorfixClient:
    def __init__(
        self,
        base_url: str,
        app_name: str,
        owner_id: str,
        secret: str,
        version: str = "1.0",
        timeout: float = 15.0,
    ):
        self.base_url = base_url.rstrip("/")
        self.app_name = app_name
        self.owner_id = owner_id
        self.secret = secret
        self.version = version
        self.timeout = timeout
        self.hwid = machine_hwid()
        self.session_user: Optional[str] = None
        self.session_key: Optional[str] = None

    def _post(self, path: str, **fields: Any) -> dict:
        body = {
            "owner_id": self.owner_id,
            "secret": self.secret,
            "app_name": self.app_name,
            "version": self.version,
            "hwid": self.hwid,
            **{k: v for k, v in fields.items() if v is not None},
        }
        req = urllib.request.Request(
            f"{self.base_url}{path}",
            data=json.dumps(body).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as resp:
                data = json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            message = f"HTTP {exc.code}"
            try:
                detail = json.loads(exc.read().decode("utf-8")).get("detail")
                message = detail if isinstance(detail, str) else json.dumps(detail)
            except Exception:
                pass
            raise NorfixError(exc.code, message) from exc
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            raise NorfixError(0, f"Connection failed: {exc}") from exc
        if not isinstance(data, dict):
            raise NorfixError(0, "Malformed response from server.")
        return data

    def handshake(self) -> dict:
        return self._post("/api/client/handshake")

    def license_login(self, license_key: str) -> dict:
        data = self._post("/api/client/login", license_key=license_key)
        self.session_key = license_key
        self.session_user = (data.get("user") or {}).get("username")
        return data

    def login(self, username: str, password: str) -> dict:
        data = self._post("/api/client/login", username=username, password=password)
        self.session_user = username
        return data

    def register(self, username: str, password: str, license_key: str = "") -> dict:
        return self._post(
            "/api/client/register",
            username=username,
            password=password,
            license_key=license_key or None,
        )

    def session_check(self) -> dict:
        if not self.session_user and not self.session_key:
            raise NorfixError(0, "No active session — log in first.")
        return self._post(
            "/api/client/session-check",
            username=self.session_user,
            license_key=self.session_key,
        )

    def log(self, message: str) -> dict:
        return self._post(
            "/api/client/log",
            message=message,
            username=self.session_user,
            license_key=self.session_key,
        )

    def tamper_alert(self, threat_tool: str, details: str = "", file_type: str = "") -> dict:
        return self._post(
            "/api/client/tamper-alert",
            threat_tool=threat_tool,
            details=details,
            file_type=file_type,
            username_or_key=self.session_user or self.session_key,
        )
