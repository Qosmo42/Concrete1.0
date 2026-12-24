"""KDE Wallet / Freedesktop Secret Service Keyring Adapter (Phase 4B — Trusted Device V2).

Security invariants:
  - Uses already-installed `python-dbus` (`org.freedesktop.secrets`, served by `kwalletd6`
    on Debian KDE Plasma 6) directly in-process — ZERO subprocess secret piping, ZERO CLI
    `argv` secret exposure, ZERO environment variable secrets, ZERO plaintext fallback files.
  - Fails closed (`KeyringUnavailableError`) whenever the desktop session bus, Secret Service,
    or KDE Wallet collection is absent, disabled, locked/declined, or unreadable.
  - NEVER claims that KDE screen lock closes KDE Wallet (empirically verified on Debian KDE
    Plasma 6: `pam_kwallet5` opens `kdewallet` at SDDM login and `kwalletd6 6.13.0` does not
    auto-close on screen lock).
  - Provides `MemoryKeyringBackend` strictly for isolated automated tests and isolated dev
    verification so tests NEVER modify or enroll the owner's real KDE Wallet.
"""

from __future__ import annotations

import base64
from dataclasses import dataclass
from pathlib import Path
import time
from typing import Dict, List, Optional, Protocol, Sequence, Tuple

from backend.trusted_device_store import (
    DEVICE_STATUS_ACTIVE,
    DEVICE_STATUS_CANCELLED,
    DEVICE_STATUS_EXPIRED,
    DEVICE_STATUS_PENDING,
    DEVICE_STATUS_REVOKED,
    TrustedDeviceStore,
    state_root_sha256,
)


KEYRING_APP_ID = "luna-sol-orchestrator"
KEYRING_SCHEMA_ID = "trusted-device-v2"
PROVIDER_CREDENTIAL_SCHEMA_ID = "provider-credential-v1"
ORPHAN_GRACE_SECONDS = 180.0  # Never prune an unreferenced wallet key younger than enrollment_ttl + grace


class KeyringUnavailableError(RuntimeError):
    """Raised when KDE Wallet / org.freedesktop.secrets cannot be accessed (fail-closed)."""


@dataclass(frozen=True)
class KeyringEntryMeta:
    device_id: str
    state_root_sha256: str
    created_at_epoch: float
    label: str


class DeviceKeyringBackend(Protocol):
    def store_device_private_key(
        self,
        *,
        state_root: Path,
        device_id: str,
        device_label: str,
        private_key_bytes: bytes,
        created_at_epoch: Optional[float] = None,
    ) -> None: ...

    def load_device_private_key(
        self,
        *,
        state_root: Path,
        device_id: str,
    ) -> Optional[bytes]: ...

    def list_device_entries(
        self,
        *,
        state_root: Path,
    ) -> List[KeyringEntryMeta]: ...

    def delete_device_private_key(
        self,
        *,
        state_root: Path,
        device_id: str,
    ) -> bool: ...


def _item_attributes(state_root: Path, device_id: str, *, created_at_epoch: Optional[float] = None) -> Dict[str, str]:
    attrs = {
        "app": KEYRING_APP_ID,
        "schema": KEYRING_SCHEMA_ID,
        "state_root_sha256": state_root_sha256(state_root),
        "device_id": str(device_id),
    }
    if created_at_epoch is not None:
        attrs["created_at_epoch"] = str(int(created_at_epoch))
    return attrs


def _provider_credential_attributes(state_root: Path, provider: str, endpoint_origin: Optional[str] = None) -> Dict[str, str]:
    clean_provider = str(provider or "").strip().lower()
    if not clean_provider or any(ch not in "abcdefghijklmnopqrstuvwxyz0123456789_-" for ch in clean_provider):
        raise ValueError(f"Invalid provider identifier: {provider!r}")
    attrs = {
        "app": KEYRING_APP_ID,
        "schema": PROVIDER_CREDENTIAL_SCHEMA_ID,
        "state_root_sha256": state_root_sha256(state_root),
        "provider": clean_provider,
    }
    # A key stored for one provider address is found only for that address (integration/runtime_config.py). The
    # FloodGate and Notion keys stored before provider profiles existed carry no address and are looked up as before.
    if endpoint_origin is not None:
        clean_origin = str(endpoint_origin).strip().lower()
        if not clean_origin.startswith(("https://", "http://")) or any(ord(c) < 33 for c in clean_origin):
            raise ValueError("Invalid provider endpoint origin.")
        attrs["endpoint_origin"] = clean_origin
    return attrs


