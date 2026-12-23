"""Endpoint discovery: path templating, shape inference, auth detection."""

from __future__ import annotations

import json

from backend.models.entities import HeaderItem, ImportedRequest
from backend.services.discovery import (
    build_endpoint,
    detect_auth,
    flatten_shape_properties,
    infer_shape,
    merge_shapes,
    shape_to_json_schema,
)
from backend.services.text import normalise_path


def test_normalise_path_templates_identifiers():
    assert normalise_path("/v1/customers/1042") == "/v1/customers/{id}"
    assert normalise_path("/v1/customers/1042/invoices/") == "/v1/customers/{id}/invoices/"
    assert normalise_path("/users/8c1f0e2a-3b4d-4c5e-9f6a-7b8c9d0e1f2a/profile") == "/users/{uuid}/profile"
    assert normalise_path("/objects/deadbeefdeadbeef1234") == "/objects/{id}"
    assert normalise_path("/v1/customers") == "/v1/customers"
    assert normalise_path("") == "/"
    assert normalise_path("/") == "/"


def test_infer_shape_and_merge():
    shape = infer_shape({"id": 1, "name": "Ada", "active": True, "score": 1.5, "none": None, "when": "2026-01-10T09:00:00Z", "tags": ["a", "b"]})
    assert shape["type"] == "object"
    assert shape["properties"]["id"] == {"type": "integer"}
    assert shape["properties"]["active"] == {"type": "boolean"}
    assert shape["properties"]["score"] == {"type": "number"}
    assert shape["properties"]["none"] == {"type": "null"}
    assert shape["properties"]["when"] == {"type": "string", "format": "date-time"}
    assert shape["properties"]["tags"] == {"type": "array", "items": {"type": "string"}}
    assert shape["required"] == ["active", "id", "name", "none", "score", "tags", "when"]

    first = infer_shape([{"id": 1, "name": "a"}])
    second = infer_shape([{"id": "x", "extra": True}])
    merged = merge_shapes(first, second)
    assert merged["type"] == "array"
    assert set(merged["items"]["properties"]) == {"id", "name", "extra"}
    assert merged["items"]["properties"]["id"] == {"anyOf": [{"type": "integer"}, {"type": "string"}]}

    rows = flatten_shape_properties(shape)
    paths = {row["path"]: row["type"] for row in rows}
    assert paths["id"] == "integer"
    assert paths["tags"] == "array"
    assert paths["tags[]"] == "string"

    jsonschema = shape_to_json_schema(shape)
    assert jsonschema["type"] == "object"
    assert jsonschema["properties"]["id"] == {"type": "integer"}


def test_detect_auth_patterns():
    assert detect_auth([{"key": "Authorization", "value": "Bearer abc"}], [])["scheme"] == "bearer"
    assert detect_auth([{"key": "authorization", "value": "Basic dXNlcjpwYXNz"}], [])["scheme"] == "basic"
    custom = detect_auth([{"key": "Authorization", "value": "Digest username=x"}], [])
    assert custom["scheme"] == "custom" and "digest" in custom["description"]
    api_key = detect_auth([{"key": "X-Api-Key", "value": "k"}], [])
    assert api_key["scheme"] == "api_key" and api_key["location"] == "header" and api_key["name"] == "X-Api-Key"
    vendor_key = detect_auth([{"key": "X-Store-Key", "value": "k"}], [])
    assert vendor_key["scheme"] == "api_key" and vendor_key["name"] == "X-Store-Key"
    assert detect_auth([{"key": "X-Idempotency-Key", "value": "abc"}], [])["scheme"] == "none"
    query_key = detect_auth([], [{"key": "api_key", "value": "k"}])
    assert query_key["scheme"] == "api_key" and query_key["location"] == "query" and query_key["name"] == "api_key"
    assert detect_auth([{"key": "Cookie", "value": "sid=1"}], [])["scheme"] == "cookie"
    assert detect_auth([{"key": "Accept", "value": "*/*"}], [])["scheme"] == "none"


def test_build_endpoint_from_imported_request():
    imported = ImportedRequest(
        name="Create user",
        method="post",
        url="https://API.Example.test:8443/v1/users?expand=true",
        headers=[HeaderItem(key="Authorization", value="Bearer tok"), HeaderItem(key="Content-Type", value="application/json")],
        query=[HeaderItem(key="expand", value="true")],
        body='{"name":"Ada","password":"hunter2"}',
        body_type="json",
        status_code=201,
        response_body='{"id": 7, "name": "Ada", "roles": ["admin"]}',
        response_content_type="application/json",
        tag="users",
    )
    record = build_endpoint(imported)
    assert record["host"] == "api.example.test:8443"
    assert record["method"] == "POST"
    assert record["path"] == "/v1/users"
    assert record["url"] == "https://API.Example.test:8443/v1/users?expand=true"
    assert record["auth"]["scheme"] == "bearer"
    assert record["request_shape"]["properties"]["name"] == {"type": "string"}
    assert record["response_shape"]["properties"]["roles"]["type"] == "array"
    assert record["response_content_type"] == "application/json"
    assert record["summary"] == "Create user"
    assert record["tag"] == "users"
    assert record["occurrences"] == 1
    # Raw record is unmasked; masking happens in the import pipeline.
    assert record["headers"][0]["value"] == "Bearer tok"

    unnamed = build_endpoint(ImportedRequest(method="get", url="https://api.example.test/v1/users/42"))
    assert unnamed["summary"] == "GET /v1/users/{id}"
    assert unnamed["status_code"] is None
    assert unnamed["body_type"] == "none"
    assert unnamed["response_shape"] is None
    assert json.dumps(unnamed["auth"]) == '{"scheme": "none", "location": "none", "name": "", "description": "No authentication pattern detected."}'
