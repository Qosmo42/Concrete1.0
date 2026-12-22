from __future__ import annotations

import logging
import re
from collections.abc import Mapping
from typing import Any
from urllib.parse import parse_qsl, quote, unquote, urlencode, urlsplit, urlunsplit

_REDACTED = "[REDACTED]"
_MAX_DECODE_DEPTH = 4
_SENSITIVE_NAME = re.compile(
    r"(?i)^(?:signature|ossaccesskeyid|securitytoken|expires|token|secret|credential|"
    r"access[_-]?key|authorization|password|session|api[_-]?key|api[_-]?secret|"
    r"access[_-]?token|policy|"
    r"x-oss-.+|x-amz-.+)$"
)
_ASSIGNMENT = re.compile(
    r"(?i)(?P<prefix>\b(?:signature|ossaccesskeyid|securitytoken|expires|token|secret|"
    r"credential|access[_-]?key|authorization|password|session|api[_-]?key|api[_-]?secret|"
    r"access[_-]?token|policy|x-oss-[A-Za-z0-9_-]+|x-amz-[A-Za-z0-9_-]+)"
    r"\s*[:=]\s*)(?P<value>[^&\s,;]+)"
)
_AUTHORIZATION = re.compile(
    r"(?i)\b(authorization\s*[:=]\s*)(?:bearer\s+)?[^\s,;]+"
)
_URL = re.compile(r"(?i)https?://[^\s<>\"']+")
_WINDOWS_PATH = re.compile(r"(?i)\b[A-Z]:\\(?:[^\\\r\n]+\\)*[^\\\r\n]*")
_POSIX_SENSITIVE_PATH = re.compile(
    r"(?i)(?<!https:)(?<!http:)\b/(?:home|users|var|tmp|data)/[^\s,;]+"
)


def is_sensitive_name(name: object) -> bool:
    normalized = unquote(str(name)).strip().replace("_", "-")
    return bool(_SENSITIVE_NAME.fullmatch(normalized))


def _redact_query(query: str, *, depth: int) -> str:
    if "=" not in query and re.search(r"(?i)%3d", query):
        return _redact_query(unquote(query), depth=depth + 1)
    pairs = parse_qsl(query, keep_blank_values=True, strict_parsing=False)
    if not pairs and query:
        return _ASSIGNMENT.sub(lambda match: f"{match.group('prefix')}{_REDACTED}", query)
    sanitized: list[tuple[str, str]] = []
    for name, value in pairs:
        if is_sensitive_name(name):
            sanitized.append((name, _REDACTED))
        else:
            sanitized.append((name, _redact_nested(value, depth=depth + 1)))
    return urlencode(sanitized, doseq=True, quote_via=quote, safe="[]:/")


def redact_url(value: str, *, depth: int = 0) -> str:
    if depth > _MAX_DECODE_DEPTH:
        return _REDACTED
    try:
        parsed = urlsplit(value)
    except ValueError:
        return _REDACTED
    if parsed.scheme.casefold() not in {"http", "https"} or not parsed.netloc:
        return _redact_nested(value, depth=depth + 1)
    hostname = parsed.hostname or ""
    try:
        parsed_port = parsed.port
    except ValueError:
        return _REDACTED
    port = f":{parsed_port}" if parsed_port is not None else ""
    netloc = f"{hostname}{port}"
    return urlunsplit(
        (
            parsed.scheme,
            netloc,
            parsed.path,
            _redact_query(parsed.query, depth=depth),
            "" if parsed.fragment else parsed.fragment,
        )
    )


def _redact_nested(value: str, *, depth: int) -> str:
    if depth > _MAX_DECODE_DEPTH:
        return _REDACTED
    decoded = value
    for _ in range(_MAX_DECODE_DEPTH - depth + 1):
        if decoded.casefold().startswith(("http://", "https://")):
            sanitized = redact_url(decoded, depth=depth + 1)
            return sanitized
        next_value = unquote(decoded)
        if next_value == decoded:
            break
        decoded = next_value
    if decoded != value:
        sanitized = redact_sensitive(decoded, _depth=depth + 1)
        return quote(sanitized, safe="[]:/?=&")
    return _ASSIGNMENT.sub(
        lambda match: f"{match.group('prefix')}{_REDACTED}", value
    )