class MemoryKeyringBackend:
    """In-memory keyring backend strictly for isolated automated tests (NEVER touches real KDE Wallet)."""

    def __init__(self, *, fail_with: Optional[str] = None) -> None:
        self.fail_with = fail_with
        self._items: Dict[Tuple[str, str], Tuple[bytes, KeyringEntryMeta]] = {}
        self._provider_secrets: Dict[Tuple[str, str, Optional[str]], str] = {}

    def _check_fail(self) -> None:
        if self.fail_with:
            raise KeyringUnavailableError(self.fail_with)

    def store_device_private_key(
        self,
        *,
        state_root: Path,
        device_id: str,
        device_label: str,
        private_key_bytes: bytes,
        created_at_epoch: Optional[float] = None,
    ) -> None:
        self._check_fail()
        if len(private_key_bytes) != 32:
            raise ValueError("Ed25519 private key seed must be exactly 32 bytes.")
        rhash = state_root_sha256(state_root)
        now = float(created_at_epoch) if created_at_epoch is not None else time.time()
        meta = KeyringEntryMeta(
            device_id=str(device_id),
            state_root_sha256=rhash,
            created_at_epoch=now,
            label=str(device_label or device_id),
        )
        self._items[(rhash, str(device_id))] = (bytes(private_key_bytes), meta)

    def load_device_private_key(
        self,
        *,
        state_root: Path,
        device_id: str,
    ) -> Optional[bytes]:
        self._check_fail()
        rhash = state_root_sha256(state_root)
        hit = self._items.get((rhash, str(device_id)))
        return bytes(hit[0]) if hit is not None else None

    def list_device_entries(
        self,
        *,
        state_root: Path,
    ) -> List[KeyringEntryMeta]:
        self._check_fail()
        rhash = state_root_sha256(state_root)
        return [meta for (rh, _did), (_kb, meta) in self._items.items() if rh == rhash]

    def delete_device_private_key(
        self,
        *,
        state_root: Path,
        device_id: str,
    ) -> bool:
        self._check_fail()
        rhash = state_root_sha256(state_root)
        return self._items.pop((rhash, str(device_id)), None) is not None

    def store_provider_credential(
        self,
        *,
        state_root: Path,
        provider: str,
        endpoint_origin: Optional[str] = None,
        secret_value: str,
    ) -> None:
        self._check_fail()
        clean = str(secret_value or "").strip()
        if not clean:
            raise ValueError("Provider credential cannot be empty.")
        attrs = _provider_credential_attributes(state_root, provider, endpoint_origin)
        self._provider_secrets[(attrs["state_root_sha256"], attrs["provider"], attrs.get("endpoint_origin"))] = clean

    def load_provider_credential(
        self,
        *,
        state_root: Path,
        provider: str,
        endpoint_origin: Optional[str] = None,
    ) -> Optional[str]:
        self._check_fail()
        attrs = _provider_credential_attributes(state_root, provider, endpoint_origin)
        return self._provider_secrets.get((attrs["state_root_sha256"], attrs["provider"], attrs.get("endpoint_origin")))

    def delete_provider_credential(
        self,
        *,
        state_root: Path,
        provider: str,
        endpoint_origin: Optional[str] = None,
    ) -> bool:
        self._check_fail()
        attrs = _provider_credential_attributes(state_root, provider, endpoint_origin)
        return self._provider_secrets.pop((attrs["state_root_sha256"], attrs["provider"], attrs.get("endpoint_origin")), None) is not None


