"""Security, Authentication, Project Allowlist & Redaction Layer for Local Orchestrator API.

Implements Phase 4B — Gap 2B Stage B security boundaries:
  1. Strict loopback-only binding (`127.0.0.1` / `::1`) rejecting `0.0.0.0` / LAN binds.
  2. Strict `Host` header (anti-DNS-rebinding) and `Origin` / `Sec-Fetch-Site` validation.
  3. Terminal-issued single-use unlock token stored ONLY as a SHA-256 hash, with short TTL
     and sliding-window failed-attempt rate limiting (HTTP 429).
  4. `HttpOnly`, `SameSite=Strict` (and `Secure` under HTTPS) local owner session cookie
     with expiry, explicit logout revocation, and in-memory CSRF token validation on mutations.
  5. Strict separation between browser session and `OperatorAuthProof`: browser session alone
     NEVER mints or satisfies an `OperatorAuthProof`. Privileged mutations require an explicit
     HMAC-SHA256 `OperatorAuthProof` signed by the isolated orchestrator host-local 0600 key
     with single-use nonce anti-replay protection (NEVER reusing historical/pilot keys).
  6. Explicit `--state-root`-anchored `ExplicitProjectRegistry` enforcing canonical path
     containment and rejecting `..`, symlink escapes, arbitrary DB paths, protected legacy/pilot
     DB paths, and unregistered project IDs.
  7. Central ANSI escape stripping and sensitive-secret redaction applied to ALL API responses
     and ALL SSE frames.
"""

from __future__ import annotations

import asyncio
import base64
from collections import deque
from dataclasses import dataclass, field
import hashlib
import hmac
import ipaddress
import json
import os
from pathlib import Path
import re
import secrets
import threading
import time
from typing import Any, Callable, Deque, Dict, Iterable, List, Optional, Sequence, Set, Tuple
from urllib.parse import urlparse

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec, ed25519, utils as asym_utils
from fastapi import HTTPException, Request, Response

from backend.trusted_device_store import (
    DEFAULT_DEVICE_TTL_DAYS,
    DEFAULT_ENROLLMENT_TTL_SECONDS,
    DEVICE_STATUS_ACTIVE,
    DEVICE_STATUS_PENDING,
    TrustedDeviceRecord,
    TrustedDeviceStore,
    state_root_sha256,
)

from client.floodgate import redact_sensitive_text
from integration.live_project_auth import (
    OperatorAuthProof,
    OperatorAuthenticationError,
    TrustedLocalOperatorBoundary,
)
from integration.project_store import (
    PROTECTED_HISTORICAL_DB_NAMES,
    ProjectStateStore,
    assert_human_actor,
    utc_now_iso,
)
from integration.workflow_engine import redact_incident_text
from backend.platform_support.file_security import ensure_private_dir


SESSION_COOKIE_NAME = "orchestrator_session"
CSRF_HEADER_NAME = "x-orchestrator-csrf"
DEFAULT_UNLOCK_TTL_SECONDS = 180.0
# Idle timeout: the Trusted Device V2 value, restored by the owner on 19 Dec 2026 (Phase 4F had raised it to 4 hours).
DEFAULT_SESSION_TTL_SECONDS = 3600.0
DEFAULT_MAX_SESSION_LIFETIME_SECONDS = 28800.0
DEFAULT_LAUNCHER_NONCE_TTL_SECONDS = 5.0
DEFAULT_HANDOFF_TTL_SECONDS = 15.0
DEFAULT_UNLOCK_RATE_LIMIT_MAX_FAILURES = 5
DEFAULT_UNLOCK_RATE_LIMIT_WINDOW_SECONDS = 60.0
MAX_HANDOFF_INVALID_SIGNATURE_ATTEMPTS = 3

_BROWSER_KEY_ID_RE = re.compile(r"^bkey_[a-f0-9]{32}$")
_DEVICE_ID_RE = re.compile(r"^dev_[a-f0-9]{24}$")

_PROJECT_ID_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$")
_ANSI_OSC_RE = re.compile(r"\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)")
_ANSI_CSI_RE = re.compile(r"\x1b\[[0-9;?]*[ -/]*[@-~]")
_ANSI_SINGLE_RE = re.compile(r"\x1b[@-Z\\-_]")
_CTRL_CHARS_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")

_SECRET_INLINE_PATTERNS: Tuple[Tuple[re.Pattern[str], str], ...] = (
    (re.compile(r"(?i)(authorization\s*[:=]\s*bearer\s+)[^\s\"',;]+"), r"\1[REDACTED]"),
    (re.compile(r"(?i)(bearer\s+)[A-Za-z0-9._\-+/=]{8,}"), r"\1[REDACTED]"),
    (re.compile(r"(?i)(x-api-key\s*[:=]\s*)[^\s\"',;]+"), r"\1[REDACTED]"),
    (re.compile(r"(?i)((?:floodgate_api_key|api_key|operator_key|operator_secret|unlock_token|session_token|access_token|secret_key|password)\s*[:=]\s*)[^\s\"',;]+"), r"\1[REDACTED]"),
    (re.compile(r"\b(?:sk-[A-Za-z0-9_\-]{12,}|fg_[A-Za-z0-9_\-]{12,}|ghp_[A-Za-z0-9]{12,}|gho_[A-Za-z0-9]{12,}|xox[bp]-[A-Za-z0-9_\-]{12,}|AIza[A-Za-z0-9_\-]{20,})\b"), "[REDACTED_SECRET]"),
)

_SENSITIVE_FIELD_NAMES = frozenset({
    "api_key",
    "floodgate_api_key",
    "operator_key",
    "operator_secret",
    "unlock_token",
    "raw_token",
    "session_token",
    "secret",
    "secret_key",
    "password",
    "authorization",
    "x_api_key",
    "x-api-key",
    "cookie",
    "set-cookie",
    "set_cookie",
    "private_key",
    "private_key_b64",
    "private_key_bytes",
    "device_private_key",
    "enrollment_code",
    "k_dev_priv",
    "k_br_priv",
    "raw_seed",
})

_LOOPBACK_HOSTS = frozenset({"127.0.0.1", "localhost", "::1"})


def assert_loopback_bind_host(host: str) -> str:
    """Strictly requires a loopback bind address (`127.0.0.1` or `::1`); rejects `0.0.0.0` / LAN."""
    clean = str(host or "").strip()
    if clean in ("127.0.0.1", "::1"):
        return clean
    if clean.lower() == "localhost":
        return "127.0.0.1"
    raise ValueError(
        f"LOOPBACK_ONLY_BIND_REQUIRED: refusing to bind orchestrator server to non-loopback host {host!r}. "
        "Only '127.0.0.1' (or '::1') is permitted."
    )


def strip_ansi(text: str) -> str:
    """Strips ANSI escape sequences (CSI/OSC/ESC) and dangerous control characters."""
    if not text:
        return ""
    cleaned = _ANSI_OSC_RE.sub("", text)
    cleaned = _ANSI_CSI_RE.sub("", cleaned)
    cleaned = _ANSI_SINGLE_RE.sub("", cleaned)
    cleaned = _CTRL_CHARS_RE.sub("", cleaned)
    return cleaned


def sanitize_text_for_api(text: str, *, extra_secrets: Sequence[str] = ()) -> str:
    """Applies ANSI stripping and central secret redaction to any text exposed over API or SSE."""
    if not text:
        return ""
    cleaned = strip_ansi(str(text))
    cleaned = redact_sensitive_text(cleaned)
    cleaned = redact_incident_text(cleaned)
    for pat, repl in _SECRET_INLINE_PATTERNS:
        cleaned = pat.sub(repl, cleaned)
    for sec in extra_secrets:
        if sec and len(sec) >= 6:
            cleaned = cleaned.replace(sec, "[REDACTED]")
    return cleaned


# Identifiers the browser must send back or sign unchanged. A project folder called "task_management_app"
# contains "sk_management_app", which redaction takes for an API key; the project could then never be
# addressed or confirmed. Only these fields are spared, and only when no key prefix starts a word in them.
_IDENTIFIER_FIELDS = frozenset({"project_id", "suggested_project_id", "target_id", "step_up_target_id"})
_IDENTIFIER_RE = re.compile(r"[A-Za-z0-9][A-Za-z0-9._:-]{0,199}")
_KEY_PREFIX_RE = re.compile(r"(?i)(?<![A-Za-z0-9])(?:sk|fg|pat)[-_]|gh[pousr]_|xox[a-z]-|AIza")


def _is_plain_identifier(field: str, value: Any) -> bool:
    return (
        field in _IDENTIFIER_FIELDS
        and isinstance(value, str)
        and _IDENTIFIER_RE.fullmatch(value) is not None
        and _KEY_PREFIX_RE.search(value) is None
    )


def mint_wire_token(mint: Callable[[], str]) -> str:
    """Mints a random value that reaches the browser or launcher exactly as it was created.

    API replies pass through secret redaction, and a random base64url value can contain something shaped
    like an API key (for example ``sk_`` plus 12 characters). Redaction would then change a challenge that
    the other side has to sign, and a genuine confirmation would fail. Redaction stays as strict as it is;
    such a value is thrown away here and never issued. Fewer than 1 in 500 are, so no useful entropy is lost.
    """
    for _ in range(64):
        value = mint()
        if sanitize_text_for_api(value) == value:
            return value
    raise RuntimeError("WIRE_TOKEN_MINT_FAILED: could not create a value that survives redaction.")


def sanitize_api_payload(
    value: Any,
    *,
    extra_secrets: Sequence[str] = (),
    _depth: int = 0,
) -> Any:
    """Recursively strips ANSI escapes and redacts secrets across arbitrary JSON-serializable payloads."""
    if _depth > 32:
        return "[TRUNCATED_DEPTH]"
    if value is None or isinstance(value, (bool, int, float)):
        return value
    if isinstance(value, str):
        return sanitize_text_for_api(value, extra_secrets=extra_secrets)
    if isinstance(value, Path):
        return sanitize_text_for_api(str(value), extra_secrets=extra_secrets)
    if isinstance(value, dict):
        out: Dict[str, Any] = {}
        for k, v in value.items():
            ks = str(k)
            if ks.strip().lower() in _SENSITIVE_FIELD_NAMES:
                out[ks] = "[REDACTED]"
            elif _is_plain_identifier(ks, v):
                out[ks] = v
            else:
                out[ks] = sanitize_api_payload(v, extra_secrets=extra_secrets, _depth=_depth + 1)
        return out
    if isinstance(value, (list, tuple, set)):
        return [sanitize_api_payload(item, extra_secrets=extra_secrets, _depth=_depth + 1) for item in value]
    return sanitize_text_for_api(str(value), extra_secrets=extra_secrets)


_STREAM_TRIGGER_WORDS: Tuple[str, ...] = (
    "sk-",
    "fg_",
    "ghp_",
    "gho_",
    "xoxb-",
    "xoxp-",
    "aiza",
    "bearer",
    "authorization",
    "x-api-key",
    "floodgate_api_key",
    "api_key",
    "operator_key",
    "operator_secret",
    "unlock_token",
    "session_token",
    "access_token",
    "secret_key",
    "password",
)

_STREAM_IN_PROGRESS_SECRET_RE = re.compile(
    r"(?:"
    r"\x1b(?:\][^\x07\x1b]*|\[[0-9;?]*[ -/]*)?$"
    r"|(?:^|(?<=[\s\"',;(\[{:=]))(?:sk-|fg_|ghp_|gho_|xox[bp]-|AIza)[A-Za-z0-9_\-]*$"
    r"|(?i:(?:^|(?<=[\s\"',;(\[{]))(?:authorization\s*[:=]\s*bearer\s+|bearer\s+|x-api-key\s*[:=]\s*|"
    r"(?:floodgate_api_key|api_key|operator_key|operator_secret|unlock_token|session_token|access_token|secret_key|password)\s*[:=]\s*)[^\s\"',;]*$)"
    r"|(?i:(?:^|(?<=[\s\"',;(\[{]))(?:authorization|bearer|x-api-key|floodgate_api_key|api_key|operator_key|operator_secret|unlock_token|session_token|access_token|secret_key|password)\s*[:=]?\s*$)"
    r")"
)


class StreamingSecretRedactor:
    """Incremental boundary-aware secret & ANSI redactor for streamed SSE text deltas.

    Prevents sensitive strings split across multiple SSE delta frames (including single-character
    splits or reconnect boundaries) from leaking partial secret fragments before redaction.
    """

    def __init__(self, *, extra_secrets: Sequence[str] = (), max_buffer_chars: int = 512) -> None:
        self._extra_secrets = tuple(s for s in extra_secrets if s and len(s) >= 6)
        self._max_buffer_chars = max(128, int(max_buffer_chars))
        self._buf: str = ""

    def _find_holdback_index(self, text: str) -> int:
        if not text:
            return 0
        hold_idx = len(text)

        # 1. Check active ANSI escape or in-progress secret value at tail
        m = _STREAM_IN_PROGRESS_SECRET_RE.search(text)
        if m is not None:
            hold_idx = min(hold_idx, m.start())

        # 2. Check partial prefix of any known secret trigger word at word boundary near tail
        tail_scan_start = max(0, len(text) - 24)
        lower = text.lower()
        for idx in range(tail_scan_start, len(text)):
            if idx > 0 and (text[idx - 1].isalnum() or text[idx - 1] == "_"):
                continue
            suffix = lower[idx:]
            if any(tw.startswith(suffix) for tw in _STREAM_TRIGGER_WORDS):
                hold_idx = min(hold_idx, idx)
                break

        # 3. Check partial prefix of any explicit extra secret
        for sec in self._extra_secrets:
            max_k = min(len(sec) - 1, len(text))
            for k in range(max_k, 0, -1):
                if text.endswith(sec[:k]):
                    hold_idx = min(hold_idx, len(text) - k)
                    break

        return hold_idx

    def feed(self, delta: str) -> str:
        """Consumes the next raw stream delta and returns only guaranteed-safe redacted output."""
        if not delta:
            return ""
        self._buf += str(delta)
        # First sanitize any already-completed secrets that have a trailing delimiter inside the buffer
        hold_idx = self._find_holdback_index(self._buf)
        if hold_idx > 0:
            safe_part = sanitize_text_for_api(self._buf[:hold_idx], extra_secrets=self._extra_secrets)
            self._buf = self._buf[hold_idx:]
            return safe_part
        # Cap buffer growth for adversarial huge continuous secret-like strings without whitespace
        if len(self._buf) >= self._max_buffer_chars:
            sanitized = sanitize_text_for_api(self._buf, extra_secrets=self._extra_secrets)
            if sanitized != self._buf:
                self._buf = ""
                return sanitized
            cut = len(self._buf) - 64
            emitted = sanitize_text_for_api(self._buf[:cut], extra_secrets=self._extra_secrets)
            self._buf = self._buf[cut:]
            return emitted
        return ""

    def flush(self) -> str:
        """Flushes any remaining buffered tail at stream completion/interruption/detach with full redaction."""
        if not self._buf:
            return ""
        out = sanitize_text_for_api(self._buf, extra_secrets=self._extra_secrets)
        self._buf = ""
        return out


