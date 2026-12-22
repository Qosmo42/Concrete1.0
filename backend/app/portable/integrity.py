from __future__ import annotations

import hashlib
import json
import re
from datetime import datetime
from pathlib import Path
from typing import Any

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey
from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator

from app.portable.canonical import canonical_json_bytes
from app.portable.crypto import verify_signature
from app.portable.errors import PortableAuthorizationError
from app.portable.paths import PortablePaths, resolve_relative, validate_relative_path

_TEXT_FILE_SUFFIXES = frozenset(
    {
        ".bat",
        ".cfg",
        ".cmd",
        ".conf",
        ".ini",
        ".json",
        ".pem",
        ".ps1",
        ".py",
        ".sh",
        ".toml",
        ".txt",
        ".yaml",
        ".yml",
    }
)
_PRIVATE_KEY_BLOCK = re.compile(
    r"-----BEGIN (?P<label>(?:[A-Z0-9 ]+ )?PRIVATE KEY)-----"
    r"\s+[A-Za-z0-9+/=\r\n]{32,}\s+"
    r"-----END (?P=label)-----",
    re.IGNORECASE | re.MULTILINE,
)
_HARDCODED_CLOUD_SECRET = re.compile(
    r"(?im)^\s*(?:ASR_API_KEY|MODEL_API_KEY|OPENAI_API_KEY|DASHSCOPE_API_KEY|"
    r"OSS_ACCESS_KEY_ID|OSS_ACCESS_KEY_SECRET|AWS_ACCESS_KEY_ID|"
    r"AWS_SECRET_ACCESS_KEY|SECURITY_TOKEN)\s*=\s*[\"']?([^\s#\"']+)"
)


