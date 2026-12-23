"""OpenAPI 3.x (JSON or YAML) and Swagger 2.0 importer.

Each operation becomes an :class:`ImportedRequest` with example values synthesised
from schemas so the endpoint can be tested right away.
"""

from __future__ import annotations

import json
from typing import Any
from urllib.parse import urlencode

from backend.core.errors import ParseError
from backend.models.entities import HeaderItem, ImportedRequest
from backend.services.text import detect_body_type, pretty_json, split_url

try:  # PyYAML is optional for JSON-only usage but listed in requirements.txt
    import yaml
except Exception:  # pragma: no cover - exercised only when PyYAML is absent
    yaml = None  # type: ignore[assignment]

HTTP_METHODS = ("get", "put", "post", "delete", "options", "head", "patch", "trace")

_FORMAT_EXAMPLES = {
    "date": "2024-01-01",
    "date-time": "2024-01-01T00:00:00Z",
    "email": "user@example.com",
    "uuid": "00000000-0000-0000-0000-000000000000",
    "uri": "https://example.com",
    "url": "https://example.com",
    "hostname": "example.com",
    "ipv4": "192.0.2.1",
    "ipv6": "2001:db8::1",
    "byte": "c3RyaW5n",
}


def _load_document(content: str) -> Any:
    text = (content or "").strip()
    if not text:
        raise ParseError("OpenAPI document is empty.")
    try:
        return json.loads(text)
    except ValueError:
        pass
    if yaml is not None:
        try:
            doc = yaml.safe_load(text)
        except Exception as exc:  # yaml.YAMLError and friends
            raise ParseError(f"Could not parse the OpenAPI document as JSON or YAML: {exc}") from exc
        if doc is not None:
            return doc
    raise ParseError("Could not parse the OpenAPI document. It must be valid JSON or YAML.")


def _resolve_pointer(ref: str, root: Any) -> Any:
    if not isinstance(ref, str) or not ref.startswith("#/"):
        return None
    node: Any = root
    for raw_part in ref[2:].split("/"):
        part = raw_part.replace("~1", "/").replace("~0", "~")
        if isinstance(node, dict) and part in node:
            node = node[part]
        elif isinstance(node, list) and part.isdigit() and int(part) < len(node):
            node = node[int(part)]
        else:
            return None
    return node


def _resolve(node: Any, root: Any, seen: frozenset[str] = frozenset()) -> Any:
    """Follow local ``$ref`` pointers, guarding against cycles."""
    current = node
    while isinstance(current, dict) and isinstance(current.get("$ref"), str):
        ref = current["$ref"]
        if ref in seen:
            return {}
        seen = seen | {ref}
        current = _resolve_pointer(ref, root)
        if current is None:
            return {}
    return current


def example_for_schema(schema: Any, root: Any, seen: frozenset[str] = frozenset(), depth: int = 0) -> Any:
    """Synthesise an example value from a JSON Schema fragment."""
    if depth > 8:
        return None
    schema = _resolve(schema, root, seen)
    if not isinstance(schema, dict):
        return None
    if "example" in schema:
        return schema["example"]
    examples = schema.get("examples")
    if isinstance(examples, list) and examples:
        return examples[0]
    if "default" in schema:
        return schema["default"]
    if isinstance(schema.get("enum"), list) and schema["enum"]:
        return schema["enum"][0]

    if isinstance(schema.get("allOf"), list) and schema["allOf"]:
        merged: dict[str, Any] = {}
        parts = [_resolve(part, root, seen) for part in schema["allOf"]]
        for part in parts:
            value = example_for_schema(part, root, seen, depth + 1)
            if isinstance(value, dict):
                merged.update(value)
            elif len(parts) == 1:
                return value
        return merged or None
    for combinator in ("oneOf", "anyOf"):
        options = schema.get(combinator)
        if isinstance(options, list) and options:
            return example_for_schema(options[0], root, seen, depth + 1)

    schema_type = schema.get("type")
    if isinstance(schema_type, list):
        schema_type = next((t for t in schema_type if t != "null"), None)

    props = schema.get("properties")
    if schema_type == "object" or isinstance(props, dict):
        out: dict[str, Any] = {}
        for key, prop in (props or {}).items():
            out[str(key)] = example_for_schema(prop, root, seen, depth + 1)
        additional = schema.get("additionalProperties")
        if not out and isinstance(additional, dict):
            out["additionalProp1"] = example_for_schema(additional, root, seen, depth + 1)
        return out
    if schema_type == "array" or isinstance(schema.get("items"), dict):
        items = schema.get("items")
        return [example_for_schema(items, root, seen, depth + 1)] if isinstance(items, dict) else []
    if schema_type == "integer":
        return 0
    if schema_type == "number":
        return 0
    if schema_type == "boolean":
        return True
    if schema_type == "null":
        return None
    fmt = str(schema.get("format", "") or "").lower()
    if fmt in _FORMAT_EXAMPLES:
        return _FORMAT_EXAMPLES[fmt]
    return "string" if schema_type in ("string", None) else None