def _sha256_hex(raw: str) -> str:
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def _parse_host_header_hostname(host_header: str) -> Optional[str]:
    """Parses RFC 3986 Host header hostname (rejects userinfo, paths, whitespace, malformed brackets)."""
    raw = (host_header or "").strip()
    if not raw or any(ch in raw for ch in ("/", "\\", "@", " ", "\t", "\r", "\n")):
        return None
    if raw.startswith("["):
        end = raw.find("]")
        if end < 0:
            return None
        host = raw[1:end].lower()
        rest = raw[end + 1 :]
        if rest:
            if not rest.startswith(":") or not rest[1:].isdigit():
                return None
        return host
    if raw.count(":") == 1:
        host, port = raw.split(":", 1)
        if not port.isdigit():
            return None
        return host.lower()
    if ":" in raw:
        return None
    return raw.lower()


def _is_loopback_ip(host: str) -> bool:
    try:
        return ipaddress.ip_address(host).is_loopback
    except ValueError:
        return False


def _assert_not_protected_state_location(path: Path) -> None:
    resolved = path.expanduser().resolve()
    parts_lower = [p.lower() for p in resolved.parts]
    if "luna_sol_pilots" in parts_lower:
        raise PermissionError(
            f"PROTECTED_PILOT_STATE_FORBIDDEN: orchestrator state/key/project path cannot reside inside "
            f"historical pilot directory ({resolved})."
        )
    if resolved.name in PROTECTED_HISTORICAL_DB_NAMES:
        raise PermissionError(
            f"PROTECTED_HISTORICAL_DB_FORBIDDEN: cannot register protected historical DB ({resolved})."
        )


def _is_canonically_contained(candidate: Path, root: Path) -> bool:
    try:
        candidate.resolve(strict=False).relative_to(root.resolve(strict=False))
        return True
    except ValueError:
        return False


def _path_has_escaping_symlink(path: Path, root: Path) -> bool:
    """Checks both the path and every existing component under root for symlink escapes outside root.

    The walk stops at the component that is the root itself, however it is spelled: links above the root (macOS's
    /var -> /private/var, a symlinked /home) only say where the root lives, which was checked when it was chosen. Every
    link below the root is still checked, and so is where the whole path finally resolves."""
    root_res = root.resolve(strict=False)
    cur = path
    checked: Set[Path] = set()
    while True:
        if cur in checked:
            break
        checked.add(cur)
        if cur == root or cur.resolve(strict=False) == root_res:
            break
        if cur.is_symlink():
            target_res = cur.resolve(strict=False)
            if not _is_canonically_contained(target_res, root_res):
                return True
        if cur == root or cur.parent == cur:
            break
        cur = cur.parent
    return not _is_canonically_contained(path.resolve(strict=False), root_res)


def b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def b64url_decode(data: str) -> bytes:
    raw = str(data or "").strip()
    if not raw:
        raise ValueError("Empty base64url input.")
    pad = "=" * ((4 - (len(raw) % 4)) % 4)
    return base64.urlsafe_b64decode(raw + pad)


def generate_ed25519_keypair() -> Tuple[bytes, str]:
    """Generates a fresh Ed25519 keypair, returning `(raw_32b_private_seed, b64url_32b_public_key)`."""
    priv = ed25519.Ed25519PrivateKey.generate()
    raw_priv = priv.private_bytes(
        encoding=serialization.Encoding.Raw,
        format=serialization.PrivateFormat.Raw,
        encryption_algorithm=serialization.NoEncryption(),
    )
    raw_pub = priv.public_key().public_bytes(
        encoding=serialization.Encoding.Raw,
        format=serialization.PublicFormat.Raw,
    )
    return raw_priv, b64url_encode(raw_pub)


def sign_ed25519(private_seed_32b: bytes, message: bytes) -> str:
    priv = ed25519.Ed25519PrivateKey.from_private_bytes(private_seed_32b)
    return b64url_encode(priv.sign(message))


def verify_ed25519(public_key_b64: str, message: bytes, signature_b64: str) -> bool:
    try:
        pub_bytes = b64url_decode(public_key_b64)
        sig_bytes = b64url_decode(signature_b64)
        if len(pub_bytes) != 32 or len(sig_bytes) != 64:
            return False
        pub = ed25519.Ed25519PublicKey.from_public_bytes(pub_bytes)
        pub.verify(sig_bytes, message)
        return True
    except (InvalidSignature, ValueError, TypeError):
        return False


def validate_p256_spki_public_key(spki_b64: str) -> ec.EllipticCurvePublicKey:
    """Validates and loads a SubjectPublicKeyInfo (SPKI) ECDSA P-256 public key."""
    der = b64url_decode(spki_b64)
    pub = serialization.load_der_public_key(der)
    if not isinstance(pub, ec.EllipticCurvePublicKey) or not isinstance(pub.curve, ec.SECP256R1):
        raise ValueError("INVALID_BROWSER_PUBLIC_KEY: expected ECDSA P-256 (SECP256R1) SPKI public key.")
    return pub


def verify_ecdsa_p256_sha256(spki_b64: str, message: bytes, signature_b64: str) -> bool:
    """Verifies an ECDSA P-256 SHA-256 signature in WebCrypto IEEE P1363 (64B r||s) or ASN.1 DER form."""
    try:
        pub = validate_p256_spki_public_key(spki_b64)
        sig_bytes = b64url_decode(signature_b64)
        if len(sig_bytes) == 64:
            r = int.from_bytes(sig_bytes[:32], "big")
            s = int.from_bytes(sig_bytes[32:], "big")
            if r <= 0 or s <= 0:
                return False
            der_sig = asym_utils.encode_dss_signature(r, s)
        else:
            der_sig = sig_bytes
        pub.verify(der_sig, message, ec.ECDSA(hashes.SHA256()))
        return True
    except (InvalidSignature, ValueError, TypeError):
        return False


def build_device_enroll_transcript(device_id: str, root_hash: str, nonce_b64: str) -> bytes:
    return f"luna-sol-device-enroll-v2|{device_id}|{root_hash}|{nonce_b64}".encode("utf-8")


def build_browser_enroll_transcript(
    device_id: str,
    browser_key_id: str,
    origin: str,
    nonce_b64: str,
) -> bytes:
    return f"luna-sol-browser-enroll-v2|{device_id}|{browser_key_id}|{origin}|{nonce_b64}".encode("utf-8")


def build_handoff_arm_transcript(device_id: str, root_hash: str, nonce_b64: str) -> bytes:
    return f"luna-sol-handoff-arm-v2|{device_id}|{root_hash}|{nonce_b64}".encode("utf-8")


def build_browser_handoff_transcript(
    handoff_id: str,
    device_id: str,
    browser_key_id: str,
    origin: str,
    nonce_b64: str,
) -> bytes:
    return (
        f"luna-sol-browser-session-v2|{handoff_id}|{device_id}|{browser_key_id}|{origin}|{nonce_b64}"
    ).encode("utf-8")


@dataclass
class _UnlockTokenRecord:
    token_sha256: str
    owner_actor: str
    issued_at_epoch: float
    expires_at_epoch: float
    consumed: bool = False


@dataclass
class _LauncherNonceRecord:
    nonce_b64: str
    op: str  # "arm" or "enroll"
    device_id: str
    issued_at_epoch: float
    expires_at_epoch: float
    consumed: bool = False


@dataclass
class _BrowserEnrollChallengeRecord:
    challenge_id: str
    device_id: str
    session_id: str
    actor_id: str
    origin: str
    enroll_nonce_b64: str
    issued_at_epoch: float
    expires_at_epoch: float
    consumed: bool = False


@dataclass
class _ArmedBrowserHandoffRecord:
    handoff_id: str
    device_id: str
    device_label: str
    owner_actor: str
    browser_key_id: str
    browser_public_key_p256_spki_b64: str
    expected_origin: str
    browser_nonce_b64: str
    device_expires_at_epoch: float
    armed_at_epoch: float
    expires_at_epoch: float
    failed_attempts: int = 0
    consumed: bool = False


@dataclass
class OwnerSessionRecord:
    session_id: str
    session_sha256: str
    actor_id: str
    csrf_token: str
    created_at_epoch: float
    inactivity_expires_at_epoch: float
    absolute_expires_at_epoch: float
    last_activity_epoch: float
    auth_method: str = "manual_unlock"  # "manual_unlock" | "trusted_device"
    device_id: Optional[str] = None
    browser_key_id: Optional[str] = None
    device_label: Optional[str] = None
    device_expires_at_epoch: Optional[float] = None
    created_revocation_epoch: int = 0
    last_verified_revocation_epoch: int = 0
    created_lock_epoch: int = 0
    revoked: bool = False
    revoked_reason: Optional[str] = None
    revoked_event: threading.Event = field(default_factory=threading.Event)
    _async_waiters_lock: threading.Lock = field(default_factory=threading.Lock)
    _async_waiters: List[Tuple[asyncio.AbstractEventLoop, asyncio.Event]] = field(default_factory=list)

    @property
    def expires_at_epoch(self) -> float:
        return min(self.inactivity_expires_at_epoch, self.absolute_expires_at_epoch)

    def register_async_revocation_waiter(
        self,
        loop: asyncio.AbstractEventLoop,
        event: asyncio.Event,
    ) -> None:
        with self._async_waiters_lock:
            if self.revoked or self.revoked_event.is_set():
                loop.call_soon_threadsafe(event.set)
                return
            self._async_waiters.append((loop, event))

    def unregister_async_revocation_waiter(self, event: asyncio.Event) -> None:
        with self._async_waiters_lock:
            self._async_waiters = [(lp, ev) for (lp, ev) in self._async_waiters if ev is not event]

    def notify_revoked(self, reason: str = "session_revoked") -> None:
        self.revoked = True
        if not self.revoked_reason:
            self.revoked_reason = reason
        self.revoked_event.set()
        with self._async_waiters_lock:
            waiters = list(self._async_waiters)
            self._async_waiters.clear()
        for loop, ev in waiters:
            try:
                if not loop.is_closed():
                    loop.call_soon_threadsafe(ev.set)
            except Exception:
                pass


DEFAULT_STEP_UP_TTL_SECONDS: float = 60.0
DEFAULT_AUTO_ENROLL_TTL_SECONDS: float = 60.0


def build_step_up_transcript(
    challenge_id: str,
    action: str,
    target_id: str,
    origin: str,
    nonce_b64: str,
) -> bytes:
    return f"luna-sol-step-up-v1|{challenge_id}|{action}|{target_id}|{origin}|{nonce_b64}".encode("utf-8")


@dataclass
class _StepUpChallengeRecord:
    challenge_id: str
    session_sha256: str
    actor_id: str
    action: str
    target_id: str
    origin: str
    nonce_b64: str
    requires_webcrypto_signature: bool
    confirmation_token: Optional[str]
    device_id: Optional[str]
    browser_key_id: Optional[str]
    expires_at_epoch: float
    consumed: bool = False


@dataclass
class _AutoEnrollSlotRecord:
    challenge_id: str
    device_id: str
    device_label: str
    owner_actor: str
    expected_origin: str
    enroll_nonce_b64: str
    enrollment_code_sha256: str
    expires_at_epoch: float
    consumed: bool = False


