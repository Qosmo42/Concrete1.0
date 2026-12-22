from __future__ import annotations


class PortableAuthorizationError(Exception):
    """Safe portable-runtime failure carrying only a documented error code."""

    _MESSAGES = {
        "USB_NOT_FOUND": "Licensed removable device was not found.",
        "USB_LICENSE_MISSING": "USB license files are incomplete.",
        "USB_LICENSE_INVALID": "USB license document is invalid.",
        "USB_SIGNATURE_INVALID": "USB license signature is invalid.",
        "USB_DEVICE_MISMATCH": "USB hardware does not match the license.",
        "USB_UNSUPPORTED_DEVICE": "USB device cannot provide a stable identity.",
        "APP_NOT_ON_LICENSED_USB": "Application is not running from the licensed USB.",
        "USB_READ_ONLY": "Licensed USB data directory is not writable.",
        "USB_FORMAT_UNSUPPORTED": "USB license format is not supported.",
        "APP_MANIFEST_MISSING": "Application integrity manifest is incomplete.",
        "APP_MANIFEST_SIGNATURE_INVALID": "Application manifest signature is invalid.",
        "APP_INTEGRITY_CHECK_FAILED": "Application integrity verification failed.",
        "BOOT_SESSION_REQUIRED": "A local boot session is required.",
        "BOOT_SESSION_INVALID": "The boot session credential is invalid.",
        "BOOT_SESSION_EXPIRED": "The boot session credential has expired.",
        "BOOT_SESSION_REPLAYED": "The one-time boot credential was already used.",
    }

    def __init__(self, code: str) -> None:
        if code not in self._MESSAGES:
            raise ValueError(f"unsupported portable authorization error code: {code}")
        self.code = code
        self.safe_message = self._MESSAGES[code]
        super().__init__(self.safe_message)
