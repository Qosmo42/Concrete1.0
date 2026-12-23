"""Documentation generation: OpenAPI 3.1 specifications and Markdown docs."""

from __future__ import annotations

import json
import re
from http import HTTPStatus
from typing import Any

from backend import __version__
from backend.core.config import APP_NAME
from backend.core.security import MASK
from backend.services.discovery import flatten_shape_properties, parse_shape, shape_to_json_schema
from backend.services.text import try_parse_json

_STANDARD_HEADERS = {
    "accept",
    "accept-encoding",
    "accept-language",
    "cache-control",
    "connection",
    "content-length",
    "content-type",
    "cookie",
    "host",
    "if-none-match",
    "origin",
    "pragma",
    "referer",
    "user-agent",
}

_METHODS = ("get", "put", "post", "delete", "options", "head", "patch", "trace")


def _slugify(text: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", (text or "").lower()).strip("-")
    return slug or "api"


def _origin(endpoint: dict) -> str:
    url = endpoint.get("url") or ""
    parts = url.split("://", 1)
    if len(parts) == 2:
        return f"{parts[0]}://{parts[1].split('/', 1)[0]}"
    return f"https://{endpoint.get('host', 'api.example.com')}"


def _content_type(endpoint: dict, *, request: bool = True) -> str:
    headers = endpoint.get("headers") if request else endpoint.get("response_headers")
    for item in headers or []:
        if str(item.get("key", "")).lower() == "content-type" and item.get("value"):
            return str(item["value"]).split(";")[0].strip().lower()
    if request:
        body_type = endpoint.get("body_type")
        if body_type == "json":
            return "application/json"
        if body_type == "form":
            return "application/x-www-form-urlencoded"
    else:
        recorded = endpoint.get("response_content_type")
        if recorded:
            return str(recorded).split(";")[0].strip().lower()
        if endpoint.get("response_json") is not None:
            return "application/json"
    return ""


def _visible_headers(endpoint: dict) -> list[dict]:
    """Custom (x-*) headers that are safe to document."""
    out: list[dict] = []
    for item in endpoint.get("headers") or []:
        name = str(item.get("key", "")).strip()
        if not name or item.get("masked") or name.lower() in _STANDARD_HEADERS:
            continue
        if name.lower().startswith("x-") and MASK not in str(item.get("value", "")):
            out.append(item)
    return out


def _security_for(endpoint: dict, schemes: dict) -> list[dict] | None:
    auth = endpoint.get("auth") if isinstance(endpoint.get("auth"), dict) else {}
    scheme = str(auth.get("scheme", "none") or "none").lower()
    if scheme == "bearer":
        schemes.setdefault(
            "bearerAuth",
            {"type": "http", "scheme": "bearer", "description": "Bearer token in the Authorization header."},
        )
        return [{"bearerAuth": []}]
    if scheme == "basic":
        schemes.setdefault(
            "basicAuth",
            {"type": "http", "scheme": "basic", "description": "HTTP Basic credentials."},
        )
        return [{"basicAuth": []}]
    if scheme == "api_key":
        name = str(auth.get("name") or "X-API-Key")
        location = str(auth.get("location") or "header").lower()
        if location not in ("header", "query", "cookie"):
            location = "header"
        key = "queryApiKey" if location == "query" else "apiKeyAuth"
        schemes.setdefault(
            key,
            {"type": "apiKey", "in": location, "name": name, "description": f"API key sent as '{name}' ({location})."},
        )
        return [{key: []}]
    if scheme == "cookie":
        schemes.setdefault("cookieAuth", {"type": "apiKey", "in": "cookie", "name": "session"})
        return [{"cookieAuth": []}]
    return None


def _unique_operation_id(method: str, path: str, used: set[str]) -> str:
    base = f"{method.lower()}_{re.sub(r'[^a-zA-Z0-9]+', '_', path).strip('_') or 'root'}"
    candidate = base
    counter = 2
    while candidate in used:
        candidate = f"{base}_{counter}"
        counter += 1
    used.add(candidate)
    return candidate


def generate_openapi(
    endpoints: list[dict], *, title: str, version: str, description: str = ""
) -> dict:
    """Build an OpenAPI 3.1 document from discovered endpoints."""
    servers: list[dict] = []
    seen_servers: set[str] = set()
    for endpoint in endpoints:
        origin = _origin(endpoint)
        if origin not in seen_servers:
            seen_servers.add(origin)
            servers.append({"url": origin, "description": endpoint.get("host", "")})

    paths: dict[str, dict] = {}
    schemes: dict[str, dict] = {}
    used_ids: set[str] = set()
    warnings: list[str] = []
    skipped = 0
    documented = 0

    for endpoint in endpoints:
        method = str(endpoint.get("method", "GET")).lower()
        path = str(endpoint.get("path") or "/")
        if method not in _METHODS:
            skipped += 1
            continue
        path_item = paths.setdefault(path, {})
        if method in path_item:
            skipped += 1
            continue

        tag = str(endpoint.get("tag") or "").strip() or str(endpoint.get("host") or "default")
        summary = str(endpoint.get("summary") or f"{method.upper()} {path}").strip()

        parameters: list[dict] = []
        for name in re.findall(r"\{([^{}]+)\}", path):
            parameters.append(
                {
                    "name": name,
                    "in": "path",
                    "required": True,
                    "schema": {"type": "string"},
                }
            )
        for item in endpoint.get("query") or []:
            key = str(item.get("key", "")).strip()
            if not key:
                continue
            parameter: dict[str, Any] = {
                "name": key,
                "in": "query",
                "required": False,
                "schema": {"type": "string"},
            }
            value = str(item.get("value", ""))
            if value and not item.get("masked") and MASK not in value:
                parameter["example"] = value
            parameters.append(parameter)
        for item in _visible_headers(endpoint):
            parameters.append(
                {
                    "name": str(item["key"]).strip(),
                    "in": "header",
                    "required": False,
                    "schema": {"type": "string"},
                    "example": str(item.get("value", "")),
                }
            )

        operation: dict[str, Any] = {
            "operationId": _unique_operation_id(method, path, used_ids),
            "summary": summary,
            "description": str(endpoint.get("description") or summary).strip(),
            "tags": [tag],
        }
        if parameters:
            operation["parameters"] = parameters

        body = str(endpoint.get("body") or "")
        if body:
            content_type = _content_type(endpoint, request=True) or "text/plain"
            request_json = endpoint.get("request_json")
            request_shape = parse_shape(endpoint.get("request_shape"))
            if "json" in content_type and request_json is not None:
                schema = shape_to_json_schema(request_shape) if request_shape else {}
                media: dict[str, Any] = {"schema": schema or {}}
                if MASK not in body:
                    media["example"] = request_json
            else:
                media = {"schema": {"type": "string"}}
                if MASK not in body:
                    media["example"] = body
            operation["requestBody"] = {"required": True, "content": {content_type: media}}

        status_code = endpoint.get("status_code")
        try:
            status_key = str(int(status_code)) if status_code is not None else "200"
        except (TypeError, ValueError):
            status_key = "200"
        if not status_key.startswith(("1", "2", "3", "4", "5")) or len(status_key) != 3:
            status_key = "200"
        try:
            phrase = HTTPStatus(int(status_key)).phrase
        except ValueError:
            phrase = "Response"

        response_body = str(endpoint.get("response_body") or "")
        if response_body:
            content_type = _content_type(endpoint, request=False) or "text/plain"
            response_json = endpoint.get("response_json")
            response_shape = parse_shape(endpoint.get("response_shape"))
            if response_json is not None and "json" in content_type:
                media = {"schema": shape_to_json_schema(response_shape) if response_shape else {}}
                if MASK not in response_body:
                    media["example"] = response_json
            else:
                media = {"schema": {"type": "string"}}
                if len(response_body) <= 4000 and MASK not in response_body:
                    media["example"] = response_body
            response_obj: dict[str, Any] = {"description": phrase, "content": {content_type: media}}
        else:
            response_obj = {"description": f"{phrase} (no response was recorded during capture)."}
        operation["responses"] = {status_key: response_obj}

        security = _security_for(endpoint, schemes)
        if security:
            operation["security"] = security

        path_item[method] = operation
        documented += 1

    if skipped:
        warnings.append(
            f"{skipped} endpoint(s) were skipped because OpenAPI paths are unique per method and path "
            "(duplicates across hosts or unsupported methods). Generate one document per host to include them."
        )

    document: dict[str, Any] = {
        "openapi": "3.1.0",
        "info": {
            "title": title,
            "version": version,
            "description": description
            or f"API documentation generated by {APP_NAME} from captured traffic.",
            "x-generator": f"{APP_NAME} {__version__}",
        },
        "servers": servers or [{"url": "https://api.example.com"}],
        "paths": paths,
        "components": {"schemas": {}, "securitySchemes": schemes},
    }
    return {
        "format": "openapi",
        "filename": f"{_slugify(title)}-openapi.json",
        "content": json.dumps(document, indent=2, ensure_ascii=False) + "\n",
        "endpoint_count": documented,
        "warnings": warnings,
    }


def _md_cell(value: Any) -> str:
    text = "" if value is None else str(value)
    text = text.replace("\n", " ").replace("|", "\\|")
    if len(text) > 80:
        text = text[:79] + "…"
    return text


def _fence(content: str, language: str = "") -> str:
    fence = "```"
    while fence in content:
        fence += "`"
    return f"{fence}{language}\n{content.rstrip()}\n{fence}"


def generate_markdown(
    endpoints: list[dict], *, title: str, version: str, description: str = ""
) -> dict:
    """Build human-readable Markdown documentation from discovered endpoints."""
    lines: list[str] = [
        f"# {title}",
        "",
        f"> API documentation generated by **{APP_NAME}** — version {version}",
        "",
    ]
    if description:
        lines.extend([description, ""])

    origins: list[str] = []
    auth_counts: dict[str, int] = {}
    tag_counts: dict[str, int] = {}
    for endpoint in endpoints:
        origin = _origin(endpoint)
        if origin not in origins:
            origins.append(origin)
        scheme = str((endpoint.get("auth") or {}).get("scheme", "none"))
        auth_counts[scheme] = auth_counts.get(scheme, 0) + 1
        tag = str(endpoint.get("tag") or "").strip() or str(endpoint.get("host") or "default")
        tag_counts[tag] = tag_counts.get(tag, 0) + 1

    lines.extend(["## Overview", ""])
    lines.append(f"- **Base URL(s):** {', '.join(f'`{origin}`' for origin in origins) or '_none_'}")
    lines.append(f"- **Endpoints documented:** {len(endpoints)}")
    lines.append(
        "- **Authentication:** "
        + (", ".join(f"{name} ({count})" for name, count in sorted(auth_counts.items())) or "none detected")
    )
    lines.extend(["", "| Tag | Endpoints |", "| --- | --- |"])
    for tag, count in sorted(tag_counts.items(), key=lambda pair: (-pair[1], pair[0])):
        lines.append(f"| {_md_cell(tag)} | {count} |")

    lines.extend(["", "## Endpoints", ""])
    grouped: dict[str, list[dict]] = {}
    for endpoint in endpoints:
        tag = str(endpoint.get("tag") or "").strip() or str(endpoint.get("host") or "default")
        grouped.setdefault(tag, []).append(endpoint)

    schema_sections: list[str] = []
    for tag in sorted(grouped):
        lines.extend([f"### {tag}", ""])
        for endpoint in sorted(grouped[tag], key=lambda e: (str(e.get("path")), str(e.get("method")))):
            method = str(endpoint.get("method", "GET")).upper()
            path = str(endpoint.get("path") or "/")
            summary = str(endpoint.get("summary") or "").strip()
            heading = f"`{method} {path}`"
            lines.extend([f"#### {heading}" + (f" — {summary}" if summary and summary != f"{method} {path}" else ""), ""])
            lines.append(f"- **Base URL:** `{_origin(endpoint)}`")
            if endpoint.get("description"):
                lines.extend(["", str(endpoint["description"]).strip()])
            auth = endpoint.get("auth") or {}
            if auth.get("scheme") and auth.get("scheme") != "none":
                lines.append(f"- **Authentication:** {auth.get('description') or auth.get('scheme')}")
            if endpoint.get("tag"):
                lines.append(f"- **Tag:** {endpoint['tag']}")
            lines.append("")

            path_params = re.findall(r"\{([^{}]+)\}", path)
            if path_params:
                lines.extend(["**Path parameters**", "", "| Name | Type | Required |", "| --- | --- | --- |"])
                for name in path_params:
                    lines.append(f"| `{_md_cell(name)}` | string | yes |")
                lines.append("")

            query_items = [q for q in (endpoint.get("query") or []) if q.get("key")]
            if query_items:
                lines.extend(["**Query parameters**", "", "| Name | Example value | Note |", "| --- | --- | --- |"])
                for item in query_items:
                    note = "masked (secret)" if item.get("masked") else ""
                    lines.append(f"| `{_md_cell(item.get('key'))}` | {_md_cell(item.get('value'))} | {note} |")
                lines.append("")

            visible_headers = _visible_headers(endpoint)
            if visible_headers:
                lines.extend(["**Headers**", "", "| Name | Value |", "| --- | --- |"])
                for item in visible_headers:
                    lines.append(f"| `{_md_cell(item.get('key'))}` | {_md_cell(item.get('value'))} |")
                lines.append("")

            body = str(endpoint.get("body") or "")
            if body:
                content_type = _content_type(endpoint, request=True) or "text/plain"
                language = "json" if "json" in content_type else ("text" if "form" in content_type else "")
                lines.extend([f"**Request body** (`{content_type}`)", "", _fence(body, language), ""])

            lines.extend(["**Responses**", ""])
            if endpoint.get("status_code") is not None:
                try:
                    phrase = HTTPStatus(int(endpoint["status_code"])).phrase
                except ValueError:
                    phrase = ""
                lines.append(f"- `{endpoint['status_code']}` {phrase}".rstrip())
            else:
                lines.append("- No response was recorded for this request during capture.")
            response_body = str(endpoint.get("response_body") or "")
            if response_body:
                content_type = _content_type(endpoint, request=False) or "text/plain"
                language = "json" if "json" in content_type else ""
                lines.extend(["", _fence(response_body, language)])
            lines.append("")

            response_shape = parse_shape(endpoint.get("response_shape"))
            if response_shape:
                schema_sections.append(f"#### `{method} {path}` response schema")
                schema_sections.append("")
                schema_sections.append("| Field | Type | Format | Required |")
                schema_sections.append("| --- | --- | --- | --- |")
                for row in flatten_shape_properties(response_shape):
                    schema_sections.append(
                        f"| `{_md_cell(row['path'])}` | {row['type']} | {row.get('format') or ''} | "
                        f"{'yes' if row.get('required') else 'no'} |"
                    )
                schema_sections.append("")

    if schema_sections:
        lines.extend(["## Response schemas", "", "Schemas inferred from recorded JSON responses.", ""])
        lines.extend(schema_sections)

    return {
        "format": "markdown",
        "filename": f"{_slugify(title)}.md",
        "content": "\n".join(lines).rstrip() + "\n",
        "endpoint_count": len(endpoints),
        "warnings": [],
    }


def generate_docs(
    endpoints: list[dict], *, title: str, version: str, description: str, fmt: str
) -> dict:
    if not endpoints:
        from backend.core.errors import ValidationError

        raise ValidationError("There are no endpoints to document. Import an API capture first.")
    if fmt == "markdown":
        return generate_markdown(endpoints, title=title, version=version, description=description)
    if fmt == "openapi":
        return generate_openapi(endpoints, title=title, version=version, description=description)
    from backend.core.errors import ValidationError

    raise ValidationError(f"Unsupported documentation format '{fmt}'. Use 'openapi' or 'markdown'.")
