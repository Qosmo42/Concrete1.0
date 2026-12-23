"""Reusable API client generation (JavaScript, TypeScript, Python, cURL)."""

from __future__ import annotations

import json
import keyword
import re
from typing import Any

from backend.models.entities import RequestSpec
from backend.services.http_client import build_outbound
from backend.services.text import try_parse_json

# "delete" is not a Python keyword but is renamed for parity with the JS client.
_PYTHON_RESERVED = set(keyword.kwlist) | {"match", "case", "type", "delete"}
_JS_RESERVED = {
    "await", "break", "case", "catch", "class", "const", "continue", "debugger", "default", "delete",
    "do", "else", "enum", "export", "extends", "false", "finally", "for", "function", "if", "implements",
    "import", "in", "instanceof", "interface", "let", "new", "null", "package", "private", "protected",
    "public", "return", "static", "super", "switch", "this", "throw", "true", "try", "typeof", "var",
    "void", "while", "with", "yield",
}

LANGUAGE_LABELS = {
    "javascript": "JavaScript",
    "typescript": "TypeScript",
    "python": "Python",
    "curl": "cURL",
}

FILE_EXTENSIONS = {"javascript": "js", "typescript": "ts", "python": "py", "curl": "sh"}


# ---------------------------------------------------------------------------
# Prepared request data
# ---------------------------------------------------------------------------


def _prepare(spec: RequestSpec) -> dict:
    """Resolve a spec into the exact URL/headers/body that would be sent."""
    url, headers, content = build_outbound(spec)
    body_text = content.decode("utf-8") if content is not None else None
    return {
        "name": spec.name,
        "method": spec.method,
        "url": url,
        "headers": headers,
        "body": body_text,
        "body_is_json": try_parse_json(body_text) is not None if body_text else False,
        "body_type": spec.body_type,
    }


def _words(text: str) -> list[str]:
    return re.findall(r"[A-Za-z0-9]+", text or "")


def _default_name(prepared: dict) -> str:
    path = prepared["url"].split("://", 1)[-1]
    path = path.split("/", 1)[1] if "/" in path else ""
    words = [prepared["method"]] + _words(path)
    return " ".join(word for word in words if word)


def _identifier(raw: str, style: str, reserved: set[str]) -> str:
    words = _words(raw)
    if not words:
        words = ["request"]
    if style == "camel":
        name = words[0].lower() + "".join(word.capitalize() for word in words[1:])
    elif style == "pascal":
        name = "".join(word.capitalize() for word in words)
    else:  # snake
        name = "_".join(word.lower() for word in words)
    if name[0].isdigit():
        name = ("request_" if style == "snake" else "request") + name
    if name.lower() in reserved or name in reserved:
        name = name + ("_request" if style == "snake" else "Request")
    return name


def _function_names(prepared: list[dict], style: str, reserved: set[str]) -> list[str]:
    used: dict[str, int] = {}
    names: list[str] = []
    for item in prepared:
        base = _identifier(item["name"] or _default_name(item), style, reserved)
        key = base.lower()
        used[key] = used.get(key, 0) + 1
        names.append(base if used[key] == 1 else f"{base}{used[key]}")
    return names


def _js_string(value: Any) -> str:
    """JSON-encode a value as a double-quoted JS/TS string literal."""
    return json.dumps(str(value), ensure_ascii=False)


def _js_literal(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False, indent=2)


def _ts_record(headers: dict[str, str], indent: str = "") -> str:
    if not headers:
        return "{}"
    lines = [f'{indent}  {json.dumps(str(key))}: {_js_string(value)},' for key, value in headers.items()]
    return "{\n" + "\n".join(lines) + f"\n{indent}}}"


def _py_string(value: Any) -> str:
    return repr(str(value))


def _py_literal(value: Any) -> str:
    return repr(value)


def _shell_quote(value: str) -> str:
    return "'" + str(value).replace("'", "'\\''") + "'"