class OwnerSessionManager:
    """Manages terminal unlock tokens, Trusted Device V2 asymmetric handoffs, HttpOnly sessions, CSRF, and proofs."""

    def __init__(
        self,
        *,
        owner_actor: str = "local_owner",
        clock_fn: Callable[[], float] = time.time,
        unlock_ttl_seconds: float = DEFAULT_UNLOCK_TTL_SECONDS,
        session_ttl_seconds: float = DEFAULT_SESSION_TTL_SECONDS,
        max_session_lifetime_seconds: float = DEFAULT_MAX_SESSION_LIFETIME_SECONDS,
        launcher_nonce_ttl_seconds: float = DEFAULT_LAUNCHER_NONCE_TTL_SECONDS,
        handoff_ttl_seconds: float = DEFAULT_HANDOFF_TTL_SECONDS,
        enrollment_ttl_seconds: float = DEFAULT_ENROLLMENT_TTL_SECONDS,
        max_unlock_failures: int = DEFAULT_UNLOCK_RATE_LIMIT_MAX_FAILURES,
        unlock_failure_window_seconds: float = DEFAULT_UNLOCK_RATE_LIMIT_WINDOW_SECONDS,
        allowed_hosts: Optional[Iterable[str]] = None,
        allowed_origins: Optional[Iterable[str]] = None,
        allow_testclient: bool = False,
        force_secure_cookie: bool = False,
        device_store: Optional[TrustedDeviceStore] = None,
        state_root: Optional[Path] = None,
    ) -> None:
        self.owner_actor = assert_human_actor(owner_actor, "orchestrator_owner_session")
        self.clock_fn = clock_fn
        self.unlock_ttl_seconds = float(unlock_ttl_seconds)
        self.session_ttl_seconds = float(session_ttl_seconds)
        self.max_session_lifetime_seconds = max(float(max_session_lifetime_seconds), float(session_ttl_seconds))
        self.launcher_nonce_ttl_seconds = float(launcher_nonce_ttl_seconds)
        self.handoff_ttl_seconds = float(handoff_ttl_seconds)
        self.enrollment_ttl_seconds = float(enrollment_ttl_seconds)
        self.max_unlock_failures = int(max_unlock_failures)
        self.unlock_failure_window_seconds = float(unlock_failure_window_seconds)
        self.allow_testclient = bool(allow_testclient)
        self.force_secure_cookie = bool(force_secure_cookie)
        self.device_store = device_store
        if state_root is not None:
            self.state_root: Optional[Path] = Path(state_root).expanduser().resolve()
        elif device_store is not None:
            self.state_root = device_store.state_root
        else:
            self.state_root = None

        hosts = {str(h).strip().lower() for h in (allowed_hosts or _LOOPBACK_HOSTS) if str(h).strip()}
        if self.allow_testclient:
            hosts.add("testserver")
        self.allowed_hosts: Set[str] = hosts
        self.explicit_allowed_origins: Optional[Set[str]] = (
            {str(o).strip().rstrip("/").lower() for o in allowed_origins if str(o).strip()}
            if allowed_origins is not None
            else None
        )

        self._lock = threading.Lock()
        self._unlock_tokens: Dict[str, _UnlockTokenRecord] = {}
        self._sessions: Dict[str, OwnerSessionRecord] = {}
        self._failed_unlock_attempts: Dict[str, Deque[float]] = {}
        self._used_operator_proof_nonces: Dict[str, float] = {}
        self._launcher_nonces: Dict[str, _LauncherNonceRecord] = {}
        self._armed_handoffs: Dict[str, _ArmedBrowserHandoffRecord] = {}
        self._enroll_challenges: Dict[str, _BrowserEnrollChallengeRecord] = {}
        self._step_up_challenges: Dict[str, _StepUpChallengeRecord] = {}
        self._auto_enroll_slots: Dict[str, _AutoEnrollSlotRecord] = {}
        self._explicitly_locked: bool = False

    def _current_store_epochs(self) -> Tuple[int, int]:
        if self.device_store is None:
            return 0, 0
        return self.device_store.get_epochs()

    def _canonical_origin_from_request(self, request: Request) -> str:
        origin = (request.headers.get("origin") or "").strip().rstrip("/").lower()
        if origin:
            return origin
        scheme = (request.url.scheme or "http").lower()
        host_hdr = (request.headers.get("host") or "").strip().lower()
        return f"{scheme}://{host_hdr}" if host_hdr else ""

    # ---------------- Request Boundary Checks ----------------

    def validate_request_boundary(
        self,
        request: Request,
        *,
        is_mutation: bool = False,
        require_strict_same_origin_fetch: bool = False,
    ) -> None:
        """Enforces loopback client, strict Host allowlist (anti-DNS-rebinding), and Origin / Sec-Fetch-Site checks."""
        # 1. Loopback client peer check
        client_host = request.client.host if request.client is not None else ""
        allowed_peers = {"127.0.0.1", "::1"}
        if self.allow_testclient:
            allowed_peers.add("testclient")
        if client_host not in allowed_peers and not _is_loopback_ip(client_host):
            raise HTTPException(
                status_code=403,
                detail="NON_LOOPBACK_CLIENT_FORBIDDEN: orchestrator API accepts loopback requests only.",
            )

        # 2. Strict Host header validation (blocks DNS rebinding)
        host_header = request.headers.get("host", "")
        parsed_host = _parse_host_header_hostname(host_header)
        if parsed_host is None or parsed_host not in self.allowed_hosts:
            raise HTTPException(
                status_code=403,
                detail="INVALID_HOST_HEADER: request Host header is not in the loopback allowlist.",
            )

        # 3. Strict Origin header validation (blocks cross-origin browser attacks)
        origin = request.headers.get("origin")
        if require_strict_same_origin_fetch and origin is None:
            raise HTTPException(
                status_code=403,
                detail="ORIGIN_HEADER_REQUIRED: explicit loopback Origin header is required.",
            )
        if origin is not None:
            norm_origin = origin.strip().rstrip("/").lower()
            if not norm_origin or norm_origin == "null":
                raise HTTPException(
                    status_code=403,
                    detail="INVALID_ORIGIN_HEADER: null or empty Origin is forbidden.",
                )
            if self.explicit_allowed_origins is not None:
                if norm_origin not in self.explicit_allowed_origins:
                    raise HTTPException(
                        status_code=403,
                        detail="INVALID_ORIGIN_HEADER: Origin is not in the configured allowlist.",
                    )
            else:
                parsed = urlparse(norm_origin)
                o_host = (parsed.hostname or "").lower()
                if (
                    parsed.scheme not in ("http", "https")
                    or parsed.path not in ("", "/")
                    or parsed.params
                    or parsed.query
                    or parsed.fragment
                    or o_host not in self.allowed_hosts
                ):
                    raise HTTPException(
                        status_code=403,
                        detail="INVALID_ORIGIN_HEADER: cross-origin or non-loopback Origin is forbidden.",
                    )

        # 4. Sec-Fetch-Site check on mutations and strict same-origin browser auth endpoints
        sfs = (request.headers.get("sec-fetch-site") or "").strip().lower()
        if require_strict_same_origin_fetch:
            if sfs != "same-origin":
                raise HTTPException(
                    status_code=403,
                    detail="SAME_ORIGIN_FETCH_METADATA_REQUIRED: Sec-Fetch-Site must be 'same-origin'.",
                )
        elif is_mutation:
            if sfs and sfs not in ("same-origin", "same-site", "none"):
                raise HTTPException(
                    status_code=403,
                    detail="CROSS_SITE_REQUEST_FORBIDDEN: cross-site mutation blocked by Sec-Fetch-Site policy.",
                )

    # ---------------- Terminal Single-Use Unlock ----------------

    def issue_unlock_token(
        self,
        *,
        owner_actor: Optional[str] = None,
        ttl_seconds: Optional[float] = None,
    ) -> Tuple[str, float]:
        """Generates a single-use terminal unlock token; stores ONLY its SHA-256 digest."""
        actor = assert_human_actor(owner_actor or self.owner_actor, "issue_unlock_token")
        now = float(self.clock_fn())
        ttl = float(ttl_seconds) if ttl_seconds is not None else self.unlock_ttl_seconds
        raw_token = f"orch_unlock_{secrets.token_urlsafe(32)}"
        digest = _sha256_hex(raw_token)
        expires_at = now + ttl
        with self._lock:
            self._purge_expired_locked(now)
            self._unlock_tokens[digest] = _UnlockTokenRecord(
                token_sha256=digest,
                owner_actor=actor,
                issued_at_epoch=now,
                expires_at_epoch=expires_at,
                consumed=False,
            )
        return raw_token, expires_at

    def _purge_expired_locked(self, now: float) -> None:
        stale_unlocks = [k for k, rec in self._unlock_tokens.items() if now > rec.expires_at_epoch + 300.0]
        for k in stale_unlocks:
            self._unlock_tokens.pop(k, None)
        stale_sessions = []
        for k, s in self._sessions.items():
            if s.revoked or now > s.inactivity_expires_at_epoch or now > s.absolute_expires_at_epoch:
                if not s.revoked:
                    s.notify_revoked("session_expired")
                if now > s.expires_at_epoch + 60.0 or s.revoked:
                    stale_sessions.append(k)
        for k in stale_sessions:
            self._sessions.pop(k, None)
        stale_nonces = [k for k, exp in self._used_operator_proof_nonces.items() if now > exp]
        for k in stale_nonces:
            self._used_operator_proof_nonces.pop(k, None)
        stale_lnonces = [
            k for k, rec in self._launcher_nonces.items() if rec.consumed or now > rec.expires_at_epoch + 30.0
        ]
        for k in stale_lnonces:
            self._launcher_nonces.pop(k, None)
        stale_handoffs = [
            k for k, rec in self._armed_handoffs.items() if rec.consumed or now > rec.expires_at_epoch + 30.0
        ]
        for k in stale_handoffs:
            self._armed_handoffs.pop(k, None)
        stale_enrolls = [
            k for k, rec in self._enroll_challenges.items() if rec.consumed or now > rec.expires_at_epoch + 30.0
        ]
        for k in stale_enrolls:
            self._enroll_challenges.pop(k, None)
        stale_stepups = [
            k for k, rec in self._step_up_challenges.items() if rec.consumed or now > rec.expires_at_epoch + 30.0
        ]
        for k in stale_stepups:
            self._step_up_challenges.pop(k, None)
        stale_auto = [
            k for k, rec in self._auto_enroll_slots.items() if rec.consumed or now > rec.expires_at_epoch + 30.0
        ]
        for k in stale_auto:
            self._auto_enroll_slots.pop(k, None)

    def _check_and_record_unlock_rate_limit_locked(self, client_key: str, now: float, *, record_failure: bool) -> None:
        dq = self._failed_unlock_attempts.setdefault(client_key, deque())
        cutoff = now - self.unlock_failure_window_seconds
        while dq and dq[0] < cutoff:
            dq.popleft()
        if len(dq) >= self.max_unlock_failures:
            raise HTTPException(
                status_code=429,
                detail="UNLOCK_RATE_LIMITED: too many failed unlock attempts; wait before retrying.",
            )
        if record_failure:
            dq.append(now)

    def _set_session_cookie(self, request: Request, response: Response, raw_session: str) -> None:
        is_https = self.force_secure_cookie or (request.url.scheme == "https")
        response.set_cookie(
            key=SESSION_COOKIE_NAME,
            value=raw_session,
            max_age=int(self.max_session_lifetime_seconds),
            path="/api",
            httponly=True,
            samesite="strict",
            secure=is_https,
        )

    def _mint_session_locked(
        self,
        *,
        actor_id: str,
        now: float,
        auth_method: str,
        rev_epoch: int,
        lock_epoch: int,
        device_id: Optional[str] = None,
        browser_key_id: Optional[str] = None,
        device_label: Optional[str] = None,
        device_expires_at_epoch: Optional[float] = None,
    ) -> Tuple[str, OwnerSessionRecord]:
        raw_session = secrets.token_urlsafe(32)
        sess_sha = _sha256_hex(raw_session)
        csrf_token = secrets.token_hex(32)
        abs_exp = now + self.max_session_lifetime_seconds
        if device_expires_at_epoch is not None:
            abs_exp = min(abs_exp, float(device_expires_at_epoch))
        inact_exp = min(now + self.session_ttl_seconds, abs_exp)
        sess = OwnerSessionRecord(
            session_id=f"osess_{secrets.token_hex(8)}",
            session_sha256=sess_sha,
            actor_id=actor_id,
            csrf_token=csrf_token,
            created_at_epoch=now,
            inactivity_expires_at_epoch=inact_exp,
            absolute_expires_at_epoch=abs_exp,
            last_activity_epoch=now,
            auth_method=auth_method,
            device_id=device_id,
            browser_key_id=browser_key_id,
            device_label=device_label,
            device_expires_at_epoch=device_expires_at_epoch,
            created_revocation_epoch=rev_epoch,
            last_verified_revocation_epoch=rev_epoch,
            created_lock_epoch=lock_epoch,
            revoked=False,
        )
        self._sessions[sess_sha] = sess
        return raw_session, sess

    def exchange_unlock_token(
        self,
        *,
        unlock_token: str,
        request: Request,
        response: Response,
    ) -> OwnerSessionRecord:
        """Atomically consumes a valid single-use unlock token and issues an HttpOnly SameSite=Strict session."""
        now = float(self.clock_fn())
        client_key = request.client.host if request.client is not None else "unknown"
        supplied = str(unlock_token or "").strip()
        digest = _sha256_hex(supplied) if supplied else ""
        rev_epoch, lock_epoch = self._current_store_epochs()

        with self._lock:
            self._purge_expired_locked(now)
            self._check_and_record_unlock_rate_limit_locked(client_key, now, record_failure=False)

            rec = self._unlock_tokens.get(digest) if digest else None
            if rec is None:
                self._check_and_record_unlock_rate_limit_locked(client_key, now, record_failure=True)
                raise HTTPException(status_code=401, detail="UNLOCK_TOKEN_INVALID: invalid terminal unlock token.")
            if rec.consumed:
                self._check_and_record_unlock_rate_limit_locked(client_key, now, record_failure=True)
                raise HTTPException(
                    status_code=401,
                    detail="UNLOCK_TOKEN_ALREADY_USED: terminal unlock token is single-use and already consumed.",
                )
            if now > rec.expires_at_epoch:
                rec.consumed = True
                self._check_and_record_unlock_rate_limit_locked(client_key, now, record_failure=True)
                raise HTTPException(
                    status_code=401,
                    detail="UNLOCK_TOKEN_EXPIRED: terminal unlock token has expired; issue a fresh token from terminal.",
                )

            rec.consumed = True
            self._explicitly_locked = False
            self._failed_unlock_attempts.pop(client_key, None)

            raw_session, sess = self._mint_session_locked(
                actor_id=rec.owner_actor,
                now=now,
                auth_method="manual_unlock",
                rev_epoch=rev_epoch,
                lock_epoch=lock_epoch,
            )

        self._set_session_cookie(request, response, raw_session)
        return sess

    # ---------------- Trusted Device V2: Launcher Ed25519 IPC Flows ----------------

    def _require_device_store(self) -> TrustedDeviceStore:
        if self.device_store is None:
            raise RuntimeError("TRUSTED_DEVICE_STORE_UNCONFIGURED: no TrustedDeviceStore attached.")
        return self.device_store

    def begin_launcher_device_enroll(self, *, device_id: str) -> str:
        """Issues a 5s single-use nonce for Ed25519 PoP during terminal `device pair`."""
        did = str(device_id or "").strip()
        if not _DEVICE_ID_RE.match(did):
            raise ValueError("INVALID_DEVICE_ID: malformed device identifier.")
        now = float(self.clock_fn())
        nonce_b64 = mint_wire_token(lambda: b64url_encode(secrets.token_bytes(32)))
        with self._lock:
            self._purge_expired_locked(now)
            self._launcher_nonces[nonce_b64] = _LauncherNonceRecord(
                nonce_b64=nonce_b64,
                op="enroll",
                device_id=did,
                issued_at_epoch=now,
                expires_at_epoch=now + self.launcher_nonce_ttl_seconds,
                consumed=False,
            )
        return nonce_b64

    def complete_launcher_device_enroll(
        self,
        *,
        device_id: str,
        device_label: str,
        owner_actor: str,
        linux_uid: int,
        device_public_key_ed25519_b64: str,
        nonce_b64: str,
        signature_b64: str,
        enrollment_code_sha256: str,
        ttl_days: int = DEFAULT_DEVICE_TTL_DAYS,
    ) -> TrustedDeviceRecord:
        """Verifies Ed25519 PoP over single-use nonce and creates recoverable `PENDING_BROWSER_BIND` row."""
        store = self._require_device_store()
        did = str(device_id or "").strip()
        if not _DEVICE_ID_RE.match(did):
            raise ValueError("INVALID_DEVICE_ID: malformed device identifier.")
        now = float(self.clock_fn())
        with self._lock:
            self._purge_expired_locked(now)
            nrec = self._launcher_nonces.get(nonce_b64)
            if nrec is None or nrec.consumed or nrec.op != "enroll" or nrec.device_id != did:
                raise PermissionError("LAUNCHER_NONCE_INVALID: unknown, wrong-op, or already-used enroll nonce.")
            nrec.consumed = True  # Single-use regardless of signature outcome
            if now > nrec.expires_at_epoch:
                raise PermissionError("LAUNCHER_NONCE_EXPIRED: launcher enroll nonce expired.")

        transcript = build_device_enroll_transcript(did, store.root_hash, nonce_b64)
        if not verify_ed25519(device_public_key_ed25519_b64, transcript, signature_b64):
            raise PermissionError("DEVICE_POP_SIGNATURE_INVALID: Ed25519 Proof-of-Possession failed.")

        return store.create_pending_enrollment(
            device_id=did,
            device_label=device_label,
            owner_actor=owner_actor,
            linux_uid=linux_uid,
            device_public_key_ed25519_b64=device_public_key_ed25519_b64,
            enrollment_code_sha256=enrollment_code_sha256,
            ttl_days=ttl_days,
            enrollment_ttl_seconds=self.enrollment_ttl_seconds,
        )

    def begin_launcher_arm(self, *, device_id: str, peer_uid: int) -> str:
        """Validates active enrolled device and issues a 5s single-use Ed25519 arming nonce."""
        store = self._require_device_store()
        did = str(device_id or "").strip()
        if not _DEVICE_ID_RE.match(did):
            raise PermissionError("INVALID_DEVICE_ID: malformed device identifier.")
        now = float(self.clock_fn())
        rec = store.get_active_device_by_id(did, now=now)
        if rec is None:
            raise PermissionError("DEVICE_NOT_ACTIVE: device is unknown, pending, expired, or revoked.")
        if rec.linux_uid != int(peer_uid):
            raise PermissionError("DEVICE_UID_MISMATCH: peer UID does not match enrolled device UID.")
        nonce_b64 = mint_wire_token(lambda: b64url_encode(secrets.token_bytes(32)))
        with self._lock:
            self._purge_expired_locked(now)
            self._launcher_nonces[nonce_b64] = _LauncherNonceRecord(
                nonce_b64=nonce_b64,
                op="arm",
                device_id=did,
                issued_at_epoch=now,
                expires_at_epoch=now + self.launcher_nonce_ttl_seconds,
                consumed=False,
            )
        return nonce_b64

    def complete_launcher_arm(
        self,
        *,
        device_id: str,
        peer_uid: int,
        nonce_b64: str,
        signature_b64: str,
    ) -> Dict[str, Any]:
        """Verifies Ed25519 launcher proof (public-key-only from SQLite) and arms a 15s browser-bound challenge.

        Returns ONLY non-secret status metadata (`{"ok": True, "ttl_seconds": ...}`) — never returns
        `handoff_id`, `browser_nonce`, or any session secret to the launcher.
        """
        store = self._require_device_store()
        did = str(device_id or "").strip()
        now = float(self.clock_fn())
        with self._lock:
            self._purge_expired_locked(now)
            nrec = self._launcher_nonces.get(nonce_b64)
            if nrec is None or nrec.consumed or nrec.op != "arm" or nrec.device_id != did:
                raise PermissionError("LAUNCHER_NONCE_INVALID: unknown, wrong-op, or already-used arm nonce.")
            nrec.consumed = True
            if now > nrec.expires_at_epoch:
                raise PermissionError("LAUNCHER_NONCE_EXPIRED: launcher arm nonce expired.")

        rec = store.get_active_device_by_id(did, now=now)
        if rec is None:
            raise PermissionError("DEVICE_NOT_ACTIVE: device is expired or revoked.")
        if rec.linux_uid != int(peer_uid):
            raise PermissionError("DEVICE_UID_MISMATCH: peer UID mismatch.")

        transcript = build_handoff_arm_transcript(did, store.root_hash, nonce_b64)
        if not verify_ed25519(rec.device_public_key_ed25519_b64, transcript, signature_b64):
            raise PermissionError("LAUNCHER_SIGNATURE_INVALID: Ed25519 device signature verification failed.")

        # Re-check active status atomically in SQLite & record audit event
        active_rec, _rev_epoch = store.record_device_use(
            did,
            event_type="TRUSTED_DEVICE_HANDOFF_ARMED",
            details={"peer_uid": int(peer_uid)},
        )
        if active_rec is None or not active_rec.browser_key_id or not active_rec.browser_public_key_p256_spki_b64 or not active_rec.expected_origin:
            raise PermissionError("DEVICE_NOT_ACTIVE: device was revoked concurrently.")

        handoff_id = f"hnd_{secrets.token_hex(16)}"
        browser_nonce_b64 = mint_wire_token(lambda: b64url_encode(secrets.token_bytes(32)))
        handoff = _ArmedBrowserHandoffRecord(
            handoff_id=handoff_id,
            device_id=active_rec.device_id,
            device_label=active_rec.device_label,
            owner_actor=active_rec.owner_actor,
            browser_key_id=active_rec.browser_key_id,
            browser_public_key_p256_spki_b64=active_rec.browser_public_key_p256_spki_b64,
            expected_origin=active_rec.expected_origin,
            browser_nonce_b64=browser_nonce_b64,
            device_expires_at_epoch=active_rec.expires_at_epoch,
            armed_at_epoch=now,
            expires_at_epoch=now + self.handoff_ttl_seconds,
            failed_attempts=0,
            consumed=False,
        )

        with self._lock:
            self._purge_expired_locked(now)
            # Clear explicit lock fence ONLY upon valid Ed25519 launcher proof
            self._explicitly_locked = False
            # Replace any prior unconsumed armed handoff for this same device_id (max 1 active per device)
            stale_same_dev = [
                hid for hid, h in self._armed_handoffs.items() if h.device_id == active_rec.device_id
            ]
            for hid in stale_same_dev:
                self._armed_handoffs.pop(hid, None)
            self._armed_handoffs[handoff_id] = handoff

        return {
            "ok": True,
            "device_id": active_rec.device_id,
            "expected_origin": active_rec.expected_origin,
            "ttl_seconds": self.handoff_ttl_seconds,
        }

    # ---------------- Trusted Device V2: Browser Enrollment Challenge & Completion ----------------

    def issue_browser_enroll_challenge(
        self,
        *,
        enrollment_code: str,
        session: OwnerSessionRecord,
        request: Request,
    ) -> Dict[str, Any]:
        """Binds an unexpired `PENDING_BROWSER_BIND` enrollment strictly to `session.session_id` + `origin`."""
        store = self._require_device_store()
        now = float(self.clock_fn())
        client_key = request.client.host if request.client is not None else "unknown"
        origin = self._canonical_origin_from_request(request)
        supplied = str(enrollment_code or "").strip()
        code_sha = _sha256_hex(supplied) if supplied else ""

        with self._lock:
            self._purge_expired_locked(now)
            self._check_and_record_unlock_rate_limit_locked(client_key, now, record_failure=False)

        try:
            rec = store.bind_pending_enrollment_to_session(
                enrollment_code_sha256=code_sha,
                session_id=session.session_id,
                owner_actor=session.actor_id,
            )
        except PermissionError as exc:
            raise HTTPException(status_code=409, detail=str(exc)) from exc

        if rec is None:
            with self._lock:
                self._check_and_record_unlock_rate_limit_locked(client_key, now, record_failure=True)
            raise HTTPException(
                status_code=401,
                detail="ENROLLMENT_CODE_INVALID: unrecognized, expired, or already-used enrollment code.",
            )

        challenge_id = f"enrc_{secrets.token_hex(16)}"
        enroll_nonce_b64 = mint_wire_token(lambda: b64url_encode(secrets.token_bytes(32)))
        exp = min(now + self.enrollment_ttl_seconds, rec.enrollment_expires_at_epoch or (now + self.enrollment_ttl_seconds))
        with self._lock:
            self._failed_unlock_attempts.pop(client_key, None)
            # Supersede any prior challenge for the same (device_id, session_id)
            old_ids = [
                cid
                for cid, c in self._enroll_challenges.items()
                if c.device_id == rec.device_id and c.session_id == session.session_id
            ]
            for cid in old_ids:
                self._enroll_challenges.pop(cid, None)
            self._enroll_challenges[challenge_id] = _BrowserEnrollChallengeRecord(
                challenge_id=challenge_id,
                device_id=rec.device_id,
                session_id=session.session_id,
                actor_id=session.actor_id,
                origin=origin,
                enroll_nonce_b64=enroll_nonce_b64,
                issued_at_epoch=now,
                expires_at_epoch=exp,
                consumed=False,
            )

        return {
            "challenge_id": challenge_id,
            "device_id": rec.device_id,
            "device_label": rec.device_label,
            "origin": origin,
            "enroll_nonce_b64": enroll_nonce_b64,
            "expires_at_epoch": exp,
        }

    def complete_browser_enroll(
        self,
        *,
        challenge_id: str,
        device_id: str,
        browser_key_id: str,
        browser_public_key_spki_b64: str,
        pop_signature_b64: str,
        session: OwnerSessionRecord,
        request: Request,
    ) -> TrustedDeviceRecord:
        """Verifies ECDSA P-256 browser-profile PoP bound to `session_id` + `device_id` and commits `ACTIVE`."""
        store = self._require_device_store()
        now = float(self.clock_fn())
        origin = self._canonical_origin_from_request(request)
        bkey = str(browser_key_id or "").strip()
        if not _BROWSER_KEY_ID_RE.match(bkey):
            raise HTTPException(
                status_code=400,
                detail="INVALID_BROWSER_KEY_ID: browser_key_id must match bkey_<32 hex chars>.",
            )
        try:
            validate_p256_spki_public_key(browser_public_key_spki_b64)
        except Exception as exc:
            raise HTTPException(status_code=400, detail=f"INVALID_BROWSER_PUBLIC_KEY: {exc}") from exc

        # Idempotent recovery path: if completion already committed and ACK was lost
        existing = store.get_device(device_id)
        if (
            existing is not None
            and existing.status == DEVICE_STATUS_ACTIVE
            and existing.owner_actor == session.actor_id
            and existing.browser_key_id == bkey
            and existing.browser_public_key_p256_spki_b64 == browser_public_key_spki_b64
            and existing.expected_origin == origin
        ):
            return existing

        with self._lock:
            self._purge_expired_locked(now)
            ch = self._enroll_challenges.get(challenge_id)
            if ch is None or ch.consumed:
                raise HTTPException(
                    status_code=401,
                    detail="ENROLLMENT_CHALLENGE_INVALID: unknown, expired, or already-used enrollment challenge.",
                )
            if ch.device_id != device_id:
                raise HTTPException(
                    status_code=403,
                    detail="ENROLLMENT_DEVICE_MISMATCH: challenge does not belong to the target device record.",
                )
            if ch.session_id != session.session_id or ch.actor_id != session.actor_id:
                raise HTTPException(
                    status_code=403,
                    detail="ENROLLMENT_SESSION_MISMATCH: challenge is bound to a different authenticated session.",
                )
            if ch.origin != origin:
                raise HTTPException(
                    status_code=403,
                    detail="ENROLLMENT_ORIGIN_MISMATCH: completion origin does not match challenge origin.",
                )
            if now > ch.expires_at_epoch:
                ch.consumed = True
                raise HTTPException(
                    status_code=401,
                    detail="ENROLLMENT_CHALLENGE_EXPIRED: enrollment challenge expired before completion.",
                )

        transcript = build_browser_enroll_transcript(device_id, bkey, origin, ch.enroll_nonce_b64)
        if not verify_ecdsa_p256_sha256(browser_public_key_spki_b64, transcript, pop_signature_b64):
            with self._lock:
                ch_ref = self._enroll_challenges.get(challenge_id)
                if ch_ref is not None:
                    ch_ref.consumed = True
            raise HTTPException(
                status_code=401,
                detail="BROWSER_POP_SIGNATURE_INVALID: ECDSA P-256 browser Proof-of-Possession failed.",
            )

        try:
            activated = store.activate_enrollment(
                device_id=device_id,
                session_id=session.session_id,
                owner_actor=session.actor_id,
                browser_key_id=bkey,
                browser_public_key_p256_spki_b64=browser_public_key_spki_b64,
                expected_origin=origin,
            )
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except PermissionError as exc:
            raise HTTPException(status_code=403, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=409, detail=str(exc)) from exc

        with self._lock:
            ch_ref = self._enroll_challenges.get(challenge_id)
            if ch_ref is not None:
                ch_ref.consumed = True
        return activated

    # ---------------- Trusted Device V2: Browser-Bound Session Handoff ----------------

    def issue_browser_handoff_challenge(
        self,
        *,
        browser_key_id: str,
        request: Request,
    ) -> Dict[str, Any]:
        """Returns the public single-use browser challenge ONLY when an armed handoff matches `browser_key_id`."""
        now = float(self.clock_fn())
        client_key = request.client.host if request.client is not None else "unknown"
        origin = self._canonical_origin_from_request(request)
        bkey = str(browser_key_id or "").strip()

        with self._lock:
            self._purge_expired_locked(now)
            self._check_and_record_unlock_rate_limit_locked(client_key, now, record_failure=False)
            if self._explicitly_locked:
                raise HTTPException(
                    status_code=401,
                    detail="SESSION_LOCKED: workspace is explicitly locked; re-launch via desktop launcher or unlock manually.",
                )
            if not _BROWSER_KEY_ID_RE.match(bkey):
                self._check_and_record_unlock_rate_limit_locked(client_key, now, record_failure=True)
                raise HTTPException(status_code=401, detail="HANDOFF_NOT_ARMED: no matching armed handoff.")

            matched: Optional[_ArmedBrowserHandoffRecord] = None
            for rec in self._armed_handoffs.values():
                if rec.consumed or now > rec.expires_at_epoch:
                    continue
                if hmac.compare_digest(rec.browser_key_id, bkey) and rec.expected_origin == origin:
                    matched = rec
                    break

            if matched is None:
                self._check_and_record_unlock_rate_limit_locked(client_key, now, record_failure=True)
                raise HTTPException(status_code=401, detail="HANDOFF_NOT_ARMED: no matching armed handoff.")

            # Authoritative SQLite active check (IPC-independent)
            if self.device_store is not None:
                db_rec = self.device_store.get_active_device_by_id(matched.device_id, now=now)
                if db_rec is None:
                    matched.consumed = True
                    self._armed_handoffs.pop(matched.handoff_id, None)
                    raise HTTPException(status_code=401, detail="DEVICE_REVOKED: trusted device is no longer active.")

            return {
                "handoff_id": matched.handoff_id,
                "device_id": matched.device_id,
                "browser_key_id": matched.browser_key_id,
                "browser_nonce_b64": matched.browser_nonce_b64,
                "expires_in_seconds": round(max(0.0, matched.expires_at_epoch - now), 2),
            }

    def complete_browser_handoff(
        self,
        *,
        handoff_id: str,
        browser_key_id: str,
        signature_b64: str,
        request: Request,
        response: Response,
    ) -> OwnerSessionRecord:
        """Atomically verifies browser-profile ECDSA P-256 signature and issues an HttpOnly SameSite=Strict session."""
        now = float(self.clock_fn())
        client_key = request.client.host if request.client is not None else "unknown"
        origin = self._canonical_origin_from_request(request)
        hid = str(handoff_id or "").strip()
        bkey = str(browser_key_id or "").strip()

        with self._lock:
            self._purge_expired_locked(now)
            self._check_and_record_unlock_rate_limit_locked(client_key, now, record_failure=False)
            if self._explicitly_locked:
                raise HTTPException(
                    status_code=401,
                    detail="SESSION_LOCKED: workspace is explicitly locked.",
                )
            handoff = self._armed_handoffs.get(hid)
            if handoff is None:
                self._check_and_record_unlock_rate_limit_locked(client_key, now, record_failure=True)
                raise HTTPException(
                    status_code=401,
                    detail="HANDOFF_INVALID: unknown, expired, or already-used handoff.",
                )
            if handoff.consumed:
                self._check_and_record_unlock_rate_limit_locked(client_key, now, record_failure=True)
                raise HTTPException(
                    status_code=401,
                    detail="HANDOFF_ALREADY_USED: handoff is single-use and already consumed.",
                )
            if now > handoff.expires_at_epoch:
                handoff.consumed = True
                self._armed_handoffs.pop(hid, None)
                self._check_and_record_unlock_rate_limit_locked(client_key, now, record_failure=True)
                raise HTTPException(
                    status_code=401,
                    detail="HANDOFF_EXPIRED: 15-second browser handoff window expired.",
                )
            if not hmac.compare_digest(handoff.browser_key_id, bkey) or handoff.expected_origin != origin:
                self._check_and_record_unlock_rate_limit_locked(client_key, now, record_failure=True)
                raise HTTPException(
                    status_code=401,
                    detail="HANDOFF_BINDING_MISMATCH: browser_key_id or origin does not match armed handoff.",
                )

            transcript = build_browser_handoff_transcript(
                handoff.handoff_id,
                handoff.device_id,
                handoff.browser_key_id,
                handoff.expected_origin,
                handoff.browser_nonce_b64,
            )
            if not verify_ecdsa_p256_sha256(
                handoff.browser_public_key_p256_spki_b64,
                transcript,
                signature_b64,
            ):
                handoff.failed_attempts += 1
                self._check_and_record_unlock_rate_limit_locked(client_key, now, record_failure=True)
                if handoff.failed_attempts >= MAX_HANDOFF_INVALID_SIGNATURE_ATTEMPTS:
                    handoff.consumed = True
                    self._armed_handoffs.pop(hid, None)
                raise HTTPException(
                    status_code=401,
                    detail="HANDOFF_SIGNATURE_INVALID: browser-profile ECDSA P-256 signature verification failed.",
                )

            # Atomically consume BEFORE committing session so concurrent requests race safely (strictly 1 winner)
            handoff.consumed = True
            self._armed_handoffs.pop(hid, None)

        # Authoritative SQLite check + audit inside BEGIN IMMEDIATE (handles concurrent CLI revocation!)
        rev_epoch = 0
        lock_epoch = 0
        device_label = handoff.device_label
        device_expires_at = handoff.device_expires_at_epoch
        if self.device_store is not None:
            active_rec, rev_epoch = self.device_store.record_device_use(
                handoff.device_id,
                event_type="TRUSTED_DEVICE_SESSION_ESTABLISHED",
                details={"browser_key_id": handoff.browser_key_id, "origin": origin},
            )
            _re2, lock_epoch = self.device_store.get_epochs()
            if active_rec is None:
                raise HTTPException(
                    status_code=401,
                    detail="DEVICE_REVOKED: trusted device was revoked or expired before session establishment.",
                )
            device_label = active_rec.device_label
            device_expires_at = active_rec.expires_at_epoch

        with self._lock:
            if self._explicitly_locked:
                raise HTTPException(status_code=401, detail="SESSION_LOCKED: workspace was locked concurrently.")
            self._failed_unlock_attempts.pop(client_key, None)
            raw_session, sess = self._mint_session_locked(
                actor_id=handoff.owner_actor,
                now=now,
                auth_method="trusted_device",
                rev_epoch=rev_epoch,
                lock_epoch=lock_epoch,
                device_id=handoff.device_id,
                browser_key_id=handoff.browser_key_id,
                device_label=device_label,
                device_expires_at_epoch=device_expires_at,
            )

        # Post-mint double-check against concurrent revocation committed during the mint window
        if self.device_store is not None:
            post_rev_epoch, post_lock_epoch = self.device_store.get_epochs()
            if post_lock_epoch > lock_epoch or (
                post_rev_epoch > rev_epoch
                and self.device_store.get_active_device_by_id(handoff.device_id, now=now) is None
            ):
                with self._lock:
                    sess.notify_revoked("concurrent_revocation")
                    self._sessions.pop(sess.session_sha256, None)
                raise HTTPException(
                    status_code=401,
                    detail="DEVICE_REVOKED: concurrent revocation invalidated session before issuance.",
                )

        self._set_session_cookie(request, response, raw_session)
        return sess

    # ---------------- Session, Sliding Inactivity & Authoritative Revocation ----------------

    def is_session_active(
        self,
        session_sha256: str,
        *,
        now: Optional[float] = None,
        touch_activity: bool = False,
    ) -> Optional[OwnerSessionRecord]:
        """Authoritative session validator enforcing inactivity TTL, absolute TTL, lock_epoch, and SQLite revocation.

        `touch_activity=False` MUST be used by passive SSE polling and passive session probes so an idle
        open SSE stream cannot indefinitely extend authentication.
        """
        check_now = float(now) if now is not None else float(self.clock_fn())
        with self._lock:
            sess = self._sessions.get(session_sha256)
            if sess is None:
                return None
            if sess.revoked:
                return None
            if check_now > sess.absolute_expires_at_epoch:
                sess.notify_revoked("absolute_session_expired")
                self._sessions.pop(session_sha256, None)
                return None
            if check_now > sess.inactivity_expires_at_epoch:
                sess.notify_revoked("inactivity_session_expired")
                self._sessions.pop(session_sha256, None)
                return None
            if (
                sess.auth_method == "trusted_device"
                and sess.device_expires_at_epoch is not None
                and check_now > sess.device_expires_at_epoch
            ):
                sess.notify_revoked("device_expired")
                self._sessions.pop(session_sha256, None)
                return None

        # IPC-independent SQLite epoch & device check
        if self.device_store is not None:
            cur_rev_epoch, cur_lock_epoch = self.device_store.get_epochs()
            if cur_lock_epoch > sess.created_lock_epoch:
                with self._lock:
                    sess.notify_revoked("explicit_lock")
                    self._sessions.pop(session_sha256, None)
                return None
            if sess.auth_method == "trusted_device" and sess.device_id:
                if cur_rev_epoch != sess.last_verified_revocation_epoch:
                    active_rec = self.device_store.get_active_device_by_id(sess.device_id, now=check_now)
                    if active_rec is None:
                        with self._lock:
                            sess.notify_revoked("device_revoked")
                            self._sessions.pop(session_sha256, None)
                        return None
                    with self._lock:
                        sess.last_verified_revocation_epoch = cur_rev_epoch

        with self._lock:
            if sess.revoked:
                return None
            if touch_activity:
                sess.last_activity_epoch = check_now
                sess.inactivity_expires_at_epoch = min(
                    check_now + self.session_ttl_seconds,
                    sess.absolute_expires_at_epoch,
                )
            return sess

    def get_valid_session(
        self,
        request: Request,
        *,
        touch_activity: bool = False,
    ) -> Optional[OwnerSessionRecord]:
        raw_cookie = request.cookies.get(SESSION_COOKIE_NAME)
        if not raw_cookie:
            return None
        sess_sha = _sha256_hex(raw_cookie)
        return self.is_session_active(sess_sha, touch_activity=touch_activity)

    def require_session(
        self,
        request: Request,
        *,
        require_csrf: bool = False,
        touch_activity: bool = True,
    ) -> OwnerSessionRecord:
        self.validate_request_boundary(request, is_mutation=require_csrf)
        sess = self.get_valid_session(request, touch_activity=touch_activity)
        if sess is None:
            raise HTTPException(
                status_code=401,
                detail="OWNER_SESSION_REQUIRED: unlock locally with a trusted device or terminal single-use token.",
            )
        if require_csrf:
            supplied_csrf = (request.headers.get(CSRF_HEADER_NAME) or "").strip()
            if not supplied_csrf or not hmac.compare_digest(supplied_csrf, sess.csrf_token):
                raise HTTPException(
                    status_code=403,
                    detail="CSRF_TOKEN_INVALID: missing or invalid X-Orchestrator-CSRF header.",
                )
        return sess

    def revoke_session(
        self,
        request: Request,
        response: Response,
        *,
        explicit_lock: bool = True,
        actor_id: Optional[str] = None,
    ) -> int:
        """Explicit Lock / Logout: consistently revokes ALL relevant sessions for the owner actor.

        Triggers immediate revocation events on every open SSE stream, drops all armed handoffs
        and pending enrollment challenges, sets the explicit lock fence, and bumps SQLite `lock_epoch`.
        """
        raw_cookie = request.cookies.get(SESSION_COOKIE_NAME)
        target_actor = actor_id
        if raw_cookie:
            sess_sha = _sha256_hex(raw_cookie)
            with self._lock:
                cur = self._sessions.get(sess_sha)
                if cur is not None and not target_actor:
                    target_actor = cur.actor_id
        target_actor = target_actor or self.owner_actor

        if explicit_lock and self.device_store is not None:
            self.device_store.bump_lock_epoch(actor_id=target_actor, reason="explicit_owner_lock")

        revoked_count = 0
        with self._lock:
            if explicit_lock:
                self._explicitly_locked = True
                # Revoke ALL active sessions for this owner actor consistently across all tabs/windows
                to_revoke = [
                    (k, s)
                    for k, s in self._sessions.items()
                    if s.actor_id == target_actor
                ]
                for k, s in to_revoke:
                    s.notify_revoked("explicit_lock")
                    self._sessions.pop(k, None)
                    revoked_count += 1
                # Clear all armed handoffs and pending enrollment challenges for this owner
                for hid in [h for h, rec in self._armed_handoffs.items() if rec.owner_actor == target_actor]:
                    self._armed_handoffs[hid].consumed = True
                    self._armed_handoffs.pop(hid, None)
                for cid in [c for c, rec in self._enroll_challenges.items() if rec.actor_id == target_actor]:
                    self._enroll_challenges[cid].consumed = True
                    self._enroll_challenges.pop(cid, None)
                for sid in [c for c, rec in self._step_up_challenges.items() if rec.actor_id == target_actor]:
                    self._step_up_challenges[sid].consumed = True
                    self._step_up_challenges.pop(sid, None)
                for aid in [c for c, rec in self._auto_enroll_slots.items() if rec.owner_actor == target_actor]:
                    self._auto_enroll_slots[aid].consumed = True
                    self._auto_enroll_slots.pop(aid, None)
            elif raw_cookie:
                sess_sha = _sha256_hex(raw_cookie)
                s = self._sessions.pop(sess_sha, None)
                if s is not None:
                    s.notify_revoked("logout")
                    revoked_count = 1

        response.delete_cookie(
            key=SESSION_COOKIE_NAME,
            path="/api",
            httponly=True,
            samesite="strict",
        )
        return revoked_count

    def revoke_sessions_for_device(self, device_id: str, *, reason: str = "device_revoked") -> int:
        """Immediately revokes in-memory sessions, SSE waiters, and armed handoffs for a revoked `device_id`."""
        did = str(device_id or "").strip()
        revoked_count = 0
        with self._lock:
            for k, s in list(self._sessions.items()):
                if s.device_id == did:
                    s.notify_revoked(reason)
                    self._sessions.pop(k, None)
                    revoked_count += 1
            for hid, rec in list(self._armed_handoffs.items()):
                if rec.device_id == did:
                    rec.consumed = True
                    self._armed_handoffs.pop(hid, None)
            for cid, rec in list(self._enroll_challenges.items()):
                if rec.device_id == did:
                    rec.consumed = True
                    self._enroll_challenges.pop(cid, None)
        return revoked_count

    def revoke_all_trusted_device_sessions(self, *, reason: str = "device_revoked_all") -> int:
        """Immediately revokes every trusted-device session, SSE waiter, and armed handoff in memory."""
        revoked_count = 0
        with self._lock:
            for k, s in list(self._sessions.items()):
                if s.auth_method == "trusted_device":
                    s.notify_revoked(reason)
                    self._sessions.pop(k, None)
                    revoked_count += 1
            for hid, rec in list(self._armed_handoffs.items()):
                rec.consumed = True
                self._armed_handoffs.pop(hid, None)
            for cid, rec in list(self._enroll_challenges.items()):
                rec.consumed = True
                self._enroll_challenges.pop(cid, None)
        return revoked_count

    def shutdown_all_sessions(self) -> None:
        """Signals all active SSE consumers to terminate cleanly during graceful server shutdown."""
        with self._lock:
            for s in self._sessions.values():
                s.notify_revoked("server_shutdown")
            self._sessions.clear()
            self._armed_handoffs.clear()
            self._enroll_challenges.clear()
            self._step_up_challenges.clear()
            self._auto_enroll_slots.clear()
            self._launcher_nonces.clear()

    # ---------------- First-Launch Auto-Enrollment (Launcher IPC Only, Zero Secrets in URLs) ----------------

    def arm_first_launch_auto_enrollment(
        self,
        *,
        device_id: str,
        device_label: str,
        owner_actor: str,
        expected_origin: str,
        enrollment_code_sha256: str,
        ttl_seconds: float = DEFAULT_AUTO_ENROLL_TTL_SECONDS,
    ) -> Dict[str, Any]:
        """Arms a single-use 60s local auto-enrollment slot via SO_PEERCRED launcher IPC on first KDE launch."""
        actor = assert_human_actor(owner_actor, "arm_first_launch_auto_enrollment")
        code_sha = str(enrollment_code_sha256 or "").strip()
        if not code_sha:
            raise ValueError("INVALID_ENROLLMENT_CODE_HASH: enrollment_code_sha256 is required.")
        now = float(self.clock_fn())
        challenge_id = f"aenr_{secrets.token_hex(12)}"
        enroll_nonce_b64 = mint_wire_token(lambda: b64url_encode(secrets.token_bytes(24)))
        exp = now + max(10.0, min(float(ttl_seconds), 120.0))
        norm_origin = str(expected_origin or "").strip().rstrip("/").lower()
        with self._lock:
            self._purge_expired_locked(now)
            self._explicitly_locked = False
            self._auto_enroll_slots.clear()
            self._auto_enroll_slots[challenge_id] = _AutoEnrollSlotRecord(
                challenge_id=challenge_id,
                device_id=str(device_id),
                device_label=str(device_label or "Debian KDE Workstation"),
                owner_actor=actor,
                expected_origin=norm_origin,
                enroll_nonce_b64=enroll_nonce_b64,
                enrollment_code_sha256=code_sha,
                expires_at_epoch=exp,
                consumed=False,
            )
        return {
            "armed": True,
            "challenge_id": challenge_id,
            "device_id": str(device_id),
            "expires_at_epoch": exp,
        }

    def issue_auto_enroll_challenge(self, request: Request) -> Dict[str, Any]:
        """Returns the armed first-launch enrollment challenge for the isolated browser profile (or 404)."""
        self.validate_request_boundary(request, is_mutation=True, require_strict_same_origin_fetch=True)
        now = float(self.clock_fn())
        origin = self._canonical_origin_from_request(request)
        with self._lock:
            self._purge_expired_locked(now)
            if self._explicitly_locked:
                raise HTTPException(status_code=404, detail="AUTO_ENROLL_NOT_ARMED")
            matched: Optional[_AutoEnrollSlotRecord] = None
            for rec in self._auto_enroll_slots.values():
                if not rec.consumed and now <= rec.expires_at_epoch and rec.expected_origin == origin:
                    matched = rec
                    break
            if matched is None:
                raise HTTPException(status_code=404, detail="AUTO_ENROLL_NOT_ARMED")
            return {
                "challenge_id": matched.challenge_id,
                "device_id": matched.device_id,
                "device_label": matched.device_label,
                "origin": matched.expected_origin,
                "enroll_nonce_b64": matched.enroll_nonce_b64,
                "expires_at_epoch": matched.expires_at_epoch,
            }

    def complete_auto_enroll(
        self,
        *,
        challenge_id: str,
        device_id: str,
        browser_key_id: str,
        browser_public_key_spki_b64: str,
        pop_signature_b64: str,
        request: Request,
        response: Response,
    ) -> Tuple[TrustedDeviceRecord, OwnerSessionRecord]:
        """Verifies ECDSA P-256 PoP, commits ACTIVE trusted device, and establishes owner session in one step."""
        self.validate_request_boundary(request, is_mutation=True, require_strict_same_origin_fetch=True)
        store = self._require_device_store()
        now = float(self.clock_fn())
        origin = self._canonical_origin_from_request(request)
        bkey = str(browser_key_id or "").strip()
        if not _BROWSER_KEY_ID_RE.match(bkey):
            raise HTTPException(status_code=400, detail="INVALID_BROWSER_KEY_ID")
        try:
            validate_p256_spki_public_key(browser_public_key_spki_b64)
        except Exception as exc:
            raise HTTPException(status_code=400, detail=f"INVALID_BROWSER_PUBLIC_KEY: {exc}") from exc

        with self._lock:
            self._purge_expired_locked(now)
            if self._explicitly_locked:
                raise HTTPException(status_code=401, detail="SESSION_LOCKED")
            slot = self._auto_enroll_slots.get(challenge_id)
            if (
                slot is None
                or slot.consumed
                or now > slot.expires_at_epoch
                or slot.device_id != device_id
                or slot.expected_origin != origin
            ):
                raise HTTPException(status_code=401, detail="AUTO_ENROLL_CHALLENGE_INVALID")
            slot.consumed = True

        transcript = build_browser_enroll_transcript(device_id, bkey, origin, slot.enroll_nonce_b64)
        if not verify_ecdsa_p256_sha256(browser_public_key_spki_b64, transcript, pop_signature_b64):
            raise HTTPException(status_code=401, detail="BROWSER_POP_SIGNATURE_INVALID")

        rev_epoch, lock_epoch = store.get_epochs()
        with self._lock:
            raw_session, sess = self._mint_session_locked(
                actor_id=slot.owner_actor,
                now=now,
                auth_method="trusted_device",
                rev_epoch=rev_epoch,
                lock_epoch=lock_epoch,
                device_id=device_id,
                browser_key_id=bkey,
                device_label=slot.device_label,
                device_expires_at_epoch=None,
            )

        try:
            bound = store.bind_pending_enrollment_to_session(
                enrollment_code_sha256=slot.enrollment_code_sha256,
                session_id=sess.session_id,
                owner_actor=slot.owner_actor,
            )
            if bound is None or bound.device_id != device_id:
                raise PermissionError("AUTO_ENROLL_PENDING_RECORD_MISSING")
            activated = store.activate_enrollment(
                device_id=device_id,
                session_id=sess.session_id,
                owner_actor=slot.owner_actor,
                browser_key_id=bkey,
                browser_public_key_p256_spki_b64=browser_public_key_spki_b64,
                expected_origin=origin,
            )
            with self._lock:
                sess.device_expires_at_epoch = activated.expires_at_epoch
        except Exception as exc:
            with self._lock:
                sess.notify_revoked("auto_enroll_failed")
                self._sessions.pop(sess.session_sha256, None)
            raise HTTPException(status_code=409, detail=f"AUTO_ENROLL_ACTIVATE_FAILED: {exc}") from exc

        self._set_session_cookie(request, response, raw_session)
        return activated, sess

    # ---------------- Interactive Owner Step-Up Confirmation (No Terminal Secret Ceremony) ----------------

    def issue_step_up_challenge(
        self,
        *,
        session: OwnerSessionRecord,
        request: Request,
        action: str,
        target_id: str,
        ttl_seconds: float = DEFAULT_STEP_UP_TTL_SECONDS,
    ) -> Dict[str, Any]:
        """Issues a 60s single-use target-bound confirmation challenge for a privileged UI action."""
        clean_action = str(action or "").strip()
        clean_target = str(target_id or "").strip()
        if not clean_action or not clean_target:
            raise HTTPException(status_code=400, detail="INVALID_STEP_UP_TARGET: action and target_id are required.")
        now = float(self.clock_fn())
        origin = self._canonical_origin_from_request(request)
        challenge_id = f"step_{secrets.token_hex(12)}"
        nonce_b64 = mint_wire_token(lambda: b64url_encode(secrets.token_bytes(24)))
        exp = now + max(10.0, min(float(ttl_seconds), 120.0))

        requires_webcrypto = bool(
            session.auth_method == "trusted_device"
            and session.device_id
            and session.browser_key_id
            and self.device_store is not None
        )
        confirm_tok = None if requires_webcrypto else mint_wire_token(lambda: f"confirm_{secrets.token_urlsafe(18)}")
        with self._lock:
            self._purge_expired_locked(now)
            self._step_up_challenges[challenge_id] = _StepUpChallengeRecord(
                challenge_id=challenge_id,
                session_sha256=session.session_sha256,
                actor_id=session.actor_id,
                action=clean_action,
                target_id=clean_target,
                origin=origin,
                nonce_b64=nonce_b64,
                requires_webcrypto_signature=requires_webcrypto,
                confirmation_token=confirm_tok,
                device_id=session.device_id,
                browser_key_id=session.browser_key_id,
                expires_at_epoch=exp,
                consumed=False,
            )
        return {
            "challenge_id": challenge_id,
            "action": clean_action,
            "target_id": clean_target,
            "origin": origin,
            "nonce_b64": nonce_b64,
            "requires_webcrypto_signature": requires_webcrypto,
            "confirmation_token": confirm_tok,
            "expires_at_epoch": exp,
        }

    def verify_step_up_or_operator_proof(
        self,
        *,
        boundary: Optional[TrustedLocalOperatorBoundary],
        proof_payload: Optional[Dict[str, Any]],
        step_up_payload: Optional[Dict[str, Any]],
        session: OwnerSessionRecord,
        request: Request,
        expected_action: str,
        expected_target_id: str,
    ) -> OperatorAuthProof:
        """Accepts EITHER explicit CLI OperatorAuthProof OR a verified single-use interactive step-up confirmation.

        Fails closed with HTTP 403 OPERATOR_PROOF_REQUIRED if neither is valid.
        """
        if proof_payload is not None:
            return self.verify_operator_proof(
                boundary=boundary,
                proof_payload=proof_payload,
                expected_action=expected_action,
                expected_target_id=expected_target_id,
                expected_actor=session.actor_id,
            )

        if step_up_payload is None or not isinstance(step_up_payload, dict):
            return self.verify_operator_proof(
                boundary=boundary,
                proof_payload=None,
                expected_action=expected_action,
                expected_target_id=expected_target_id,
                expected_actor=session.actor_id,
            )

        if boundary is None:
            raise HTTPException(
                status_code=403,
                detail="OPERATOR_BOUNDARY_UNCONFIGURED: isolated orchestrator operator key is not configured.",
            )
        _assert_not_protected_state_location(boundary.key_path)
        now = float(self.clock_fn())
        origin = self._canonical_origin_from_request(request)
        cid = str(step_up_payload.get("challenge_id") or "").strip()

        with self._lock:
            self._purge_expired_locked(now)
            ch = self._step_up_challenges.get(cid)
            if ch is None or ch.consumed or now > ch.expires_at_epoch:
                raise HTTPException(
                    status_code=403,
                    detail="STEP_UP_CHALLENGE_INVALID: unknown, expired, or already-used confirmation challenge.",
                )
            if (
                ch.session_sha256 != session.session_sha256
                or ch.actor_id != session.actor_id
                or ch.action != expected_action
                or ch.target_id != expected_target_id
                or ch.origin != origin
            ):
                ch.consumed = True
                raise HTTPException(
                    status_code=403,
                    detail="STEP_UP_BINDING_MISMATCH: confirmation does not match target action, resource, or session.",
                )
            ch.consumed = True

        if ch.requires_webcrypto_signature:
            sig_b64 = str(step_up_payload.get("signature_b64") or "").strip()
            bkey = str(step_up_payload.get("browser_key_id") or "").strip()
            if not sig_b64 or not bkey or bkey != ch.browser_key_id:
                raise HTTPException(
                    status_code=403,
                    detail="STEP_UP_SIGNATURE_REQUIRED: trusted device P-256 signature is required to confirm this action.",
                )
            store = self._require_device_store()
            active_dev = store.get_active_device_by_id(ch.device_id or "", now=now)
            if active_dev is None or not active_dev.browser_public_key_p256_spki_b64:
                raise HTTPException(status_code=403, detail="DEVICE_REVOKED: trusted device is no longer active.")
            transcript = build_step_up_transcript(
                ch.challenge_id, ch.action, ch.target_id, ch.origin, ch.nonce_b64
            )
            if not verify_ecdsa_p256_sha256(active_dev.browser_public_key_p256_spki_b64, transcript, sig_b64):
                raise HTTPException(
                    status_code=403,
                    detail="STEP_UP_SIGNATURE_INVALID: browser P-256 confirmation signature verification failed.",
                )
        else:
            supplied_tok = str(step_up_payload.get("confirmation_token") or "").strip()
            if not ch.confirmation_token or not hmac.compare_digest(supplied_tok, ch.confirmation_token):
                raise HTTPException(
                    status_code=403,
                    detail="STEP_UP_CONFIRMATION_INVALID: interactive owner confirmation token mismatch.",
                )

        # Ensure isolated 0600 operator.key exists for this state_root before signing internal proof
        boundary.ensure_key_initialized()
        return boundary.issue_proof(
            actor_id=session.actor_id,
            action=expected_action,
            target_id=expected_target_id,
        )

    # ---------------- OperatorAuthProof Verification (NEVER Auto-Signed by Browser Session!) ----------------

    def verify_operator_proof(
        self,
        *,
        boundary: Optional[TrustedLocalOperatorBoundary],
        proof_payload: Optional[Dict[str, Any]],
        expected_action: str,
        expected_target_id: str,
        expected_actor: str,
    ) -> OperatorAuthProof:
        """Verifies an explicit OperatorAuthProof with single-use nonce anti-replay.

        Browser session alone NEVER satisfies this check.
        """
        if boundary is None:
            raise HTTPException(
                status_code=403,
                detail="OPERATOR_BOUNDARY_UNCONFIGURED: isolated orchestrator operator key is not configured.",
            )
        _assert_not_protected_state_location(boundary.key_path)
        if not proof_payload or not isinstance(proof_payload, dict):
            raise HTTPException(
                status_code=403,
                detail=(
                    f"OPERATOR_PROOF_REQUIRED: privileged action '{expected_action}' on '{expected_target_id}' "
                    "requires an explicit HMAC-signed OperatorAuthProof; browser session alone is insufficient."
                ),
            )
        try:
            proof = OperatorAuthProof(
                actor_id=str(proof_payload["actor_id"]),
                action=str(proof_payload["action"]),
                target_id=str(proof_payload["target_id"]),
                nonce=str(proof_payload["nonce"]),
                issued_at_epoch=float(proof_payload["issued_at_epoch"]),
                hmac_sha256=str(proof_payload["hmac_sha256"]),
            )
        except (KeyError, TypeError, ValueError) as exc:
            raise HTTPException(
                status_code=403,
                detail=f"OPERATOR_PROOF_MALFORMED: invalid OperatorAuthProof fields ({exc}).",
            ) from exc

        if not proof.nonce.strip() or len(proof.nonce.strip()) < 16:
            raise HTTPException(
                status_code=403,
                detail="OPERATOR_PROOF_INVALID_NONCE: nonce must be at least 16 characters.",
            )

        try:
            boundary.verify_proof(
                proof,
                expected_action=expected_action,
                expected_target_id=expected_target_id,
                expected_actor=expected_actor,
            )
        except (OperatorAuthenticationError, PermissionError, ValueError) as exc:
            raise HTTPException(status_code=403, detail=f"OPERATOR_PROOF_REJECTED: {exc}") from exc

        nonce_key = f"{proof.actor_id}:{proof.action}:{proof.target_id}:{proof.nonce}"
        now = float(self.clock_fn())
        with self._lock:
            self._purge_expired_locked(now)
            if nonce_key in self._used_operator_proof_nonces:
                raise HTTPException(
                    status_code=403,
                    detail="OPERATOR_PROOF_REPLAYED: single-use OperatorAuthProof nonce was already consumed.",
                )
            self._used_operator_proof_nonces[nonce_key] = now + max(boundary.proof_ttl_seconds + 60.0, 600.0)
        return proof