class FreedesktopSecretServiceKeyring:
    """Native Debian KDE Wallet (`kwalletd6`) adapter via `org.freedesktop.secrets` D-Bus API."""

    def __init__(
        self,
        *,
        collection_path: Optional[str] = None,
        unlock_prompt_timeout_seconds: float = 15.0,
        unlock_poll_interval_seconds: float = 0.2,
    ) -> None:
        self._preferred_collection_path = collection_path
        self.unlock_prompt_timeout_seconds = max(0.5, min(float(unlock_prompt_timeout_seconds), 60.0))
        self.unlock_poll_interval_seconds = max(0.05, min(float(unlock_poll_interval_seconds), 1.0))

    def _await_unlock_prompt(
        self,
        dbus_mod: Any,
        bus: Any,
        cprops: Any,
        prompt_path: str,
    ) -> bool:
        """Invokes the KDE Wallet interactive D-Bus prompt and waits up to a bounded timeout.

        Returns True strictly when the collection reports `Locked == False`; fails closed
        immediately if the user cancels/dismisses the prompt or the timeout expires.
        """
        try:
            prompt_obj = bus.get_object("org.freedesktop.secrets", prompt_path)
            prompt_iface = dbus_mod.Interface(prompt_obj, "org.freedesktop.Secret.Prompt")
            prompt_iface.Prompt("")
        except Exception:
            return False

        deadline = time.monotonic() + self.unlock_prompt_timeout_seconds
        while time.monotonic() < deadline:
            try:
                if not bool(cprops.Get("org.freedesktop.Secret.Collection", "Locked")):
                    return True
            except Exception:
                return False
            # Check if the prompt object has closed/been dismissed while collection stayed locked
            try:
                p_obj = bus.get_object("org.freedesktop.secrets", prompt_path)
                dbus_mod.Interface(p_obj, "org.freedesktop.DBus.Peer").Ping()
            except Exception:
                try:
                    return not bool(cprops.Get("org.freedesktop.Secret.Collection", "Locked"))
                except Exception:
                    return False
            time.sleep(self.unlock_poll_interval_seconds)

        try:
            return not bool(cprops.Get("org.freedesktop.Secret.Collection", "Locked"))
        except Exception:
            return False

    def _open_dbus_session(self):
        try:
            import dbus  # type: ignore
        except Exception as exc:
            raise KeyringUnavailableError(f"KEYRING_DBUS_MISSING: python-dbus unavailable ({exc}).") from exc

        try:
            bus = dbus.SessionBus()
        except Exception as exc:
            raise KeyringUnavailableError(
                f"KEYRING_NO_SESSION_BUS: no active desktop D-Bus session ({exc})."
            ) from exc

        if not bus.name_has_owner("org.freedesktop.secrets"):
            raise KeyringUnavailableError(
                "KEYRING_SERVICE_UNAVAILABLE: org.freedesktop.secrets (kwalletd6) is not running."
            )

        try:
            svc_obj = bus.get_object("org.freedesktop.secrets", "/org/freedesktop/secrets")
            svc = dbus.Interface(svc_obj, "org.freedesktop.Secret.Service")
            props = dbus.Interface(svc_obj, "org.freedesktop.DBus.Properties")
            _out, session_path = svc.OpenSession("plain", dbus.String("", variant_level=1))
        except Exception as exc:
            raise KeyringUnavailableError(
                f"KEYRING_SESSION_OPEN_FAILED: unable to open Secret Service session ({exc})."
            ) from exc

        return dbus, bus, svc, props, session_path

    def _close_dbus_session(self, dbus_mod, bus, session_path) -> None:
        try:
            sess_obj = bus.get_object("org.freedesktop.secrets", session_path)
            dbus_mod.Interface(sess_obj, "org.freedesktop.Secret.Session").Close()
        except Exception:
            pass

    def _resolve_writable_collection(self, dbus_mod, bus, svc, props):
        candidates: List[str] = []
        if self._preferred_collection_path:
            candidates.append(self._preferred_collection_path)
        else:
            candidates.extend(
                [
                    "/org/freedesktop/secrets/aliases/default",
                    "/org/freedesktop/secrets/collection/login",
                ]
            )
            try:
                cols = [str(c) for c in props.Get("org.freedesktop.Secret.Service", "Collections")]
                for c in cols:
                    if not c.endswith("/session") and c not in candidates:
                        candidates.append(c)
            except Exception:
                pass

        for path in candidates:
            try:
                cobj = bus.get_object("org.freedesktop.secrets", path)
                cprops = dbus_mod.Interface(cobj, "org.freedesktop.DBus.Properties")
                locked = bool(cprops.Get("org.freedesktop.Secret.Collection", "Locked"))
                if locked:
                    # Request interactive unlock via KDE Wallet prompt; wait with bounded timeout, fail closed if declined/timed out
                    unlocked, prompt_path = svc.Unlock([dbus_mod.ObjectPath(path)])
                    if str(prompt_path) != "/" and path not in [str(u) for u in unlocked]:
                        unlocked_ok = self._await_unlock_prompt(dbus_mod, bus, cprops, str(prompt_path))
                        if not unlocked_ok:
                            raise KeyringUnavailableError(
                                "KEYRING_COLLECTION_LOCKED: KDE Wallet was not unlocked in time or was dismissed; "
                                "unlock KDE Wallet or use manual recovery unlock."
                            )
                    locked = bool(cprops.Get("org.freedesktop.Secret.Collection", "Locked"))
                    if locked:
                        raise KeyringUnavailableError(
                            "KEYRING_COLLECTION_LOCKED: KDE Wallet collection remained locked."
                        )
                return cobj, dbus_mod.Interface(cobj, "org.freedesktop.Secret.Collection"), path
            except KeyringUnavailableError:
                raise
            except Exception:
                continue

        raise KeyringUnavailableError(
            "KEYRING_NO_PERSISTENT_COLLECTION: no persistent unlocked KDE Wallet collection found."
        )

    def store_device_private_key(
        self,
        *,
        state_root: Path,
        device_id: str,
        device_label: str,
        private_key_bytes: bytes,
        created_at_epoch: Optional[float] = None,
    ) -> None:
        if len(private_key_bytes) != 32:
            raise ValueError("Ed25519 private key seed must be exactly 32 bytes.")
        dbus_mod, bus, svc, props, session_path = self._open_dbus_session()
        encoded = bytearray(base64.urlsafe_b64encode(private_key_bytes))
        try:
            _cobj, col_iface, _cpath = self._resolve_writable_collection(dbus_mod, bus, svc, props)
            now = float(created_at_epoch) if created_at_epoch is not None else time.time()
            attrs = _item_attributes(state_root, device_id, created_at_epoch=now)
            item_props = dbus_mod.Dictionary(
                {
                    "org.freedesktop.Secret.Item.Label": dbus_mod.String(
                        f"Luna/Sol Trusted Device ({device_label[:64]} · {device_id})"
                    ),
                    "org.freedesktop.Secret.Item.Attributes": dbus_mod.Dictionary(
                        {dbus_mod.String(k): dbus_mod.String(v) for k, v in attrs.items()},
                        signature="ss",
                    ),
                },
                signature="sv",
            )
            secret_struct = (
                dbus_mod.ObjectPath(session_path),
                dbus_mod.Array([], signature="y"),
                dbus_mod.ByteArray(bytes(encoded)),
                dbus_mod.String("text/plain; charset=utf8"),
            )
            item_path, prompt_path = col_iface.CreateItem(item_props, secret_struct, dbus_mod.Boolean(True))
            if str(item_path) == "/" or str(prompt_path) != "/":
                raise KeyringUnavailableError(
                    "KEYRING_STORE_DECLINED: KDE Wallet did not complete storing the device key."
                )
        except KeyringUnavailableError:
            raise
        except Exception as exc:
            raise KeyringUnavailableError(f"KEYRING_STORE_FAILED: {exc}") from exc
        finally:
            for i in range(len(encoded)):
                encoded[i] = 0
            self._close_dbus_session(dbus_mod, bus, session_path)

    def load_device_private_key(
        self,
        *,
        state_root: Path,
        device_id: str,
    ) -> Optional[bytes]:
        dbus_mod, bus, svc, props, session_path = self._open_dbus_session()
        try:
            _cobj, _col_iface, _cpath = self._resolve_writable_collection(dbus_mod, bus, svc, props)
            search_attrs = dbus_mod.Dictionary(
                {
                    dbus_mod.String(k): dbus_mod.String(v)
                    for k, v in _item_attributes(state_root, device_id).items()
                },
                signature="ss",
            )
            unlocked, locked = svc.SearchItems(search_attrs)
            if not unlocked and locked:
                raise KeyringUnavailableError(
                    "KEYRING_ITEM_LOCKED: trusted device key is in a locked KDE Wallet collection."
                )
            if not unlocked:
                return None
            item_obj = bus.get_object("org.freedesktop.secrets", unlocked[0])
            item_iface = dbus_mod.Interface(item_obj, "org.freedesktop.Secret.Item")
            secret_tuple = item_iface.GetSecret(dbus_mod.ObjectPath(session_path))
            raw_b64 = bytes(secret_tuple[2])
            decoded = base64.urlsafe_b64decode(raw_b64)
            if len(decoded) != 32:
                raise KeyringUnavailableError("KEYRING_CORRUPT_KEY: stored device key has invalid length.")
            return decoded
        except KeyringUnavailableError:
            raise
        except Exception as exc:
            raise KeyringUnavailableError(f"KEYRING_LOAD_FAILED: {exc}") from exc
        finally:
            self._close_dbus_session(dbus_mod, bus, session_path)

    def list_device_entries(
        self,
        *,
        state_root: Path,
    ) -> List[KeyringEntryMeta]:
        dbus_mod, bus, svc, props, session_path = self._open_dbus_session()
        try:
            _cobj, _col_iface, _cpath = self._resolve_writable_collection(dbus_mod, bus, svc, props)
            rhash = state_root_sha256(state_root)
            search_attrs = dbus_mod.Dictionary(
                {
                    dbus_mod.String("app"): dbus_mod.String(KEYRING_APP_ID),
                    dbus_mod.String("schema"): dbus_mod.String(KEYRING_SCHEMA_ID),
                    dbus_mod.String("state_root_sha256"): dbus_mod.String(rhash),
                },
                signature="ss",
            )
            unlocked, _locked = svc.SearchItems(search_attrs)
            out: List[KeyringEntryMeta] = []
            for path in unlocked:
                try:
                    item_obj = bus.get_object("org.freedesktop.secrets", path)
                    iprops = dbus_mod.Interface(item_obj, "org.freedesktop.DBus.Properties")
                    attrs = dict(iprops.Get("org.freedesktop.Secret.Item", "Attributes"))
                    label = str(iprops.Get("org.freedesktop.Secret.Item", "Label"))
                    did = str(attrs.get("device_id") or "")
                    if not did:
                        continue
                    created = float(attrs.get("created_at_epoch") or 0.0)
                    out.append(
                        KeyringEntryMeta(
                            device_id=did,
                            state_root_sha256=rhash,
                            created_at_epoch=created,
                            label=label,
                        )
                    )
                except Exception:
                    continue
            return out
        except KeyringUnavailableError:
            raise
        except Exception as exc:
            raise KeyringUnavailableError(f"KEYRING_LIST_FAILED: {exc}") from exc
        finally:
            self._close_dbus_session(dbus_mod, bus, session_path)

    def delete_device_private_key(
        self,
        *,
        state_root: Path,
        device_id: str,
    ) -> bool:
        dbus_mod, bus, svc, props, session_path = self._open_dbus_session()
        try:
            _cobj, _col_iface, _cpath = self._resolve_writable_collection(dbus_mod, bus, svc, props)
            search_attrs = dbus_mod.Dictionary(
                {
                    dbus_mod.String(k): dbus_mod.String(v)
                    for k, v in _item_attributes(state_root, device_id).items()
                },
                signature="ss",
            )
            unlocked, _locked = svc.SearchItems(search_attrs)
            deleted = False
            for path in unlocked:
                item_obj = bus.get_object("org.freedesktop.secrets", path)
                item_iface = dbus_mod.Interface(item_obj, "org.freedesktop.Secret.Item")
                item_iface.Delete()
                deleted = True
            return deleted
        except KeyringUnavailableError:
            raise
        except Exception as exc:
            raise KeyringUnavailableError(f"KEYRING_DELETE_FAILED: {exc}") from exc
        finally:
            self._close_dbus_session(dbus_mod, bus, session_path)

    def store_provider_credential(
        self,
        *,
        state_root: Path,
        provider: str,
        endpoint_origin: Optional[str] = None,
        secret_value: str,
    ) -> None:
        """Stores a provider API key strictly inside KDE Wallet (zero plaintext/env/argv exposure)."""
        clean = str(secret_value or "").strip()
        if not clean:
            raise ValueError("Provider credential cannot be empty.")
        attrs = _provider_credential_attributes(state_root, provider, endpoint_origin)
        dbus_mod, bus, svc, props, session_path = self._open_dbus_session()
        raw_buf = bytearray(clean.encode("utf-8"))
        try:
            _cobj, col_iface, _cpath = self._resolve_writable_collection(dbus_mod, bus, svc, props)
            item_props = dbus_mod.Dictionary(
                {
                    "org.freedesktop.Secret.Item.Label": dbus_mod.String(
                        f"Luna/Sol Provider Credential ({attrs['provider']})"
                    ),
                    "org.freedesktop.Secret.Item.Attributes": dbus_mod.Dictionary(
                        {dbus_mod.String(k): dbus_mod.String(v) for k, v in attrs.items()},
                        signature="ss",
                    ),
                },
                signature="sv",
            )
            secret_struct = (
                dbus_mod.ObjectPath(session_path),
                dbus_mod.Array([], signature="y"),
                dbus_mod.ByteArray(bytes(raw_buf)),
                dbus_mod.String("text/plain; charset=utf8"),
            )
            item_path, prompt_path = col_iface.CreateItem(item_props, secret_struct, dbus_mod.Boolean(True))
            if str(item_path) == "/" or str(prompt_path) != "/":
                raise KeyringUnavailableError(
                    "KEYRING_STORE_DECLINED: KDE Wallet did not complete storing provider credential."
                )
        except KeyringUnavailableError:
            raise
        except Exception as exc:
            raise KeyringUnavailableError(f"KEYRING_STORE_FAILED: {exc}") from exc
        finally:
            for i in range(len(raw_buf)):
                raw_buf[i] = 0
            self._close_dbus_session(dbus_mod, bus, session_path)

    def load_provider_credential(
        self,
        *,
        state_root: Path,
        provider: str,
        endpoint_origin: Optional[str] = None,
    ) -> Optional[str]:
        attrs = _provider_credential_attributes(state_root, provider, endpoint_origin)
        dbus_mod, bus, svc, props, session_path = self._open_dbus_session()
        try:
            _cobj, _col_iface, _cpath = self._resolve_writable_collection(dbus_mod, bus, svc, props)
            search_attrs = dbus_mod.Dictionary(
                {dbus_mod.String(k): dbus_mod.String(v) for k, v in attrs.items()},
                signature="ss",
            )
            unlocked, locked = svc.SearchItems(search_attrs)
            if not unlocked and locked:
                raise KeyringUnavailableError(
                    "KEYRING_ITEM_LOCKED: provider credential is in a locked KDE Wallet collection."
                )
            if not unlocked:
                return None
            item_obj = bus.get_object("org.freedesktop.secrets", unlocked[0])
            item_iface = dbus_mod.Interface(item_obj, "org.freedesktop.Secret.Item")
            secret_tuple = item_iface.GetSecret(dbus_mod.ObjectPath(session_path))
            val = bytes(secret_tuple[2]).decode("utf-8", errors="strict").strip()
            return val or None
        except KeyringUnavailableError:
            raise
        except Exception as exc:
            raise KeyringUnavailableError(f"KEYRING_LOAD_FAILED: {exc}") from exc
        finally:
            self._close_dbus_session(dbus_mod, bus, session_path)

    def delete_provider_credential(
        self,
        *,
        state_root: Path,
        provider: str,
        endpoint_origin: Optional[str] = None,
    ) -> bool:
        attrs = _provider_credential_attributes(state_root, provider, endpoint_origin)
        dbus_mod, bus, svc, props, session_path = self._open_dbus_session()
        try:
            _cobj, _col_iface, _cpath = self._resolve_writable_collection(dbus_mod, bus, svc, props)
            search_attrs = dbus_mod.Dictionary(
                {dbus_mod.String(k): dbus_mod.String(v) for k, v in attrs.items()},
                signature="ss",
            )
            unlocked, _locked = svc.SearchItems(search_attrs)
            deleted = False
            for path in unlocked:
                item_obj = bus.get_object("org.freedesktop.secrets", path)
                item_iface = dbus_mod.Interface(item_obj, "org.freedesktop.Secret.Item")
                item_iface.Delete()
                deleted = True
            return deleted
        except KeyringUnavailableError:
            raise
        except Exception as exc:
            raise KeyringUnavailableError(f"KEYRING_DELETE_FAILED: {exc}") from exc
        finally:
            self._close_dbus_session(dbus_mod, bus, session_path)


