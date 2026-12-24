"""The system keyring, behind the seven methods every Deciplain caller already uses.

- Linux: the Secret Service (KDE Wallet, GNOME Keyring) over D-Bus, unchanged.
- Windows: Windows Credential Manager (generic credentials, this user on this computer, protected by Windows for the
  signed-in user; never roaming).
- macOS: the user's login Keychain (generic passwords).
- Anything else: every keyring use reports the keyring as unavailable.

The same guarantees hold everywhere: a secret is passed only in memory (never in argv, the environment, a log or a
plaintext file), a provider key is bound to the state folder and to the provider address it was stored for, there is
no plaintext fallback, and a failure is KeyringUnavailableError (fail closed). Labels match the Linux ones
("Luna/Sol Trusted Device", "Luna/Sol Provider Credential")."""
from __future__ import annotations

import base64
import hashlib
import os
import re
import time
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from backend.kde_keyring import (
    KEYRING_APP_ID,
    KEYRING_SCHEMA_ID,
    FreedesktopSecretServiceKeyring,
    KeyringEntryMeta,
    KeyringUnavailableError,
    _item_attributes,
    _provider_credential_attributes,
)
from backend.platform_support import LINUX, MACOS, PLATFORM_NAMES, WINDOWS, host_platform

_SAFE_KEY = re.compile(r"^[A-Za-z0-9_.:-]{1,128}$")


def item_address(attrs: Dict[str, str]) -> Tuple[str, str]:
    """(service, account) naming one keyring item, from the identity attributes the Linux keyring searches by: schema,
    state folder and device id, or provider and provider address. The address is hashed in, so a key stored for one
    provider address is never found for another."""
    service = f"{KEYRING_APP_ID}/{attrs['schema']}/{attrs['state_root_sha256']}"
    if attrs["schema"] == KEYRING_SCHEMA_ID:
        key = attrs["device_id"]
        account = key if _SAFE_KEY.match(key) else "h-" + hashlib.sha256(key.encode("utf-8")).hexdigest()[:40]
    else:
        account = attrs["provider"]
        if "endpoint_origin" in attrs:
            account += "@" + hashlib.sha256(attrs["endpoint_origin"].encode("utf-8")).hexdigest()[:32]
    return service, account


class _NativeKeyring:
    """The seven keyring methods over four primitives a native store provides (put, get, list, delete)."""

    store_name = "the credential store"

    # -- primitives, implemented per system
    def _put(self, service: str, account: str, secret: bytes, *, label: str, comment: str) -> None:
        raise NotImplementedError

    def _get(self, service: str, account: str) -> Optional[bytes]:
        raise NotImplementedError

    def _list(self, service: str) -> List[Tuple[str, str, str]]:  # (account, label, comment)
        raise NotImplementedError

    def _delete(self, service: str, account: str) -> bool:
        raise NotImplementedError

    def _call(self, code: str, fn, *args, **kwargs):
        try:
            return fn(*args, **kwargs)
        except (KeyringUnavailableError, ValueError, TypeError):
            raise
        except Exception as exc:  # any failure of the native store fails closed
            raise KeyringUnavailableError(f"{code}: {self.store_name} refused the operation ({exc}).") from exc

    # -- trusted device keys
    def store_device_private_key(self, *, state_root: Path, device_id: str, device_label: str,
                                 private_key_bytes: bytes, created_at_epoch: Optional[float] = None) -> None:
        if len(private_key_bytes) != 32:
            raise ValueError("Ed25519 private key seed must be exactly 32 bytes.")
        now = float(created_at_epoch) if created_at_epoch is not None else time.time()
        attrs = _item_attributes(state_root, device_id, created_at_epoch=now)
        service, account = item_address(attrs)
        encoded = bytearray(base64.urlsafe_b64encode(private_key_bytes))
        try:
            self._call("KEYRING_STORE_FAILED", self._put, service, account, bytes(encoded),
                       label=f"Luna/Sol Trusted Device ({device_label[:64]} · {device_id})",
                       comment=f"created_at_epoch={int(now)};device_id={device_id}")
        finally:
            for i in range(len(encoded)):
                encoded[i] = 0

    def load_device_private_key(self, *, state_root: Path, device_id: str) -> Optional[bytes]:
        service, account = item_address(_item_attributes(state_root, device_id))
        raw = self._call("KEYRING_LOAD_FAILED", self._get, service, account)
        if raw is None:
            return None
        try:
            decoded = base64.urlsafe_b64decode(raw)
        except Exception as exc:
            raise KeyringUnavailableError("KEYRING_CORRUPT_KEY: stored device key is not readable.") from exc
        if len(decoded) != 32:
            raise KeyringUnavailableError("KEYRING_CORRUPT_KEY: stored device key has invalid length.")
        return decoded

    def list_device_entries(self, *, state_root: Path) -> List[KeyringEntryMeta]:
        attrs = _item_attributes(state_root, "x")
        service, _ = item_address(attrs)
        out: List[KeyringEntryMeta] = []
        for _account, label, comment in self._call("KEYRING_LIST_FAILED", self._list, service):
            fields = dict(part.split("=", 1) for part in comment.split(";") if "=" in part)
            did = fields.get("device_id", "")
            if not did:
                continue
            try:
                created = float(fields.get("created_at_epoch") or 0.0)
            except ValueError:
                created = 0.0
            out.append(KeyringEntryMeta(device_id=did, state_root_sha256=attrs["state_root_sha256"],
                                        created_at_epoch=created, label=label))
        return out

    def delete_device_private_key(self, *, state_root: Path, device_id: str) -> bool:
        service, account = item_address(_item_attributes(state_root, device_id))
        return bool(self._call("KEYRING_DELETE_FAILED", self._delete, service, account))

    # -- provider keys
    def store_provider_credential(self, *, state_root: Path, provider: str, endpoint_origin: Optional[str] = None,
                                  secret_value: str) -> None:
        clean = str(secret_value or "").strip()
        if not clean:
            raise ValueError("Provider credential cannot be empty.")
        attrs = _provider_credential_attributes(state_root, provider, endpoint_origin)
        service, account = item_address(attrs)
        raw = bytearray(clean.encode("utf-8"))
        try:
            self._call("KEYRING_STORE_FAILED", self._put, service, account, bytes(raw),
                       label=f"Luna/Sol Provider Credential ({attrs['provider']})",
                       comment=f"provider={attrs['provider']}")
        finally:
            for i in range(len(raw)):
                raw[i] = 0

    def load_provider_credential(self, *, state_root: Path, provider: str,
                                 endpoint_origin: Optional[str] = None) -> Optional[str]:
        service, account = item_address(_provider_credential_attributes(state_root, provider, endpoint_origin))
        raw = self._call("KEYRING_LOAD_FAILED", self._get, service, account)
        if raw is None:
            return None
        try:
            val = raw.decode("utf-8", errors="strict").strip()
        except UnicodeDecodeError as exc:
            raise KeyringUnavailableError("KEYRING_LOAD_FAILED: stored provider credential is not readable.") from exc
        return val or None

    def delete_provider_credential(self, *, state_root: Path, provider: str,
                                   endpoint_origin: Optional[str] = None) -> bool:
        service, account = item_address(_provider_credential_attributes(state_root, provider, endpoint_origin))
        return bool(self._call("KEYRING_DELETE_FAILED", self._delete, service, account))


