from __future__ import annotations

from datetime import UTC, datetime
from pathlib import Path
from uuid import uuid4

import pytest
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

from app.portable import provisioning as provisioning_module
from app.portable.device import RemovableDevice
from app.portable.errors import PortableAuthorizationError
from app.portable.license import hardware_fingerprint, verify_device_license
from app.portable.provisioning import provision_device_license, provision_report


def _device(root: Path, *, serial: str = "SIM-DISK-001") -> RemovableDevice:
    executable = root / "KnowledgeVault" / "app" / "server" / "api.exe"
    executable.parent.mkdir(parents=True, exist_ok=True)
    executable.write_bytes(b"portable-api")
    return RemovableDevice(
        device_type="removable",
        mount_root=root,
        disk_serial=serial,
        vid="1234",
        pid="5678",
        device_instance_id=r"USB\VID_1234&PID_5678\STABLE&0&CHANGING",
        writable=True,
        present=True,
        executable_path=executable,
    )


def test_provisioning_requires_confirmation_is_atomic_and_round_trips(tmp_path: Path) -> None:
    device = _device(tmp_path / "usb")
    private_key = Ed25519PrivateKey.generate()
    with pytest.raises(ValueError, match="confirmation"):
        provision_device_license(
            device,
            private_key=private_key,
            product_code="knowledge-vault",
            vault_id=uuid4(),
            minimum_app_version="0.1.0",
            features={},
            confirmed=False,
        )

    document, paths = provision_device_license(
        device,
        private_key=private_key,
        product_code="knowledge-vault",
        vault_id=uuid4(),
        minimum_app_version="0.1.0",
        features={"meeting": True},
        confirmed=True,
        issued_at=datetime(2026, 8, 12, tzinfo=UTC),
    )
    verified, _ = verify_device_license(
        device,
        public_key=private_key.public_key(),
        product_code="knowledge-vault",
        supported_format_version=1,
        app_version="0.1.0",
    )
    assert verified == document
    assert paths.device_json.read_bytes() == document.canonical_bytes()
    assert not list(paths.license_root.glob(".provision-*"))
    report = provision_report(document, paths)
    assert "signature" not in report
    assert "fingerprint" not in report
    assert "serial" not in report
    assert "license_id" not in report
    assert "vault_id" not in report

    with pytest.raises(FileExistsError):
        provision_device_license(
            device,
            private_key=private_key,
            product_code="knowledge-vault",
            vault_id=uuid4(),
            minimum_app_version="0.1.0",
            features={},
            confirmed=True,
        )


def test_unstable_serial_is_rejected(tmp_path: Path) -> None:
    with pytest.raises(Exception) as captured:
        provision_device_license(
            _device(tmp_path / "usb", serial="UNKNOWN"),
            private_key=Ed25519PrivateKey.generate(),
            product_code="knowledge-vault",
            vault_id=uuid4(),
            minimum_app_version="0.1.0",
            features={},
            confirmed=True,
        )
    assert getattr(captured.value, "code", None) == "USB_UNSUPPORTED_DEVICE"


def test_fingerprint_is_independent_from_mount_path(tmp_path: Path) -> None:
    device_id = uuid4()
    first = _device(tmp_path / "drive-e")
    second = _device(tmp_path / "drive-f")
    assert hardware_fingerprint(first, device_id=device_id) == hardware_fingerprint(
        second,
        device_id=device_id,
    )


def test_valid_license_is_rejected_when_hardware_fingerprint_changes(tmp_path: Path) -> None:
    original = _device(tmp_path / "usb", serial="SIM-DISK-001")
    key = Ed25519PrivateKey.generate()
    provision_device_license(
        original,
        private_key=key,
        product_code="knowledge-vault",
        vault_id=uuid4(),
        minimum_app_version="0.1.0",
        features={},
        confirmed=True,
    )
    replaced_device = _device(tmp_path / "usb", serial="SIM-DISK-OTHER")

    with pytest.raises(PortableAuthorizationError) as captured:
        verify_device_license(
            replaced_device,
            public_key=key.public_key(),
            product_code="knowledge-vault",
            supported_format_version=1,
            app_version="0.1.0",
        )

    assert captured.value.code == "USB_DEVICE_MISMATCH"


@pytest.mark.parametrize(
    ("case", "expected_code"),
    [
        ("missing", "USB_LICENSE_MISSING"),
        ("invalid_json", "USB_LICENSE_INVALID"),
        ("bad_signature", "USB_SIGNATURE_INVALID"),
        ("unsupported_format", "USB_FORMAT_UNSUPPORTED"),
        ("read_only", "USB_READ_ONLY"),
    ],
)
def test_license_failure_codes(tmp_path: Path, case: str, expected_code: str) -> None:
    device = _device(tmp_path / case)
    key = Ed25519PrivateKey.generate()
    document, paths = provision_device_license(
        device,
        private_key=key,
        product_code="knowledge-vault",
        vault_id=uuid4(),
        minimum_app_version="0.1.0",
        features={},
        confirmed=True,
    )
    supported_version = 1
    if case == "missing":
        paths.device_signature.unlink()
    elif case == "invalid_json":
        paths.device_json.write_bytes(b"{}")
    elif case == "bad_signature":
        paths.device_signature.write_text("not-base64", encoding="ascii")
    elif case == "unsupported_format":
        supported_version = document.format_version + 1
    elif case == "read_only":
        device = RemovableDevice(
            device_type=device.device_type,
            mount_root=device.mount_root,
            disk_serial=device.disk_serial,
            vid=device.vid,
            pid=device.pid,
            device_instance_id=device.device_instance_id,
            writable=False,
            present=True,
            executable_path=device.executable_path,
        )

    with pytest.raises(PortableAuthorizationError) as captured:
        verify_device_license(
            device,
            public_key=key.public_key(),
            product_code="knowledge-vault",
            supported_format_version=supported_version,
            app_version="0.1.0",
        )
    assert captured.value.code == expected_code


def test_first_time_provisioning_rolls_back_if_second_install_fails(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    device = _device(tmp_path / "usb")
    real_replace = provisioning_module.os.replace
    install_calls = 0

    def fail_second_install(source: Path, destination: Path) -> None:
        nonlocal install_calls
        if destination.name in {"device.json", "device.sig"}:
            install_calls += 1
            if install_calls == 2:
                raise OSError("simulated write failure")
        real_replace(source, destination)

    monkeypatch.setattr(provisioning_module.os, "replace", fail_second_install)
    with pytest.raises(OSError, match="simulated write failure"):
        provision_device_license(
            device,
            private_key=Ed25519PrivateKey.generate(),
            product_code="knowledge-vault",
            vault_id=uuid4(),
            minimum_app_version="0.1.0",
            features={},
            confirmed=True,
        )
    paths = provisioning_module.PortablePaths(device.mount_root)
    assert not paths.device_json.exists()
    assert not paths.device_signature.exists()
    assert not list(paths.license_root.glob(".provision-*"))


def test_prerelease_does_not_satisfy_minimum_final_version(tmp_path: Path) -> None:
    device = _device(tmp_path / "usb")
    key = Ed25519PrivateKey.generate()
    provision_device_license(
        device,
        private_key=key,
        product_code="knowledge-vault",
        vault_id=uuid4(),
        minimum_app_version="0.1.0",
        features={},
        confirmed=True,
    )
    with pytest.raises(PortableAuthorizationError) as captured:
        verify_device_license(
            device,
            public_key=key.public_key(),
            product_code="knowledge-vault",
            supported_format_version=1,
            app_version="0.1.0-beta.1",
        )
    assert captured.value.code == "USB_LICENSE_INVALID"