def _client_literal_headers(item: dict) -> dict[str, str]:
    """Literal headers embedded in generated client functions (Content-Type first)."""
    literal = {key: value for key, value in item["headers"].items() if key.lower() != "content-type"}
    if item["body"] is not None:
        for key, value in item["headers"].items():
            if key.lower() == "content-type":
                literal = {"Content-Type": value, **literal}
                break
    return literal


def _js_spread_object(headers: dict[str, str], spread: str) -> str:
    """Render ``{ "A": "b", ...spread }`` or just ``spread`` when there are no literals."""
    if not headers:
        return spread
    parts = [f"{json.dumps(str(key))}: {_js_string(value)}" for key, value in headers.items()]
    return "{ " + ", ".join(parts) + f", ...{spread} }}"


# ---------------------------------------------------------------------------
# cURL
# ---------------------------------------------------------------------------


def to_curl(prepared: dict, *, multiline: bool = True) -> str:
    """Render a prepared request as a cURL command."""
    separator = " \\\n  " if multiline else " "
    parts = [f"curl -X {prepared['method']} {_shell_quote(prepared['url'])}"]
    for key, value in prepared["headers"].items():
        parts.append(f"-H {_shell_quote(f'{key}: {value}')}")
    if prepared["body"] is not None:
        parts.append(f"--data-raw {_shell_quote(prepared['body'])}")
    return separator.join(parts)


# ---------------------------------------------------------------------------
# Single-request snippets
# ---------------------------------------------------------------------------


def _snippet_javascript(prepared: dict) -> str:
    lines = [
        f"// Generated by MYRIAD APIXTRACT — {prepared['method']} {prepared['url']}",
        f"const url = {_js_string(prepared['url'])};",
    ]
    if prepared["headers"]:
        lines.append(f"const headers = {_ts_record(prepared['headers'])};")
    else:
        lines.append("const headers = {};")
    init_lines = [f'  method: {_js_string(prepared["method"])},', "  headers,"]
    if prepared["body"] is not None:
        if prepared["body_is_json"]:
            lines.append(f"const payload = {_js_literal(json.loads(prepared['body']))};")
            init_lines.append("  body: JSON.stringify(payload),")
        else:
            lines.append(f"const body = {_js_string(prepared['body'])};")
            init_lines.append("  body,")
    lines.append("const response = await fetch(url, {")
    lines.extend(init_lines)
    lines.append("});")
    lines.append("const text = await response.text();")
    lines.append("let data = text;")
    lines.append("try { data = text ? JSON.parse(text) : null; } catch { /* keep raw text */ }")
    lines.append("if (!response.ok) throw new Error(`HTTP ${response.status}: ${text}`);")
    lines.append("console.log(response.status, data);")
    return "\n".join(lines) + "\n"


def _snippet_typescript(prepared: dict) -> str:
    lines = [
        f"// Generated by MYRIAD APIXTRACT — {prepared['method']} {prepared['url']}",
        f"const url: string = {_js_string(prepared['url'])};",
        f"const headers: Record<string, string> = {_ts_record(prepared['headers'])};",
    ]
    init_lines = [f'  method: {_js_string(prepared["method"])},', "  headers,"]
    if prepared["body"] is not None:
        if prepared["body_is_json"]:
            lines.append(f"const payload: unknown = {_js_literal(json.loads(prepared['body']))};")
            init_lines.append("  body: JSON.stringify(payload),")
        else:
            lines.append(f"const body: string = {_js_string(prepared['body'])};")
            init_lines.append("  body,")
    lines.append("const init: RequestInit = {")
    lines.extend(init_lines)
    lines.append("};")
    lines.append("const response: Response = await fetch(url, init);")
    lines.append("const text: string = await response.text();")
    lines.append("let data: unknown = text;")
    lines.append("try { data = text ? JSON.parse(text) : null; } catch { /* keep raw text */ }")
    lines.append("if (!response.ok) throw new Error(`HTTP ${response.status}: ${text}`);")
    lines.append("console.log(response.status, data);")
    return "\n".join(lines) + "\n"


