"""Documentation generation: OpenAPI 3.1 and Markdown."""

from __future__ import annotations

import json

from backend.services import store
from backend.services.docs_generator import generate_docs, generate_markdown, generate_openapi
from backend.tests.conftest import import_example


def _demo_endpoints(conn):
    import_example(conn, "sample.har")
    import_example(conn, "openapi.json")
    rows = store.endpoint_rows_for_export(conn)
    return [store.endpoint_detail(row) for row in rows]


def test_generate_openapi_from_imported_traffic(conn):
    endpoints = _demo_endpoints(conn)
    result = generate_openapi(endpoints, title="Northwind Pay", version="2.0.0", description="Demo docs")
    assert result["filename"] == "northwind-pay-openapi.json"
    document = json.loads(result["content"])
    assert document["openapi"] == "3.1.0"
    assert document["info"]["title"] == "Northwind Pay"
    assert document["info"]["version"] == "2.0.0"
    assert {server["url"] for server in document["servers"]} == {
        "https://api.northwind-pay.example",
        "https://inventory.example.test",
    }

    customer = document["paths"]["/v1/customers/{id}"]["get"]
    params = {p["name"]: p for p in customer["parameters"]}
    assert params["id"]["in"] == "path" and params["id"]["required"] is True
    assert params["include"]["in"] == "query"
    assert customer["security"] == [{"bearerAuth": []}]
    assert customer["responses"]["200"]["content"]["application/json"]["schema"]["type"] == "object"
    assert customer["responses"]["200"]["content"]["application/json"]["example"]["id"] == 1042
    assert {p["name"] for p in customer["parameters"]} == {"id", "include"}

    create = document["paths"]["/v1/customers"]["post"]
    body = create["requestBody"]["content"]["application/json"]
    assert body["schema"]["properties"]["name"] == {"type": "string"}
    assert body["example"] == {"name": "Alan Turing", "email": "alan@example.com", "currency": "EUR"}
    assert create["responses"]["201"]["content"]["application/json"]["example"]["status"] == "pending"

    token = document["paths"]["/v1/auth/token"]["post"]
    assert token["requestBody"]["content"]["application/x-www-form-urlencoded"]["schema"]["type"] == "string"
    assert "super-secret-value" not in result["content"]
    assert "client_secret" not in token["requestBody"]["content"]["application/x-www-form-urlencoded"].get("example", "")

    delete_customer = document["paths"]["/v1/customers/{id}"]["delete"]
    assert "204" in delete_customer["responses"]
    assert "bearerAuth" in document["components"]["securitySchemes"]

    products = document["paths"]["/v1/products"]["get"]
    assert products["tags"] == ["Products"]
    assert products["security"] == [{"bearerAuth": []}]
    # The inventory spec declares a vendor key header (X-Store-Key) for deletes.
    api_key = document["components"]["securitySchemes"]["apiKeyAuth"]
    assert api_key == {
        "type": "apiKey",
        "in": "header",
        "name": "X-Store-Key",
        "description": "API key sent as 'X-Store-Key' (header).",
    }
    delete_product = document["paths"]["/v1/products/{productId}"]["delete"]
    assert delete_product["security"] == [{"apiKeyAuth": []}]

    # No raw credentials from the capture leak into generated documentation.
    for secret in ("live-demo-secret-token", "super-secret-value", "demo-secret", "hunter2"):
        assert secret not in result["content"]


def test_generate_openapi_skips_duplicate_paths_and_reports(conn):
    endpoints = _demo_endpoints(conn)
    duplicated = endpoints + [{**endpoints[0], "host": "other.example.test", "url": "https://other.example.test" + endpoints[0]["path"]}]
    result = generate_openapi(duplicated, title="Dup", version="1.0.0")
    document = json.loads(result["content"])
    assert result["endpoint_count"] == len(endpoints)
    assert any("skipped" in warning for warning in result["warnings"])
    assert document["servers"][0]["url"].startswith("https://")


def test_generate_markdown_structure(conn):
    endpoints = _demo_endpoints(conn)
    result = generate_markdown(endpoints, title="Northwind Pay", version="2.0.0", description="Demo docs")
    content = result["content"]
    assert result["filename"] == "northwind-pay.md"
    assert content.startswith("# Northwind Pay\n")
    assert "## Overview" in content
    assert "**Endpoints documented:** " in content
    assert "### `GET /v1/customers/{id}`" in content or "#### `GET /v1/customers/{id}`" in content
    assert "| Name | Example value | Note |" in content
    assert "**Request body** (`application/json`)" in content
    assert "## Response schemas" in content
    assert "#### `POST /v1/customers` response schema" in content
    assert "| `data[]` | object |" in content or "| `data[].id` | integer |" in content
    assert "live-demo-secret-token" not in content
    assert "super-secret-value" not in content


def test_generate_docs_requires_endpoints():
    from backend.core.errors import ValidationError

    try:
        generate_docs([], title="Empty", version="1.0.0", description="", fmt="openapi")
        raise AssertionError("expected ValidationError")
    except ValidationError as exc:
        assert "no endpoints" in exc.message.lower()


def test_docs_endpoint_with_filters(client):
    client.post("/api/imports", json={"kind": "auto", "filename": "openapi.json", "content": open("examples/openapi.json").read()})
    response = client.post("/api/docs/generate", json={"title": "Inventory", "version": "1.0.0", "format": "openapi"})
    assert response.status_code == 200
    payload = response.json()
    document = json.loads(payload["content"])
    assert document["info"]["title"] == "Inventory"
    assert "/v1/products" in document["paths"]

    filtered = client.post(
        "/api/docs/generate",
        json={"title": "Inventory Markdown", "format": "markdown", "host": "inventory.example.test"},
    )
    assert filtered.status_code == 200
    assert filtered.json()["content"].startswith("# Inventory Markdown")

    empty = client.post("/api/docs/generate", json={"title": "Nothing", "format": "openapi", "host": "missing.example.test"})
    assert empty.status_code == 422
