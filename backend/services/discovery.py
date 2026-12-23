"""Endpoint discovery: normalisation, JSON shape inference and auth detection."""

from __future__ import annotations

import json
from typing import Any
from urllib.parse import urlsplit

from backend.services.text import (
    detect_body_type,
    header_list_to_dict,
    join_url,
    normalise_path,
    pretty_json,
    split_url,
    truncate_body,
    try_parse_json,
)

MAX_SHAPE_DEPTH = 6

_API_KEY_HEADER_NAMES = {
    "x-api-key",
    "api-key",
    "apikey",
    "api_key",
    "x-goog-api-key",
    "ocp-apim-subscription-key",
    "x-functions-key",
}
_API_KEY_QUERY_NAMES = {"api_key", "apikey", "api-key", "key", "access_token", "token", "auth", "apikey"}
_COOKIE_NAMES = {"cookie", "session", "sessionid", "connect.sid", "jsessionid"}


# ---------------------------------------------------------------------------
# JSON shape inference
# ---------------------------------------------------------------------------


def _is_datetime(text: str) -> bool:
    return len(text) >= 19 and text[4:5] == "-" and text[7:8] == "-" and text[10:11] in ("T", " ") and text[13:14] == ":"


def _string_format(text: str) -> str | None:
    low = text.lower()
    if _is_datetime(text):
        return "date-time"
    if len(text) == 10 and text[4:5] == "-" and text[7:8] == "-":
        return "date"
    if low.startswith(("http://", "https://")):
        return "uri"
    if len(text) == 36 and text.count("-") == 4:
        return "uuid"
    if "@" in text and "." in text.split("@", 1)[1] and " " not in text:
        return "email"
    return None


def infer_shape(value: Any, depth: int = 0) -> dict:
    """Infer a JSON-Schema-like shape from a value (bounded depth)."""
    if value is None:
        return {"type": "null"}
    if isinstance(value, bool):
        return {"type": "boolean"}
    if isinstance(value, int):
        return {"type": "integer"}
    if isinstance(value, float):
        return {"type": "number"}
    if isinstance(value, str):
        fmt = _string_format(value)
        return {"type": "string", **({"format": fmt} if fmt else {})}
    if isinstance(value, list):
        if not value or depth >= MAX_SHAPE_DEPTH:
            return {"type": "array", "items": {}}
        item_shape = infer_shape(value[0], depth + 1)
        for extra in value[1:8]:
            item_shape = merge_shapes(item_shape, infer_shape(extra, depth + 1))
        return {"type": "array", "items": item_shape}
    if isinstance(value, dict):
        if depth >= MAX_SHAPE_DEPTH:
            return {"type": "object"}
        properties = {str(key): infer_shape(item, depth + 1) for key, item in value.items()}
        return {"type": "object", "properties": properties, "required": sorted(properties.keys())}
    return {}


def merge_shapes(left: dict, right: dict) -> dict:
    """Combine two shapes observed at the same position (e.g. array items)."""
    if not left:
        return right
    if not right:
        return left
    left_type, right_type = left.get("type"), right.get("type")
    if left_type != right_type:
        return {"anyOf": [left, right]}
    if left_type == "object":
        left_props = left.get("properties") or {}
        right_props = right.get("properties") or {}
        merged_props = {key: left_props[key] for key in left_props}
        for key, shape in right_props.items():
            merged_props[key] = merge_shapes(merged_props[key], shape) if key in merged_props else shape
        return {"type": "object", "properties": merged_props, "required": sorted(merged_props.keys())}
    if left_type == "array":
        return {"type": "array", "items": merge_shapes(left.get("items") or {}, right.get("items") or {})}
    return left


