"""Official Wispr Flow Remote MCP bridge: OAuth 2.1 PKCE, tool discovery, local archival, and offline export."""

from __future__ import annotations

import asyncio
import base64
import ctypes
import hashlib
import html
import importlib.util
import json
import os
import re
import socket
import sys
import threading
import urllib.parse
import webbrowser
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager
from dataclasses import dataclass, field
from datetime import UTC, datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Literal

from pydantic import AnyUrl

from audioflow.cloud_transcription import build_ssl_context
from audioflow.config import AppConfig
from audioflow.transcriber import TranscriptSegment, write_transcript_outputs


class WisprAuthRequiredError(RuntimeError):
    """Raised when Wispr Flow OAuth browser sign-in is required but non-interactive mode was requested."""


def _unwrap_auth_error(exc: BaseException) -> WisprAuthRequiredError | None:
    """Recursively unwrap `WisprAuthRequiredError` from `anyio` ExceptionGroups."""
    if isinstance(exc, WisprAuthRequiredError):
        return exc
    if isinstance(exc, BaseExceptionGroup):
        for sub in exc.exceptions:
            found = _unwrap_auth_error(sub)
            if found is not None:
                return found
    return None


def _preserve_refresh_token_if_omitted(current_tokens: Any, prior_refresh_token: str | None) -> bool:
    """Preserve prior refresh_token if the AS omitted it in a refresh response (RFC 6749 §6)."""
    if current_tokens is not None and not getattr(current_tokens, "refresh_token", None) and prior_refresh_token:
        current_tokens.refresh_token = prior_refresh_token
        return True
    return False


class WisprMCPUnavailableError(RuntimeError):
    """Raised when the official MCP SDK or Wispr Flow MCP configuration is unavailable or disabled."""


@dataclass(frozen=True, slots=True)
class WisprToolInfo:
    """Discovered MCP tool metadata from Wispr Flow server."""

    name: str
    description: str
    input_schema: dict[str, Any] = field(default_factory=dict)


@dataclass(frozen=True, slots=True)
class WisprMeetingSummary:
    """Normalized metadata for an accessible Wispr Flow meeting."""

    meeting_id: str
    title: str
    started_at: str = ""
    ended_at: str = ""
    duration_seconds: float = 0.0
    participants: tuple[str, ...] = ()
    status: str = "completed"
    calendar_id: str = ""
    finalized: bool = True
    has_transcript: bool = True
    modified_at: str = ""
    raw: dict[str, Any] = field(default_factory=dict)


@dataclass(frozen=True, slots=True)
class WisprMeetingTranscript:
    """Complete retrieved Wispr Flow meeting transcript and accompanying notes."""

    summary: WisprMeetingSummary
    segments: list[TranscriptSegment]
    raw_transcript_text: str = ""
    notes_markdown: str = ""
    summary_markdown: str = ""
    has_timestamps: bool = False
    has_speaker_labels: bool = False
    language: str = "unknown"
    raw_payload: dict[str, Any] = field(default_factory=dict)


@dataclass(frozen=True, slots=True)
class WisprImportResult:
    """Result of saving, updating, or deduplicating a Wispr Flow transcript into AudioFlow storage."""

    meeting_id: str
    title: str
    session_dir: Path
    transcript_txt_path: Path
    transcript_json_path: Path
    metadata_path: Path
    segment_count: int
    duplicate: bool
    has_timestamps: bool
    has_speaker_labels: bool
    updated: bool = False


@dataclass(frozen=True, slots=True)
class WisprSyncReport:
    """Summary of syncing accessible completed Wispr Flow meetings."""

    imported: tuple[WisprImportResult, ...] = ()
    updated: tuple[WisprImportResult, ...] = ()
    skipped_duplicates: tuple[str, ...] = ()
    errors: tuple[str, ...] = ()
    auto_sync_supported: bool = False
    limitation_note: str = ""


@dataclass(frozen=True, slots=True)
class WisprSyncStatus:
    """Observable status snapshot for the Wispr Flow MCP bridge and auto-sync worker."""

    state: Literal["disabled", "disconnected", "connected", "syncing", "error", "auth_required"]
    enabled: bool
    auto_sync_enabled: bool
    has_cached_auth: bool
    credential_backend: str
    last_sync_at: str | None = None
    last_sync_summary: str = ""
    last_error: str | None = None
    consecutive_failures: int = 0
    next_retry_seconds: float | None = None
    imported_count: int = 0


def wispr_sdk_available() -> bool:
    """Return True if the official `mcp` SDK and `httpx2` are importable."""
    return (
        importlib.util.find_spec("mcp") is not None
        and importlib.util.find_spec("httpx2") is not None
    )


def _atomic_write_text(target: Path, content: str) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    tmp = target.with_name(f"{target.name}.tmp")
    tmp.write_text(content, encoding="utf-8")
    os.replace(tmp, target)


_DPAPI_FORMAT_TAG = "audioflow-dpapi-v1"
_DPAPI_ENTROPY = b"AudioFlow-WisprFlow-OAuth-v1"
_CRYPTPROTECT_UI_FORBIDDEN = 0x01


def _dpapi_available() -> bool:
    if sys.platform != "win32":
        return False
    try:
        crypt32 = getattr(ctypes, "windll", None)
        return crypt32 is not None and hasattr(crypt32, "crypt32") and hasattr(crypt32, "kernel32")
    except Exception:
        return False


def _dpapi_protect(data: bytes) -> bytes:
    """Encrypt bytes for the current Windows user via DPAPI (64-bit safe)."""
    from ctypes import wintypes

    class _DATA_BLOB(ctypes.Structure):  # noqa: N801
        _fields_ = [("cbData", wintypes.DWORD), ("pbData", ctypes.c_void_p)]

    crypt32 = ctypes.windll.crypt32
    kernel32 = ctypes.windll.kernel32
    crypt32.CryptProtectData.argtypes = [
        ctypes.POINTER(_DATA_BLOB),
        wintypes.LPCWSTR,
        ctypes.POINTER(_DATA_BLOB),
        ctypes.c_void_p,
        ctypes.c_void_p,
        wintypes.DWORD,
        ctypes.POINTER(_DATA_BLOB),
    ]
    crypt32.CryptProtectData.restype = wintypes.BOOL
    kernel32.LocalFree.argtypes = [ctypes.c_void_p]
    kernel32.LocalFree.restype = ctypes.c_void_p

    in_buf = ctypes.create_string_buffer(data, len(data))
    in_blob = _DATA_BLOB(len(data), ctypes.cast(in_buf, ctypes.c_void_p))
    ent_buf = ctypes.create_string_buffer(_DPAPI_ENTROPY, len(_DPAPI_ENTROPY))
    ent_blob = _DATA_BLOB(len(_DPAPI_ENTROPY), ctypes.cast(ent_buf, ctypes.c_void_p))
    out_blob = _DATA_BLOB()

    ok = crypt32.CryptProtectData(
        ctypes.byref(in_blob),
        "AudioFlow Wispr Flow OAuth",
        ctypes.byref(ent_blob),
        None,
        None,
        _CRYPTPROTECT_UI_FORBIDDEN,
        ctypes.byref(out_blob),
    )
    if not ok or not out_blob.pbData:
        raise OSError("Windows DPAPI CryptProtectData failed.")
    try:
        return ctypes.string_at(out_blob.pbData, out_blob.cbData)
    finally:
        kernel32.LocalFree(out_blob.pbData)


def _dpapi_unprotect(blob: bytes) -> bytes:
    """Decrypt bytes previously protected for the current Windows user via DPAPI (64-bit safe)."""
    from ctypes import wintypes

    class _DATA_BLOB(ctypes.Structure):  # noqa: N801
        _fields_ = [("cbData", wintypes.DWORD), ("pbData", ctypes.c_void_p)]

    crypt32 = ctypes.windll.crypt32
    kernel32 = ctypes.windll.kernel32
    crypt32.CryptUnprotectData.argtypes = [
        ctypes.POINTER(_DATA_BLOB),
        ctypes.POINTER(wintypes.LPWSTR),
        ctypes.POINTER(_DATA_BLOB),
        ctypes.c_void_p,
        ctypes.c_void_p,
        wintypes.DWORD,
        ctypes.POINTER(_DATA_BLOB),
    ]
    crypt32.CryptUnprotectData.restype = wintypes.BOOL
    kernel32.LocalFree.argtypes = [ctypes.c_void_p]
    kernel32.LocalFree.restype = ctypes.c_void_p

    in_buf = ctypes.create_string_buffer(blob, len(blob))
    in_blob = _DATA_BLOB(len(blob), ctypes.cast(in_buf, ctypes.c_void_p))
    ent_buf = ctypes.create_string_buffer(_DPAPI_ENTROPY, len(_DPAPI_ENTROPY))
    ent_blob = _DATA_BLOB(len(_DPAPI_ENTROPY), ctypes.cast(ent_buf, ctypes.c_void_p))
    out_blob = _DATA_BLOB()

    ok = crypt32.CryptUnprotectData(
        ctypes.byref(in_blob),
        None,
        ctypes.byref(ent_blob),
        None,
        None,
        _CRYPTPROTECT_UI_FORBIDDEN,
        ctypes.byref(out_blob),
    )
    if not ok or not out_blob.pbData:
        raise OSError("Windows DPAPI CryptUnprotectData failed.")
    try:
        return ctypes.string_at(out_blob.pbData, out_blob.cbData)
    finally:
        kernel32.LocalFree(out_blob.pbData)


