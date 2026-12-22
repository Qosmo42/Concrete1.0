from __future__ import annotations

from datetime import UTC, datetime
from pathlib import Path
from uuid import uuid4

import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

from app.core.config import Settings
from app.portable.crypto import sign_bytes
from app.portable.device import RemovableDevice, SimulatedRemovableDeviceProbe
from app.portable.errors import PortableAuthorizationError
from app.portable.integrity import build_manifest
from app.portable.paths import PortablePaths
from app.portable.provisioning import provision_device_license
from app.portable.runtime import build_runtime_guard


def _public_key_file(path: Path, key: Ed25519PrivateKey) -> Path:
    path.write_bytes(
        key.public_key().public_bytes(
            encoding=serialization.Encoding.PEM,
            format=serialization.PublicFormat.SubjectPublicKeyInfo,
        )
    )
    return path


def _device(root: Path, *, serial: str, present: bool = True) -> RemovableDevice:
    executable = root / "KnowledgeVault" / "app" / "server" / "api.exe"
    executable.parent.mkdir(parents=True, exist_ok=True)
    executable.write_bytes(b"trusted-api")
    return RemovableDevice(
        device_type="removable",
        mount_root=root,
        disk_serial=serial,
        vid="1234",
        pid="5678",
        device_instance_id=r"USB\VID_1234&PID_5678\STABLE&0&PORT",
        writable=True,
        present=present,
        executable_path=executable,
    )


def _licensed_guard(tmp_path: Path):
    device_key = Ed25519PrivateKey.generate()
    release_key = Ed25519PrivateKey.generate()
    device = _device(tmp_path / "usb", serial="SIM-DISK-001")
    _, paths = provision_device_license(
        device,
        private_key=device_key,
        product_code="knowledge-vault",
        vault_id=uuid4(),
        minimum_app_version="0.1.0",
        features={"meeting": True},
        confirmed=True,
        issued_at=datetime(2026, 8, 12, tzinfo=UTC),
    )
    manifest = build_manifest(
        paths.product_root,
        app_version="0.1.0",
        build_number="build-1",
        generated_at=datetime(2026, 8, 12, tzinfo=UTC),
        relative_files=["app/server/api.exe"],
    )
    raw = manifest.canonical_bytes()
    paths.app_manifest.write_bytes(raw)
    paths.app_manifest_signature.write_text(sign_bytes(raw, release_key), encoding="ascii")
    settings = Settings(
        _env_file=None,
        environment="test",
        runtime_mode="usb_license",
        database_url="sqlite+aiosqlite:///:memory:",
        vector_dimensions=8,
        build_sha="build-1",
        usb_license_public_key_path=_public_key_file(tmp_path / "device.pub", device_key),
        app_manifest_public_key_path=_public_key_file(tmp_path / "release.pub", release_key),
    )
    probe = SimulatedRemovableDeviceProbe([device])
    return (
        build_runtime_guard(
            settings,
            probe=probe,
            executable_path=device.executable_path,
        ),
        probe,
        device,
        settings,
    )


def test_simulated_usb_authorizes_and_switches_storage(tmp_path: Path) -> None:
    guard, _, _, settings = _licensed_guard(tmp_path)
    snapshot = guard.validate_now()
    guard.apply_storage_paths()
    assert snapshot.authorized
    assert settings.audio_storage_root == PortablePaths(tmp_path / "usb").audio_root


def test_copy_to_other_usb_or_fixed_disk_is_rejected(tmp_path: Path) -> None:
    guard, probe, device, _ = _licensed_guard(tmp_path)
    guard.validate_now()
    probe.devices = [
        RemovableDevice(
            device_type="removable",
            mount_root=device.mount_root,
            disk_serial="SIM-DISK-002",
            vid=device.vid,
            pid=device.pid,
            device_instance_id=device.device_instance_id,
            writable=True,
            present=True,
            executable_path=device.executable_path,
        )
    ]
    with pytest.raises(PortableAuthorizationError) as captured:
        guard.validate_now()
    assert captured.value.code == "USB_DEVICE_MISMATCH"

    probe.devices = [
        RemovableDevice(
            device_type="fixed",
            mount_root=device.mount_root,
            disk_serial=device.disk_serial,
            vid=device.vid,
            pid=device.pid,
            device_instance_id=device.device_instance_id,
            writable=True,
            present=True,
            executable_path=tmp_path / "system" / "api.exe",
        )
    ]
    with pytest.raises(PortableAuthorizationError) as captured:
        guard.validate_now()
    assert captured.value.code == "APP_NOT_ON_LICENSED_USB"


def test_unplug_blocks_and_only_original_device_recovers(tmp_path: Path) -> None:
    guard, probe, device, _ = _licensed_guard(tmp_path)
    original = guard.validate_now()
    probe.devices = []
    with pytest.raises(PortableAuthorizationError) as captured:
        guard.validate_now()
    assert captured.value.code == "USB_NOT_FOUND"
    assert not guard.snapshot.authorized

    probe.devices = [device]
    recovered = guard.validate_now()
    assert recovered.authorized
    assert recovered.device_id == original.device_id


def test_api_readiness_and_business_routes_fail_closed(tmp_path: Path) -> None:
    from fastapi.testclient import TestClient

    from app.main import create_app

    guard, probe, _, settings = _licensed_guard(tmp_path)
    probe.devices = []
    app = create_app(settings=settings, portable_guard=guard)
    with TestClient(app) as client:
        ready = client.get("/ready")
        assert ready.status_code == 503
        assert ready.json()["error"]["code"] == "USB_NOT_FOUND"
        meetings = client.get("/api/v1/meetings")
        assert meetings.status_code == 503
        assert meetings.json()["error"]["code"] == "USB_NOT_FOUND"
        live = client.get("/health/live")
        assert live.status_code == 200