def redact_sensitive(value: object, *, _depth: int = 0) -> str:
    """Return a log-safe value, including encoded and nested signed URLs."""

    if _depth > _MAX_DECODE_DEPTH:
        return _REDACTED
    text = str(value)
    text = _URL.sub(lambda match: redact_url(match.group(0), depth=_depth + 1), text)
    text = _AUTHORIZATION.sub(rf"\1{_REDACTED}", text)
    text = _ASSIGNMENT.sub(
        lambda match: f"{match.group('prefix')}{_REDACTED}", text
    )
    text = _WINDOWS_PATH.sub("[LOCAL_PATH_REDACTED]", text)
    return _POSIX_SENSITIVE_PATH.sub("[LOCAL_PATH_REDACTED]", text)


def safe_error_message(value: object, *, maximum_length: int = 1024) -> str:
    text = redact_sensitive(value).replace("\r", " ").replace("\n", " ").strip()
    return (text or "External provider request failed")[:maximum_length]


def safe_provider_exception_message(*, provider: str, operation: str) -> str:
    """Return a fixed message; supplier exception strings must never cross the boundary."""

    safe_provider = re.sub(r"[^A-Za-z0-9._-]", "", provider)[:64] or "provider"
    safe_operation = re.sub(r"[^A-Za-z0-9._-]", "", operation)[:64] or "request"
    return f"{safe_provider} {safe_operation} failed"


def mask_tracking_id(value: str | None) -> str | None:
    """Keep a non-reusable correlation hint without persisting a full provider ID."""

    if value is None:
        return None
    normalized = redact_sensitive(value).strip()
    if not normalized:
        return None
    if len(normalized) <= 12:
        return _REDACTED
    return f"{normalized[:8]}...{normalized[-4:]}"


def redact_mapping(values: Mapping[str, Any]) -> dict[str, Any]:
    sanitized: dict[str, Any] = {}
    for key, value in values.items():
        if is_sensitive_name(key):
            sanitized[key] = _REDACTED
        elif isinstance(value, Mapping):
            sanitized[key] = redact_mapping(value)
        elif isinstance(value, list | tuple):
            sanitized[key] = [
                _redact_log_value(item)
                for item in value
            ]
        else:
            sanitized[key] = _redact_log_value(value)
    return sanitized


def _redact_log_mapping(values: Mapping[str, Any]) -> dict[str, Any]:
    """Keep field names for diagnostics without logging any complete structured values."""

    return {
        str(key): (
            _redact_log_mapping(value)
            if isinstance(value, Mapping)
            else "[STRUCTURED_VALUE_REDACTED]"
        )
        for key, value in values.items()
    }


def _redact_log_value(value: Any) -> Any:
    if value is None or isinstance(value, bool | int | float):
        return value
    if isinstance(value, Mapping):
        return _redact_log_mapping(value)
    if isinstance(value, list | tuple):
        return [_redact_log_value(item) for item in value]
    value_type = type(value)
    if value_type.__name__ in {"Request", "Response"} and value_type.__module__.split(".")[0] in {
        "httpx",
        "httpcore",
        "requests",
        "starlette",
    }:
        return f"[HTTP_{value_type.__name__.upper()}_REDACTED]"
    return redact_sensitive(value)


class SensitiveDataFilter(logging.Filter):
    """Redact credentials without serializing complete request/response objects."""

    def filter(self, record: logging.LogRecord) -> bool:
        record.msg = _redact_log_value(record.msg)
        if isinstance(record.args, tuple):
            record.args = tuple(_redact_log_value(value) for value in record.args)
        elif isinstance(record.args, dict):
            record.args = _redact_log_mapping(record.args)
        if record.exc_info is not None:
            exception_type = record.exc_info[0].__name__
            record.exc_info = None
            record.exc_text = f"{exception_type}: [EXCEPTION_DETAILS_REDACTED]"
        return True


_ORIGINAL_RECORD_FACTORY = logging.getLogRecordFactory()


def _safe_record_factory(*args: Any, **kwargs: Any) -> logging.LogRecord:
    record = _ORIGINAL_RECORD_FACTORY(*args, **kwargs)
    SensitiveDataFilter().filter(record)
    return record


def install_sensitive_log_filters() -> None:
    current_factory = logging.getLogRecordFactory()
    if current_factory is not _safe_record_factory:
        logging.setLogRecordFactory(_safe_record_factory)
    for logger_name in (
        "",
        "uvicorn",
        "uvicorn.access",
        "uvicorn.error",
        "httpx",
        "httpcore",
    ):
        logger = logging.getLogger(logger_name)
        if not any(isinstance(item, SensitiveDataFilter) for item in logger.filters):
            logger.addFilter(SensitiveDataFilter())
        for handler in logger.handlers:
            if not any(isinstance(item, SensitiveDataFilter) for item in handler.filters):
                handler.addFilter(SensitiveDataFilter())
