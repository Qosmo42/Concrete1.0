"""OpenAPI 3.x / Swagger 2.0 import."""

from __future__ import annotations

import json

import pytest

from backend.core.errors import ParseError
from backend.services.importer import import_document
from backend.services.parsers.openapi import example_for_schema, parse_openapi
from backend.tests.conftest import EXAMPLES


def test_parse_openapi_operations(example):
    items = parse_openapi(example("openapi.json"))
    assert len(items) == 4
    by_key = {(item.method, item.url.replace("https://inventory.example.test/v1", "")): item for item in items}

    list_products = by_key[("GET", "/products")]
    assert list_products.query[0].key == "limit" and list_products.query[0].value == "25"
    assert list_products.query[1].key == "category" and list_products.query[1].value == "keyboards"
    assert list_products.body_type == "none"
    assert list_products.status_code == 200
    assert json.loads(list_products.response_body)["products"][0]["id"] == "prod_1001"
    assert any(h.key == "Authorization" and h.value == "Bearer YOUR_TOKEN" for h in list_products.headers)
    assert list_products.tag == "Products"
    assert list_products.name == "listProducts"

    create = by_key[("POST", "/products")]
    assert create.body_type == "json"
    payload = json.loads(create.body)
    assert payload == {"name": "Mechanical Keyboard", "price": 129.99, "currency": "USD"}  # default filled in
    assert create.status_code == 201
    assert any(h.key == "Content-Type" and h.value == "application/json" for h in create.headers)

    get_product = by_key[("GET", "/products/{productId}")]
    assert "{productId}" in get_product.url
    assert any(h.key == "Authorization" for h in get_product.headers)  # global security applied

    delete_product = by_key[("DELETE", "/products/{productId}")]
    assert any(h.key == "X-Store-Key" and h.value == "YOUR_API_KEY" for h in delete_product.headers)
    assert delete_product.status_code == 204
    assert delete_product.body_type == "none"


def test_yaml_openapi_and_swagger2():
    yaml_spec = """
openapi: 3.1.0
info:
  title: Tiny
  version: 1.0.0
servers:
  - url: https://tiny.example.test/{version}
    variables:
      version:
        default: v2
paths:
  /ping:
    get:
      summary: Ping
      responses:
        '200':
          description: pong
          content:
            application/json:
              schema:
                type: object
                properties:
                  pong: { type: boolean, example: true }
"""
    items = parse_openapi(yaml_spec)
    assert len(items) == 1
    assert items[0].url == "https://tiny.example.test/v2/ping"
    assert json.loads(items[0].response_body) == {"pong": True}

    swagger = json.dumps(
        {
            "swagger": "2.0",
            "host": "legacy.example.test",
            "basePath": "/api",
            "schemes": ["https"],
            "paths": {
                "/users": {
                    "post": {
                        "summary": "Create user",
                        "consumes": ["application/json"],
                        "parameters": [
                            {"name": "body", "in": "body", "schema": {"type": "object", "properties": {"name": {"type": "string", "example": "Ada"}}}},
                            {"name": "notify", "in": "formData", "type": "boolean"},
                        ],
                        "responses": {"201": {"description": "created", "examples": {"application/json": {"id": 1}}}},
                    }
                }
            },
        }
    )
    items = parse_openapi(swagger)
    assert items[0].url == "https://legacy.example.test/api/users"
    assert items[0].method == "POST"
    assert json.loads(items[0].body) == {"name": "Ada"}
    assert items[0].status_code == 201


def test_example_for_schema_handles_refs_cycles_and_combinations():
    root = {
        "components": {
            "schemas": {
                "Node": {
                    "type": "object",
                    "properties": {
                        "name": {"type": "string", "example": "root"},
                        "child": {"$ref": "#/components/schemas/Node"},
                    },
                }
            }
        }
    }
    shape = example_for_schema({"$ref": "#/components/schemas/Node"}, root)
    assert shape["name"] == "root"
    assert shape["child"]["name"] == "root"  # recursion stops after depth guard

    combo = example_for_schema({"allOf": [{"type": "object", "properties": {"a": {"type": "integer"}}}, {"type": "object", "properties": {"b": {"type": "string", "format": "date"}}}]}, {})
    assert combo == {"a": 0, "b": "2024-01-01"}

    choice = example_for_schema({"oneOf": [{"type": "boolean"}, {"type": "string"}]}, {})
    assert choice is True


@pytest.mark.parametrize(
    "content",
    [
        "",
        "just text",
        json.dumps({"paths": {}}),
        json.dumps({"openapi": "2.0.0", "paths": {}}),
        json.dumps({"openapi": "3.1.0", "info": {"title": "x"}}),
        json.dumps({"openapi": "3.1.0", "paths": {}}),
    ],
)
def test_invalid_openapi_raises(content):
    with pytest.raises(ParseError):
        parse_openapi(content)


def test_import_openapi_via_pipeline(conn):
    result = import_document(conn, "auto", "openapi.json", (EXAMPLES / "openapi.json").read_text(encoding="utf-8"))
    assert result["kind"] == "openapi"
    assert result["imported"] == 4
    hosts = {row["host"] for row in conn.execute("SELECT host FROM endpoints")}
    assert hosts == {"inventory.example.test"}