class FileTokenStorage:
    """OS-backed MCP SDK `TokenStorage` using Windows DPAPI (transparently migrates legacy plaintext JSON)."""

    def __init__(self, path: Path) -> None:
        self._path = path
        self._lock = threading.Lock()
        self._use_dpapi = _dpapi_available()

    @property
    def path(self) -> Path:
        return self._path

    @property
    def backend_name(self) -> str:
        """Return active OS credential protection backend identifier."""
        return "windows_dpapi" if self._use_dpapi else "file_fallback"

    def is_encrypted_on_disk(self) -> bool:
        """Return True if the persisted credential file uses the DPAPI-encrypted envelope."""
        with self._lock:
            if not self._path.is_file():
                return False
            try:
                loaded = json.loads(self._path.read_text(encoding="utf-8"))
            except (OSError, json.JSONDecodeError):
                return False
            return (
                isinstance(loaded, dict)
                and loaded.get("format") == _DPAPI_FORMAT_TAG
                and isinstance(loaded.get("protected_payload"), str)
                and "tokens" not in loaded
                and "client_info" not in loaded
            )

    def _encode_envelope(self, data: dict[str, Any]) -> str:
        if not self._use_dpapi:
            return json.dumps(data, indent=2, ensure_ascii=False) + "\n"
        raw_bytes = json.dumps(data, ensure_ascii=False).encode("utf-8")
        encrypted = _dpapi_protect(raw_bytes)
        envelope = {
            "format": _DPAPI_FORMAT_TAG,
            "protected_payload": base64.b64encode(encrypted).decode("ascii"),
            "updated_at": str(data.get("updated_at") or datetime.now(UTC).isoformat()),
        }
        return json.dumps(envelope, indent=2, ensure_ascii=False) + "\n"

    def _read_data(self) -> dict[str, Any]:
        migrated_payload: dict[str, Any] | None = None
        with self._lock:
            if not self._path.is_file():
                return {}
            try:
                loaded = json.loads(self._path.read_text(encoding="utf-8"))
            except (OSError, json.JSONDecodeError):
                return {}
            if not isinstance(loaded, dict):
                return {}

            if loaded.get("format") == _DPAPI_FORMAT_TAG and isinstance(loaded.get("protected_payload"), str):
                if not self._use_dpapi:
                    return {}
                try:
                    raw_enc = base64.b64decode(loaded["protected_payload"])
                    dec = _dpapi_unprotect(raw_enc)
                    inner = json.loads(dec.decode("utf-8"))
                    return inner if isinstance(inner, dict) else {}
                except Exception:
                    return {}

            # Legacy plaintext file: transparently migrate in place to DPAPI envelope on Windows.
            if self._use_dpapi and ("tokens" in loaded or "client_info" in loaded):
                migrated_payload = dict(loaded)
                try:
                    _atomic_write_text(self._path, self._encode_envelope(migrated_payload))
                except OSError:
                    pass
                return migrated_payload
            return loaded

    def _write_data(self, data: dict[str, Any]) -> None:
        with self._lock:
            _atomic_write_text(self._path, self._encode_envelope(data))

    def has_tokens(self) -> bool:
        """Return True if an OAuth token payload is cached locally."""
        data = self._read_data()
        tokens = data.get("tokens")
        return isinstance(tokens, dict) and bool(tokens.get("access_token"))

    def clear(self) -> None:
        """Remove cached OAuth tokens and client registration info."""
        with self._lock:
            if self._path.is_file():
                try:
                    self._path.unlink()
                except OSError:
                    pass

    def clear_client_info(self) -> None:
        """Remove only cached dynamic client registration info while keeping tokens if any."""
        data = self._read_data()
        if "client_info" in data:
            data.pop("client_info", None)
            self._write_data(data)

    def get_cached_redirect_port(self) -> int | None:
        """Return the port from cached client_info redirect_uris, if any."""
        data = self._read_data()
        client_info = data.get("client_info")
        if not isinstance(client_info, dict):
            return None
        uris = client_info.get("redirect_uris")
        if not isinstance(uris, list) or not uris:
            return None
        try:
            parsed = urllib.parse.urlparse(str(uris[0]))
            return parsed.port
        except ValueError:
            return None

    async def get_tokens(self) -> Any | None:
        from mcp.shared.auth import OAuthToken

        data = self._read_data()
        raw = data.get("tokens")
        if not isinstance(raw, dict):
            return None
        try:
            return OAuthToken.model_validate(raw)
        except Exception:
            return None

    async def set_tokens(self, tokens: Any) -> None:
        data = self._read_data()
        data["tokens"] = tokens.model_dump(mode="json", exclude_none=True)
        data["updated_at"] = datetime.now(UTC).isoformat()
        self._write_data(data)

    async def get_client_info(self) -> Any | None:
        from mcp.shared.auth import OAuthClientInformationFull

        data = self._read_data()
        raw = data.get("client_info")
        if not isinstance(raw, dict):
            return None
        try:
            return OAuthClientInformationFull.model_validate(raw)
        except Exception:
            return None

    async def set_client_info(self, client_info: Any) -> None:
        data = self._read_data()
        data["client_info"] = client_info.model_dump(mode="json", exclude_none=True)
        data["updated_at"] = datetime.now(UTC).isoformat()
        self._write_data(data)


SecureTokenStorage = FileTokenStorage


class _LocalOAuthCallbackServer:
    """Ephemeral loopback HTTP callback listener for MCP OAuth 2.1 PKCE."""

    def __init__(self, host: str = "127.0.0.1", port: int = 0) -> None:
        self._host = host
        self._requested_port = port
        self._event = threading.Event()
        self._result: dict[str, str | None] = {}
        self._error: str | None = None
        self._server: ThreadingHTTPServer | None = None
        self._thread: threading.Thread | None = None

    @property
    def redirect_uri(self) -> str:
        if self._server is None:
            raise RuntimeError("OAuth callback server is not started.")
        actual_port = self._server.server_address[1]
        return f"http://{self._host}:{actual_port}/callback"

    def start(self) -> str:
        outer = self

        class _CallbackHandler(BaseHTTPRequestHandler):
            def do_GET(self) -> None:  # noqa: N802
                parsed = urllib.parse.urlparse(self.path)
                if parsed.path != "/callback":
                    self.send_response(404)
                    self.end_headers()
                    return
                params = urllib.parse.parse_qs(parsed.query)
                err = params.get("error", [None])[0]
                err_desc = params.get("error_description", [None])[0]
                code = params.get("code", [None])[0]
                state = params.get("state", [None])[0]
                iss = params.get("iss", [None])[0]

                if err:
                    outer._error = f"OAuth error: {err}" + (f" ({err_desc})" if err_desc else "")
                    body = (
                        "<html><body><h2>AudioFlow — Authorization Failed</h2>"
                        f"<p>{html.escape(outer._error)}</p>"
                        "<p>You can close this window.</p></body></html>"
                    )
                    status = 400
                elif not code:
                    outer._error = "OAuth callback missing authorization code."
                    body = (
                        "<html><body><h2>AudioFlow — Missing Code</h2>"
                        "<p>No authorization code was returned.</p></body></html>"
                    )
                    status = 400
                else:
                    outer._result = {"code": code, "state": state, "iss": iss}
                    body = (
                        "<html><body style='font-family:sans-serif;padding:24px;'>"
                        "<h2>AudioFlow Connected to Wispr Flow</h2>"
                        "<p>Authorization complete. You may close this browser tab and return to AudioFlow.</p>"
                        "</body></html>"
                    )
                    status = 200

                encoded = body.encode("utf-8")
                self.send_response(status)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("Content-Length", str(len(encoded)))
                self.end_headers()
                self.wfile.write(encoded)
                outer._event.set()

            def log_message(self, format: str, *args: object) -> None:  # noqa: A002
                return

        self._server = ThreadingHTTPServer((self._host, self._requested_port), _CallbackHandler)
        self._thread = threading.Thread(
            target=self._server.serve_forever,
            name="AudioFlowWisprOAuthCallback",
            daemon=True,
        )
        self._thread.start()
        return self.redirect_uri

    def wait_for_result(self, timeout_seconds: float) -> Any:
        from mcp.shared.auth import AuthorizationCodeResult

        if not self._event.wait(timeout=timeout_seconds):
            raise TimeoutError(
                f"Timed out waiting for Wispr Flow browser OAuth callback after {timeout_seconds:.0f}s."
            )
        if self._error:
            raise RuntimeError(self._error)
        code = self._result.get("code")
        if not code:
            raise RuntimeError("OAuth callback completed without an authorization code.")
        return AuthorizationCodeResult(
            code=code,
            state=self._result.get("state"),
            iss=self._result.get("iss"),
        )

    def stop(self) -> None:
        if self._server is not None:
            try:
                self._server.shutdown()
                self._server.server_close()
            except Exception:
                pass
            self._server = None
        if self._thread is not None:
            self._thread.join(timeout=2.0)
            self._thread = None


def _can_bind_port(host: str, port: int) -> bool:
    if port <= 0:
        return False
    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    try:
        sock.bind((host, port))
        return True
    except OSError:
        return False
    finally:
        sock.close()


def _parse_seconds_value(value: Any) -> float | None:
    if value is None or isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        return float(value)
    raw = str(value).strip()
    if not raw:
        return None
    if raw.endswith("s"):
        raw = raw[:-1]
    try:
        return float(raw)
    except ValueError:
        pass
    parts = raw.split(":")
    if len(parts) in (2, 3):
        try:
            nums = [float(p) for p in parts]
            if len(nums) == 2:
                return nums[0] * 60.0 + nums[1]
            return nums[0] * 3600.0 + nums[1] * 60.0 + nums[2]
        except ValueError:
            return None
    return None


def _extract_tool_payload(call_result: Any) -> tuple[Any, str]:
    """Extract structured JSON or raw text from an MCP `CallToolResult`."""
    is_error = bool(getattr(call_result, "is_error", False) or getattr(call_result, "isError", False))
    structured = getattr(call_result, "structured_content", None)
    if structured is None:
        structured = getattr(call_result, "structuredContent", None)
    text_parts: list[str] = []
    for block in getattr(call_result, "content", None) or []:
        txt = getattr(block, "text", None)
        if txt is None and isinstance(block, dict):
            txt = block.get("text")
        if isinstance(txt, str) and txt.strip():
            text_parts.append(txt)
    joined_text = "\n".join(text_parts).strip()

    if is_error:
        raise RuntimeError(joined_text or "MCP tool returned an error.")

    if structured is not None:
        return (structured, joined_text)

    if joined_text:
        try:
            return (json.loads(joined_text), joined_text)
        except json.JSONDecodeError:
            return (joined_text, joined_text)
    return ({}, "")


