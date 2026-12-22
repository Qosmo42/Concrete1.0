from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path, PurePosixPath
from uuid import uuid4

from app.portable.errors import PortableAuthorizationError

PRODUCT_DIRECTORY = "KnowledgeVault"
DIRECTORY_LAYOUT = (
    "app/client",
    "app/server",
    "app/worker",
    "app/scripts",
    "license",
    "vault/data/audio",
    "vault/state",
    "vault/backups",
    "vault/exports",
    "vault/temp",
    "runtime/logs",
    "runtime/pids",
    "runtime/diagnostics",
)


def validate_relative_path(value: str) -> PurePosixPath:
    if (
        not value
        or "\\" in value
        or value.startswith("./")
        or value.endswith("/.")
        or "/./" in value
        or "//" in value
    ):
        raise ValueError("path must be a non-empty POSIX relative path")
    path = PurePosixPath(value)
    if path.is_absolute() or any(part in {"", ".", ".."} for part in path.parts):
        raise ValueError("absolute paths and path traversal are forbidden")
    if ":" in path.parts[0]:
        raise ValueError("drive-qualified paths are forbidden")
    return path


def resolve_relative(root: Path, relative: str) -> Path:
    path = validate_relative_path(relative)
    resolved_root = root.resolve()
    candidate = resolved_root.joinpath(*path.parts).resolve()
    try:
        candidate.relative_to(resolved_root)
    except ValueError as exc:
        raise ValueError("resolved path escapes portable root") from exc
    return candidate


@dataclass(frozen=True, slots=True)
class PortablePaths:
    mount_root: Path

    @property
    def product_root(self) -> Path:
        return self.mount_root.resolve() / PRODUCT_DIRECTORY

    @property
    def license_root(self) -> Path:
        return self.product_root / "license"

    @property
    def device_json(self) -> Path:
        return self.license_root / "device.json"

    @property
    def device_signature(self) -> Path:
        return self.license_root / "device.sig"

    @property
    def app_manifest(self) -> Path:
        return self.license_root / "app-manifest.json"

    @property
    def app_manifest_signature(self) -> Path:
        return self.license_root / "app-manifest.sig"

    @property
    def data_root(self) -> Path:
        return self.product_root / "vault"

    @property
    def audio_root(self) -> Path:
        return self.data_root / "data" / "audio"

    @property
    def temp_root(self) -> Path:
        return self.data_root / "temp"

    @property
    def state_root(self) -> Path:
        return self.data_root / "state"

    @property
    def backups_root(self) -> Path:
        return self.data_root / "backups"

    @property
    def exports_root(self) -> Path:
        return self.data_root / "exports"

    @property
    def logs_root(self) -> Path:
        return self.product_root / "runtime" / "logs"

    def resolve(self, relative: str) -> Path:
        return resolve_relative(self.product_root, relative)

    def ensure_layout(self) -> None:
        for relative in DIRECTORY_LAYOUT:
            self.resolve(relative).mkdir(parents=True, exist_ok=True)

    def assert_data_writable(self) -> None:
        probe_path = self.temp_root / f".write-probe-{uuid4().hex}"
        try:
            self.temp_root.mkdir(parents=True, exist_ok=True)
            with probe_path.open("xb") as stream:
                stream.write(b"portable-write-probe")
                stream.flush()
                os.fsync(stream.fileno())
        except OSError as exc:
            raise PortableAuthorizationError("USB_READ_ONLY") from exc
        finally:
            try:
                probe_path.unlink(missing_ok=True)
            except OSError:
                pass
