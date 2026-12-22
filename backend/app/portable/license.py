from __future__ import annotations

import hashlib
import json
from datetime import datetime
from pathlib import Path
from typing import Any
from uuid import UUID

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey
from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator

from app.portable.canonical import canonical_json_bytes
from app.portable.crypto import verify_signature
from app.portable.device import RemovableDevice, stable_device_instance
from app.portable.errors import PortableAuthorizationError
from app.portable.paths import PortablePaths


class DeviceLicense(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    license_id: UUID
    product_code: str = Field(min_length=1, max_length=128, pattern=r"^[A-Za-z0-9._-]+$")
    vault_id: UUID
    device_id: UUID
    hardware_fingerprint_hash: str = Field(pattern=r"^[0-9a-f]{64}$")
    format_version: int = Field(ge=1)
    license_version: int = Field(ge=1)
    issued_at: datetime
    minimum_app_version: str = Field(
        min_length=1,
        max_length=64,
        pattern=r"^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$",
    )
    features: dict[str, bool] = Field(default_factory=dict)

    @field_validator("issued_at")
    @classmethod
    def issued_at_requires_timezone(cls, value: datetime) -> datetime:
        if value.tzinfo is None or value.utcoffset() is None:
            raise ValueError("issued_at must include a timezone")
        return value

    def canonical_bytes(self) -> bytes:
        return canonical_json_bytes(self.model_dump(mode="json"))


_UNSUPPORTED_SERIALS = frozenset(
    {"", "0", "00000000", "UNKNOWN", "NONE", "N/A", "DEFAULT", "TO BE FILLED BY O.E.M."}
)


def _normalize_component(value: str | None) -> str:
    return "".join((value or "").strip().upper().split())


def hardware_fingerprint(device: RemovableDevice, *, device_id: UUID) -> str:
    serial = _normalize_component(device.disk_serial)
    vid = _normalize_component(device.vid)
    pid = _normalize_component(device.pid)
    instance = stable_device_instance(device.device_instance_id)
    if serial in _UNSUPPORTED_SERIALS or not vid or not pid or not instance:
        raise PortableAuthorizationError("USB_UNSUPPORTED_DEVICE")
    material = {
        "device_id": str(device_id).lower(),
        "device_instance_id": instance,
        "disk_serial": serial,
        "pid": pid,
        "vid": vid,
    }
    return hashlib.sha256(canonical_json_bytes(material)).hexdigest()


def parse_device_license(raw: bytes) -> DeviceLicense:
    try:
        payload: Any = json.loads(raw)
        if not isinstance(payload, dict):
            raise ValueError("license root must be an object")
        license_document = DeviceLicense.model_validate(payload)
    except (UnicodeDecodeError, json.JSONDecodeError, ValidationError, ValueError) as exc:
        raise PortableAuthorizationError("USB_LICENSE_INVALID") from exc
    if raw != license_document.canonical_bytes():
        raise PortableAuthorizationError("USB_LICENSE_INVALID")
    return license_document


def _is_within(path: Path, root: Path) -> bool:
    try:
        path.resolve().relative_to(root.resolve())
    except ValueError:
        return False
    return True


def _semantic_version_key(value: str) -> tuple[int, int, int, int, tuple[tuple[int, object], ...]]:
    core_and_pre = value.split("+", maxsplit=1)[0]
    core, separator, prerelease = core_and_pre.partition("-")
    major, minor, patch = (int(part) for part in core.split("."))
    prerelease_parts: tuple[tuple[int, object], ...] = tuple(
        (0, int(part)) if part.isdigit() else (1, part.casefold())
        for part in prerelease.split(".")
        if part
    )
    return major, minor, patch, 0 if separator else 1, prerelease_parts


def verify_device_license(
    device: RemovableDevice,
    *,
    public_key: Ed25519PublicKey,
    product_code: str,
    supported_format_version: int,
    app_version: str,
) -> tuple[DeviceLicense, PortablePaths]:
    if not device.present:
        raise PortableAuthorizationError("USB_NOT_FOUND")
    paths = PortablePaths(device.mount_root)
    if not paths.device_json.is_file() or not paths.device_signature.is_file():
        raise PortableAuthorizationError("USB_LICENSE_MISSING")
    try:
        raw = paths.device_json.read_bytes()
        signature = paths.device_signature.read_text(encoding="ascii")
    except OSError as exc:
        raise PortableAuthorizationError("USB_LICENSE_MISSING") from exc
    license_document = parse_device_license(raw)
    if license_document.format_version != supported_format_version:
        raise PortableAuthorizationError("USB_FORMAT_UNSUPPORTED")
    if license_document.product_code != product_code:
        raise PortableAuthorizationError("USB_LICENSE_INVALID")
    try:
        current_version = _semantic_version_key(app_version)
        minimum_version = _semantic_version_key(license_document.minimum_app_version)
    except ValueError as exc:
        raise PortableAuthorizationError("USB_LICENSE_INVALID") from exc
    if current_version < minimum_version:
        raise PortableAuthorizationError("USB_LICENSE_INVALID")
    if not verify_signature(raw, signature, public_key):
        raise PortableAuthorizationError("USB_SIGNATURE_INVALID")
    if device.device_type != "removable" or not _is_within(
        device.executable_path, paths.product_root
    ):
        raise PortableAuthorizationError("APP_NOT_ON_LICENSED_USB")
    if hardware_fingerprint(device, device_id=license_document.device_id) != (
        license_document.hardware_fingerprint_hash
    ):
        raise PortableAuthorizationError("USB_DEVICE_MISMATCH")
    if not device.writable:
        raise PortableAuthorizationError("USB_READ_ONLY")
    paths.assert_data_writable()
    return license_document, paths