_LEADING_SENTINEL_RE = re.compile(r"^\s*<<<[^\r\n>]+>>>\r?\n")
_TRAILING_SENTINEL_RE = re.compile(r"\r?\n?<<<END [A-Z0-9 _-]+>>>\s*$")
_PAREN_TRUNCATION_MARKER_RE = re.compile(
    r"\n*\(\.\.\.truncated,[^)]*?start_char=(\d+)\.\.\.\)\s*$",
    re.IGNORECASE,
)
_TRUNCATION_MARKER_RE = re.compile(
    r"(?:\n|^)\s*\[[^\]]*(?:start_char|continuation(?:\s+offset)?|truncated)[^\]]*?(\d+)[^\]]*\]\s*$",
    re.IGNORECASE,
)


def _strip_wispr_sentinels(text: str) -> str:
    """Strip Wispr Flow prompt-injection boundary sentinel lines without altering interior content."""
    cleaned = _LEADING_SENTINEL_RE.sub("", text, count=1)
    cleaned = _TRAILING_SENTINEL_RE.sub("", cleaned, count=1)
    return cleaned


def _strip_truncation_marker(text: str, explicit_next: Any = None) -> tuple[str, int | None]:
    """Strip Wispr Flow sentinels & truncation markers, preserving exact char offsets for concatenation."""
    next_offset: int | None = None
    if isinstance(explicit_next, int) and explicit_next > 0:
        next_offset = explicit_next

    cleaned = _strip_wispr_sentinels(text)

    m_paren = _PAREN_TRUNCATION_MARKER_RE.search(cleaned)
    if m_paren:
        if next_offset is None:
            try:
                next_offset = int(m_paren.group(1))
            except ValueError:
                next_offset = None
        return (cleaned[: m_paren.start()], next_offset)

    m_brack = _TRUNCATION_MARKER_RE.search(cleaned)
    if m_brack:
        if next_offset is None:
            try:
                next_offset = int(m_brack.group(1))
            except ValueError:
                next_offset = None
        return (cleaned[: m_brack.start()], next_offset)

    return (cleaned, next_offset)


def _compute_duration_seconds(started_at: str, ended_at: str) -> float:
    """Compute elapsed seconds from ISO-8601 start/end timestamps."""
    if not started_at or not ended_at:
        return 0.0
    try:
        dt_start = datetime.fromisoformat(started_at.replace("Z", "+00:00"))
        dt_end = datetime.fromisoformat(ended_at.replace("Z", "+00:00"))
        return max(0.0, (dt_end - dt_start).total_seconds())
    except ValueError:
        return 0.0


def _pick_first_str(obj: dict[str, Any], *keys: str, default: str = "") -> str:
    for key in keys:
        val = obj.get(key)
        if val is not None and str(val).strip():
            return str(val).strip()
    return default


def _normalize_participants(raw_participants: Any) -> tuple[str, ...]:
    if not isinstance(raw_participants, list):
        return ()
    out: list[str] = []
    for item in raw_participants:
        if isinstance(item, str) and item.strip():
            out.append(item.strip())
        elif isinstance(item, dict):
            name = _pick_first_str(item, "name", "display_name", "full_name", "email")
            if name:
                out.append(name)
    return tuple(out)


def parse_meeting_list_payload(payload: Any) -> tuple[list[WisprMeetingSummary], dict[str, Any]]:
    """Parse normalized meeting summaries and pagination metadata from MCP tool output."""
    pagination: dict[str, Any] = {}
    items: list[Any] = []

    if isinstance(payload, list):
        items = payload
    elif isinstance(payload, dict):
        for key in ("meetings", "results", "items", "data"):
            candidate = payload.get(key)
            if isinstance(candidate, list):
                items = candidate
                break
        if not items and any(k in payload for k in ("id", "meeting_id", "title")):
            items = [payload]
        for pkey in ("has_more", "next_cursor", "cursor", "offset", "total", "next_page"):
            if pkey in payload:
                pagination[pkey] = payload[pkey]

    summaries: list[WisprMeetingSummary] = []
    for item in items:
        if not isinstance(item, dict):
            continue
        mid = _pick_first_str(item, "meeting_id", "id", "uuid", "calendar_event_id")
        if not mid:
            continue
        title = _pick_first_str(item, "title", "name", "subject", default=f"Meeting {mid}")
        started_at = _pick_first_str(item, "started_at", "start_time", "start", "created_at", "date")
        ended_at = _pick_first_str(item, "ended_at", "end_time", "end")
        modified_at = _pick_first_str(item, "modified_at", "updated_at")
        dur_raw = item.get("duration_seconds")
        if dur_raw is None:
            dur_raw = item.get("duration")
        duration = float(dur_raw) if isinstance(dur_raw, (int, float)) else (_parse_seconds_value(dur_raw) or 0.0)
        if duration <= 0.0:
            duration = _compute_duration_seconds(started_at, ended_at)
        participants = _normalize_participants(
            item.get("participants") or item.get("attendees") or item.get("speakers")
        )
        finalized = bool(item["finalized"]) if "finalized" in item else True
        has_transcript = bool(item["has_transcript"]) if "has_transcript" in item else True
        explicit_status = _pick_first_str(item, "status", "state")
        if explicit_status:
            status = explicit_status
        elif not finalized or not has_transcript:
            status = "processing"
        else:
            status = "completed"
        calendar_id = _pick_first_str(item, "calendar_id", "calendar_event_id")
        summaries.append(
            WisprMeetingSummary(
                meeting_id=mid,
                title=title,
                started_at=started_at,
                ended_at=ended_at,
                duration_seconds=round(max(0.0, duration), 3),
                participants=participants,
                status=status,
                calendar_id=calendar_id,
                finalized=finalized,
                has_transcript=has_transcript,
                modified_at=modified_at,
                raw=dict(item),
            )
        )
    return (summaries, pagination)


_LINE_TS_SPEAKER_RE = re.compile(
    r"^\s*(?:\[(?P<ts>(?:\d{1,2}:)?\d{1,2}:\d{2}(?:\.\d+)?)(?:\s*-\s*(?P<ts_end>(?:\d{1,2}:)?\d{1,2}:\d{2}(?:\.\d+)?))?\]\s*)?"
    r"(?:\*\*(?P<bold_spk>[^*:\n]{1,64})\*\*|(?P<spk>[A-Za-z0-9_ .@()'/-]{1,64})):\s+(?P<text>.+?)\s*$"
)
_LINE_TS_ONLY_RE = re.compile(
    r"^\s*\[(?P<ts>(?:\d{1,2}:)?\d{1,2}:\d{2}(?:\.\d+)?)(?:\s*-\s*(?P<ts_end>(?:\d{1,2}:)?\d{1,2}:\d{2}(?:\.\d+)?))?\]\s*(?P<text>.+?)\s*$"
)


def parse_wispr_transcript_text(
    text: str,
    default_language: str = "unknown",
) -> tuple[list[TranscriptSegment], bool, bool]:
    """Parse speaker-attributed / timestamped text or Markdown into `TranscriptSegment` items."""
    segments: list[TranscriptSegment] = []
    has_timestamps = False
    has_speaker_labels = False

    cleaned_text = _strip_wispr_sentinels(text)
    for raw_line in cleaned_text.splitlines():
        line = raw_line.strip()
        if not line:
            continue

        m_spk = _LINE_TS_SPEAKER_RE.match(line)
        if m_spk:
            speaker = (m_spk.group("bold_spk") or m_spk.group("spk") or "").strip()
            body = m_spk.group("text").strip()
            ts_start = _parse_seconds_value(m_spk.group("ts"))
            ts_end = _parse_seconds_value(m_spk.group("ts_end"))
            if ts_start is not None:
                has_timestamps = True
            if speaker:
                has_speaker_labels = True
            start_s = round(ts_start, 3) if ts_start is not None else 0.0
            end_s = round(ts_end, 3) if ts_end is not None else start_s
            segments.append(
                TranscriptSegment(
                    start=start_s,
                    end=end_s,
                    source=speaker or "Speaker",
                    text=body,
                    language=default_language,
                )
            )
            continue

        m_ts = _LINE_TS_ONLY_RE.match(line)
        if m_ts:
            ts_start = _parse_seconds_value(m_ts.group("ts"))
            ts_end = _parse_seconds_value(m_ts.group("ts_end"))
            if ts_start is not None:
                has_timestamps = True
            start_s = round(ts_start, 3) if ts_start is not None else 0.0
            end_s = round(ts_end, 3) if ts_end is not None else start_s
            segments.append(
                TranscriptSegment(
                    start=start_s,
                    end=end_s,
                    source="Speaker",
                    text=m_ts.group("text").strip(),
                    language=default_language,
                )
            )
            continue

        if segments and not line.startswith("#"):
            # Continuation line for the active speaker utterance
            prev = segments[-1]
            segments[-1] = TranscriptSegment(
                start=prev.start,
                end=prev.end,
                source=prev.source,
                text=f"{prev.text} {line}".strip(),
                language=prev.language,
            )
        else:
            segments.append(
                TranscriptSegment(
                    start=0.0,
                    end=0.0,
                    source="Speaker",
                    text=line,
                    language=default_language,
                )
            )

    return (segments, has_timestamps, has_speaker_labels)