def _snippet_python(prepared: dict) -> str:
    lines = [
        f'"""Generated by MYRIAD APIXTRACT — {prepared["method"]} {prepared["url"]}."""',
        "import httpx",
        "",
        f"url = {_py_string(prepared['url'])}",
        f"headers = {_py_literal(prepared['headers'])}",
    ]
    body_kwarg = ""
    if prepared["body"] is not None:
        if prepared["body_is_json"]:
            lines.append(f"payload = {_py_literal(json.loads(prepared['body']))}")
            body_kwarg = ", json=payload"
        else:
            lines.append(f"body = {_py_string(prepared['body'])}")
            body_kwarg = ", content=body.encode(\"utf-8\")"
    lines.append("")
    lines.append("with httpx.Client(timeout=15.0) as client:")
    lines.append(
        f'    response = client.request({_py_string(prepared["method"])}, url, headers=headers{body_kwarg})'
    )
    lines.append("print(response.status_code)")
    lines.append("print(response.text)")
    return "\n".join(lines) + "\n"


# ---------------------------------------------------------------------------
# Multi-request clients
# ---------------------------------------------------------------------------


def _client_javascript(name: str, prepared: list[dict]) -> str:
    names = _function_names(prepared, "camel", _JS_RESERVED)
    out = [
        f"// MYRIAD APIXTRACT — JavaScript API client: {name}",
        "// Generated by MYRIAD APIXTRACT. Review before use in production.",
        "",
        "const DEFAULT_HEADERS = {",
        '  "Accept": "application/json",',
        "};",
        "",
        "export class ApiError extends Error {",
        "  constructor(status, statusText, data) {",
        "    super(`HTTP ${status} ${statusText}`.trim());",
        '    this.name = "ApiError";',
        "    this.status = status;",
        "    this.data = data;",
        "  }",
        "}",
        "",
        "async function request(method, url, { query, headers, body } = {}) {",
        "  const target = new URL(url);",
        "  for (const [key, value] of Object.entries(query ?? {})) {",
        "    if (value !== undefined && value !== null) target.searchParams.set(key, String(value));",
        "  }",
        "  const init = { method, headers: { ...DEFAULT_HEADERS, ...(headers ?? {}) } };",
        "  if (body !== undefined && body !== null) {",
        '    init.body = typeof body === "string" ? body : JSON.stringify(body);',
        "  }",
        "  const response = await fetch(target, init);",
        "  const text = await response.text();",
        "  let data = text;",
        "  try { data = text ? JSON.parse(text) : null; } catch { /* keep raw text */ }",
        "  if (!response.ok) throw new ApiError(response.status, response.statusText, data);",
        "  return data;",
        "}",
    ]
    for fn_name, item in zip(names, prepared):
        out.append("")
        out.append(f"// {item['method']} {item['url']}")
        has_body = item["body"] is not None
        params = ["body, options = {}"] if has_body else ["options = {}"]
        out.append(f"export function {fn_name}({', '.join(params)}) {{")
        out.append("  const { query = {}, headers = {} } = options;")
        literal_headers = _client_literal_headers(item)
        out.append(f'  return request({_js_string(item["method"])}, {_js_string(item["url"])}, {{')
        out.append("    query,")
        out.append(f"    headers: {_js_spread_object(literal_headers, 'headers')},")
        if has_body:
            out.append("    body,")
        out.append("  });")
        out.append("}")
    return "\n".join(out) + "\n"


