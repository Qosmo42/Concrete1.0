from __future__ import annotations

import sys
import threading
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from uuid import UUID

from app.core.config import Settings
from app.portable.crypto import load_public_key, public_key_bytes
from app.portable.device import RemovableDeviceProbe, WindowsRemovableDeviceProbe
from app.portable.errors import PortableAuthorizationError
from app.portable.integrity import verify_app_integrity
from app.portable.license import DeviceLicense, verify_device_license
from app.portable.paths import PortablePaths


@dataclass(frozen=True, slots=True)
class AuthorizationSnapshot:
    authorized: bool
    mode: str
    checked_at: datetime
    error_code: str | None = None
    device_id: str | None = None
    vault_id: str | None = None


class PortableRuntimeGuard:
    """Fail-closed API/worker USB authorization with same-device recovery."""

    def __init__(
        self,
        *,
        settings: Settings,
        probe: RemovableDeviceProbe,
        executable_path: Path | None = None,
    ) -> None:
        self.settings = settings
        self.probe = probe
        self.executable_path = (executable_path or Path(sys.argv[0])).resolve()
        self._lock = threading.RLock()
        self._licensed_device_id: str | None = None
        self._snapshot = AuthorizationSnapshot(
            authorized=settings.runtime_mode == "dev_local",
            mode=settings.runtime_mode,
            checked_at=datetime.now(UTC),
        )
        self._paths: PortablePaths | None = None

    @property
    def snapshot(self) -> AuthorizationSnapshot:
        with self._lock:
            return self._snapshot

    @property
    def paths(self) -> PortablePaths | None:
        with self._lock:
            return self._paths

    def _set_failure(self, code: str) -> None:
        with self._lock:
            self._snapshot = AuthorizationSnapshot(
                authorized=False,
                mode=self.settings.runtime_mode,
                checked_at=datetime.now(UTC),
                error_code=code,
                device_id=self._licensed_device_id,
            )
            self._paths = None

    def validate_now(self) -> AuthorizationSnapshot:
        if self.settings.runtime_mode == "dev_local":
            snapshot = AuthorizationSnapshot(
                authorized=True,
                mode="dev_local",
                checked_at=datetime.now(UTC),
            )
            with self._lock:
                self._snapshot = snapshot
            return snapshot

        license_key_path = self.settings.usb_license_public_key_path
        manifest_key_path = self.settings.app_manifest_public_key_path
        if license_key_path is None or manifest_key_path is None:
            self._set_failure("USB_LICENSE_INVALID")
            raise PortableAuthorizationError("USB_LICENSE_INVALID")

        try:
            devices = self.probe.enumerate_devices(executable_path=self.executable_path)
            candidates = [item for item in devices if item.present]
            if not candidates:
                raise PortableAuthorizationError("USB_NOT_FOUND")
            license_key = load_public_key(license_key_path)
            manifest_key = load_public_key(manifest_key_path)
            if public_key_bytes(license_key) == public_key_bytes(manifest_key):
                raise PortableAuthorizationError("APP_MANIFEST_SIGNATURE_INVALID")
            successful: tuple[DeviceLicense, PortablePaths] | None = None
            failures: list[PortableAuthorizationError] = []
            for device in candidates:
                try:
                    license_document, paths = verify_device_license(
                        device,
                        public_key=license_key,
                        product_code=self.settings.usb_product_code,
                        supported_format_version=self.settings.usb_supported_format_version,
                        app_version=self.settings.app_version,
                    )
                    verify_app_integrity(
                        paths,
                        public_key=manifest_key,
                        required_executable=device.executable_path,
                        expected_app_version=self.settings.app_version,
                        expected_build_number=self.settings.build_sha,
                    )
                    if (
                        self._licensed_device_id is not None
                        and str(license_document.device_id) != self._licensed_device_id
                    ):
                        raise PortableAuthorizationError("USB_DEVICE_MISMATCH")
                    if (
                        self.settings.vault_device_id is not None
                        and license_document.device_id != self.settings.vault_device_id
                    ):
                        raise PortableAuthorizationError("USB_DEVICE_MISMATCH")
                    successful = (license_document, paths)
                    break
                except PortableAuthorizationError as exc:
                    failures.append(exc)
            if successful is None:
                raise failures[0] if failures else PortableAuthorizationError("USB_NOT_FOUND")
        except PortableAuthorizationError as exc:
            self._set_failure(exc.code)
            raise
        except (OSError, ValueError) as exc:
            self._set_failure("USB_LICENSE_INVALID")
            raise PortableAuthorizationError("USB_LICENSE_INVALID") from exc

        license_document, paths = successful
        device_id = str(license_document.device_id)
        snapshot = AuthorizationSnapshot(
            authorized=True,
            mode="usb_license",
            checked_at=datetime.now(UTC),
            device_id=device_id,
            vault_id=str(license_document.vault_id),
        )
        with self._lock:
            if self._licensed_device_id is None:
                self._licensed_device_id = device_id
            self._snapshot = snapshot
            self._paths = paths
        return snapshot

    def require_authorized(self) -> None:
        snapshot = self.snapshot
        if not snapshot.authorized:
            raise PortableAuthorizationError(snapshot.error_code or "USB_NOT_FOUND")

    def apply_storage_paths(self) -> None:
        """Switch mutable storage only after authorization; never fall back in USB mode."""

        if self.settings.runtime_mode != "usb_license":
            return
        paths = self.paths
        if paths is None:
            raise PortableAuthorizationError("USB_NOT_FOUND")
        self.settings.audio_storage_root = paths.audio_root
        self.settings.audio_temp_root = paths.temp_root
        self.settings.runtime_logs_root = paths.logs_root
        self.settings.vault_storage_root = paths.data_root
        self.settings.voice_qa_state_root = paths.state_root
        self.settings.backup_storage_root = paths.backups_root
        self.settings.export_storage_root = paths.exports_root
        if self.snapshot.device_id is None:
            raise PortableAuthorizationError("USB_DEVICE_MISMATCH")
        self.settings.vault_device_id = UUID(self.snapshot.device_id)


def build_runtime_guard(
    settings: Settings,
    *,
    probe: RemovableDeviceProbe | None = None,
    executable_path: Path | None = None,
) -> PortableRuntimeGuard:
    return PortableRuntimeGuard(
        settings=settings,
        probe=probe or WindowsRemovableDeviceProbe(),
        executable_path=executable_path,
    )