def _stringify(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, str):
        return value
    if isinstance(value, (dict, list)):
        return json.dumps(value, ensure_ascii=False)
    return str(value)


def _param_example(param: dict, root: Any) -> str:
    if "example" in param:
        return _stringify(param["example"])
    examples = param.get("examples")
    if isinstance(examples, dict) and examples:
        first = _resolve(next(iter(examples.values())), root)
        if isinstance(first, dict) and "value" in first:
            return _stringify(first["value"])
    return _stringify(example_for_schema(param.get("schema") or {}, root))


def _base_url(doc: dict) -> str:
    servers = doc.get("servers")
    if isinstance(servers, list) and servers and isinstance(servers[0], dict):
        url = str(servers[0].get("url", "") or "").strip()
        variables = servers[0].get("variables")
        if isinstance(variables, dict):
            for name, variable in variables.items():
                if isinstance(variable, dict) and "default" in variable:
                    url = url.replace("{" + str(name) + "}", str(variable["default"]))
        if url:
            if url.startswith("/"):
                url = "http://localhost" + url
            elif not url.lower().startswith(("http://", "https://")):
                url = "https://" + url
            return url.rstrip("/")
    if "swagger" in doc:
        host = str(doc.get("host", "") or "localhost")
        base_path = str(doc.get("basePath", "") or "")
        schemes = doc.get("schemes")
        scheme = str(schemes[0]) if isinstance(schemes, list) and schemes else "https"
        return f"{scheme}://{host}{base_path}".rstrip("/")
    return "http://localhost"


def _apply_security(
    headers: list[HeaderItem],
    query: list[dict],
    security: Any,
    schemes: Any,
    root: Any,
) -> None:
    """Add placeholder credentials for the first security requirement (OR semantics)."""
    if not isinstance(security, list) or not security or not isinstance(schemes, dict):
        return
    requirement = security[0]
    if not isinstance(requirement, dict):
        return
    for scheme_name in requirement:
        scheme = _resolve(schemes.get(scheme_name), root)
        if not isinstance(scheme, dict):
            continue
        scheme_type = str(scheme.get("type", "") or "").lower()
        if scheme_type == "http":
            http_scheme = str(scheme.get("scheme", "") or "").lower()
            if http_scheme == "bearer":
                headers.append(HeaderItem(key="Authorization", value="Bearer YOUR_TOKEN"))
            elif http_scheme == "basic":
                headers.append(HeaderItem(key="Authorization", value="Basic YOUR_CREDENTIALS"))
            else:
                headers.append(HeaderItem(key="Authorization", value="YOUR_CREDENTIALS"))
        elif scheme_type in ("apikey", "api_key"):
            name = str(scheme.get("name", "") or "X-API-Key")
            location = str(scheme.get("in", "") or "header").lower()
            if location == "query":
                query.append({"key": name, "value": "YOUR_API_KEY", "enabled": True})
            else:
                headers.append(HeaderItem(key=name, value="YOUR_API_KEY"))
        elif scheme_type in ("oauth2", "openidconnect"):
            headers.append(HeaderItem(key="Authorization", value="Bearer YOUR_ACCESS_TOKEN"))
        elif scheme_type == "basic":  # Swagger 2.0
            headers.append(HeaderItem(key="Authorization", value="Basic YOUR_CREDENTIALS"))
        break


