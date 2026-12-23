"""Security helpers: SSRF protection, secret masking, filename and upload checks.

These functions are pure and synchronous so they are easy to test in isolation.
"""

from __future__ import annotations

import ipaddress
import re
import socket
from pathlib import PurePosixPath
from urllib.parse import unquote_plus, urlsplit, urlunsplit

from backend.core.errors import InvalidTargetError, UnsafeTargetError

MASK = "••••••••"

# Exact header/param names that always carry credentials.
SENSITIVE_NAMES = {
    "authorization",
    "proxy-authorization",
    "cookie",
    "set-cookie",
    "x-api-key",
    "api-key",
    "api_key",
    "apikey",
    "x-auth-token",
    "x-access-token",
    "x-session-token",
    "x-csrf-token",
    "x-xsrf-token",
    "x-amz-security-token",
    "x-goog-api-key",
    "private-token",
    "x-secret-key",
    "x-client-secret",
    "client_secret",
    "refresh_token",
    "access_token",
    "id_token",
    "session",
    "sessionid",
    "session_id",
    "password",
    "passwd",
}

# Name fragments that suggest a secret even when the exact name is unknown.
SENSITIVE_FRAGMENTS = (
    "token",
    "secret",
    "password",
    "passwd",
    "cookie",
    "api-key",
    "apikey",
    "api_key",
    "credential",
    "session",
    "private-key",
    "private_key",
)

ALLOWED_SCHEMES = ("http", "https")

# Hostnames that clearly point at the local machine or a private network.
_PRIVATE_HOST_SUFFIXES = (
    ".localhost",
    ".local",
    ".internal",
    ".home.arpa",
    ".lan",
    ".localdomain",
)
_PRIVATE_HOST_NAMES = {
    "localhost",
    "ip6-localhost",
    "ip6-loopback",
    "metadata.google.internal",
    "metadata",
    "instance-data",
}

_FILENAME_UNSAFE = re.compile(r"[^A-Za-z0-9._-]+")


# ---------------------------------------------------------------------------
# Secret masking
# ---------------------------------------------------------------------------


def is_sensitive_name(name: str) -> bool:
    """True when a header or query parameter name is likely to hold a secret."""
    key = (name or "").strip().lower()
    if not key:
        return False
    if key in SENSITIVE_NAMES:
        return True
    return any(fragment in key for fragment in SENSITIVE_FRAGMENTS)


def mask_secret(value: str | None) -> str:
    """Replace a secret value with a fixed mask, keeping emptiness visible."""
    if value is None or value == "":
        return ""
    return MASK


def mask_header_value(name: str, value: str | None) -> str:
    """Mask the value of a sensitive header while keeping its auth scheme."""
    if not is_sensitive_name(name):
        return value or ""
    if not value:
        return ""
    stripped = value.strip()
    if " " in stripped:
        scheme = stripped.split(" ", 1)[0]
        # Only keep short alphabetic schemes such as "Bearer", "Basic", "Token".
        if scheme.isalpha() and len(scheme) <= 16:
            return f"{scheme} {MASK}"
    return MASK


def mask_headers(headers: list[dict] | None) -> list[dict]:
    """Return a copy of a header list with sensitive values masked.

    Items are dicts with ``key`` and ``value`` (optionally ``enabled``).
    Non-sensitive values are preserved.
    """
    masked: list[dict] = []
    for item in headers or []:
        key = str(item.get("key", "")) if isinstance(item, dict) else ""
        value = item.get("value", "") if isinstance(item, dict) else ""
        entry: dict = {"key": key, "value": mask_header_value(key, str(value))}
        if isinstance(item, dict):
            if "enabled" in item:
                entry["enabled"] = bool(item["enabled"])
            if is_sensitive_name(key):
                entry["masked"] = True
        masked.append(entry)
    return masked


def mask_query_items(query: list[dict] | None) -> list[dict]:
    """Mask sensitive query parameters in a ``[{key, value}]`` list."""
    out: list[dict] = []
    for item in query or []:
        if not isinstance(item, dict):
            continue
        key = str(item.get("key", ""))
        value = str(item.get("value", ""))
        entry = {"key": key, "value": mask_secret(value) if is_sensitive_name(key) else value}
        if is_sensitive_name(key):
            entry["masked"] = True
        out.append(entry)
    return out