def test_every_registered_business_route_is_blocked_when_usb_authorization_fails(
    tmp_path: Path,
) -> None:
    from fastapi.testclient import TestClient

    from app.main import create_app

    guard, probe, _, settings = _licensed_guard(tmp_path)
    probe.devices = []
    app = create_app(settings=settings, portable_guard=guard)
    allowed = {
        "/api/v1/runtime/status",
        "/api/v1/runtime/mode",
        "/api/v1/diagnostics",
        "/api/v1/boot-sessions",
        "/api/v1/boot-sessions/exchange",
    }
    business_paths = sorted(
        path
        for path in app.openapi()["paths"]
        if path.startswith("/api/v1/") and path not in allowed
    )
    assert business_paths

    with TestClient(app) as client:
        for path in business_paths:
            response = client.get(path)
            assert response.status_code == 503, (path, response.text)
            assert response.json()["error"]["code"] == "USB_NOT_FOUND", path


def test_unplugged_usb_never_falls_back_to_system_audio_storage(tmp_path: Path) -> None:
    from fastapi.testclient import TestClient

    from app.main import create_app

    guard, probe, device, settings = _licensed_guard(tmp_path)
    system_fallback = tmp_path / "system-fallback" / "audio"
    settings.audio_storage_root = system_fallback
    app = create_app(settings=settings, portable_guard=guard)
    expected_usb_root = PortablePaths(device.mount_root).audio_root

    with TestClient(app) as client:
        assert settings.audio_storage_root == expected_usb_root
        probe.devices = []
        response = client.post(
            f"/api/v1/meetings/{uuid4()}/audio",
            headers={"Idempotency-Key": "usb-unplug-upload-0001"},
            data={"sha256": "0" * 64},
            files={"file": ("blocked.wav", b"RIFF", "audio/wav")},
        )
        assert response.status_code == 503
        assert response.json()["error"]["code"] == "USB_NOT_FOUND"
        assert settings.audio_storage_root == expected_usb_root
        assert not system_fallback.exists()


def test_direct_api_start_cannot_bypass_failed_portable_authorization(tmp_path: Path) -> None:
    """Starting uvicorn directly leaves only diagnostics reachable."""

    from fastapi.testclient import TestClient

    from app.main import create_app

    guard, probe, _, settings = _licensed_guard(tmp_path)
    settings.auto_create_schema = True
    probe.devices = []
    app = create_app(settings=settings, portable_guard=guard)
    with TestClient(app) as client:
        for path in (
            "/health/live",
            "/health",
            "/api/v1/runtime/status",
            "/api/v1/runtime/mode",
            "/api/v1/diagnostics",
        ):
            response = client.get(path)
            assert response.status_code in {200, 503}, (path, response.text)
            if path != "/health" and path != "/api/v1/diagnostics":
                assert response.status_code == 200, (path, response.text)

        for method, path in (
            ("post", "/api/v1/boot-sessions"),
            ("get", "/api/v1/meetings"),
            ("get", "/api/v1/people"),
            ("get", "/api/v1/processing-tasks"),
            ("post", "/api/v1/voice-qa/sessions"),
        ):
            response = getattr(client, method)(path)
            assert response.status_code == 503, (path, response.text)
            assert response.json()["error"]["code"] == "USB_NOT_FOUND"

        assert not app.state.boot_sessions.has_active_session("worker")
        assert not app.state.boot_sessions.has_active_session("client")


def test_licensed_api_requires_worker_and_client_boot_exchange(tmp_path: Path) -> None:
    from fastapi.testclient import TestClient

    from app.main import create_app

    guard, _, _, settings = _licensed_guard(tmp_path)
    settings.auto_create_schema = True
    validate_calls = 0
    original_validate = guard.validate_now

    def counted_validate():
        nonlocal validate_calls
        validate_calls += 1
        return original_validate()

    guard.validate_now = counted_validate  # type: ignore[method-assign]
    app = create_app(settings=settings, portable_guard=guard)
    with TestClient(app) as client:
        startup_validations = validate_calls
        before_exchange = client.get("/api/v1/meetings")
        assert before_exchange.status_code == 401
        assert before_exchange.json()["error"]["code"] == "BOOT_SESSION_REQUIRED"

        issued = client.post("/api/v1/boot-sessions").json()["data"]
        worker = client.post(
            "/api/v1/boot-sessions/exchange",
            json={"component": "worker", "credential": issued["worker_credential"]},
        )
        assert worker.status_code == 200
        assert validate_calls == startup_validations + 1
        assert client.get("/ready").status_code == 200

        exchanged = client.post(
            "/api/v1/boot-sessions/exchange",
            json={"component": "client", "credential": issued["client_credential"]},
        )
        assert validate_calls == startup_validations + 1
        client_session = exchanged.json()["data"]["session_token"]
        meetings = client.get(
            "/api/v1/meetings",
            headers={"X-Boot-Session": client_session},
        )
        assert meetings.status_code == 200


def test_production_rejects_dev_local_mode() -> None:
    with pytest.raises(ValueError, match="require RUNTIME_MODE"):
        Settings(
            _env_file=None,
            environment="production",
            runtime_mode="dev_local",
            database_url="sqlite+aiosqlite:///:memory:",
            vector_dimensions=8,
        )


def test_staging_rejects_dev_local_mode() -> None:
    with pytest.raises(ValueError, match="require RUNTIME_MODE"):
        Settings(
            _env_file=None,
            environment="staging",
            runtime_mode="dev_local",
            database_url="sqlite+aiosqlite:///:memory:",
            vector_dimensions=8,
        )