def _pick_response(responses: Any, root: Any) -> tuple[int | None, list[HeaderItem], str, str]:
    if not isinstance(responses, dict) or not responses:
        return None, [], "", ""

    def sort_key(code: str) -> tuple[int, str]:
        text = str(code)
        if text.startswith("2") and text.isdigit():
            return (0, text)
        if text.lower() == "default":
            return (1, text)
        return (2, text)

    for code in sorted(responses, key=sort_key):
        response = _resolve(responses[code], root)
        if not isinstance(response, dict):
            continue
        try:
            status: int | None = int(str(code)) if str(code).isdigit() else 200
        except ValueError:
            status = 200
        response_headers: list[HeaderItem] = []
        raw_headers = response.get("headers")
        if isinstance(raw_headers, dict):
            for name, header in raw_headers.items():
                header = _resolve(header, root)
                if not isinstance(header, dict):
                    continue
                value = header.get("example")
                if value is None and isinstance(header.get("schema"), dict):
                    value = example_for_schema(header["schema"], root)
                response_headers.append(HeaderItem(key=str(name), value=_stringify(value)))

        body = ""
        content_type = ""
        content = response.get("content")
        if isinstance(content, dict) and content:
            chosen = None
            for key in content:
                if "json" in key.lower():
                    chosen = key
                    break
            chosen = chosen or next(iter(content))
            media = content[chosen] if isinstance(content[chosen], dict) else {}
            content_type = str(chosen).split(";")[0].strip().lower()
            example: Any = None
            has_example = False
            if "example" in media:
                example = media["example"]
                has_example = True
            elif isinstance(media.get("examples"), dict) and media["examples"]:
                first = _resolve(next(iter(media["examples"].values())), root)
                example = first.get("value") if isinstance(first, dict) else first
                has_example = True
            elif isinstance(media.get("schema"), dict):
                example = example_for_schema(media["schema"], root)
                has_example = True
            if has_example:
                body = pretty_json(example) if isinstance(example, (dict, list)) else _stringify(example)
        elif isinstance(response.get("examples"), dict) and response["examples"]:
            examples = response["examples"]
            key = next((k for k in examples if "json" in k.lower()), next(iter(examples)))
            content_type = str(key).split(";")[0].strip().lower()
            body = _stringify(examples[key])
        return status, response_headers, body, content_type
    return None, [], "", ""


def _request_body(
    operation: dict,
    path_parameters: list,
    root: Any,
    consumes: list,
) -> tuple[str, str, str]:
    """Return ``(body_text, body_type, content_type)`` for an operation."""
    body = operation.get("requestBody")
    if isinstance(body, dict):
        resolved = _resolve(body, root)
        content = resolved.get("content") if isinstance(resolved, dict) else None
        if isinstance(content, dict) and content:
            chosen_ct = next((key for key in content if "json" in key.lower()), next(iter(content)))
            media = content[chosen_ct] if isinstance(content[chosen_ct], dict) else {}
            content_type = str(chosen_ct).split(";")[0].strip().lower()
            example: Any = None
            has_example = False
            if "example" in media:
                example, has_example = media["example"], True
            elif isinstance(media.get("examples"), dict) and media["examples"]:
                first = _resolve(next(iter(media["examples"].values())), root)
                example = first.get("value") if isinstance(first, dict) else first
                has_example = True
            elif isinstance(media.get("schema"), dict):
                example, has_example = example_for_schema(media["schema"], root), True
            if not has_example:
                return "", "none", content_type
            if "json" in content_type:
                return pretty_json(example), "json", content_type
            if "x-www-form-urlencoded" in content_type and isinstance(example, dict):
                pairs = [
                    (str(k), "" if v is None else (json.dumps(v) if isinstance(v, (dict, list)) else str(v)))
                    for k, v in example.items()
                ]
                return urlencode(pairs), "form", content_type
            text = example if isinstance(example, str) else pretty_json(example)
            return text, detect_body_type(text), content_type  # type: ignore[return-value]

    # Swagger 2.0 style: an "in: body" or "in: formData" parameter.
    for raw_param in list(path_parameters) + list(operation.get("parameters") or []):
        param = _resolve(raw_param, root)
        if not isinstance(param, dict):
            continue
        location = str(param.get("in", "") or "").lower()
        if location == "body":
            example = example_for_schema(param.get("schema") or {}, root)
            content_type = str(consumes[0]).split(";")[0].strip().lower() if consumes else "application/json"
            if "json" in content_type:
                return pretty_json(example), "json", content_type
            text = example if isinstance(example, str) else pretty_json(example)
            return text, detect_body_type(text), content_type  # type: ignore[return-value]
    form_params = [
        _resolve(raw_param, root)
        for raw_param in list(path_parameters) + list(operation.get("parameters") or [])
    ]
    form_fields = [p for p in form_params if isinstance(p, dict) and p.get("in") == "formData" and p.get("name")]
    if form_fields:
        pairs = [(str(p["name"]), _param_example(p, root)) for p in form_fields]
        return urlencode(pairs), "form", "application/x-www-form-urlencoded"
    return "", "none", ""


