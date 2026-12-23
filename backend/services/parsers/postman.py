"""Postman Collection v2.0 / v2.1 importer."""

from __future__ import annotations

import base64
import json
import re
from typing import Any
from urllib.parse import urlencode

from backend.core.errors import ParseError
from backend.models.entities import HeaderItem, ImportedRequest
from backend.services.text import detect_body_type, split_url, truncate_body

_VARIABLE = re.compile(r"\{\{\s*([^{}\s]+)\s*\}\}")


def _substitute(text: str, variables: dict[str, str]) -> str:
    if not text or "{{" not in text:
        return text

    def replace(match: re.Match[str]) -> str:
        key = match.group(1)
        return variables.get(key, match.group(0))

    result = text
    for _ in range(5):  # resolve nested variables a few levels deep
        updated = _VARIABLE.sub(replace, result)
        if updated == result:
            break
        result = updated
    return result


def _collect_variables(raw: Any) -> dict[str, str]:
    out: dict[str, str] = {}
    if isinstance(raw, list):
        for item in raw:
            if isinstance(item, dict) and item.get("key") and not item.get("disabled"):
                out[str(item["key"])] = str(item.get("value", "") or "")
    return out


def _text_of(value: Any) -> str:
    if isinstance(value, str):
        return value
    if isinstance(value, dict):
        return str(value.get("content", "") or "")
    return ""


def _kv_pairs(raw: Any) -> list[tuple[str, str]]:
    pairs: list[tuple[str, str]] = []
    if not isinstance(raw, list):
        return pairs
    for item in raw:
        if not isinstance(item, dict) or item.get("disabled"):
            continue
        key = str(item.get("key", "") or "")
        if key:
            pairs.append((key, str(item.get("value", "") or "")))
    return pairs


def _headers(raw: Any, variables: dict[str, str]) -> list[HeaderItem]:
    items: list[HeaderItem] = []
    if not isinstance(raw, list):
        return items
    for header in raw:
        if not isinstance(header, dict) or header.get("disabled"):
            continue
        key = _substitute(str(header.get("key", "") or ""), variables).strip()
        if not key:
            continue
        items.append(HeaderItem(key=key, value=_substitute(str(header.get("value", "") or ""), variables)))
    return items


def _url_from_object(url_obj: dict, variables: dict[str, str]) -> tuple[str, list[dict]]:
    query: list[dict] = []
    raw_query = url_obj.get("query")
    if isinstance(raw_query, list):
        for item in raw_query:
            if isinstance(item, dict) and not item.get("disabled"):
                query.append(
                    {
                        "key": _substitute(str(item.get("key", "") or ""), variables),
                        "value": _substitute(str(item.get("value", "") or ""), variables),
                        "enabled": True,
                    }
                )
    raw = url_obj.get("raw")
    if isinstance(raw, str) and raw.strip():
        base, parsed_query = split_url(_substitute(raw.strip(), variables))
        return base, (query or parsed_query)
    protocol = str(url_obj.get("protocol", "") or "https")
    host_parts = url_obj.get("host") or []
    if isinstance(host_parts, str):
        host_parts = [host_parts]
    host = ".".join(str(part) for part in host_parts if part)
    port = url_obj.get("port")
    path_parts = url_obj.get("path") or []
    if isinstance(path_parts, str):
        path_parts = [segment for segment in path_parts.split("/") if segment]
    path = "/" + "/".join(str(part) for part in path_parts if part and not str(part).startswith(":"))
    netloc = host + (f":{port}" if port else "")
    base = _substitute(f"{protocol}://{netloc}{path}", variables)
    return base, query


def _auth(raw: Any, variables: dict[str, str]) -> tuple[list[HeaderItem], list[dict]]:
    """Convert Postman auth config into headers / query items."""
    headers: list[HeaderItem] = []
    query: list[dict] = []
    if not isinstance(raw, dict):
        return headers, query
    kind = str(raw.get("type", "") or "").lower()

    def field(name: str) -> str:
        # Postman stores auth settings as ``"<type>": [{"key": ..., "value": ...}]``.
        for container in (raw.get(kind), raw.get(name)):
            if isinstance(container, list):
                for item in container:
                    if isinstance(item, dict) and item.get("key") == name:
                        return _substitute(str(item.get("value", "") or ""), variables)
        return ""

    if kind == "bearer":
        token = field("token")
        if token:
            headers.append(HeaderItem(key="Authorization", value=f"Bearer {token}"))
    elif kind == "basic":
        username = field("username")
        password = field("password")
        if username or password:
            encoded = base64.b64encode(f"{username}:{password}".encode("utf-8")).decode("ascii")
            headers.append(HeaderItem(key="Authorization", value=f"Basic {encoded}"))
    elif kind == "apikey":
        key = field("key")
        value = field("value")
        location = field("in") or "header"
        if key and value:
            if location == "query":
                query.append({"key": key, "value": value, "enabled": True})
            else:
                headers.append(HeaderItem(key=key, value=value))
    elif kind == "oauth2":
        token = field("accessToken")
        if token:
            headers.append(HeaderItem(key="Authorization", value=f"Bearer {token}"))
    return headers, query


