from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from app.main import create_app
from app.portable.errors import PortableAuthorizationError
from tests.test_usb_license_simulation import _licensed_guard


def test_voice_qa_requires_current_usb_authorization_and_boot_session(tmp_path: Path) -> None:
    guard, probe, _, settings = _licensed_guard(tmp_path)
    licensed_devices = list(probe.devices)
    settings.auto_create_schema = True
    app = create_app(settings=settings, portable_guard=guard)
    with TestClient(app) as client:
        issued = client.post("/api/v1/boot-sessions").json()["data"]
        client.post(
            "/api/v1/boot-sessions/exchange",
            json={"component": "worker", "credential": issued["worker_credential"]},
        )
        exchanged = client.post(
            "/api/v1/boot-sessions/exchange",
            json={"component": "client", "credential": issued["client_credential"]},
        ).json()["data"]["session_token"]
        headers = {"X-Boot-Session": exchanged}
        assert client.post(
            "/api/v1/voice-qa/sessions",
            headers=headers,
            json={"classification_max": "L1"},
        ).status_code == 201

        probe.devices = []
        try:
            guard.validate_now()
        except PortableAuthorizationError:
            pass
        blocked = client.post(
            "/api/v1/voice-qa/sessions",
            headers=headers,
            json={"classification_max": "L1"},
        )
        assert blocked.status_code == 503
        assert blocked.json()["error"]["code"] == "USB_NOT_FOUND"

        # Re-inserting the exact licensed device is revalidated by the next
        # business request without restarting or falling back to system disk.
        probe.devices = licensed_devices
        recovered = client.post(
            "/api/v1/voice-qa/sessions",
            headers=headers,
            json={"classification_max": "L1"},
        )
        assert recovered.status_code == 201, recovered.text