def parse_openapi(content: str) -> list[ImportedRequest]:
    """Parse an OpenAPI 3.x or Swagger 2.0 document into example requests."""
    doc = _load_document(content)
    if not isinstance(doc, dict):
        raise ParseError("Not an OpenAPI document: expected a JSON/YAML object at the top level.")
    if "openapi" not in doc and "swagger" not in doc:
        raise ParseError("Not an OpenAPI document: missing the 'openapi' (or 'swagger') version field.")
    if "openapi" in doc:
        major = str(doc.get("openapi", "")).split(".")[0]
        if major != "3":
            raise ParseError(f"Unsupported OpenAPI version '{doc.get('openapi')}'. OpenAPI 3.x and Swagger 2.0 are supported.")
    else:
        version = str(doc.get("swagger", ""))
        if not version.startswith("2"):
            raise ParseError(f"Unsupported Swagger version '{version}'. Swagger 2.0 is supported.")

    paths = doc.get("paths")
    if not isinstance(paths, dict):
        raise ParseError("OpenAPI document has no 'paths' object.")
    base_url = _base_url(doc)
    components = doc.get("components") if isinstance(doc.get("components"), dict) else {}
    schemes = components.get("securitySchemes") if isinstance(components.get("securitySchemes"), dict) else {}
    if not schemes and isinstance(doc.get("securityDefinitions"), dict):
        schemes = doc["securityDefinitions"]
    global_security = doc.get("security")
    global_consumes = doc.get("consumes") if isinstance(doc.get("consumes"), list) else []

    results: list[ImportedRequest] = []
    for raw_path, path_item in paths.items():
        path_item = _resolve(path_item, doc)
        if not isinstance(path_item, dict):
            continue
        path = str(raw_path)
        if not path.startswith("/"):
            path = "/" + path
        path_parameters = path_item.get("parameters") if isinstance(path_item.get("parameters"), list) else []
        for method_key in HTTP_METHODS:
            operation = path_item.get(method_key)
            if not isinstance(operation, dict):
                continue
            method = method_key.upper()

            headers: list[HeaderItem] = []
            query: list[dict] = []
            for raw_param in list(path_parameters) + list(operation.get("parameters") or []):
                param = _resolve(raw_param, doc)
                if not isinstance(param, dict) or not param.get("name"):
                    continue
                location = str(param.get("in", "") or "").lower()
                name = str(param["name"])
                if location == "query":
                    query = [q for q in query if q["key"] != name]
                    query.append({"key": name, "value": _param_example(param, doc), "enabled": True})
                elif location == "header":
                    headers = [h for h in headers if h.key.lower() != name.lower()]
                    headers.append(HeaderItem(key=name, value=_param_example(param, doc)))

            _apply_security(headers, query, operation.get("security", global_security), schemes, doc)

            consumes = operation.get("consumes") if isinstance(operation.get("consumes"), list) else global_consumes
            body_text, body_type, content_type = _request_body(operation, path_parameters, doc, list(consumes or []))
            if body_text and content_type and not any(h.key.lower() == "content-type" for h in headers):
                headers.append(HeaderItem(key="Content-Type", value=content_type))

            status, response_headers, response_body, response_content_type = _pick_response(
                operation.get("responses"), doc
            )

            base, url_query = split_url(f"{base_url}{path}")
            if not query:
                query = url_query
            tags = operation.get("tags")
            tag = str(tags[0]) if isinstance(tags, list) and tags else str(operation.get("x-tag", "") or "")
            summary = str(operation.get("summary") or "").strip() or f"{method} {path}"
            description = str(operation.get("description") or "").strip()
            name = str(operation.get("operationId") or "").strip() or summary

            results.append(
                ImportedRequest(
                    name=name,
                    method=method,
                    url=base,
                    headers=headers,
                    query=[HeaderItem(**q) for q in query],
                    body=body_text,
                    body_type=body_type,  # type: ignore[arg-type]
                    status_code=status,
                    response_headers=response_headers,
                    response_body=response_body,
                    response_content_type=response_content_type,
                    description=description,
                    tag=tag,
                )
            )

    if not results:
        raise ParseError("The OpenAPI document did not contain any operations.")
    return results