def _mask_form_text(text: str) -> str:
    """Mask values of sensitive fields in a ``key=value&...`` string.

    The original encoding of non-secret parts is preserved; masked values are
    written as a readable ``••••••••`` so stored URLs and bodies stay legible.
    """
    pieces: list[str] = []
    for piece in text.split("&"):
        if not piece:
            continue
        key, sep, value = piece.partition("=")
        try:
            decoded_key = unquote_plus(key)
        except ValueError:
            decoded_key = key
        if sep and value and is_sensitive_name(decoded_key):
            value = MASK
        pieces.append(f"{key}={value}" if sep else key)
    return "&".join(pieces)


def mask_url(url: str) -> str:
    """Mask credentials and sensitive query values inside a URL string."""
    if not url:
        return ""
    try:
        parts = urlsplit(url)
    except ValueError:
        return url
    netloc = parts.netloc
    if "@" in netloc:
        netloc = "••••:••••@" + netloc.rsplit("@", 1)[1]
    query = _mask_form_text(parts.query) if parts.query else ""
    return urlunsplit((parts.scheme, netloc, parts.path, query, parts.fragment))


def _mask_json_secrets(value):
    if isinstance(value, dict):
        out = {}
        for key, item in value.items():
            if is_sensitive_name(str(key)):
                if item in (None, ""):
                    out[key] = item
                elif isinstance(item, (dict, list)):
                    out[key] = MASK
                else:
                    out[key] = mask_secret(str(item))
            else:
                out[key] = _mask_json_secrets(item)
        return out
    if isinstance(value, list):
        return [_mask_json_secrets(item) for item in value]
    return value


def mask_body(body: str | None) -> str:
    """Mask password/token-like fields inside JSON and form request bodies.

    Raw (non-structured) bodies are returned unchanged because secrets cannot be
    identified reliably; request *headers* are always masked by name.
    """
    import json

    if not body:
        return ""
    text = body.strip()
    if text[:1] in "{[":
        try:
            data = json.loads(text)
        except ValueError:
            data = None
        else:
            return json.dumps(_mask_json_secrets(data), indent=2, ensure_ascii=False)
    parts = [part for part in text.split("&") if part]
    if parts and all("=" in part for part in parts):
        return _mask_form_text(text)
    return body


def mask_auth(auth: dict | None) -> dict:
    """Return an auth config with all secret fields removed/masked."""
    if not isinstance(auth, dict):
        return {"type": "none"}
    kind = str(auth.get("type", "none") or "none").lower()
    if kind == "none":
        return {"type": "none"}
    result = {"type": kind}
    if kind == "bearer":
        result["token"] = ""
        result["has_token"] = bool(auth.get("token"))
    elif kind == "basic":
        result["username"] = str(auth.get("username", "") or "")
        result["password"] = ""
        result["has_password"] = bool(auth.get("password"))
    elif kind == "api_key":
        result["api_key_name"] = str(auth.get("api_key_name", "X-API-Key") or "X-API-Key")
        result["api_key_value"] = ""
        result["api_key_in"] = "query" if auth.get("api_key_in") == "query" else "header"
        result["has_api_key"] = bool(auth.get("api_key_value"))
    return result


def public_auth(auth: dict | None) -> dict:
    """Auth summary safe to store in history/collections (no secrets)."""
    masked = mask_auth(auth)
    masked.pop("has_token", None)
    masked.pop("has_password", None)
    masked.pop("has_api_key", None)
    return masked


# ---------------------------------------------------------------------------
# SSRF protection
# ---------------------------------------------------------------------------


def _is_blocked_address(addr: ipaddress.IPv4Address | ipaddress.IPv6Address) -> bool:
    """True for anything that is not a globally routable unicast address."""
    if isinstance(addr, ipaddress.IPv6Address) and addr.ipv4_mapped is not None:
        addr = addr.ipv4_mapped
    if (
        addr.is_loopback
        or addr.is_private
        or addr.is_link_local
        or addr.is_multicast
        or addr.is_reserved
        or addr.is_unspecified
    ):
        return True
    if addr.version == 4 and addr in ipaddress.ip_network("100.64.0.0/10"):
        return True  # carrier-grade NAT / shared address space
    if addr.version == 4 and addr in ipaddress.ip_network("192.0.0.0/24"):
        return True  # IETF protocol assignments
    if addr.version == 6 and addr in ipaddress.ip_network("fc00::/7"):
        return True  # unique local addresses
    return not addr.is_global


def _looks_private_host(host: str) -> bool:
    if host in _PRIVATE_HOST_NAMES:
        return True
    if "." not in host and ":" not in host:
        # Bare single-label names only resolve on local networks / search domains.
        return True
    return host.endswith(_PRIVATE_HOST_SUFFIXES)