def _parse_item(item: dict, variables: dict[str, str], folder: str) -> ImportedRequest | None:
    request = item.get("request")
    if isinstance(request, str):
        request = {"url": request, "method": "GET"}
    if not isinstance(request, dict):
        return None

    method = str(request.get("method", "GET") or "GET").upper()
    url_raw = request.get("url")
    if isinstance(url_raw, dict):
        base_url, query = _url_from_object(url_raw, variables)
    elif isinstance(url_raw, str):
        base_url, query = split_url(_substitute(url_raw.strip(), variables))
    else:
        return None
    if not base_url:
        return None

    headers = _headers(request.get("header"), variables)
    auth_headers, auth_query = _auth(request.get("auth"), variables)
    for header in auth_headers:
        headers = [h for h in headers if h.key.lower() != header.key.lower()]
        headers.append(header)
    for extra in auth_query:
        query = [q for q in query if q.get("key") != extra["key"]]
        query.append(extra)

    body_text = ""
    body_type = "none"
    body = request.get("body")
    if isinstance(body, dict):
        mode = str(body.get("mode", "") or "").lower()
        if mode == "raw":
            body_text = truncate_body(_substitute(str(body.get("raw", "") or ""), variables))
            language = ""
            options = body.get("options")
            if isinstance(options, dict) and isinstance(options.get("raw"), dict):
                language = str(options["raw"].get("language", "") or "").lower()
            if language == "json":
                body_type = "json"
                if not any(h.key.lower() == "content-type" for h in headers):
                    headers.append(HeaderItem(key="Content-Type", value="application/json"))
            else:
                body_type = detect_body_type(body_text, [h.model_dump() for h in headers])  # type: ignore[assignment]
        elif mode == "urlencoded":
            pairs = [(_substitute(k, variables), _substitute(v, variables)) for k, v in _kv_pairs(body.get("urlencoded"))]
            if pairs:
                body_text = urlencode(pairs)
                body_type = "form"
                if not any(h.key.lower() == "content-type" for h in headers):
                    headers.append(HeaderItem(key="Content-Type", value="application/x-www-form-urlencoded"))
        elif mode == "formdata":
            pairs = [(_substitute(k, variables), _substitute(v, variables)) for k, v in _kv_pairs(body.get("formdata"))]
            if pairs:
                body_text = urlencode(pairs)
                body_type = "form"
                if not any(h.key.lower() == "content-type" for h in headers):
                    headers.append(HeaderItem(key="Content-Type", value="application/x-www-form-urlencoded"))
        elif mode == "graphql":
            graphql = body.get("graphql")
            if isinstance(graphql, dict):
                payload = {"query": graphql.get("query", "")}
                if graphql.get("variables"):
                    payload["variables"] = graphql["variables"]
                body_text = truncate_body(json.dumps(payload, indent=2))
                body_type = "json"
                if not any(h.key.lower() == "content-type" for h in headers):
                    headers.append(HeaderItem(key="Content-Type", value="application/json"))

    status_code: int | None = None
    response_headers: list[HeaderItem] = []
    response_body = ""
    response_content_type = ""
    responses = item.get("response")
    if isinstance(responses, list) and responses:
        example = next((r for r in responses if isinstance(r, dict) and r.get("code")), None)
        if isinstance(example, dict):
            try:
                status_code = int(example.get("code")) if example.get("code") is not None else None
            except (TypeError, ValueError):
                status_code = None
            response_body = truncate_body(str(example.get("body", "") or ""))
            for header in example.get("header") or []:
                if isinstance(header, dict) and not header.get("disabled") and header.get("key"):
                    key = str(header["key"]).strip()
                    value = str(header.get("value", "") or "")
                    response_headers.append(HeaderItem(key=key, value=value))
                    if key.lower() == "content-type":
                        response_content_type = value.split(";")[0].strip().lower()

    name = str(item.get("name", "") or "").strip() or f"{method} {base_url.split('://', 1)[-1].split('/', 1)[-1] or '/'}"
    return ImportedRequest(
        name=name,
        method=method,
        url=base_url,
        headers=headers,
        query=[HeaderItem(**q) for q in query],
        body=body_text,
        body_type=body_type,  # type: ignore[arg-type]
        status_code=status_code,
        response_headers=response_headers,
        response_body=response_body,
        response_content_type=response_content_type,
        description=_text_of(item.get("description") or request.get("description")).strip(),
        tag=folder,
    )


def parse_postman(content: str) -> list[ImportedRequest]:
    """Parse a Postman collection into normalised requests."""
    try:
        doc = json.loads(content)
    except (ValueError, TypeError) as exc:
        raise ParseError(f"Postman collection is not valid JSON: {exc}") from exc
    if not isinstance(doc, dict) or not isinstance(doc.get("item"), list):
        raise ParseError("Not a Postman collection: the top-level 'item' array is missing.")
    schema = ""
    if isinstance(doc.get("info"), dict):
        schema = str(doc["info"].get("schema", "") or "")
    if schema and "v2" not in schema:
        raise ParseError("Unsupported Postman collection schema. Export as Collection v2.1 and try again.")

    variables = _collect_variables(doc.get("variable"))
    results: list[ImportedRequest] = []

    def walk(items: list, folder: str) -> None:
        for item in items:
            if not isinstance(item, dict) or item.get("disabled"):
                continue
            if isinstance(item.get("item"), list):
                walk(item["item"], str(item.get("name", "") or folder))
            elif "request" in item:
                parsed = _parse_item(item, variables, folder)
                if parsed is not None:
                    results.append(parsed)

    walk(doc["item"], "")
    if not results:
        raise ParseError("The Postman collection did not contain any requests.")
    return results