# ---------------------------------------------------------------------------
# Explicit Project Registry (Canonical Containment Under --state-root)
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class RegisteredProjectEntry:
    project_id: str
    db_path: Path
    workspace_path: Path
    state_dir: Path
    label: str
    read_only_workspace: bool = True
    registered_at_utc: str = ""

    def to_public_dict(self) -> Dict[str, Any]:
        return {
            "project_id": self.project_id,
            "db_path": str(self.db_path),
            "workspace_path": str(self.workspace_path),
            "state_dir": str(self.state_dir),
            "label": self.label,
            "read_only_workspace": self.read_only_workspace,
            "registered_at_utc": self.registered_at_utc,
        }


def validate_project_id_strict(project_id: str) -> str:
    pid = str(project_id or "").strip()
    if not pid or ".." in pid or "/" in pid or "\\" in pid or "\x00" in pid or not _PROJECT_ID_RE.match(pid):
        raise HTTPException(
            status_code=403,
            detail="INVALID_PROJECT_ID: project_id failed strict allowlist identifier validation.",
        )
    return pid


class ExplicitProjectRegistry:
    """Allowlisted project registry strictly contained inside an explicit --state-root directory."""

    def __init__(self, state_root: str | Path) -> None:
        raw_root = Path(state_root).expanduser()
        _assert_not_protected_state_location(raw_root)
        self.state_root: Path = raw_root.resolve()
        _assert_not_protected_state_location(self.state_root)
        self.registry_file: Path = self.state_root / "project_registry.json"
        self._lock = threading.Lock()
        self._entries: Dict[str, RegisteredProjectEntry] = {}
        self._registry_mtime_ns: Optional[int] = None
        ensure_private_dir(self.state_root)
        if self.registry_file.exists():
            self._load_registry_file()

    def _validate_contained_path(self, candidate: str | Path, *, kind: str) -> Path:
        raw_str = str(candidate or "").strip()
        if not raw_str or "\x00" in raw_str:
            raise PermissionError(f"PATH_TRAVERSAL_FORBIDDEN: invalid {kind} path.")
        raw_path = Path(raw_str).expanduser()
        if ".." in raw_path.parts:
            raise PermissionError(f"PATH_TRAVERSAL_FORBIDDEN: '..' segment forbidden in {kind} path ({raw_str!r}).")
        full = raw_path if raw_path.is_absolute() else (self.state_root / raw_path)
        if _path_has_escaping_symlink(full, self.state_root):
            raise PermissionError(
                f"SYMLINK_ESCAPE_FORBIDDEN: {kind} path resolves outside explicit state_root ({self.state_root})."
            )
        resolved = full.resolve(strict=False)
        if not _is_canonically_contained(resolved, self.state_root):
            raise PermissionError(
                f"STATE_ROOT_CONTAINMENT_VIOLATION: {kind} path ({resolved}) is outside state_root ({self.state_root})."
            )
        _assert_not_protected_state_location(resolved)
        return resolved

    def _load_registry_file(self) -> None:
        if _path_has_escaping_symlink(self.registry_file, self.state_root):
            raise PermissionError("SYMLINK_ESCAPE_FORBIDDEN: project_registry.json escapes state_root.")
        raw = json.loads(self.registry_file.read_text(encoding="utf-8"))
        if not isinstance(raw, dict) or not isinstance(raw.get("projects"), dict):
            raise ValueError("Malformed project_registry.json: expected top-level {'projects': {...}}.")
        loaded: Dict[str, RegisteredProjectEntry] = {}
        for pid, meta in raw["projects"].items():
            clean_pid = validate_project_id_strict(pid)
            db_p = self._validate_contained_path(meta["db_path"], kind="db_path")
            sd_p = self._validate_contained_path(meta.get("state_dir") or db_p.parent, kind="state_dir")
            ws_p = Path(str(meta["workspace_path"])).expanduser().resolve(strict=False)
            loaded[clean_pid] = RegisteredProjectEntry(
                project_id=clean_pid,
                db_path=db_p,
                workspace_path=ws_p,
                state_dir=sd_p,
                label=str(meta.get("label") or clean_pid),
                read_only_workspace=bool(meta.get("read_only_workspace", True)),
                registered_at_utc=str(meta.get("registered_at_utc") or ""),
            )
        self._entries = loaded
        try:
            self._registry_mtime_ns = self.registry_file.stat().st_mtime_ns
        except OSError:
            self._registry_mtime_ns = None

    def _reload_registry_if_changed_locked(self) -> None:
        """Reloads project_registry.json when updated externally (e.g. via local CLI) while preserving containment."""
        if not self.registry_file.exists():
            return
        try:
            cur_mtime = self.registry_file.stat().st_mtime_ns
        except OSError:
            return
        if self._registry_mtime_ns is not None and cur_mtime == self._registry_mtime_ns:
            return
        self._load_registry_file()

    def _save_registry_file_locked(self) -> None:
        payload = {
            "schema_version": 1,
            "state_root": str(self.state_root),
            "projects": {
                pid: entry.to_public_dict()
                for pid, entry in sorted(self._entries.items())
            },
        }
        tmp = self.registry_file.with_suffix(".json.tmp")
        tmp.write_text(json.dumps(payload, indent=2, sort_keys=True), encoding="utf-8")
        try:
            os.chmod(tmp, 0o600)
        except OSError:
            pass
        os.replace(tmp, self.registry_file)
        try:
            os.chmod(self.registry_file, 0o600)
        except OSError:
            pass
        try:
            self._registry_mtime_ns = self.registry_file.stat().st_mtime_ns
        except OSError:
            self._registry_mtime_ns = None

    def create_isolated_workspace(
        self,
        *,
        project_id: str,
        label: str,
        objective: Optional[str] = "",
        constraints: Optional[Sequence[str]] = None,
        active_luna_model: str = "deepseek-v4.1-flash",
        active_sol_model: str = "glm-5.4",
    ) -> Tuple[RegisteredProjectEntry, Dict[str, Any]]:
        """Creates and registers a strictly contained, read-only isolated workspace inside state_root.

        Security invariants:
          - Workspace, state directory, and SQLite DB live strictly inside `self.state_root / "projects" / <project_id>`.
          - Never touches external/host directories, real owner repositories, or historical/pilot DBs.
          - Always defaults `read_only_workspace=True`; never grants live inference or write permissions.
        """
        clean_pid = validate_project_id_strict(project_id)
        if clean_pid.lower() in {
            "projects",
            "operator.key",
            "project_registry.json",
            "server.pid",
            "server.lock",
            "launcher.sock",
            "trusted_devices.db",
            "browser_profile",
        }:
            raise HTTPException(
                status_code=403,
                detail="INVALID_PROJECT_ID: reserved identifier cannot be used as project_id.",
            )
        clean_label = str(label or "").strip() or clean_pid
        clean_objective = str(objective or "").strip()
        clean_constraints = [str(c).strip() for c in (constraints or []) if str(c).strip()][:20]

        with self._lock:
            self._reload_registry_if_changed_locked()
            if clean_pid in self._entries:
                raise FileExistsError(f"PROJECT_ALREADY_EXISTS: project_id {clean_pid!r} is already registered.")

            state_dir = self._validate_contained_path(self.state_root / "projects" / clean_pid, kind="state_dir")
            db_path = self._validate_contained_path(state_dir / "orchestrator.db", kind="db_path")
            ws_path = self._validate_contained_path(state_dir / "workspace", kind="workspace_path")

            for d in (self.state_root / "projects", state_dir, ws_path):
                ensure_private_dir(d)

            store = ProjectStateStore(
                db_path,
                enable_orchestrator_v2_schema=True,
                enforce_private_mode=True,
            )
            proj = store.create_or_load_project(
                project_id=clean_pid,
                objective=clean_objective,
                constraints=clean_constraints,
                workspace_path=str(ws_path),
                active_luna_model=active_luna_model,
                active_sol_model=active_sol_model,
            )
            entry = RegisteredProjectEntry(
                project_id=clean_pid,
                db_path=db_path,
                workspace_path=ws_path,
                state_dir=state_dir,
                label=clean_label[:120],
                read_only_workspace=True,
                registered_at_utc=utc_now_iso(),
            )
            self._entries[clean_pid] = entry
            self._save_registry_file_locked()
        return entry, proj

    def register_approved_readonly_folder(
        self,
        *,
        project_id: str,
        workspace_path: Path,
        label: Optional[str] = None,
        objective: Optional[str] = "",
        constraints: Optional[Sequence[str]] = None,
        active_luna_model: str = "deepseek-v4.1-flash",
        active_sol_model: str = "glm-5.4",
    ) -> Tuple[RegisteredProjectEntry, Dict[str, Any]]:
        """Registers an OS-picked local directory strictly in read-only mode with state isolated under state_root."""
        clean_pid = validate_project_id_strict(project_id)
        if clean_pid.lower() in {
            "projects",
            "operator.key",
            "project_registry.json",
            "server.pid",
            "server.lock",
            "launcher.sock",
            "trusted_devices.db",
            "browser_profile",
        }:
            raise HTTPException(
                status_code=403,
                detail="INVALID_PROJECT_ID: reserved identifier cannot be used as project_id.",
            )
        ws_res = validate_native_picked_folder(workspace_path, state_root=self.state_root)
        clean_label = str(label or "").strip() or ws_res.name or clean_pid
        clean_objective = str(objective or "").strip()
        clean_constraints = [str(c).strip() for c in (constraints or []) if str(c).strip()][:20]

        with self._lock:
            self._reload_registry_if_changed_locked()
            if clean_pid in self._entries:
                raise FileExistsError(f"PROJECT_ALREADY_EXISTS: project_id {clean_pid!r} is already registered.")
            state_dir = self._validate_contained_path(self.state_root / "projects" / clean_pid, kind="state_dir")
            db_path = self._validate_contained_path(state_dir / "orchestrator.db", kind="db_path")
            for d in (self.state_root / "projects", state_dir):
                ensure_private_dir(d)
            store = ProjectStateStore(
                db_path,
                enable_orchestrator_v2_schema=True,
                enforce_private_mode=True,
            )
            proj = store.create_or_load_project(
                project_id=clean_pid,
                objective=clean_objective,
                constraints=clean_constraints,
                workspace_path=str(ws_res),
                active_luna_model=active_luna_model,
                active_sol_model=active_sol_model,
            )
            entry = RegisteredProjectEntry(
                project_id=clean_pid,
                db_path=db_path,
                workspace_path=ws_res,
                state_dir=state_dir,
                label=clean_label[:120],
                read_only_workspace=True,
                registered_at_utc=utc_now_iso(),
            )
            self._entries[clean_pid] = entry
            self._save_registry_file_locked()
        return entry, proj

    def register_project(
        self,
        *,
        project_id: str,
        db_path: str | Path,
        workspace_path: str | Path,
        state_dir: Optional[str | Path] = None,
        label: Optional[str] = None,
        read_only_workspace: bool = True,
        persist: bool = True,
    ) -> RegisteredProjectEntry:
        clean_pid = validate_project_id_strict(project_id)
        db_res = self._validate_contained_path(db_path, kind="db_path")
        sd_res = self._validate_contained_path(state_dir if state_dir is not None else db_res.parent, kind="state_dir")
        ws_raw = str(workspace_path or "").strip()
        if not ws_raw or ".." in Path(ws_raw).parts:
            raise PermissionError("PATH_TRAVERSAL_FORBIDDEN: invalid workspace_path.")
        ws_res = Path(ws_raw).expanduser().resolve(strict=False)
        entry = RegisteredProjectEntry(
            project_id=clean_pid,
            db_path=db_res,
            workspace_path=ws_res,
            state_dir=sd_res,
            label=str(label or clean_pid),
            read_only_workspace=bool(read_only_workspace),
            registered_at_utc=utc_now_iso(),
        )
        with self._lock:
            self._reload_registry_if_changed_locked()
            self._entries[clean_pid] = entry
            if persist:
                self._save_registry_file_locked()
        return entry

    def list_projects(self) -> List[RegisteredProjectEntry]:
        with self._lock:
            self._reload_registry_if_changed_locked()
            return [self._entries[k] for k in sorted(self._entries.keys())]

    def resolve_project(self, project_id: str) -> RegisteredProjectEntry:
        """Resolves an allowlisted project_id; rejects traversal, symlink escapes, and unregistered IDs."""
        clean_pid = validate_project_id_strict(project_id)
        with self._lock:
            self._reload_registry_if_changed_locked()
            entry = self._entries.get(clean_pid)
        if entry is None:
            raise HTTPException(
                status_code=403,
                detail=f"PROJECT_NOT_REGISTERED: project_id {clean_pid!r} is not in the explicit project registry.",
            )
        # Re-verify canonical containment & symlink safety on every resolution (defense in depth!)
        try:
            self._validate_contained_path(entry.db_path, kind="db_path")
            self._validate_contained_path(entry.state_dir, kind="state_dir")
        except PermissionError as exc:
            raise HTTPException(status_code=403, detail=str(exc)) from exc
        return entry

    def open_project_store(self, project_id: str) -> Tuple[RegisteredProjectEntry, ProjectStateStore]:
        entry = self.resolve_project(project_id)
        store = ProjectStateStore(
            entry.db_path,
            enable_orchestrator_v2_schema=True,
            enforce_private_mode=True,
        )
        return entry, store

    def set_project_write_mode(
        self,
        project_id: str,
        *,
        read_only_workspace: bool,
    ) -> RegisteredProjectEntry:
        """Toggles a registered non-canonical project between read-only and scoped-write mode.

        Security invariants:
          - Canonical System repository (and any descendant path) is PERMANENTLY read-only.
          - Protected system/credential directories and orchestrator internal state files
            (outside a project's own isolated workspace directory) can never be made writable.
          - Atomically updates `project_registry.json` with `0600` permissions.
        """
        clean_pid = validate_project_id_strict(project_id)
        with self._lock:
            self._reload_registry_if_changed_locked()
            entry = self._entries.get(clean_pid)
            if entry is None:
                raise HTTPException(
                    status_code=403,
                    detail=f"PROJECT_NOT_REGISTERED: project_id {clean_pid!r} is not in the explicit project registry.",
                )
            desired_ro = bool(read_only_workspace)
            if not desired_ro:
                ws_res = entry.workspace_path.expanduser().resolve(strict=False)
                if is_canonical_system_repo_path(ws_res):
                    raise PermissionError(
                        "CANONICAL_SYSTEM_REPO_READ_ONLY_PERMANENT: writes to the canonical System repository "
                        "are permanently disabled."
                    )
                if entry.workspace_path.is_symlink() or not ws_res.is_dir():
                    raise PermissionError(
                        "INVALID_WORKSPACE_DIRECTORY: workspace must be an existing non-symlink directory."
                    )
                _assert_not_protected_state_location(ws_res)
                ws_str = str(ws_res)
                if ws_str in _FORBIDDEN_PICK_ROOTS:
                    raise PermissionError(f"FORBIDDEN_SYSTEM_DIRECTORY: cannot enable writes on {ws_str}.")
                for part in ws_res.parts:
                    if part.lower() in _FORBIDDEN_PICK_DIR_NAMES:
                        raise PermissionError(
                            f"FORBIDDEN_CREDENTIAL_DIRECTORY: cannot enable writes on sensitive directory ({ws_str})."
                        )
                # Allow a project's own isolated sandbox workspace (<state_root>/projects/<pid>/workspace),
                # while rejecting state_root itself or any other internal state directory.
                expected_isolated_ws = (entry.state_dir / "workspace").resolve(strict=False)
                if (
                    ws_res == self.state_root.resolve(strict=False)
                    or (_is_canonically_contained(ws_res, self.state_root) and ws_res != expected_isolated_ws)
                ):
                    raise PermissionError(
                        "STATE_ROOT_DIRECTORY_FORBIDDEN: cannot enable writes on internal orchestrator state directory."
                    )

            updated = RegisteredProjectEntry(
                project_id=entry.project_id,
                db_path=entry.db_path,
                workspace_path=entry.workspace_path,
                state_dir=entry.state_dir,
                label=entry.label,
                read_only_workspace=desired_ro,
                registered_at_utc=entry.registered_at_utc,
            )
            self._entries[clean_pid] = updated
            self._save_registry_file_locked()
            return updated