def validate_target_url(url: str, *, allow_private: bool = False) -> list[str]:
    """Validate an outbound request URL and return the resolved IP strings.

    Raises :class:`InvalidTargetError` for malformed URLs and
    :class:`UnsafeTargetError` for blocked targets (SSRF protection).
    """
    if not isinstance(url, str) or not url.strip():
        raise InvalidTargetError("URL is required.")
    raw = url.strip()
    try:
        parts = urlsplit(raw)
    except ValueError as exc:
        raise InvalidTargetError(f"Invalid URL: {exc}") from exc

    scheme = parts.scheme.lower()
    if not scheme:
        raise InvalidTargetError(
            "URL must start with http:// or https://, for example https://api.example.com/users."
        )
    if scheme not in ALLOWED_SCHEMES:
        raise UnsafeTargetError(
            f"Only http:// and https:// URLs can be requested (got '{scheme}')."
        )
    if parts.username is not None or parts.password is not None:
        raise InvalidTargetError(
            "Credentials inside the URL are not allowed. Use the Auth tab instead."
        )
    host = (parts.hostname or "").strip().lower().rstrip(".")
    if not host:
        raise InvalidTargetError("URL must include a hostname, for example https://api.example.com.")
    try:
        port = parts.port
    except ValueError as exc:
        raise InvalidTargetError("URL has an invalid port.") from exc
    port = port or (443 if scheme == "https" else 80)

    if not allow_private and _looks_private_host(host):
        raise UnsafeTargetError(
            f"Blocked target '{host}': localhost and private network names are disabled by default. "
            "Enable private network testing in Settings if you are authorized to test this host."
        )

    # Literal IP addresses skip DNS resolution entirely.
    literal: ipaddress.IPv4Address | ipaddress.IPv6Address | None
    try:
        literal = ipaddress.ip_address(host.split("%", 1)[0])
    except ValueError:
        literal = None

    if literal is not None:
        ips = [str(literal)]
    else:
        try:
            infos = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
        except socket.gaierror as exc:
            raise InvalidTargetError(f"Could not resolve host '{host}'.") from exc
        ips = sorted({info[4][0] for info in infos})

    if not ips:
        raise InvalidTargetError(f"Could not resolve host '{host}'.")

    if not allow_private:
        for ip in ips:
            try:
                addr = ipaddress.ip_address(ip.split("%", 1)[0])
            except ValueError:
                continue
            if _is_blocked_address(addr):
                raise UnsafeTargetError(
                    f"Blocked target '{host}': it resolves to the private or reserved address {addr}. "
                    "Enable private network testing in Settings only if you are authorized."
                )
    return ips


# ---------------------------------------------------------------------------
# Uploads and filenames
# ---------------------------------------------------------------------------


def sanitize_filename(filename: str | None, default: str = "upload") -> str:
    """Strip directories and unsafe characters from an uploaded filename."""
    raw = str(filename or "").replace("\\", "/").split("/")[-1].strip()
    # Drop control characters and NUL bytes before pattern filtering.
    raw = "".join(ch for ch in raw if ch.isprintable())
    cleaned = _FILENAME_UNSAFE.sub("_", raw).strip(" .")
    cleaned = re.sub(r"_{2,}", "_", cleaned).strip("._ ")
    if not cleaned:
        return default
    stem = PurePosixPath(cleaned)
    name = stem.name[:120] or default
    return name


def decode_upload(content: str | bytes, *, filename: str | None = None, max_bytes: int | None = None) -> str:
    """Validate an uploaded text document and return it as unicode text.

    Rejects oversized payloads and binary data (NUL bytes / invalid UTF-8).
    """
    from backend.core.config import max_upload_bytes

    limit = max_bytes if max_bytes is not None else max_upload_bytes()
    data = content.encode("utf-8") if isinstance(content, str) else bytes(content)
    label = sanitize_filename(filename) if filename else "upload"
    if len(data) > limit:
        raise InvalidTargetError(
            f"File '{label}' is too large ({len(data)} bytes). The import limit is {limit} bytes.",
            status_code=413,
            code="file_too_large",
        )
    if b"\x00" in data[:8192]:
        raise InvalidTargetError(
            f"File '{label}' looks like a binary file. Only text formats (HAR, JSON, YAML, cURL) are supported.",
            status_code=415,
            code="unsupported_file",
        )
    try:
        return data.decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        raise InvalidTargetError(
            f"File '{label}' is not valid UTF-8 text and cannot be imported.",
            status_code=415,
            code="unsupported_file",
        ) from exc
