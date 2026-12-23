"""Code generation: snippets and clients in JavaScript, TypeScript, Python and cURL."""

from __future__ import annotations

import shutil
import subprocess

from backend.models.entities import AuthConfig, HeaderItem, RequestSpec
from backend.services.code_generator import generate_client, to_curl

NODE = shutil.which("node")


def _specs() -> list[RequestSpec]:
    return [
        RequestSpec(
            name="List users",
            method="GET",
            url="https://api.example.test/v1/users",
            query=[HeaderItem(key="limit", value="10")],
            headers=[HeaderItem(key="Accept", value="application/json")],
        ),
        RequestSpec(
            name="Create user",
            method="POST",
            url="https://api.example.test/v1/users",
            headers=[HeaderItem(key="X-Team", value="core")],
            body='{"name": "Ada", "email": "ada@example.com"}',
            body_type="json",
            auth=AuthConfig(type="bearer", token="demo-token"),
        ),
        RequestSpec(
            name="delete",
            method="DELETE",
            url="https://api.example.test/v1/users/42",
            auth=AuthConfig(type="api_key", api_key_name="api_key", api_key_value="k-1", api_key_in="query"),
        ),
        RequestSpec(
            name="Submit form",
            method="POST",
            url="https://api.example.test/v1/search",
            body="q=hello+world&page=1",
            body_type="form",
        ),
    ]


def test_snippets_for_each_language():
    specs = _specs()

    js = generate_client("javascript", "demo", "snippet", [specs[1]])
    assert js["filename"] == "demo-request.js"
    assert 'const url = "https://api.example.test/v1/users";' in js["content"]
    assert 'method: "POST"' in js["content"]
    assert 'body: JSON.stringify(payload)' in js["content"]
    assert "await fetch(url" in js["content"]
    assert "THROW" not in js["content"]

    ts = generate_client("typescript", "demo", "snippet", [specs[0]])
    assert ts["filename"] == "demo-request.ts"
    assert "const url: string =" in ts["content"]
    assert "RequestInit" in ts["content"]
    assert "JSON.parse(text)" in ts["content"]

    py = generate_client("python", "demo", "snippet", [specs[1]])
    assert py["filename"] == "demo-request.py"
    compile(py["content"], "snippet.py", "exec")  # must be valid Python
    assert "client.request('POST', url, headers=headers, json=payload)" in py["content"]

    curl = generate_client("curl", "demo", "snippet", [specs[1]])
    assert curl["filename"] == "demo-request.sh"
    assert "curl -X POST 'https://api.example.test/v1/users'" in curl["content"]
    assert "-H 'Authorization: Bearer demo-token'" in curl["content"]
    assert "--data-raw '{\"name\": \"Ada\", \"email\": \"ada@example.com\"}'" in curl["content"]

    get_curl = generate_client("curl", "demo", "snippet", [specs[0]])
    assert "--data-raw" not in get_curl["content"]
    assert "'https://api.example.test/v1/users?limit=10'" in get_curl["content"]


def test_python_client_is_valid_and_usable(tmp_path):
    result = generate_client("python", "Demo API", "client", _specs())
    assert result["filename"] == "demo-api-client.py"
    content = result["content"]
    compile(content, "client.py", "exec")
    assert "def list_users(*, query" in content
    assert "def create_user(body: Any, *, query" in content
    assert "def delete_request(*, query" in content  # reserved word avoided
    assert "def submit_form(" in content
    assert "'Authorization': 'Bearer demo-token'" in content
    assert 'https://api.example.test/v1/users/42?api_key=k-1' in content  # api_key applied in query
    assert "httpx.Client(timeout=timeout)" in content


def test_javascript_and_typescript_clients(tmp_path):
    js = generate_client("javascript", "Demo API", "client", _specs())
    assert js["filename"] == "demo-api-client.js"
    content = js["content"]
    assert "export function listUsers(options = {})" in content
    assert "export function createUser(body, options = {})" in content
    assert "export function deleteRequest(options = {})" in content
    assert "export class ApiError extends Error" in content
    assert "await fetch(target, init)" in content
    if NODE:
        # node --check parses ES modules without executing them.
        file = tmp_path / "client.mjs"
        file.write_text(content, encoding="utf-8")
        completed = subprocess.run([NODE, "--check", str(file)], capture_output=True, text=True)
        assert completed.returncode == 0, completed.stderr

    ts = generate_client("typescript", "Demo API", "client", _specs())
    assert ts["filename"] == "demo-api-client.ts"
    assert "export interface RequestOptions" in ts["content"]
    assert "export function listUsers(options: RequestOptions = {}): Promise<unknown>" in ts["content"]
    assert "export function createUser(body: unknown, options: RequestOptions = {}): Promise<unknown>" in ts["content"]
    assert "const data = await response.text()" not in ts["content"]


def test_curl_client_has_all_commands():
    result = generate_client("curl", "Demo API", "client", _specs())
    assert result["filename"] == "demo-api-client.sh"
    assert result["content"].startswith("#!/usr/bin/env bash\n")
    assert result["content"].count("curl -X ") == 4
    assert "set -euo pipefail" in result["content"]


def test_to_curl_escapes_single_quotes():
    command = to_curl({"method": "POST", "url": "https://api.example.test/q", "headers": {"X-Note": "it's"}, "body": "a='b'", "body_type": "raw"})
    assert "'X-Note: it'\\''s'" in command
    assert "--data-raw 'a='\\''b'\\'''" in command


def test_codegen_endpoint(client):
    payload = {
        "language": "python",
        "name": "Client",
        "mode": "client",
        "requests": [
            {"method": "GET", "url": "https://api.example.test/items", "query": [{"key": "page", "value": "1"}]},
            {"name": "Add item", "method": "POST", "url": "https://api.example.test/items", "body": '{"name": "x"}', "body_type": "json"},
        ],
    }
    response = client.post("/api/codegen", json=payload)
    assert response.status_code == 200
    assert "def add_item(body: Any" in response.json()["content"]

    invalid = client.post("/api/codegen", json={"language": "cobol", "requests": [{"method": "GET", "url": "https://api.example.test"}]})
    assert invalid.status_code == 422
    empty = client.post("/api/codegen", json={"language": "python", "mode": "client", "requests": []})
    assert empty.status_code == 422
