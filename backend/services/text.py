"""Small text/URL helpers shared by parsers and discovery."""

from __future__ import annotations

import json
import re
from typing import Any
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

MAX_BODY_CHARS = 300_000

_NUMERIC_SEGMENT = re.compile(r"^\d+$")
_UUID_SEGMENT = re.compile(
    r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"
)
_HEX_ID_SEGMENT = re.compile(r"^[0-9a-fA-F]{16,64}$")
# Prefixed identifiers such as INV-2026-001, ord_9001 or bm_1001.
_PREFIXED_ID_SEGMENT = re.compile(r"^[A-Za-z]{1,8}[-_][A-Za-z0-9-]+$")


def truncate_body(text: str | None, limit: int = MAX_BODY_CHARS) -> str:
    """Cap stored body size so huge captures cannot exhaust memory or disk."""
    if not text:
        return ""
    if len(text) <= limit:
        return text
    return text[:limit] + "\n… [truncated by APIXTRACT]"


def split_url(url: str) -> tuple[str, list[dict]]:
    """Split an absolute URL into ``(base_without_query, [{key, value, enabled}])``."""
    try:
        parts = urlsplit(url.strip())
    except ValueError:
        return url.strip(), []
    query_items: list[dict] = []
    if parts.query:
        for key, value in parse_qsl(parts.query, keep_blank_values=True):
            query_items.append({"key": key, "value": value, "enabled": True})
    base = urlunsplit((parts.scheme, parts.netloc, parts.path or "/", "", ""))
    return base, query_items


def join_url(base: str, query_items: list[dict] | None = None) -> str:
    """Attach enabled query parameters to a URL, keeping any query it already has."""
    parts = urlsplit((base or "").strip())
    pairs: list[tuple[str, str]] = list(parse_qsl(parts.query, keep_blank_values=True))
    for item in query_items or []:
        if item.get("key") and item.get("enabled", True):
            pairs.append((str(item.get("key", "")), str(item.get("value", ""))))
    return urlunsplit((parts.scheme, parts.netloc, parts.path, urlencode(pairs), parts.fragment))


def normalise_path(raw_path: str) -> str:
    """Convert concrete path segments into a template, e.g. /users/42 -> /users/{id}."""
    path = raw_path or "/"
    if not path.startswith("/"):
        path = "/" + path
    trailing = path.endswith("/") and path != "/"
    segments = [segment for segment in path.split("/") if segment]
    templated: list[str] = []
    for segment in segments:
        if _NUMERIC_SEGMENT.match(segment):
            templated.append("{id}")
        elif _UUID_SEGMENT.match(segment):
            templated.append("{uuid}")
        elif _HEX_ID_SEGMENT.match(segment) and any(ch.isdigit() for ch in segment) and any(
            ch.isalpha() for ch in segment
        ):
            templated.append("{id}")
        elif (
            _PREFIXED_ID_SEGMENT.match(segment)
            and sum(ch.isdigit() for ch in segment) >= 3
            and segment[-1].isdigit()
        ):
            templated.append("{id}")
        else:
            templated.append(segment)
    result = "/" + "/".join(templated)
    if trailing and result != "/":
        result += "/"
    return result


def detect_content_type(headers: list[dict] | None) -> str:
    """Return the Content-Type header value (without parameters) from a header list."""
    for item in headers or []:
        key = str(item.get("key", "")).strip().lower()
        if key == "content-type":
            return str(item.get("value", "")).split(";")[0].strip().lower()
    return ""


def detect_body_type(body: str, headers: list[dict] | None = None) -> str:
    """Classify a request/response body as none, json, form or raw."""
    text = (body or "").strip()
    if not text:
        return "none"
    content_type = detect_content_type(headers)
    if "json" in content_type:
        return "json"
    if "application/x-www-form-urlencoded" in content_type:
        return "form"
    if text[0] in "{[":
        try:
            json.loads(text)
            return "json"
        except (ValueError, TypeError):
            pass
    return "raw"


def try_parse_json(text: str | None) -> Any:
    """Parse JSON text, returning ``None`` when the text is not valid JSON."""
    if not text:
        return None
    try:
        return json.loads(text)
    except (ValueError, TypeError):
        return None


def header_list_to_dict(headers: list[dict] | None) -> dict[str, str]:
    """Collapse a header list into a lowercase-keyed dict (last value wins)."""
    out: dict[str, str] = {}
    for item in headers or []:
        key = str(item.get("key", "")).strip()
        if key:
            out[key.lower()] = str(item.get("value", ""))
    return out


def pretty_json(value: Any, *, max_chars: int = MAX_BODY_CHARS) -> str:
    """Serialise JSON for display/storage, truncting to the body limit."""
    try:
        text = json.dumps(value, indent=2, ensure_ascii=False, default=str)
    except (TypeError, ValueError):
        text = str(value)
    return truncate_body(text, max_chars)