# ---------------------------------------------------------------------------
# Trusted Native OS Folder Picker Handle Store (Zero Arbitrary Web Path API)
# ---------------------------------------------------------------------------

CANONICAL_SYSTEM_REPO_DIR = Path(__file__).resolve().parent.parent


def is_canonical_system_repo_path(candidate: str | Path) -> bool:
    """Returns True when `candidate` is the canonical System repo or any path inside it."""
    try:
        resolved = Path(candidate).expanduser().resolve(strict=False)
    except OSError:
        return True
    canon = CANONICAL_SYSTEM_REPO_DIR.resolve(strict=False)
    return resolved == canon or _is_canonically_contained(resolved, canon)
_FORBIDDEN_PICK_ROOTS = frozenset({
    "/",
    "/bin",
    "/boot",
    "/dev",
    "/etc",
    "/lib",
    "/lib64",
    "/proc",
    "/root",
    "/run",
    "/sbin",
    "/sys",
    "/usr",
    "/var",
})
_FORBIDDEN_PICK_DIR_NAMES = frozenset({
    ".ssh",
    ".gnupg",
    ".aws",
    "kwalletd",
    "keyrings",
    "keychains",  # macOS ~/Library/Keychains
})
# macOS keeps /etc, /var and /tmp under /private (the short names are links), and has its own system folders.
_FORBIDDEN_PICK_ROOTS_MACOS = frozenset({
    "/private", "/private/etc", "/private/var", "/private/tmp", "/System", "/Library", "/Applications", "/Users",
    "/Volumes", "/cores", "/Network",
})