def parse_wispr_meeting_payload(
    payload: Any,
    raw_text: str = "",
    fallback_summary: WisprMeetingSummary | None = None,
) -> WisprMeetingTranscript:
    """Normalize a Wispr Flow `get_meeting` payload into `WisprMeetingTranscript`."""
    data = payload if isinstance(payload, dict) else {}
    meeting_obj = data.get("meeting") if isinstance(data.get("meeting"), dict) else data

    mid = _pick_first_str(
        meeting_obj,
        "meeting_id",
        "id",
        "uuid",
        default=fallback_summary.meeting_id if fallback_summary else "",
    )
    title = _pick_first_str(
        meeting_obj,
        "title",
        "name",
        "subject",
        default=fallback_summary.title if fallback_summary else f"Meeting {mid}",
    )
    started_at = _pick_first_str(
        meeting_obj,
        "started_at",
        "start_time",
        "start",
        "created_at",
        default=fallback_summary.started_at if fallback_summary else "",
    )
    ended_at = _pick_first_str(
        meeting_obj,
        "ended_at",
        "end_time",
        "end",
        default=fallback_summary.ended_at if fallback_summary else "",
    )
    modified_at = _pick_first_str(
        meeting_obj,
        "modified_at",
        "updated_at",
        default=fallback_summary.modified_at if fallback_summary else "",
    )
    dur_raw = meeting_obj.get("duration_seconds")
    if dur_raw is None:
        dur_raw = meeting_obj.get("duration")
    duration = (
        float(dur_raw)
        if isinstance(dur_raw, (int, float))
        else (_parse_seconds_value(dur_raw) or (fallback_summary.duration_seconds if fallback_summary else 0.0))
    )
    if duration <= 0.0:
        duration = _compute_duration_seconds(started_at, ended_at)
    participants = _normalize_participants(
        meeting_obj.get("participants") or meeting_obj.get("attendees") or meeting_obj.get("speakers")
    ) or (fallback_summary.participants if fallback_summary else ())
    finalized = (
        bool(meeting_obj["finalized"])
        if "finalized" in meeting_obj
        else (fallback_summary.finalized if fallback_summary else True)
    )
    has_transcript = (
        bool(meeting_obj["has_transcript"])
        if "has_transcript" in meeting_obj
        else (fallback_summary.has_transcript if fallback_summary else True)
    )
    explicit_status = _pick_first_str(meeting_obj, "status", "state")
    if explicit_status:
        status = explicit_status
    elif not finalized or not has_transcript:
        status = "processing"
    else:
        status = fallback_summary.status if fallback_summary else "completed"
    calendar_id = _pick_first_str(
        meeting_obj,
        "calendar_id",
        "calendar_event_id",
        default=fallback_summary.calendar_id if fallback_summary else "",
    )
    language = _pick_first_str(meeting_obj, "language", "detected_language", default="unknown")

    summary = WisprMeetingSummary(
        meeting_id=mid,
        title=title,
        started_at=started_at,
        ended_at=ended_at,
        duration_seconds=round(max(0.0, duration), 3),
        participants=participants,
        status=status,
        calendar_id=calendar_id,
        raw=dict(meeting_obj),
    )

    notes_md = _pick_first_str(meeting_obj, "content", "notes_markdown", "notes", "user_notes", "markdown_notes")
    summary_md = _pick_first_str(meeting_obj, "summary_markdown", "summary", "markdown_summary")

    segments: list[TranscriptSegment] = []
    has_timestamps = False
    has_speaker_labels = False
    transcript_raw = ""

    raw_utterances = None
    for key in ("utterances", "segments", "transcript_segments", "transcript_lines", "transcript"):
        val = meeting_obj.get(key)
        if isinstance(val, list):
            raw_utterances = val
            break
        if isinstance(val, str) and val.strip():
            transcript_raw = val
            break
        if isinstance(val, dict):
            nested = val.get("segments") or val.get("utterances") or val.get("lines")
            if isinstance(nested, list):
                raw_utterances = nested
                break
            nested_txt = _pick_first_str(val, "text", "markdown", "content")
            if nested_txt:
                transcript_raw = nested_txt
                break

    if raw_utterances is not None:
        raw_lines: list[str] = []
        for item in raw_utterances:
            if isinstance(item, str) and item.strip():
                segs_p, ts_p, spk_p = parse_wispr_transcript_text(item, default_language=language)
                segments.extend(segs_p)
                has_timestamps = has_timestamps or ts_p
                has_speaker_labels = has_speaker_labels or spk_p
                raw_lines.append(item.strip())
                continue
            if not isinstance(item, dict):
                continue
            txt = _pick_first_str(item, "text", "content", "transcript", "utterance")
            if not txt:
                continue
            speaker = _pick_first_str(item, "speaker", "speaker_name", "speaker_label", "author", "name")
            if speaker:
                has_speaker_labels = True
            start_val = _parse_seconds_value(
                item.get("start")
                if item.get("start") is not None
                else (item.get("start_time") if item.get("start_time") is not None else item.get("timestamp"))
            )
            end_val = _parse_seconds_value(
                item.get("end") if item.get("end") is not None else item.get("end_time")
            )
            if start_val is not None or end_val is not None:
                has_timestamps = True
            start_s = round(start_val, 3) if start_val is not None else 0.0
            end_s = round(end_val, 3) if end_val is not None else start_s
            seg_lang = _pick_first_str(item, "language", default=language)
            segments.append(
                TranscriptSegment(
                    start=start_s,
                    end=end_s,
                    source=speaker or "Speaker",
                    text=txt,
                    language=seg_lang,
                )
            )
            raw_lines.append(f"{speaker}: {txt}" if speaker else txt)
        transcript_raw = "\n".join(raw_lines)
    else:
        text_source = transcript_raw or _pick_first_str(
            meeting_obj, "transcript_text", "transcript_markdown", "raw_transcript"
        )
        if not text_source and isinstance(payload, str):
            text_source = payload
        elif not text_source and raw_text and not data:
            text_source = raw_text
        if text_source:
            transcript_raw = _strip_wispr_sentinels(text_source)
            segments, has_timestamps, has_speaker_labels = parse_wispr_transcript_text(
                transcript_raw, default_language=language
            )

    if not participants and has_speaker_labels:
        inferred_speakers: list[str] = []
        seen_spk: set[str] = set()
        for seg in segments:
            spk = seg.source.strip()
            if spk and spk != "Speaker" and spk not in seen_spk:
                seen_spk.add(spk)
                inferred_speakers.append(spk)
        participants = tuple(inferred_speakers)

    summary = WisprMeetingSummary(
        meeting_id=mid,
        title=title,
        started_at=started_at,
        ended_at=ended_at,
        duration_seconds=round(max(0.0, duration), 3),
        participants=participants,
        status=status,
        calendar_id=calendar_id,
        finalized=finalized,
        has_transcript=has_transcript,
        modified_at=modified_at,
        raw=dict(meeting_obj),
    )

    return WisprMeetingTranscript(
        summary=summary,
        segments=segments,
        raw_transcript_text=transcript_raw,
        notes_markdown=notes_md,
        summary_markdown=summary_md,
        has_timestamps=has_timestamps,
        has_speaker_labels=has_speaker_labels,
        language=language,
        raw_payload=dict(data),
    )


