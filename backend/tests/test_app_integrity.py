from __future__ import annotations

import json
from datetime import UTC, datetime
from pathlib import Path

import pytest
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

from app.cli.generate_app_manifest import main as generate_manifest
from app.portable.crypto import load_private_key, load_public_key, sign_bytes
from app.portable.errors import PortableAuthorizationError
from app.portable.integrity import (
    build_manifest,
    discover_protected_files,
    verify_app_integrity,
)
from app.portable.paths import PortablePaths


def _write_manifest(paths: PortablePaths, key: Ed25519PrivateKey) -> Path:
    executable = paths.product_root / "app" / "server" / "api.exe"
    executable.parent.mkdir(parents=True, exist_ok=True)
    executable.write_bytes(b"trusted-api")
    paths.license_root.mkdir(parents=True, exist_ok=True)
    manifest = build_manifest(
        paths.product_root,
        app_version="0.1.0",
        build_number="build-1",
        generated_at=datetime(2026, 8, 12, tzinfo=UTC),
        relative_files=["app/server/api.exe"],
    )
    raw = manifest.canonical_bytes()
    paths.app_manifest.write_bytes(raw)
    paths.app_manifest_signature.write_text(sign_bytes(raw, key), encoding="ascii")
    return executable


def test_raw_ed25519_keys_preserve_boundary_whitespace_bytes(tmp_path: Path) -> None:
    private_raw = b"\x20" + bytes(range(1, 31)) + b"\x0a"
    private_path = tmp_path / "release.key"
    public_path = tmp_path / "release.pub"
    private_path.write_bytes(private_raw)
    private_key = Ed25519PrivateKey.from_private_bytes(private_raw)
    public_raw = private_key.public_key().public_bytes_raw()
    public_path.write_bytes(public_raw)

    assert load_private_key(private_path).private_bytes_raw() == private_raw
    assert load_public_key(public_path).public_bytes_raw() == public_raw


def test_manifest_signature_and_file_hash_are_verified(tmp_path: Path) -> None:
    paths = PortablePaths(tmp_path / "usb")
    key = Ed25519PrivateKey.generate()
    executable = _write_manifest(paths, key)
    verified = verify_app_integrity(
        paths,
        public_key=key.public_key(),
        required_executable=executable,
    )
    assert verified.files[0].path == "app/server/api.exe"

    executable.write_bytes(b"modified-api")
    with pytest.raises(PortableAuthorizationError) as captured:
        verify_app_integrity(paths, public_key=key.public_key())
    assert captured.value.code == "APP_INTEGRITY_CHECK_FAILED"


def test_manifest_tampering_and_missing_manifest_have_distinct_codes(tmp_path: Path) -> None:
    paths = PortablePaths(tmp_path / "usb")
    key = Ed25519PrivateKey.generate()
    _write_manifest(paths, key)
    paths.app_manifest.write_bytes(paths.app_manifest.read_bytes() + b" ")
    with pytest.raises(PortableAuthorizationError) as captured:
        verify_app_integrity(paths, public_key=key.public_key())
    assert captured.value.code == "APP_MANIFEST_SIGNATURE_INVALID"

    paths.app_manifest.unlink()
    with pytest.raises(PortableAuthorizationError) as captured:
        verify_app_integrity(paths, public_key=key.public_key())
    assert captured.value.code == "APP_MANIFEST_MISSING"


def test_release_discovery_rejects_hardcoded_cloud_credentials(tmp_path: Path) -> None:
    product_root = tmp_path / "KnowledgeVault"
    script = product_root / "app" / "scripts" / "start.ps1"
    script.parent.mkdir(parents=True)
    script.write_text("ASR_API_KEY=real-cloud-secret\n", encoding="utf-8")
    with pytest.raises(ValueError, match="cloud credential"):
        discover_protected_files(product_root)


def test_release_discovery_allows_public_pem_but_rejects_private_pem(
    tmp_path: Path,
) -> None:
    product_root = tmp_path / "KnowledgeVault"
    config = product_root / "app" / "server" / "config"
    config.mkdir(parents=True)
    public_key = config / "device-public.pem"
    public_key.write_text(
        "-----BEGIN PUBLIC KEY-----\npublic-material\n-----END PUBLIC KEY-----\n",
        encoding="utf-8",
    )

    assert "app/server/config/device-public.pem" in discover_protected_files(product_root)

    private_key = config / "release-private.pem"
    private_key.write_text(
        "-----BEGIN ED25519 PRIVATE KEY-----\n"
        + ("A" * 64)
        + "\n"
        "-----END ED25519 PRIVATE KEY-----\n",
        encoding="utf-8",
    )
    with pytest.raises(ValueError, match="private key material"):
        discover_protected_files(product_root)


def test_manifest_version_or_build_mismatch_is_rejected(tmp_path: Path) -> None:
    paths = PortablePaths(tmp_path / "usb")
    key = Ed25519PrivateKey.generate()
    executable = _write_manifest(paths, key)
    with pytest.raises(PortableAuthorizationError) as captured:
        verify_app_integrity(
            paths,
            public_key=key.public_key(),
            required_executable=executable,
            expected_app_version="0.1.0",
            expected_build_number="different-build",
        )
    assert captured.value.code == "APP_INTEGRITY_CHECK_FAILED"


def test_manifest_generator_enforces_d15_package_list(tmp_path: Path) -> None:
    paths = PortablePaths(tmp_path / "usb")
    files = (
        "app/client/client.exe",
        "app/server/api.exe",
        "app/server/migrations/0013.py",
        "app/worker/worker.exe",
        "app/scripts/start-portable.ps1",
        "app/scripts/stop-portable.ps1",
        "app/scripts/ready-portable.ps1",
        "app/server/.env.production.example",
    )
    for relative in files:
        target = paths.product_root.joinpath(*relative.split("/"))
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(b"release-placeholder")
    release_key = Ed25519PrivateKey.generate()
    device_key = Ed25519PrivateKey.generate()
    release_key_path = tmp_path / "release.key"
    device_public_path = tmp_path / "device.pub"
    release_key_path.write_bytes(release_key.private_bytes_raw())
    device_public_path.write_bytes(device_key.public_key().public_bytes_raw())
    package_list = tmp_path / "d15-package-files.json"
    package_list.write_text(
        json.dumps(
            {
                "format_version": 1,
                "app_version": "0.1.0",
                "build_number": "20260814.1",
                "required_patterns": list(files),
            }
        ),
        encoding="utf-8",
    )

    generate_manifest(
        [
            "--mount-root",
            str(paths.mount_root),
            "--release-private-key",
            str(release_key_path),
            "--device-public-key",
            str(device_public_path),
            "--package-list",
            str(package_list),
        ]
    )
    verified = verify_app_integrity(paths, public_key=release_key.public_key())
    assert verified.app_version == "0.1.0"
    assert verified.build_number == "20260814.1"
    assert {item.path for item in verified.files} == set(files)