def _client_typescript(name: str, prepared: list[dict]) -> str:
    names = _function_names(prepared, "camel", _JS_RESERVED)
    out = [
        f"// MYRIAD APIXTRACT — TypeScript API client: {name}",
        "// Generated by MYRIAD APIXTRACT. Review before use in production.",
        "",
        "export interface RequestOptions {",
        "  query?: Record<string, string | number | boolean | undefined | null>;",
        "  headers?: Record<string, string>;",
        "}",
        "",
        "export interface RequestWithBodyOptions extends RequestOptions {",
        "  body?: unknown;",
        "}",
        "",
        "export class ApiError extends Error {",
        "  readonly status: number;",
        "  readonly data: unknown;",
        "",
        "  constructor(status: number, statusText: string, data: unknown) {",
        "    super(`HTTP ${status} ${statusText}`.trim());",
        '    this.name = "ApiError";',
        "    this.status = status;",
        "    this.data = data;",
        "  }",
        "}",
        "",
        'const DEFAULT_HEADERS: Record<string, string> = { Accept: "application/json" };',
        "",
        "async function request<T = unknown>(method: string, url: string, options: RequestWithBodyOptions = {}): Promise<T> {",
        "  const target = new URL(url);",
        "  for (const [key, value] of Object.entries(options.query ?? {})) {",
        "    if (value !== undefined && value !== null) target.searchParams.set(key, String(value));",
        "  }",
        "  const init: RequestInit = {",
        "    method,",
        "    headers: { ...DEFAULT_HEADERS, ...(options.headers ?? {}) },",
        "  };",
        "  if (options.body !== undefined && options.body !== null) {",
        '    init.body = typeof options.body === "string" ? options.body : JSON.stringify(options.body);',
        "  }",
        "  const response = await fetch(target, init);",
        "  const text = await response.text();",
        "  let data: unknown = text;",
        "  try { data = text ? JSON.parse(text) : null; } catch { /* keep raw text */ }",
        "  if (!response.ok) throw new ApiError(response.status, response.statusText, data);",
        "  return data as T;",
        "}",
    ]
    for fn_name, item in zip(names, prepared):
        out.append("")
        out.append(f"// {item['method']} {item['url']}")
        has_body = item["body"] is not None
        params = ["body: unknown, options: RequestOptions = {}"] if has_body else ["options: RequestOptions = {}"]
        out.append(f"export function {fn_name}({', '.join(params)}): Promise<unknown> {{")
        out.append("  const query = options.query;")
        literal_headers = _client_literal_headers(item)
        header_lines = ["  const headers: Record<string, string> = {", "    ...DEFAULT_HEADERS,"]
        for key, value in literal_headers.items():
            header_lines.append(f"    {json.dumps(str(key))}: {_js_string(value)},")
        header_lines.append("    ...(options.headers ?? {}),")
        header_lines.append("  };")
        out.extend(header_lines)
        out.append(f"  return request({_js_string(item['method'])}, {_js_string(item['url'])}, {{")
        out.append("    query,")
        out.append("    headers,")
        if has_body:
            out.append("    body,")
        out.append("  });")
        out.append("}")
    return "\n".join(out) + "\n"