class WisprFlowMCPClient:
    """Official MCP Python SDK client for Wispr Flow Remote MCP (`https://api.wisprflow.ai/connect/mcp`)."""

    def __init__(
        self,
        config: AppConfig,
        token_storage: FileTokenStorage | None = None,
    ) -> None:
        self._config = config
        self._storage = token_storage or FileTokenStorage(config.resolved_wispr_token_path())
        self._tools: list[WisprToolInfo] = []
        self._lock = threading.Lock()

    @property
    def token_storage(self) -> FileTokenStorage:
        return self._storage

    @property
    def discovered_tools(self) -> list[WisprToolInfo]:
        return list(self._tools)

    def has_cached_auth(self) -> bool:
        return self._storage.has_tokens()

    def disconnect(self) -> None:
        self._storage.clear()
        self._tools = []

    @asynccontextmanager
    async def _open_session(
        self,
        interactive: bool,
        on_auth_url: Callable[[str], None] | None = None,
    ) -> AsyncIterator[Any]:
        if not self._config.wispr_mcp.enabled:
            raise WisprMCPUnavailableError("Wispr Flow MCP bridge is disabled in config.")
        if not wispr_sdk_available():
            raise WisprMCPUnavailableError(
                "Official `mcp` Python SDK is not installed in the active environment."
            )

        import httpx2
        from mcp import ClientSession
        from mcp.client.auth import OAuthClientProvider
        from mcp.client.streamable_http import streamable_http_client
        from mcp.shared.auth import OAuthClientMetadata

        w_cfg = self._config.wispr_mcp
        callback_server: _LocalOAuthCallbackServer | None = None

        if interactive:
            bind_port = int(w_cfg.oauth_callback_port)
            if bind_port == 0:
                cached_port = self._storage.get_cached_redirect_port()
                if cached_port and _can_bind_port(w_cfg.oauth_callback_host, cached_port):
                    bind_port = cached_port
                else:
                    # Ephemeral port changed or unavailable: clear stale dynamic client registration
                    if cached_port is not None and not self._storage.has_tokens():
                        self._storage.clear_client_info()
            callback_server = _LocalOAuthCallbackServer(
                host=w_cfg.oauth_callback_host,
                port=bind_port,
            )
            redirect_uri = callback_server.start()
        else:
            cached_port = self._storage.get_cached_redirect_port() or 8765
            redirect_uri = f"http://{w_cfg.oauth_callback_host}:{cached_port}/callback"

        async def _redirect_handler(authorization_url: str) -> None:
            if not interactive:
                raise WisprAuthRequiredError(
                    "Wispr Flow OAuth authentication required. Click Connect or run `Launch-AudioFlow.cmd --wispr-connect`."
                )
            if on_auth_url is not None:
                on_auth_url(authorization_url)
            webbrowser.open(authorization_url, new=2)

        async def _callback_handler() -> Any:
            if callback_server is None or not interactive:
                raise WisprAuthRequiredError(
                    "Interactive OAuth callback is unavailable in non-interactive mode."
                )
            return await asyncio.to_thread(
                callback_server.wait_for_result,
                float(w_cfg.oauth_timeout_seconds),
            )

        class _RefreshAwareOAuthClientProvider(OAuthClientProvider):
            """Try `grant_type=refresh_token` once after 401 discovery before falling back to browser login."""

            def __init__(self, *args: Any, **kwargs: Any) -> None:
                super().__init__(*args, **kwargs)
                self._tried_refresh = False
                self._using_refresh = False
                self._prior_refresh_token: str | None = None

            async def _perform_authorization(self) -> Any:
                if not self._tried_refresh and self.context.can_refresh_token():
                    self._tried_refresh = True
                    self._using_refresh = True
                    self._prior_refresh_token = (
                        self.context.current_tokens.refresh_token if self.context.current_tokens else None
                    )
                    return await self._refresh_token()
                self._using_refresh = False
                return await super()._perform_authorization()

            async def _handle_token_response(self, response: Any) -> None:
                if self._using_refresh:
                    self._using_refresh = False
                    if response.status_code not in {200, 201}:
                        self.context.clear_tokens()
                        raise WisprAuthRequiredError(
                            f"Wispr Flow OAuth token refresh failed (HTTP {response.status_code}). "
                            "Click Connect or run `Launch-AudioFlow.cmd --wispr-connect`."
                        )
                    await super()._handle_token_response(response)
                    if _preserve_refresh_token_if_omitted(
                        self.context.current_tokens, self._prior_refresh_token
                    ):
                        await self.context.storage.set_tokens(self.context.current_tokens)
                    return
                await super()._handle_token_response(response)

        client_metadata = OAuthClientMetadata(
            client_name="AudioFlow",
            redirect_uris=[AnyUrl(redirect_uri)],
            grant_types=["authorization_code", "refresh_token"],
            response_types=["code"],
            token_endpoint_auth_method="none",
        )
        oauth_provider = _RefreshAwareOAuthClientProvider(
            server_url=w_cfg.server_url,
            client_metadata=client_metadata,
            storage=self._storage,
            redirect_handler=_redirect_handler,
            callback_handler=_callback_handler,
        )

        try:
            async with httpx2.AsyncClient(
                auth=oauth_provider,
                verify=build_ssl_context(),
                timeout=httpx2.Timeout(30.0, read=300.0),
            ) as http_client:
                async with streamable_http_client(
                    w_cfg.server_url,
                    http_client=http_client,
                ) as (read_stream, write_stream):
                    async with ClientSession(read_stream, write_stream) as session:
                        await session.initialize()
                        yield session
        finally:
            if callback_server is not None:
                callback_server.stop()

    async def _ensure_tools_on_session(self, session: Any) -> list[WisprToolInfo]:
        resp = await session.list_tools()
        tools: list[WisprToolInfo] = []
        for tool in getattr(resp, "tools", None) or []:
            schema = getattr(tool, "input_schema", None) or getattr(tool, "inputSchema", None) or {}
            tools.append(
                WisprToolInfo(
                    name=str(getattr(tool, "name", "")),
                    description=str(getattr(tool, "description", "") or ""),
                    input_schema=dict(schema) if isinstance(schema, dict) else {},
                )
            )
        self._tools = tools
        return tools

    def _find_tool(self, *preferred_names: str, keywords: tuple[str, ...] = ()) -> WisprToolInfo | None:
        by_name = {t.name: t for t in self._tools}
        for name in preferred_names:
            if name in by_name:
                return by_name[name]
        if keywords:
            for tool in self._tools:
                low = tool.name.lower()
                if all(kw in low for kw in keywords):
                    return tool
        return None

    async def connect_and_discover(
        self,
        interactive: bool = True,
        on_auth_url: Callable[[str], None] | None = None,
    ) -> list[WisprToolInfo]:
        """Connect via official MCP OAuth and discover actual available server tools."""
        async with self._open_session(interactive=interactive, on_auth_url=on_auth_url) as session:
            return await self._ensure_tools_on_session(session)

    async def list_meetings(
        self,
        query: str = "",
        limit: int = 25,
        interactive: bool = False,
        on_auth_url: Callable[[str], None] | None = None,
    ) -> list[WisprMeetingSummary]:
        """Discover and invoke the official meeting search/list MCP tool."""
        async with self._open_session(interactive=interactive, on_auth_url=on_auth_url) as session:
            if not self._tools:
                await self._ensure_tools_on_session(session)
            tool = self._find_tool(
                "search_meetings",
                "list_meetings",
                keywords=("meeting", "search"),
            ) or self._find_tool(keywords=("meeting", "list"))
            if tool is None:
                raise WisprMCPUnavailableError(
                    "Wispr Flow MCP server did not expose a meeting search/list tool. "
                    f"Discovered tools: {[t.name for t in self._tools]}"
                )

            props = tool.input_schema.get("properties") or {}
            args: dict[str, Any] = {}
            if query:
                for q_key in ("query", "search", "q"):
                    if q_key in props:
                        args[q_key] = query
                        break
            if "sort" in props:
                args["sort"] = "modified"
            for lim_key in ("limit", "page_size", "max_results"):
                if lim_key in props:
                    args[lim_key] = max(1, min(int(limit), 200))
                    break

            collected: list[WisprMeetingSummary] = []
            seen_ids: set[str] = set()
            cursor: Any = None
            for _ in range(20):
                call_args = dict(args)
                if cursor is not None:
                    for c_key in ("cursor", "next_cursor", "page_token"):
                        if c_key in props:
                            call_args[c_key] = cursor
                            break
                res = await session.call_tool(tool.name, call_args)
                payload, _ = _extract_tool_payload(res)
                batch, pagination = parse_meeting_list_payload(payload)
                for m in batch:
                    if m.meeting_id not in seen_ids:
                        seen_ids.add(m.meeting_id)
                        collected.append(m)
                if len(collected) >= limit or not pagination.get("has_more"):
                    break
                next_cur = pagination.get("next_cursor") or pagination.get("cursor")
                if not next_cur or next_cur == cursor:
                    break
                cursor = next_cur

            return collected[:limit]

    async def get_meeting_transcript(
        self,
        meeting_id: str,
        interactive: bool = False,
        on_auth_url: Callable[[str], None] | None = None,
        transcript_char_limit: int = 40000,
    ) -> WisprMeetingTranscript:
        """Retrieve a specific Wispr Flow meeting and its complete transcript (paging bounded ranges)."""
        clamped_limit = max(1, min(int(transcript_char_limit), 40000))
        async with self._open_session(interactive=interactive, on_auth_url=on_auth_url) as session:
            if not self._tools:
                await self._ensure_tools_on_session(session)
            tool = self._find_tool("get_meeting", keywords=("get", "meeting"))
            if tool is None:
                raise WisprMCPUnavailableError(
                    "Wispr Flow MCP server did not expose a `get_meeting` tool. "
                    f"Discovered tools: {[t.name for t in self._tools]}"
                )

            props = tool.input_schema.get("properties") or {}
            base_args: dict[str, Any] = {}
            id_key = next(
                (k for k in ("meeting_id", "id", "meetingId", "uuid") if k in props),
                "meeting_id",
            )
            base_args[id_key] = meeting_id

            uses_view_transcript = "view_transcript" in props or not props
            if not uses_view_transcript:
                for tx_key in (
                    "include_transcript",
                    "with_transcript",
                    "includeTranscript",
                    "transcript",
                    "full_transcript",
                ):
                    if tx_key in props:
                        prop_type = (props.get(tx_key) or {}).get("type")
                        if prop_type == "boolean" or prop_type is None:
                            base_args[tx_key] = True

            first_args = dict(base_args)
            if uses_view_transcript:
                first_args["view_transcript"] = {"start_char": 0, "char_limit": clamped_limit}
            if "view_content" in props:
                first_args["view_content"] = {"start_char": 0, "char_limit": clamped_limit}

            res = await session.call_tool(tool.name, first_args)
            payload, raw_text = _extract_tool_payload(res)

            # Page bounded transcript ranges if truncated
            if isinstance(payload, dict) and uses_view_transcript:
                meeting_obj = payload.get("meeting") if isinstance(payload.get("meeting"), dict) else payload
                tx_val = meeting_obj.get("transcript")
                if isinstance(tx_val, str) and tx_val:
                    tx_parts: list[str] = []
                    cur_offset = 0
                    clean_chunk, next_offset = _strip_truncation_marker(
                        tx_val,
                        meeting_obj.get("transcript_next_start_char") or meeting_obj.get("next_transcript_offset"),
                    )
                    if clean_chunk:
                        tx_parts.append(clean_chunk)
                    for _ in range(100):
                        if next_offset is None or next_offset <= cur_offset:
                            break
                        cur_offset = next_offset
                        page_args = dict(base_args)
                        page_args["view_transcript"] = {"start_char": cur_offset, "char_limit": clamped_limit}
                        page_res = await session.call_tool(tool.name, page_args)
                        page_payload, _ = _extract_tool_payload(page_res)
                        if not isinstance(page_payload, dict):
                            break
                        page_meeting = (
                            page_payload.get("meeting")
                            if isinstance(page_payload.get("meeting"), dict)
                            else page_payload
                        )
                        page_tx = page_meeting.get("transcript")
                        if not isinstance(page_tx, str) or not page_tx:
                            break
                        clean_page, next_offset = _strip_truncation_marker(
                            page_tx,
                            page_meeting.get("transcript_next_start_char")
                            or page_meeting.get("next_transcript_offset"),
                        )
                        if clean_page:
                            tx_parts.append(clean_page)
                    meeting_obj["transcript"] = "".join(tx_parts)

                # Also page bounded markdown notes content if truncated
                content_val = meeting_obj.get("content")
                if isinstance(content_val, str) and content_val and "view_content" in props:
                    c_parts: list[str] = []
                    cur_c_off = 0
                    clean_c, next_c = _strip_truncation_marker(
                        content_val,
                        meeting_obj.get("content_next_start_char") or meeting_obj.get("next_content_offset"),
                    )
                    if clean_c:
                        c_parts.append(clean_c)
                    for _ in range(50):
                        if next_c is None or next_c <= cur_c_off:
                            break
                        cur_c_off = next_c
                        page_args = dict(base_args)
                        page_args["view_content"] = {"start_char": cur_c_off, "char_limit": clamped_limit}
                        page_res = await session.call_tool(tool.name, page_args)
                        page_payload, _ = _extract_tool_payload(page_res)
                        if not isinstance(page_payload, dict):
                            break
                        page_meeting = (
                            page_payload.get("meeting")
                            if isinstance(page_payload.get("meeting"), dict)
                            else page_payload
                        )
                        page_c = page_meeting.get("content")
                        if not isinstance(page_c, str) or not page_c:
                            break
                        clean_pc, next_c = _strip_truncation_marker(
                            page_c,
                            page_meeting.get("content_next_start_char")
                            or page_meeting.get("next_content_offset"),
                        )
                        if clean_pc:
                            c_parts.append(clean_pc)
                    meeting_obj["content"] = "".join(c_parts)

            parsed = parse_wispr_meeting_payload(payload, raw_text=raw_text)
            if not parsed.summary.meeting_id:
                summary = WisprMeetingSummary(
                    meeting_id=meeting_id,
                    title=parsed.summary.title,
                    started_at=parsed.summary.started_at,
                    ended_at=parsed.summary.ended_at,
                    duration_seconds=parsed.summary.duration_seconds,
                    participants=parsed.summary.participants,
                    status=parsed.summary.status,
                    calendar_id=parsed.summary.calendar_id,
                    finalized=parsed.summary.finalized,
                    has_transcript=parsed.summary.has_transcript,
                    modified_at=parsed.summary.modified_at,
                    raw=parsed.summary.raw,
                )
                return WisprMeetingTranscript(
                    summary=summary,
                    segments=parsed.segments,
                    raw_transcript_text=parsed.raw_transcript_text,
                    notes_markdown=parsed.notes_markdown,
                    summary_markdown=parsed.summary_markdown,
                    has_timestamps=parsed.has_timestamps,
                    has_speaker_labels=parsed.has_speaker_labels,
                    language=parsed.language,
                    raw_payload=parsed.raw_payload,
                )
            return parsed

    def connect_and_discover_sync(
        self,
        interactive: bool = True,
        on_auth_url: Callable[[str], None] | None = None,
    ) -> list[WisprToolInfo]:
        with self._lock:
            return asyncio.run(self.connect_and_discover(interactive=interactive, on_auth_url=on_auth_url))

    def list_meetings_sync(
        self,
        query: str = "",
        limit: int = 25,
        interactive: bool = False,
        on_auth_url: Callable[[str], None] | None = None,
    ) -> list[WisprMeetingSummary]:
        with self._lock:
            return asyncio.run(
                self.list_meetings(
                    query=query,
                    limit=limit,
                    interactive=interactive,
                    on_auth_url=on_auth_url,
                )
            )

    def get_meeting_transcript_sync(
        self,
        meeting_id: str,
        interactive: bool = False,
        on_auth_url: Callable[[str], None] | None = None,
        transcript_char_limit: int = 40000,
    ) -> WisprMeetingTranscript:
        with self._lock:
            return asyncio.run(
                self.get_meeting_transcript(
                    meeting_id=meeting_id,
                    interactive=interactive,
                    on_auth_url=on_auth_url,
                    transcript_char_limit=transcript_char_limit,
                )
            )