def _forbidden_pick_roots() -> Tuple[frozenset, bool]:
    """(system folders that can never be registered as a project, compare case-insensitively) for this system."""
    import ntpath

    from backend.platform_support import MACOS, WINDOWS, host_platform

    plat = host_platform()
    if plat == MACOS:
        return frozenset(r.lower() for r in _FORBIDDEN_PICK_ROOTS | _FORBIDDEN_PICK_ROOTS_MACOS), True
    if plat == WINDOWS:
        roots = set()
        for var in ("SystemRoot", "windir", "ProgramFiles", "ProgramFiles(x86)", "ProgramW6432", "ProgramData"):
            if os.environ.get(var):
                roots.add(os.environ[var])
        if os.environ.get("USERPROFILE"):
            roots.add(ntpath.dirname(os.environ["USERPROFILE"].rstrip("\\")))  # C:\Users, everyone's profiles
        drive = os.environ.get("SystemDrive", "C:")
        roots |= {drive + "\\$Recycle.Bin", drive + "\\System Volume Information", drive + "\\Recovery"}
        return frozenset(ntpath.normcase(ntpath.normpath(r)) for r in roots), True
    return _FORBIDDEN_PICK_ROOTS, False


def validate_native_picked_folder(candidate: str | Path, *, state_root: Path) -> Path:
    """Validates a directory returned by the native OS folder picker (strictly read-only registration)."""
    raw = str(candidate or "").strip()
    if not raw or "\x00" in raw:
        raise PermissionError("INVALID_FOLDER_SELECTION: empty or malformed folder path.")
    p = Path(raw).expanduser()
    if ".." in p.parts:
        raise PermissionError("PATH_TRAVERSAL_FORBIDDEN: '..' segment forbidden in selected folder.")
    resolved = p.resolve(strict=True)
    if not resolved.is_dir():
        raise PermissionError("INVALID_FOLDER_SELECTION: selected path must be an existing directory.")
    _assert_not_protected_state_location(resolved)

    res_str = str(resolved)
    roots, fold = _forbidden_pick_roots()
    is_drive_root = resolved.parent == resolved  # "/" or a Windows drive such as C:\
    if is_drive_root or (os.path.normcase(res_str).lower() if fold else res_str) in roots:
        raise PermissionError(f"FORBIDDEN_SYSTEM_DIRECTORY: cannot register OS directory ({res_str}).")
    for part in resolved.parts:
        if part.lower() in _FORBIDDEN_PICK_DIR_NAMES:
            raise PermissionError(f"FORBIDDEN_CREDENTIAL_DIRECTORY: cannot register sensitive directory ({res_str}).")
    if resolved == state_root.resolve(strict=False) or _is_canonically_contained(resolved, state_root):
        raise PermissionError(
            "STATE_ROOT_DIRECTORY_FORBIDDEN: cannot register the orchestrator internal state directory as a repository."
        )
    return resolved