def flatten_shape_properties(shape: dict | None, prefix: str = "", depth: int = 0) -> list[dict]:
    """Flatten an object shape into rows for display: ``{path, type, format}``."""
    rows: list[dict] = []
    if not isinstance(shape, dict) or depth > 5:
        return rows
    shape_type = shape.get("type")
    if shape_type == "object":
        properties = shape.get("properties") or {}
        required = set(shape.get("required") or [])
        for key, child in properties.items():
            path = f"{prefix}.{key}" if prefix else str(key)
            child = child if isinstance(child, dict) else {}
            rows.append(
                {
                    "path": path,
                    "type": str(child.get("type", "any")),
                    "format": child.get("format"),
                    "required": key in required,
                }
            )
            if child.get("type") in ("object", "array"):
                rows.extend(flatten_shape_properties(child, path, depth + 1))
    elif shape_type == "array":
        rows.extend(flatten_shape_properties(shape.get("items") or {}, f"{prefix}[]" if prefix else "[]", depth + 1))
    elif prefix:
        # Scalar (or untyped) leaf reached through an array prefix such as ``tags[]``.
        rows.append(
            {
                "path": prefix,
                "type": str(shape.get("type", "any")),
                "format": shape.get("format"),
                "required": False,
            }
        )
    return rows


# ---------------------------------------------------------------------------
# Authentication detection
# ---------------------------------------------------------------------------


_NON_AUTH_KEY_HEADERS = {
    "idempotency-key",
    "idempotency_key",
    "x-idempotency-key",
    "x-request-id",
    "x-correlation-id",
    "x-trace-id",
    "sort-key",
    "sort_key",
}


def _looks_like_api_key_header(name: str) -> bool:
    """True for header names such as ``X-API-Key`` or ``X-Store-Key``."""
    if name in _NON_AUTH_KEY_HEADERS:
        return False
    if name in _API_KEY_HEADER_NAMES:
        return True
    if "api-key" in name or "apikey" in name or "api_key" in name:
        return True
    # Vendor-specific key headers such as X-Store-Key or X-Subscription-Key.
    return name.endswith(("-key", "_key"))


def detect_auth(headers: list[dict], query: list[dict]) -> dict:
    """Identify common authentication patterns from headers and query parameters."""
    header_map = header_list_to_dict(headers)
    # Keep the original spelling of each header name (header_list_to_dict lowercases).
    original_names = {
        str(item.get("key", "")).strip().lower(): str(item.get("key", "")).strip()
        for item in headers or []
        if isinstance(item, dict) and str(item.get("key", "")).strip()
    }

    authorization = header_map.get("authorization", "").strip()
    if authorization:
        scheme = authorization.split(" ", 1)[0].split(":", 1)[0].lower()
        if authorization.lower().startswith("bearer"):
            return {
                "scheme": "bearer",
                "location": "header",
                "name": "Authorization",
                "description": "Bearer token in the Authorization header (OAuth 2.0 / JWT style).",
            }
        if authorization.lower().startswith("basic"):
            return {
                "scheme": "basic",
                "location": "header",
                "name": "Authorization",
                "description": "HTTP Basic credentials in the Authorization header.",
            }
        return {
            "scheme": "custom",
            "location": "header",
            "name": "Authorization",
            "description": f"Authorization header using the '{scheme or 'unknown'}' scheme.",
        }

    for name in header_map:
        if _looks_like_api_key_header(name):
            display = original_names.get(name, name)
            return {
                "scheme": "api_key",
                "location": "header",
                "name": display,
                "description": f"API key sent in the '{display}' header.",
            }
    if "cookie" in header_map:
        return {
            "scheme": "cookie",
            "location": "header",
            "name": "Cookie",
            "description": "Session cookie authentication.",
        }
    for item in query or []:
        key = str(item.get("key", "")).strip().lower()
        if key in _API_KEY_QUERY_NAMES:
            return {
                "scheme": "api_key",
                "location": "query",
                "name": str(item.get("key")),
                "description": f"API key or token sent as the '{item.get('key')}' query parameter.",
            }
    return {"scheme": "none", "location": "none", "name": "", "description": "No authentication pattern detected."}


# ---------------------------------------------------------------------------
# Endpoint records
# ---------------------------------------------------------------------------