def find_imported_wispr_metadata(storage_dir: Path) -> dict[str, tuple[Path, dict[str, Any]]]:
    """Return mapping of `wispr_meeting_id -> (session_dir, metadata)` for complete local imports."""
    mapping: dict[str, tuple[Path, dict[str, Any]]] = {}
    if not storage_dir.is_dir():
        return mapping
    for entry in sorted(storage_dir.iterdir()):
        if not entry.is_dir():
            continue
        meta_file = entry / "metadata.json"
        if not meta_file.is_file():
            continue
        if not (entry / "transcript.txt").is_file() or not (entry / "transcript.json").is_file():
            continue
        try:
            meta = json.loads(meta_file.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            continue
        if not isinstance(meta, dict):
            continue
        ext_id = str(meta.get("wispr_meeting_id") or meta.get("external_meeting_id") or "").strip()
        if ext_id:
            mapping[ext_id] = (entry, meta)
    return mapping


def find_imported_wispr_meetings(storage_dir: Path) -> dict[str, Path]:
    """Return mapping of `wispr_meeting_id -> session_dir` for all complete locally imported meetings."""
    return {mid: pair[0] for mid, pair in find_imported_wispr_metadata(storage_dir).items()}


def _compute_content_hash(transcript: WisprMeetingTranscript) -> str:
    payload = {
        "segments": [(s.source, s.start, s.end, s.text) for s in transcript.segments],
        "summary_markdown": transcript.summary_markdown,
        "notes_markdown": transcript.notes_markdown,
    }
    encoded = json.dumps(payload, ensure_ascii=False, sort_keys=True).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()


def _segments_char_count(segments: list[TranscriptSegment]) -> int:
    return sum(len(s.text.strip()) for s in segments)


def _format_session_folder_prefix(started_at: str) -> str:
    if started_at:
        try:
            dt = datetime.fromisoformat(started_at.replace("Z", "+00:00"))
            return dt.astimezone(UTC).strftime("%Y-%m-%d_%H-%M-%S")
        except ValueError:
            pass
    return datetime.now(UTC).strftime("%Y-%m-%d_%H-%M-%S")


def save_wispr_transcript_locally(
    storage_dir: Path,
    transcript: WisprMeetingTranscript,
) -> WisprImportResult:
    """Persist or safely update a Wispr Flow transcript in AudioFlow's local session format."""
    storage_dir.mkdir(parents=True, exist_ok=True)
    meeting_id = transcript.summary.meeting_id.strip()
    if not meeting_id:
        raise ValueError("Cannot import Wispr Flow meeting without a meeting_id.")

    now_iso = datetime.now(UTC).isoformat()
    incoming_hash = _compute_content_hash(transcript)
    existing_map = find_imported_wispr_metadata(storage_dir)
    is_update = False
    preserved_imported_at = now_iso

    if meeting_id in existing_map:
        existing_dir, existing_meta = existing_map[meeting_id]
        existing_hash = str(existing_meta.get("content_hash") or "").strip()
        existing_modified = str(existing_meta.get("wispr_modified_at") or "").strip()
        remote_modified = (transcript.summary.modified_at or "").strip()
        preserved_imported_at = str(existing_meta.get("imported_at") or now_iso)

        if existing_hash and incoming_hash == existing_hash:
            return WisprImportResult(
                meeting_id=meeting_id,
                title=transcript.summary.title,
                session_dir=existing_dir,
                transcript_txt_path=existing_dir / "transcript.txt",
                transcript_json_path=existing_dir / "transcript.json",
                metadata_path=existing_dir / "metadata.json",
                segment_count=len(transcript.segments),
                duplicate=True,
                has_timestamps=transcript.has_timestamps,
                has_speaker_labels=transcript.has_speaker_labels,
                updated=False,
            )

        if remote_modified and existing_modified and remote_modified == existing_modified and existing_hash:
            return WisprImportResult(
                meeting_id=meeting_id,
                title=transcript.summary.title,
                session_dir=existing_dir,
                transcript_txt_path=existing_dir / "transcript.txt",
                transcript_json_path=existing_dir / "transcript.json",
                metadata_path=existing_dir / "metadata.json",
                segment_count=len(transcript.segments),
                duplicate=True,
                has_timestamps=transcript.has_timestamps,
                has_speaker_labels=transcript.has_speaker_labels,
                updated=False,
            )

        # Data-loss guard: never overwrite existing local content with an empty or shorter transcript.
        existing_chars = 0
        existing_seg_count = int(existing_meta.get("segment_count") or 0)
        try:
            existing_json = json.loads((existing_dir / "transcript.json").read_text(encoding="utf-8"))
            existing_segs = existing_json.get("segments") or []
            existing_seg_count = max(existing_seg_count, len(existing_segs))
            existing_chars = sum(len(str(s.get("text") or "").strip()) for s in existing_segs if isinstance(s, dict))
        except (OSError, json.JSONDecodeError):
            pass

        incoming_chars = _segments_char_count(transcript.segments)
        if existing_seg_count > 0 and (len(transcript.segments) == 0 or incoming_chars < existing_chars):
            return WisprImportResult(
                meeting_id=meeting_id,
                title=str(existing_meta.get("meeting_title") or transcript.summary.title),
                session_dir=existing_dir,
                transcript_txt_path=existing_dir / "transcript.txt",
                transcript_json_path=existing_dir / "transcript.json",
                metadata_path=existing_dir / "metadata.json",
                segment_count=existing_seg_count,
                duplicate=True,
                has_timestamps=bool(existing_meta.get("has_timestamps", transcript.has_timestamps)),
                has_speaker_labels=bool(existing_meta.get("has_speaker_labels", transcript.has_speaker_labels)),
                updated=False,
            )

        if not remote_modified and not existing_hash:
            return WisprImportResult(
                meeting_id=meeting_id,
                title=transcript.summary.title,
                session_dir=existing_dir,
                transcript_txt_path=existing_dir / "transcript.txt",
                transcript_json_path=existing_dir / "transcript.json",
                metadata_path=existing_dir / "metadata.json",
                segment_count=len(transcript.segments),
                duplicate=True,
                has_timestamps=transcript.has_timestamps,
                has_speaker_labels=transcript.has_speaker_labels,
                updated=False,
            )

        session_dir = existing_dir
        session_id = str(existing_meta.get("session_id") or existing_dir.name)
        is_update = True
    else:
        short_hash = hashlib.sha256(meeting_id.encode("utf-8")).hexdigest()[:8]
        prefix = _format_session_folder_prefix(transcript.summary.started_at)
        session_id = f"{prefix}_wispr_{short_hash}"
        session_dir = storage_dir / session_id
        session_dir.mkdir(parents=True, exist_ok=True)

    started_at = transcript.summary.started_at or now_iso
    ended_at = transcript.summary.ended_at or started_at
    duration_seconds = float(transcript.summary.duration_seconds or 0.0)
    if duration_seconds <= 0.0:
        duration_seconds = _compute_duration_seconds(started_at, ended_at)
    if duration_seconds <= 0.0 and transcript.segments:
        max_end = max(s.end for s in transcript.segments)
        if max_end > 0.0:
            duration_seconds = round(max_end, 3)

    metadata: dict[str, Any] = {
        "session_id": session_id,
        "started_at": started_at,
        "ended_at": ended_at,
        "imported_at": preserved_imported_at,
        "duration_seconds": round(duration_seconds, 3),
        "processing_status": "completed",
        "authorized_by_user": True,
        "authorization_timestamp": preserved_imported_at,
        "trigger_mode": "wispr_mcp_import",
        "meeting_app": "Wispr Flow Notetaker",
        "wispr_meeting_id": meeting_id,
        "external_meeting_id": meeting_id,
        "wispr_modified_at": transcript.summary.modified_at or None,
        "content_hash": incoming_hash,
        "calendar_id": transcript.summary.calendar_id or None,
        "meeting_title": transcript.summary.title,
        "participants": list(transcript.summary.participants),
        "has_timestamps": transcript.has_timestamps,
        "has_speaker_labels": transcript.has_speaker_labels,
        "notes_markdown": transcript.notes_markdown,
        "summary_markdown": transcript.summary_markdown,
        "provider": "wispr_flow_mcp",
        "is_cloud": False,
        "progressive": False,
        "segment_count": len(transcript.segments),
        "mic_device_name": "Wispr Flow Notetaker (Remote MCP)",
        "loopback_device_name": None,
        "outputs": {
            "transcript_txt": "transcript.txt",
            "transcript_json": "transcript.json",
            "metadata_json": "metadata.json",
        },
    }
    if is_update:
        metadata["updated_at"] = now_iso

    txt_path = session_dir / "transcript.txt"
    json_path = session_dir / "transcript.json"
    meta_path = session_dir / "metadata.json"

    lang = transcript.language or "unknown"
    detected_languages = {
        "ME": {"language": lang, "probability": 1.0},
        "SYSTEM AUDIO": {"language": lang, "probability": 1.0},
    }
    model_info = {
        "source": "wispr_flow_mcp",
        "wispr_meeting_id": meeting_id,
        "wispr_modified_at": transcript.summary.modified_at or None,
        "meeting_title": transcript.summary.title,
        "participants": list(transcript.summary.participants),
        "has_timestamps": transcript.has_timestamps,
        "has_speaker_labels": transcript.has_speaker_labels,
        "notes_markdown": transcript.notes_markdown,
        "summary_markdown": transcript.summary_markdown,
    }

    write_transcript_outputs(
        txt_path=txt_path,
        json_path=json_path,
        metadata=metadata,
        segments=transcript.segments,
        detected_languages=detected_languages,
        model_info=model_info,
        elapsed=0.0,
        audio_duration=duration_seconds,
        rtf=0.0,
        model_load_seconds=0.0,
        inference_seconds=0.0,
        inference_rtf=0.0,
        provider="wispr_flow_mcp",
        is_cloud=False,
        progressive=False,
    )
    _atomic_write_text(meta_path, json.dumps(metadata, indent=2, ensure_ascii=False) + "\n")

    return WisprImportResult(
        meeting_id=meeting_id,
        title=transcript.summary.title,
        session_dir=session_dir,
        transcript_txt_path=txt_path,
        transcript_json_path=json_path,
        metadata_path=meta_path,
        segment_count=len(transcript.segments),
        duplicate=False,
        has_timestamps=transcript.has_timestamps,
        has_speaker_labels=transcript.has_speaker_labels,
        updated=is_update,
    )


def sync_accessible_meetings(
    client: WisprFlowMCPClient,
    storage_dir: Path,
    max_meetings: int = 25,
    interactive: bool = False,
    on_auth_url: Callable[[str], None] | None = None,
) -> WisprSyncReport:
    """Synchronize accessible finalized Wispr Flow meetings without duplicating or losing content."""
    meetings = client.list_meetings_sync(
        query="",
        limit=max_meetings,
        interactive=interactive,
        on_auth_url=on_auth_url,
    )
    existing_meta = find_imported_wispr_metadata(storage_dir)

    imported: list[WisprImportResult] = []
    updated: list[WisprImportResult] = []
    skipped: list[str] = []
    errors: list[str] = []

    for meeting in meetings:
        status_low = (meeting.status or "").strip().lower()
        if (
            not meeting.finalized
            or not meeting.has_transcript
            or status_low in {"in_progress", "processing", "recording", "upcoming", "scheduled", "failed", "cancelled"}
        ):
            continue
        if meeting.meeting_id in existing_meta:
            _, meta = existing_meta[meeting.meeting_id]
            existing_mod = str(meta.get("wispr_modified_at") or "").strip()
            if not meeting.modified_at or meeting.modified_at == existing_mod:
                skipped.append(meeting.meeting_id)
                continue
        try:
            transcript = client.get_meeting_transcript_sync(
                meeting.meeting_id,
                interactive=interactive,
                on_auth_url=on_auth_url,
            )
            res = save_wispr_transcript_locally(storage_dir, transcript)
            if res.updated:
                updated.append(res)
                existing_meta[meeting.meeting_id] = (
                    res.session_dir,
                    {"wispr_modified_at": transcript.summary.modified_at or ""},
                )
            elif res.duplicate:
                skipped.append(meeting.meeting_id)
            else:
                imported.append(res)
                existing_meta[meeting.meeting_id] = (
                    res.session_dir,
                    {"wispr_modified_at": transcript.summary.modified_at or ""},
                )
        except Exception as exc:
            errors.append(f"{meeting.meeting_id}: {exc}")

    return WisprSyncReport(
        imported=tuple(imported),
        updated=tuple(updated),
        skipped_duplicates=tuple(skipped),
        errors=tuple(errors),
        auto_sync_supported=True,
        limitation_note="" if meetings else "No accessible completed meetings returned for empty query.",
    )


class WisprAutoSyncService:
    """Bounded background polling service for Wispr Flow MCP with exponential retry backoff."""

    def __init__(
        self,
        config: AppConfig,
        client: WisprFlowMCPClient | None = None,
        on_status_change: Callable[[WisprSyncStatus], None] | None = None,
        on_meetings_imported: Callable[[WisprSyncReport], None] | None = None,
        base_backoff_seconds: float = 15.0,
        max_backoff_seconds: float = 600.0,
    ) -> None:
        self._config = config
        self._client = client or WisprFlowMCPClient(config)
        self._on_status_change = on_status_change
        self._on_meetings_imported = on_meetings_imported
        self._base_backoff = max(0.01, float(base_backoff_seconds))
        self._max_backoff = max(self._base_backoff, float(max_backoff_seconds))

        self._stop_event = threading.Event()
        self._wake_event = threading.Event()
        self._sync_lock = threading.Lock()
        self._state_lock = threading.Lock()
        self._thread: threading.Thread | None = None
        self._manual_thread: threading.Thread | None = None

        self._status = WisprSyncStatus(
            state="disabled" if not config.wispr_mcp.enabled else "disconnected",
            enabled=bool(config.wispr_mcp.enabled),
            auto_sync_enabled=bool(config.wispr_mcp.auto_sync_enabled),
            has_cached_auth=False,
            credential_backend=self._client.token_storage.backend_name,
        )

    @property
    def client(self) -> WisprFlowMCPClient:
        return self._client

    def get_status(self) -> WisprSyncStatus:
        with self._state_lock:
            return self._status

    def _update_status(self, **changes: Any) -> WisprSyncStatus:
        with self._state_lock:
            data = {
                "state": self._status.state,
                "enabled": self._status.enabled,
                "auto_sync_enabled": self._status.auto_sync_enabled,
                "has_cached_auth": self._status.has_cached_auth,
                "credential_backend": self._status.credential_backend,
                "last_sync_at": self._status.last_sync_at,
                "last_sync_summary": self._status.last_sync_summary,
                "last_error": self._status.last_error,
                "consecutive_failures": self._status.consecutive_failures,
                "next_retry_seconds": self._status.next_retry_seconds,
                "imported_count": self._status.imported_count,
            }
            data.update(changes)
            self._status = WisprSyncStatus(**data)
            snap = self._status
        if self._on_status_change is not None:
            try:
                self._on_status_change(snap)
            except Exception:
                pass
        return snap

    def _seed_local_state(self) -> tuple[int, str | None]:
        meta_map = find_imported_wispr_metadata(self._config.resolved_storage_dir())
        latest_ts: str | None = None
        for _, meta in meta_map.values():
            ts = str(meta.get("updated_at") or meta.get("imported_at") or "").strip()
            if ts and (latest_ts is None or ts > latest_ts):
                latest_ts = ts
        return (len(meta_map), latest_ts)

    def start(self) -> None:
        """Start the bounded auto-sync loop if Wispr Flow MCP is enabled."""
        if not self._config.wispr_mcp.enabled:
            self._update_status(
                state="disabled",
                enabled=False,
                auto_sync_enabled=False,
                has_cached_auth=False,
            )
            return
        if self._thread is not None and self._thread.is_alive():
            return

        self._stop_event.clear()
        self._wake_event.clear()
        imported_count, latest_ts = self._seed_local_state()
        has_auth = self._client.has_cached_auth()
        self._update_status(
            state="connected" if has_auth else "disconnected",
            enabled=True,
            auto_sync_enabled=bool(self._config.wispr_mcp.auto_sync_enabled),
            has_cached_auth=has_auth,
            credential_backend=self._client.token_storage.backend_name,
            last_sync_at=latest_ts,
            imported_count=imported_count,
            last_sync_summary=(
                f"{imported_count} imported locally" if imported_count > 0 else "Ready to sync"
            ),
        )
        self._thread = threading.Thread(
            target=self._run_loop,
            name="AudioFlowWisprAutoSync",
            daemon=True,
        )
        self._thread.start()
        if self._config.wispr_mcp.auto_sync_enabled and has_auth:
            self._wake_event.set()

    def stop(self) -> None:
        """Stop the background auto-sync loop cleanly."""
        self._stop_event.set()
        self._wake_event.set()
        if self._thread is not None:
            self._thread.join(timeout=2.0)
            self._thread = None
        if self._manual_thread is not None and self._manual_thread.is_alive():
            self._manual_thread.join(timeout=1.0)
            self._manual_thread = None

    def set_auto_sync_enabled(self, enabled: bool) -> None:
        """Toggle automatic synchronization while AudioFlow is running."""
        flag = bool(enabled)
        self._config.wispr_mcp.auto_sync_enabled = flag
        self._update_status(
            auto_sync_enabled=flag,
            consecutive_failures=0 if flag else self._status.consecutive_failures,
            next_retry_seconds=None,
        )
        if flag:
            self._wake_event.set()

    def sync_now(
        self,
        interactive: bool = False,
        on_auth_url: Callable[[str], None] | None = None,
    ) -> threading.Thread:
        """Trigger a non-blocking immediate sync cycle on a background daemon thread."""
        t = threading.Thread(
            target=self.run_sync_once,
            kwargs={"interactive": interactive, "on_auth_url": on_auth_url},
            name="AudioFlowWisprSyncNow",
            daemon=True,
        )
        self._manual_thread = t
        t.start()
        return t

    def run_sync_once(
        self,
        interactive: bool = False,
        on_auth_url: Callable[[str], None] | None = None,
    ) -> WisprSyncReport | None:
        """Execute a single serialized synchronization pass."""
        if not self._config.wispr_mcp.enabled:
            self._update_status(state="disabled", enabled=False)
            return None

        if not self._sync_lock.acquire(blocking=False):
            return None

        try:
            has_auth = self._client.has_cached_auth()
            if not has_auth and not interactive:
                imported_count, _ = self._seed_local_state()
                self._update_status(
                    state="auth_required",
                    has_cached_auth=False,
                    imported_count=imported_count,
                    last_sync_summary="Sign in required (click Sync Now)",
                    next_retry_seconds=None,
                )
                return None

            self._update_status(
                state="syncing",
                has_cached_auth=has_auth,
                last_error=None,
                next_retry_seconds=None,
            )

            report = sync_accessible_meetings(
                client=self._client,
                storage_dir=self._config.resolved_storage_dir(),
                max_meetings=int(self._config.wispr_mcp.max_meetings_per_sync),
                interactive=interactive,
                on_auth_url=on_auth_url,
            )
            imported_count, _ = self._seed_local_state()
            new_n = len(report.imported)
            upd_n = len(report.updated)
            skip_n = len(report.skipped_duplicates)
            err_n = len(report.errors)
            if new_n or upd_n:
                summary = f"{new_n} new, {upd_n} updated, {skip_n} skipped"
            elif err_n:
                summary = f"{err_n} meeting error(s), {imported_count} imported"
            else:
                summary = f"Up to date ({imported_count} imported)"

            self._update_status(
                state="connected" if err_n == 0 else "error",
                has_cached_auth=self._client.has_cached_auth(),
                credential_backend=self._client.token_storage.backend_name,
                last_sync_at=datetime.now(UTC).isoformat(),
                last_sync_summary=summary,
                last_error="; ".join(report.errors[:2]) if report.errors else None,
                consecutive_failures=0 if err_n == 0 else self._status.consecutive_failures + 1,
                next_retry_seconds=None,
                imported_count=imported_count,
            )

            if (report.imported or report.updated) and self._on_meetings_imported is not None:
                try:
                    self._on_meetings_imported(report)
                except Exception:
                    pass
            return report

        except BaseException as exc:
            auth_exc = _unwrap_auth_error(exc)
            if auth_exc is not None:
                self._update_status(
                    state="auth_required",
                    has_cached_auth=self._client.has_cached_auth(),
                    last_error=str(auth_exc),
                    last_sync_summary="OAuth sign-in required",
                    next_retry_seconds=None,
                )
                return None
            if not isinstance(exc, Exception):
                raise
            failures = self._status.consecutive_failures + 1
            interval = float(self._config.wispr_mcp.auto_sync_interval_seconds)
            backoff = min(self._base_backoff * (2 ** (failures - 1)), self._max_backoff, interval)
            self._update_status(
                state="error",
                has_cached_auth=self._client.has_cached_auth(),
                last_error=str(exc),
                last_sync_summary=f"Sync failed (retry in {backoff:.0f}s)",
                consecutive_failures=failures,
                next_retry_seconds=backoff,
            )
            return None
        finally:
            self._sync_lock.release()

    def _run_loop(self) -> None:
        while not self._stop_event.is_set():
            status = self.get_status()
            interval = float(self._config.wispr_mcp.auto_sync_interval_seconds)
            wait_sec = status.next_retry_seconds if status.next_retry_seconds is not None else interval
            woke = self._wake_event.wait(timeout=max(0.05, wait_sec))
            self._wake_event.clear()
            if self._stop_event.is_set():
                break
            if not self._config.wispr_mcp.enabled or not self._config.wispr_mcp.auto_sync_enabled:
                continue
            if not woke and self.get_status().state == "auth_required":
                continue
            self.run_sync_once(interactive=False)


def list_local_sessions(storage_dir: Path) -> list[dict[str, Any]]:
    """List locally stored AudioFlow and Wispr-imported sessions offline (newest first)."""
    if not storage_dir.is_dir():
        return []
    items: list[dict[str, Any]] = []
    for entry in sorted(storage_dir.iterdir(), reverse=True):
        if not entry.is_dir():
            continue
        meta_file = entry / "metadata.json"
        if not meta_file.is_file():
            continue
        try:
            meta = json.loads(meta_file.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            continue
        if not isinstance(meta, dict):
            continue
        participants = meta.get("participants") or []
        items.append(
            {
                "session_id": str(meta.get("session_id") or entry.name),
                "session_dir": str(entry),
                "title": str(meta.get("meeting_title") or meta.get("meeting_app") or entry.name),
                "started_at": str(meta.get("started_at") or ""),
                "duration_seconds": float(meta.get("duration_seconds") or 0.0),
                "participants": list(participants) if isinstance(participants, list) else [],
                "speaker_count": len(participants) if isinstance(participants, list) else 0,
                "summary_markdown": str(meta.get("summary_markdown") or ""),
                "provider": str(meta.get("provider") or ""),
                "trigger_mode": str(meta.get("trigger_mode") or ""),
                "wispr_meeting_id": meta.get("wispr_meeting_id"),
                "processing_status": str(meta.get("processing_status") or ""),
                "segment_count": int(meta.get("segment_count") or 0),
                "has_transcript_txt": (entry / "transcript.txt").is_file(),
                "has_transcript_json": (entry / "transcript.json").is_file(),
            }
        )
    return items


def export_session_transcript(
    session_dir: Path,
    destination: Path,
    fmt: Literal["txt", "json", "md"] = "txt",
) -> Path:
    """Export a locally saved transcript offline in txt, json, or md format."""
    if not session_dir.is_dir():
        raise FileNotFoundError(f"Session directory not found: {session_dir}")

    txt_src = session_dir / "transcript.txt"
    json_src = session_dir / "transcript.json"
    meta_src = session_dir / "metadata.json"

    destination.parent.mkdir(parents=True, exist_ok=True)
    if fmt == "txt":
        if not txt_src.is_file():
            raise FileNotFoundError(f"Missing transcript.txt in {session_dir}")
        _atomic_write_text(destination, txt_src.read_text(encoding="utf-8"))
        return destination

    if fmt == "json":
        if not json_src.is_file():
            raise FileNotFoundError(f"Missing transcript.json in {session_dir}")
        _atomic_write_text(destination, json_src.read_text(encoding="utf-8"))
        return destination

    if fmt == "md":
        if not json_src.is_file():
            raise FileNotFoundError(f"Missing transcript.json in {session_dir}")
        payload = json.loads(json_src.read_text(encoding="utf-8"))
        meta = json.loads(meta_src.read_text(encoding="utf-8")) if meta_src.is_file() else {}
        title = str(meta.get("meeting_title") or payload.get("session_id") or session_dir.name)
        lines = [
            f"# {title}",
            "",
            f"- **Session ID:** `{payload.get('session_id', session_dir.name)}`",
            f"- **Source / Provider:** `{payload.get('provider', 'unknown')}`",
            f"- **Date:** `{payload.get('started_at') or ''}`",
        ]
        participants = meta.get("participants") or []
        if participants:
            lines.append(f"- **Participants:** {', '.join(str(p) for p in participants)}")
        lines.append("")

        summary_md = str(meta.get("summary_markdown") or "").strip()
        if summary_md:
            lines.extend(["## Summary", "", summary_md, ""])

        notes_md = str(meta.get("notes_markdown") or "").strip()
        if notes_md:
            lines.extend(["## Notes", "", notes_md, ""])

        lines.extend(["## Transcript", ""])
        for seg in payload.get("segments") or []:
            spk = str(seg.get("source") or "Speaker")
            txt = str(seg.get("text") or "").strip()
            s_val = float(seg.get("start") or 0.0)
            e_val = float(seg.get("end") or 0.0)
            if meta.get("has_timestamps", True) and (s_val > 0.0 or e_val > 0.0):
                lines.append(f"- **[{s_val:.1f}s - {e_val:.1f}s] {spk}:** {txt}")
            else:
                lines.append(f"- **{spk}:** {txt}")

        _atomic_write_text(destination, "\n".join(lines) + "\n")
        return destination

    raise ValueError(f"Unsupported export format: {fmt}")