@dataclass
class _NativeFolderPickRecord:
    pick_id: str
    workspace_path: Path
    session_id: str
    actor_id: str
    expires_at_epoch: float
    consumed: bool = False


class NativeFolderPickStore:
    """Single-flight, short-TTL, single-use, session-bound store for OS-picked local folders."""

    def __init__(
        self,
        *,
        state_root: Path,
        clock_fn: Callable[[], float] = time.time,
        ttl_seconds: float = 120.0,
    ) -> None:
        self.state_root = state_root.resolve()
        self.clock_fn = clock_fn
        self.ttl_seconds = float(ttl_seconds)
        self._picker_gate = threading.Lock()
        self._lock = threading.Lock()
        self._records: Dict[str, _NativeFolderPickRecord] = {}

    def try_acquire_picker(self) -> bool:
        return self._picker_gate.acquire(blocking=False)

    def release_picker(self) -> None:
        try:
            self._picker_gate.release()
        except RuntimeError:
            pass

    def _purge_expired_locked(self, now: float) -> None:
        stale = [k for k, rec in self._records.items() if rec.consumed or now > rec.expires_at_epoch + 60.0]
        for k in stale:
            self._records.pop(k, None)

    def create_pick(
        self,
        *,
        selected_path: str | Path,
        session_id: str,
        actor_id: str,
    ) -> Tuple[str, Path, bool]:
        resolved = validate_native_picked_folder(selected_path, state_root=self.state_root)
        is_canonical = resolved == CANONICAL_SYSTEM_REPO_DIR
        now = float(self.clock_fn())
        pick_id = mint_wire_token(lambda: f"fpick_{secrets.token_urlsafe(18)}")
        with self._lock:
            self._purge_expired_locked(now)
            self._records[pick_id] = _NativeFolderPickRecord(
                pick_id=pick_id,
                workspace_path=resolved,
                session_id=session_id,
                actor_id=actor_id,
                expires_at_epoch=now + self.ttl_seconds,
                consumed=False,
            )
        return pick_id, resolved, is_canonical

    def consume_pick(
        self,
        *,
        pick_id: str,
        session_id: str,
        actor_id: str,
    ) -> Path:
        key = str(pick_id or "").strip()
        now = float(self.clock_fn())
        with self._lock:
            self._purge_expired_locked(now)
            rec = self._records.get(key)
            if rec is None:
                raise HTTPException(
                    status_code=403,
                    detail="FOLDER_PICK_INVALID: unknown, expired, or already-used folder selection handle.",
                )
            if rec.consumed:
                raise HTTPException(
                    status_code=403,
                    detail="FOLDER_PICK_ALREADY_USED: folder selection handle is single-use.",
                )
            if now > rec.expires_at_epoch:
                rec.consumed = True
                raise HTTPException(
                    status_code=403,
                    detail="FOLDER_PICK_EXPIRED: folder selection expired; pick the folder again.",
                )
            if rec.session_id != session_id or rec.actor_id != actor_id:
                raise HTTPException(
                    status_code=403,
                    detail="FOLDER_PICK_SESSION_MISMATCH: folder selection handle does not belong to this session.",
                )
            rec.consumed = True
            return rec.workspace_path