def _client_python(name: str, prepared: list[dict]) -> str:
    names = _function_names(prepared, "snake", _PYTHON_RESERVED)
    out = [
        f'"""MYRIAD APIXTRACT — Python API client: {name}',
        "",
        "Generated by MYRIAD APIXTRACT. Requires httpx (pip install httpx).",
        '"""',
        "from __future__ import annotations",
        "",
        "from typing import Any",
        "",
        "import httpx",
        "",
        "DEFAULT_TIMEOUT = 15.0",
        'DEFAULT_HEADERS = {"Accept": "application/json"}',
        "",
        "",
        "class ApiError(Exception):",
        '    """Raised when the API responds with an HTTP error status."""',
        "",
        "    def __init__(self, status_code: int, data: Any) -> None:",
        '        super().__init__(f"HTTP {status_code}")',
        "        self.status_code = status_code",
        "        self.data = data",
        "",
        "",
        "def request(",
        "    method: str,",
        "    url: str,",
        "    *,",
        "    query: dict[str, Any] | None = None,",
        "    headers: dict[str, str] | None = None,",
        "    body: Any = None,",
        "    timeout: float = DEFAULT_TIMEOUT,",
        ") -> Any:",
        '    """Send an HTTP request and return the decoded response body."""',
        "    merged_headers = {**DEFAULT_HEADERS, **(headers or {})}",
        "    params = {key: value for key, value in (query or {}).items() if value is not None}",
        "    kwargs: dict[str, Any] = {}",
        "    if isinstance(body, (dict, list)):",
        '        kwargs["json"] = body',
        "    elif body is not None:",
        '        kwargs["content"] = str(body)',
        "    with httpx.Client(timeout=timeout) as client:",
        "        response = client.request(method, url, params=params, headers=merged_headers, **kwargs)",
        "    try:",
        "        data = response.json() if response.content else None",
        "    except ValueError:",
        "        data = response.text",
        "    if response.is_error:",
        "        raise ApiError(response.status_code, data)",
        "    return data",
    ]
    for fn_name, item in zip(names, prepared):
        out.append("")
        out.append("")
        has_body = item["body"] is not None
        doc = f"{item['method']} {item['url']}"
        prefix = "body: Any, " if has_body else ""
        out.append(
            f"def {fn_name}({prefix}*, query: dict[str, Any] | None = None, "
            "headers: dict[str, str] | None = None) -> Any:"
        )
        out.append(f'    """{doc}"""')
        literal_headers = _client_literal_headers(item)
        header_expr = f"{{**{_py_literal(literal_headers)}, **(headers or {{}})}}" if literal_headers else "headers"
        args = [f"{_py_string(item['method'])}", f"{_py_string(item['url'])}", "query=query", f"headers={header_expr}"]
        if has_body:
            args.append("body=body")
        out.append(f"    return request({', '.join(args)})")
    return "\n".join(out) + "\n"


def _client_curl(prepared: list[dict]) -> str:
    out = [
        "#!/usr/bin/env bash",
        "# MYRIAD APIXTRACT — cURL collection",
        "# Generated by MYRIAD APIXTRACT. Each block is one request.",
        "",
        "set -euo pipefail",
    ]
    for index, item in enumerate(prepared, start=1):
        out.append("")
        out.append(f"# {index}. {item['method']} {item['url']}")
        out.append(to_curl(item))
    return "\n".join(out) + "\n"


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------


def generate_client(language: str, name: str, mode: str, requests: list[RequestSpec]) -> dict:
    """Generate client code. Returns ``{language, mode, filename, content}``."""
    language = language.lower()
    if language not in FILE_EXTENSIONS:
        raise ValueError(f"Unsupported language '{language}'.")
    prepared = [_prepare(spec) for spec in requests]
    client_name = (name or "api-client").strip()
    file_stem = re.sub(r"[^A-Za-z0-9._-]+", "-", client_name).strip("-").lower() or "api-client"

    if mode == "snippet":
        if language == "curl":
            content = to_curl(prepared[0]) + "\n"
            extension = "sh"
        elif language == "javascript":
            content = _snippet_javascript(prepared[0])
            extension = "js"
        elif language == "typescript":
            content = _snippet_typescript(prepared[0])
            extension = "ts"
        else:
            content = _snippet_python(prepared[0])
            extension = "py"
        return {
            "language": language,
            "mode": "snippet",
            "filename": f"{file_stem}-request.{extension}",
            "content": content,
        }

    if language == "curl":
        content = _client_curl(prepared)
    elif language == "javascript":
        content = _client_javascript(client_name, prepared)
    elif language == "typescript":
        content = _client_typescript(client_name, prepared)
    else:
        content = _client_python(client_name, prepared)
    return {
        "language": language,
        "mode": "client",
        "filename": f"{file_stem}-client.{FILE_EXTENSIONS[language]}",
        "content": content,
    }