class ManifestFile(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    path: str
    size: int = Field(ge=0)
    sha256: str = Field(pattern=r"^[0-9a-f]{64}$")

    @field_validator("path")
    @classmethod
    def valid_relative_path(cls, value: str) -> str:
        validate_relative_path(value)
        if value.startswith(("vault/", "runtime/", "license/")) or value.endswith(".env"):
            raise ValueError("mutable or sensitive paths cannot enter the fixed manifest")
        return value


class AppManifest(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    app_version: str = Field(min_length=1, max_length=64)
    build_number: str = Field(min_length=1, max_length=128)
    generated_at: datetime
    files: list[ManifestFile] = Field(min_length=1)

    @field_validator("generated_at")
    @classmethod
    def generated_at_requires_timezone(cls, value: datetime) -> datetime:
        if value.tzinfo is None or value.utcoffset() is None:
            raise ValueError("generated_at must include a timezone")
        return value

    @field_validator("files")
    @classmethod
    def unique_sorted_paths(cls, value: list[ManifestFile]) -> list[ManifestFile]:
        paths = [item.path for item in value]
        if paths != sorted(paths) or len(paths) != len(set(paths)):
            raise ValueError("manifest paths must be unique and sorted")
        return value

    def canonical_bytes(self) -> bytes:
        return canonical_json_bytes(self.model_dump(mode="json"))


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        while chunk := stream.read(1024 * 1024):
            digest.update(chunk)
    return digest.hexdigest()


def build_manifest(
    product_root: Path,
    *,
    app_version: str,
    build_number: str,
    generated_at: datetime,
    relative_files: list[str],
) -> AppManifest:
    entries: list[ManifestFile] = []
    for relative in sorted(set(relative_files)):
        path = resolve_relative(product_root, relative)
        if not path.is_file():
            raise FileNotFoundError(relative)
        entries.append(
            ManifestFile(path=relative, size=path.stat().st_size, sha256=sha256_file(path))
        )
    return AppManifest(
        app_version=app_version,
        build_number=build_number,
        generated_at=generated_at,
        files=entries,
    )


def discover_protected_files(product_root: Path) -> list[str]:
    """Include all shipped application files while rejecting secret-bearing artifacts."""

    app_root = resolve_relative(product_root, "app")
    discovered: list[str] = []
    if not app_root.is_dir():
        return discovered
    for path in app_root.rglob("*"):
        if not path.is_file():
            continue
        relative = path.relative_to(product_root).as_posix()
        lowered = path.name.casefold()
        if lowered == ".env" or path.suffix.casefold() in {".key", ".p12", ".pfx"}:
            raise ValueError(f"secret-bearing file is forbidden in portable app: {relative}")
        if path.suffix.casefold() in _TEXT_FILE_SUFFIXES:
            try:
                content = path.read_text(encoding="utf-8")
            except (OSError, UnicodeDecodeError) as exc:
                raise ValueError(
                    f"text release file cannot be safely inspected: {relative}"
                ) from exc
            if _PRIVATE_KEY_BLOCK.search(content):
                raise ValueError(f"private key material is forbidden in portable app: {relative}")
            for match in _HARDCODED_CLOUD_SECRET.finditer(content):
                assigned = match.group(1).strip()
                if assigned and assigned.casefold() not in {
                    "changeme",
                    "example",
                    "placeholder",
                    "redacted",
                } and not assigned.startswith(("$", "%", "{{", "${")):
                    raise ValueError(
                        f"hard-coded cloud credential is forbidden in portable app: {relative}"
                    )
        discovered.append(relative)
    return sorted(discovered)


def parse_manifest(raw: bytes) -> AppManifest:
    try:
        payload: Any = json.loads(raw)
        if not isinstance(payload, dict):
            raise ValueError("manifest root must be an object")
        manifest = AppManifest.model_validate(payload)
    except (UnicodeDecodeError, json.JSONDecodeError, ValidationError, ValueError) as exc:
        raise PortableAuthorizationError("APP_INTEGRITY_CHECK_FAILED") from exc
    if raw != manifest.canonical_bytes():
        raise PortableAuthorizationError("APP_INTEGRITY_CHECK_FAILED")
    return manifest


def verify_app_integrity(
    paths: PortablePaths,
    *,
    public_key: Ed25519PublicKey,
    required_executable: Path | None = None,
    expected_app_version: str | None = None,
    expected_build_number: str | None = None,
) -> AppManifest:
    if not paths.app_manifest.is_file() or not paths.app_manifest_signature.is_file():
        raise PortableAuthorizationError("APP_MANIFEST_MISSING")
    try:
        raw = paths.app_manifest.read_bytes()
        signature = paths.app_manifest_signature.read_text(encoding="ascii")
    except OSError as exc:
        raise PortableAuthorizationError("APP_MANIFEST_MISSING") from exc
    if not verify_signature(raw, signature, public_key):
        raise PortableAuthorizationError("APP_MANIFEST_SIGNATURE_INVALID")
    manifest = parse_manifest(raw)
    if (
        expected_app_version is not None
        and manifest.app_version != expected_app_version
    ) or (
        expected_build_number is not None
        and manifest.build_number != expected_build_number
    ):
        raise PortableAuthorizationError("APP_INTEGRITY_CHECK_FAILED")
    if required_executable is not None:
        try:
            required_relative = required_executable.resolve().relative_to(
                paths.product_root.resolve()
            ).as_posix()
        except ValueError as exc:
            raise PortableAuthorizationError("APP_NOT_ON_LICENSED_USB") from exc
        if required_relative not in {item.path for item in manifest.files}:
            raise PortableAuthorizationError("APP_INTEGRITY_CHECK_FAILED")
    try:
        for item in manifest.files:
            path = resolve_relative(paths.product_root, item.path)
            if (
                not path.is_file()
                or path.stat().st_size != item.size
                or sha256_file(path) != item.sha256
            ):
                raise PortableAuthorizationError("APP_INTEGRITY_CHECK_FAILED")
    except OSError as exc:
        raise PortableAuthorizationError("APP_INTEGRITY_CHECK_FAILED") from exc
    return manifest