def resolve_floodgate_api_key(
    *,
    state_root: Path,
    keyring: Optional[Any] = None,
    allow_env_fallback: bool = True,
) -> Tuple[Optional[str], str]:
    """Resolves FLOODGATE_API_KEY in-process without exposing secrets in argv, logs, or SQLite.

    Priority:
      1. KDE Wallet / Secret Service (`provider='floodgate'`) bound to `state_root`
      2. Process environment `FLOODGATE_API_KEY` (when `allow_env_fallback=True`)
    Returns `(secret_or_none, source_label)` where source_label is `'kde_wallet'`,
    `'environment'`, `'keyring_unavailable'`, or `'not_configured'`.
    """
    import os

    from backend.platform_support.secrets import default_keyring  # here: platform_support imports this module

    kr = keyring or default_keyring()
    keyring_err = False
    try:
        stored = kr.load_provider_credential(state_root=state_root, provider="floodgate")
        if stored:
            return stored, "kde_wallet"
    except KeyringUnavailableError:
        keyring_err = True
    except Exception:
        keyring_err = True

    if allow_env_fallback:
        env_val = (os.environ.get("FLOODGATE_API_KEY") or "").strip()
        if env_val:
            return env_val, "environment"

    return None, ("keyring_unavailable" if keyring_err else "not_configured")


