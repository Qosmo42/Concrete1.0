from __future__ import annotations

import os
import shutil
from contextlib import suppress
from datetime import UTC, datetime
from pathlib import Path
from uuid import UUID, uuid4

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

from app.portable.crypto import sign_bytes, verify_signature
from app.portable.device import RemovableDevice
from app.portable.errors import PortableAuthorizationError
from app.portable.license import DeviceLicense, hardware_fingerprint, parse_device_license
from app.portable.paths import PortablePaths


def _flush_directory(path: Path) -> None:
    if os.name == "nt":
        return
    descriptor = os.open(path, os.O_RDONLY)
    try:
        os.fsync(descriptor)
    finally:
        os.close(descriptor)


def _write_durable(path: Path, content: bytes) -> None:
    with path.open("xb") as stream:
        stream.write(content)
        stream.flush()
        os.fsync(stream.fileno())


def provision_device_license(
    device: RemovableDevice,
    *,
    private_key: Ed25519PrivateKey,
    product_code: str,
    vault_id: UUID,
    minimum_app_version: str,
    features: dict[str, bool],
    confirmed: bool,
    replace_existing: bool = False,
    issued_at: datetime | None = None,
) -> tuple[DeviceLicense, PortablePaths]:
    if not confirmed:
        raise ValueError("explicit second confirmation is required")
    if device.device_type != "removable" or not device.present:
        raise PortableAuthorizationError("USB_NOT_FOUND")
    if not device.writable:
        raise PortableAuthorizationError("USB_READ_ONLY")

    device_id = uuid4()
    fingerprint = hardware_fingerprint(device, device_id=device_id)
    paths = PortablePaths(device.mount_root)
    paths.ensure_layout()
    if (paths.device_json.exists() or paths.device_signature.exists()) and not replace_existing:
        raise FileExistsError("target device is already provisioned")

    document = DeviceLicense(
        license_id=uuid4(),
        product_code=product_code,
        vault_id=vault_id,
        device_id=device_id,
        hardware_fingerprint_hash=fingerprint,
        format_version=1,
        license_version=1,
        issued_at=issued_at or datetime.now(UTC),
        minimum_app_version=minimum_app_version,
        features=features,
    )
    raw = document.canonical_bytes()
    signature = sign_bytes(raw, private_key).encode("ascii")
    transaction = paths.license_root / f".provision-{uuid4().hex}"
    backup = paths.license_root / f".backup-{uuid4().hex}"
    transaction.mkdir(parents=False, exist_ok=False)
    installed: list[Path] = []
    moved_to_backup: list[tuple[Path, Path]] = []
    try:
        staged_json = transaction / "device.json"
        staged_signature = transaction / "device.sig"
        _write_durable(staged_json, raw)
        _write_durable(staged_signature, signature)
        parsed = parse_device_license(staged_json.read_bytes())
        if parsed != document or not verify_signature(
            staged_json.read_bytes(),
            staged_signature.read_text(encoding="ascii"),
            private_key.public_key(),
        ):
            raise PortableAuthorizationError("USB_SIGNATURE_INVALID")

        if replace_existing:
            backup.mkdir(parents=False, exist_ok=False)
            for destination in (paths.device_json, paths.device_signature):
                if destination.exists():
                    backup_path = backup / destination.name
                    os.replace(destination, backup_path)
                    moved_to_backup.append((backup_path, destination))
        for source, destination in (
            (staged_json, paths.device_json),
            (staged_signature, paths.device_signature),
        ):
            os.replace(source, destination)
            installed.append(destination)
        _flush_directory(paths.license_root)

        reread = parse_device_license(paths.device_json.read_bytes())
        if reread != document or not verify_signature(
            paths.device_json.read_bytes(),
            paths.device_signature.read_text(encoding="ascii"),
            private_key.public_key(),
        ):
            raise PortableAuthorizationError("USB_SIGNATURE_INVALID")
    except Exception:
        for destination in installed:
            with suppress(OSError):
                destination.unlink()
        for backup_path, destination in moved_to_backup:
            with suppress(OSError):
                os.replace(backup_path, destination)
        raise
    finally:
        shutil.rmtree(transaction, ignore_errors=True)
        shutil.rmtree(backup, ignore_errors=True)
    return document, paths


def provision_report(document: DeviceLicense, paths: PortablePaths) -> dict[str, object]:
    """Return only non-secret provisioning metadata; no signature or hardware values."""

    return {
        "status": "provisioned",
        "license_id_hint": f"{str(document.license_id)[:8]}...",
        "vault_id_hint": f"{str(document.vault_id)[:8]}...",
        "device_id_hint": f"{str(document.device_id)[:8]}...",
        "product_code": document.product_code,
        "format_version": document.format_version,
        "license_root": f"{paths.product_root.name}/license",
    }