def host_label(parts: Any) -> str:
    hostname = (parts.hostname or "").lower()
    if not hostname:
        return ""
    default_port = 443 if parts.scheme == "https" else 80
    if parts.port and parts.port != default_port:
        return f"{hostname}:{parts.port}"
    return hostname


def build_endpoint(imported: Any) -> dict:
    """Turn an :class:`ImportedRequest` into a flat endpoint record (unmasked)."""
    base_url, url_query = split_url(imported.url)
    query = [q.model_dump() for q in imported.query if q.key] or url_query
    parts = urlsplit(base_url)
    raw_path = parts.path or "/"
    method = str(imported.method).upper()

    request_body = truncate_body(imported.body or "")
    request_json = try_parse_json(request_body) if request_body else None
    request_shape = infer_shape(request_json) if request_json is not None else None

    response_body = truncate_body(imported.response_body or "")
    response_json = try_parse_json(response_body) if response_body.strip()[:1] in ("{", "[") else None
    if response_json is not None and not isinstance(response_json, (dict, list)):
        response_json = None
    response_shape = infer_shape(response_json) if response_json is not None else None

    response_content_type = imported.response_content_type or ""
    if not response_content_type and response_json is not None:
        response_content_type = "application/json"

    summary = (imported.name or "").strip() or f"{method} {normalise_path(raw_path)}"

    return {
        "host": host_label(parts) or (parts.netloc or "unknown"),
        "method": method,
        "path": normalise_path(raw_path),
        "raw_path": raw_path,
        "url": join_url(base_url, query),
        "query": query,
        "headers": [h.model_dump() for h in imported.headers if h.key],
        "body": request_body,
        "body_type": imported.body_type if request_body else "none",
        "status_code": imported.status_code,
        "response_headers": [h.model_dump() for h in imported.response_headers if h.key],
        "response_body": response_body,
        "response_content_type": response_content_type,
        "auth": detect_auth([h.model_dump() for h in imported.headers], query),
        "request_shape": request_shape,
        "response_shape": response_shape,
        "summary": summary[:160],
        "description": (imported.description or "").strip(),
        "tag": (imported.tag or "").strip()[:60],
        "saved": 0,
        "occurrences": 1,
    }


def shape_to_json_schema(shape: Any, depth: int = 0) -> dict:
    """Convert an inferred shape into a JSON Schema object for OpenAPI output."""
    if not isinstance(shape, dict) or not shape or depth > 8:
        return {}
    if "anyOf" in shape:
        return {"anyOf": [shape_to_json_schema(option, depth + 1) for option in shape["anyOf"]]}
    schema_type = shape.get("type")
    if schema_type == "object":
        properties = shape.get("properties") or {}
        result: dict[str, Any] = {
            "type": "object",
            "properties": {key: shape_to_json_schema(value, depth + 1) for key, value in properties.items()},
        }
        required = [key for key in (shape.get("required") or []) if key in properties]
        if required:
            result["required"] = required
        return result
    if schema_type == "array":
        return {"type": "array", "items": shape_to_json_schema(shape.get("items") or {}, depth + 1) or {}}
    if schema_type in ("string", "integer", "number", "boolean", "null"):
        result = {"type": schema_type}
        if shape.get("format"):
            result["format"] = shape["format"]
        return result
    return {}


def parse_shape(column: Any) -> dict | None:
    """Decode a JSON-encoded shape column from SQLite."""
    if not column:
        return None
    if isinstance(column, dict):
        return column
    try:
        value = json.loads(column)
    except (ValueError, TypeError):
        return None
    return value if isinstance(value, dict) else None


def body_preview(text: str, limit: int = 160) -> str:
    compact = " ".join((text or "").split())
    return compact if len(compact) <= limit else compact[: limit - 1] + "…"


__all__ = [
    "build_endpoint",
    "body_preview",
    "detect_auth",
    "detect_body_type",
    "flatten_shape_properties",
    "host_label",
    "infer_shape",
    "merge_shapes",
    "parse_shape",
    "pretty_json",
    "shape_to_json_schema",
]