class WindowsCredentialManagerKeyring(_NativeKeyring):
    """Windows Credential Manager: one generic credential per item, target `<service>/<account>`."""

    store_name = "Windows Credential Manager"

    def __init__(self, native=None) -> None:
        if native is None:
            from backend.platform_support import _win32 as native  # noqa: N813
        self._n = native

    def _put(self, service, account, secret, *, label, comment):
        self._n.cred_write(f"{service}/{account}", secret, comment=comment, user_name=label)

    def _get(self, service, account):
        found = self._n.cred_read(f"{service}/{account}")
        return None if found is None else found[3]

    def _list(self, service):
        prefix = f"{service}/"
        return [(t[len(prefix):], user, comment) for t, comment, user in self._n.cred_list(prefix)
                if t.startswith(prefix)]

    def _delete(self, service, account):
        return self._n.cred_delete(f"{service}/{account}")


class MacKeychainKeyring(_NativeKeyring):
    """The macOS login Keychain: one generic password per item (service, account)."""

    store_name = "the macOS Keychain"

    def __init__(self, native=None) -> None:
        self._native = native

    def _kc(self):
        if self._native is None:
            from backend.platform_support import _macos

            self._native = _macos.keychain()
        return self._native

    def _put(self, service, account, secret, *, label, comment):
        self._kc().put(service, account, secret, label=label, comment=comment)

    def _get(self, service, account):
        return self._kc().get(service, account)

    def _list(self, service):
        return self._kc().list(service)

    def _delete(self, service, account):
        return self._kc().delete(service, account)


class _KeyringNotImplementedHere(FreedesktopSecretServiceKeyring):
    """Every operation fails the way an unavailable keyring does, with the reason."""

    def _open_dbus_session(self):  # every keyring call starts here
        raise KeyringUnavailableError(
            f"KEYRING_BACKEND_NOT_IMPLEMENTED: the {PLATFORM_NAMES[host_platform()]} credential store is not supported. "
            "No key was read or written."
        )


def default_keyring():
    plat = host_platform()
    if plat == LINUX:
        return FreedesktopSecretServiceKeyring()
    if plat == WINDOWS:
        return WindowsCredentialManagerKeyring()
    if plat == MACOS:
        return MacKeychainKeyring()
    return _KeyringNotImplementedHere()


def keyring_display_name(environ=None) -> str:
    """Short name of the credential store for the interface: the store Deciplain really uses on this system.
    On Linux the Secret Service provider follows the desktop (KDE Wallet on KDE, GNOME Keyring on GNOME-based
    desktops); when the desktop is unknown the generic "System keyring" is used. Never opens the store."""
    plat = host_platform()
    if plat == WINDOWS:
        return "Windows Credential Manager"
    if plat == MACOS:
        return "macOS Keychain"
    if plat == LINUX:
        env = os.environ if environ is None else environ
        desktop = ":".join(str(env.get(k) or "") for k in ("XDG_CURRENT_DESKTOP", "XDG_SESSION_DESKTOP")).upper()
        if "KDE" in desktop or "PLASMA" in desktop:
            return "KDE Wallet"
        if any(d in desktop for d in ("GNOME", "UNITY", "CINNAMON", "BUDGIE", "PANTHEON", "UBUNTU")):
            return "GNOME Keyring"
    return "System keyring"


def keyring_backend_name() -> str:
    return {LINUX: "Secret Service (KDE Wallet, GNOME Keyring)", WINDOWS: "Windows Credential Manager",
            MACOS: "macOS Keychain"}.get(host_platform(), "none")