def reconcile_store_and_keyring(
    store: TrustedDeviceStore,
    keyring: DeviceKeyringBackend,
    *,
    now: Optional[float] = None,
    orphan_grace_seconds: float = ORPHAN_GRACE_SECONDS,
) -> Dict[str, object]:
    """Idempotently reconciles SQLite `trusted_devices` and KDE Wallet without ever deleting live credentials.

    Safety guarantees (Section 3 — Pairing Consistency):
      1. First marks expired `PENDING_BROWSER_BIND` SQLite rows as `EXPIRED`.
      2. NEVER removes a keyring entry belonging to an `ACTIVE` committed pairing.
      3. NEVER removes a keyring entry belonging to an unexpired `PENDING_BROWSER_BIND` enrollment.
      4. NEVER removes an unreferenced keyring entry younger than `orphan_grace_seconds`
         (protecting a concurrent `device pair` between KDE Wallet write and SQLite insert).
      5. Removes ONLY keyring entries whose SQLite row is `REVOKED`/`CANCELLED`/`EXPIRED`, OR
         unreferenced orphan entries older than `orphan_grace_seconds`.
    """
    check_now = float(now) if now is not None else float(store.clock_fn())
    expired_pending_ids = store.reconcile_expired_enrollments()
    all_records = {rec.device_id: rec for rec in store.list_devices(include_inactive=True)}

    deleted_keyring_ids: List[str] = []
    preserved_keyring_ids: List[str] = []
    keyring_error: Optional[str] = None

    try:
        entries = keyring.list_device_entries(state_root=store.state_root)
    except KeyringUnavailableError as exc:
        return {
            "ok": False,
            "expired_pending_device_ids": expired_pending_ids,
            "deleted_keyring_device_ids": [],
            "preserved_keyring_device_ids": [],
            "keyring_error": str(exc),
        }

    for entry in entries:
        rec = all_records.get(entry.device_id)
        if rec is not None:
            if rec.status == DEVICE_STATUS_ACTIVE:
                preserved_keyring_ids.append(entry.device_id)
                continue
            if rec.status == DEVICE_STATUS_PENDING:
                if rec.enrollment_expires_at_epoch is None or check_now <= rec.enrollment_expires_at_epoch:
                    preserved_keyring_ids.append(entry.device_id)
                    continue
            if rec.status in (DEVICE_STATUS_REVOKED, DEVICE_STATUS_CANCELLED, DEVICE_STATUS_EXPIRED):
                if keyring.delete_device_private_key(state_root=store.state_root, device_id=entry.device_id):
                    deleted_keyring_ids.append(entry.device_id)
                continue
        else:
            # Unreferenced in SQLite: only prune if older than grace period (protects in-flight concurrent pairing!)
            age = check_now - float(entry.created_at_epoch)
            if entry.created_at_epoch > 0 and age > float(orphan_grace_seconds):
                if keyring.delete_device_private_key(state_root=store.state_root, device_id=entry.device_id):
                    deleted_keyring_ids.append(entry.device_id)
            else:
                preserved_keyring_ids.append(entry.device_id)

    return {
        "ok": keyring_error is None,
        "expired_pending_device_ids": expired_pending_ids,
        "deleted_keyring_device_ids": deleted_keyring_ids,
        "preserved_keyring_device_ids": preserved_keyring_ids,
        "keyring_error": keyring_error,
    }

