"""End-to-end API flow through the FastAPI application (TestClient)."""

from __future__ import annotations

import json
from pathlib import Path

from backend.core import config
from backend.tests.conftest import EXAMPLES


def _read(name: str) -> str:
    return (EXAMPLES / name).read_text(encoding="utf-8")


def test_health_and_empty_dashboard(client):
    health = client.get("/api/health").json()
    assert health["status"] == "ok"
    assert health["name"] == "MYRIAD APIXTRACT"
    assert health["company"] == "MYRIAD"

    dashboard = client.get("/api/dashboard").json()
    assert dashboard["has_data"] is False
    assert dashboard["counts"]["endpoints"] == 0
    assert dashboard["recent_imports"] == []
    assert dashboard["settings"]["allow_private_network"] is False

    assert client.get("/api/endpoints").json()["total"] == 0
    assert client.get("/api/collections").json()["items"] == []
    assert client.get("/api/history").json()["total"] == 0
    assert client.get("/api/imports").json()["items"] == []


def test_import_every_supported_format(client):
    files = [
        ("sample.har", "har", 8),
        ("postman_collection.json", "postman", 4),
        ("openapi.json", "openapi", 4),
        ("curls.txt", "curl", 4),
        ("requests.json", "json", 3),
    ]
    results = {}
    for filename, kind, expected in files:
        response = client.post("/api/imports", json={"kind": "auto", "filename": filename, "content": _read(filename)})
        assert response.status_code == 201, response.text
        payload = response.json()
        assert payload["kind"] == kind
        assert payload["imported"] == expected
        results[kind] = payload

    imports = client.get("/api/imports").json()["items"]
    assert len(imports) == 5
    assert {item["kind"] for item in imports} == {"har", "postman", "openapi", "curl", "json"}
    assert imports[0]["item_count"] >= 3  # most recent import first

    dashboard = client.get("/api/dashboard").json()
    assert dashboard["has_data"] is True
    assert dashboard["counts"]["imports"] == 5
    assert dashboard["counts"]["endpoints"] == 8 + 4 + 4 + 4 + 3
    assert dashboard["counts"]["hosts"] == 6
    assert sum(item["count"] for item in dashboard["methods"]) == dashboard["counts"]["endpoints"]
    assert {item["scheme"] for item in dashboard["auth_schemes"]} >= {"bearer", "none", "api_key"}


def test_explorer_filters_search_and_detail(client):
    client.post("/api/imports", json={"filename": "sample.har", "content": _read("sample.har")})
    client.post("/api/imports", json={"filename": "openapi.json", "content": _read("openapi.json")})

    listing = client.get("/api/endpoints").json()
    assert listing["total"] == 12
    assert listing["facets"]["hosts"][0]["value"] == "api.northwind-pay.example"
    assert {item["value"] for item in listing["facets"]["methods"]} == {"GET", "POST", "PATCH", "DELETE"}

    invoices = client.get("/api/endpoints", params={"search": "invoice"}).json()
    assert invoices["total"] == 2
    assert {item["path"] for item in invoices["items"]} == {"/v1/invoices", "/v1/invoices/{id}"}

    post_only = client.get("/api/endpoints", params={"method": "post", "host": "api.northwind-pay.example"}).json()
    assert post_only["total"] == 2

    # Only the health probe and the token-issuing login endpoint carry no auth.
    by_auth = client.get("/api/endpoints", params={"auth": "none"}).json()
    assert {(item["path"], item["method"]) for item in by_auth["items"]} == {
        ("/v1/health", "GET"),
        ("/v1/auth/token", "POST"),
    }

    paged = client.get("/api/endpoints", params={"limit": 5, "offset": 10}).json()
    assert paged["total"] == 12 and len(paged["items"]) == 2

    # LIKE wildcards in search must be treated literally.
    assert client.get("/api/endpoints", params={"search": "%"}).json()["total"] == 0

    endpoint_id = invoices["items"][0]["id"]
    detail = client.get(f"/api/endpoints/{endpoint_id}").json()
    assert detail["headers"]
    assert detail["auth"]["scheme"] in ("bearer", "none")
    assert "live-demo-secret-token" not in json.dumps(detail)

    patched = client.patch(f"/api/endpoints/{endpoint_id}", json={"saved": True, "summary": "List invoices", "tag": "billing"}).json()
    assert patched["saved"] is True and patched["summary"] == "List invoices" and patched["tag"] == "billing"
    assert client.get("/api/endpoints", params={"saved": "true"}).json()["total"] == 1
    assert client.get("/api/endpoints", params={"tag": "billing"}).json()["total"] == 1

    assert client.get("/api/endpoints/999999").status_code == 404
    assert client.delete(f"/api/endpoints/{endpoint_id}").json()["deleted"] == endpoint_id
    assert client.get("/api/endpoints").json()["total"] == 11


def test_collections_lifecycle(client):
    client.post("/api/imports", json={"filename": "sample.har", "content": _read("sample.har")})
    endpoints = client.get("/api/endpoints", params={"search": "customers", "method": "GET"}).json()["items"]
    endpoint = next(item for item in endpoints if item["path"] == "/v1/customers")
    detail = client.get(f"/api/endpoints/{endpoint['id']}").json()

    created = client.post("/api/collections", json={"name": "Payments", "description": "Core flows"})
    assert created.status_code == 201
    collection_id = created.json()["id"]
    assert client.post("/api/collections", json={"name": "Payments"}).status_code == 422
    assert client.post("/api/collections", json={"name": "  "}).status_code == 422

    saved = client.post(
        f"/api/collections/{collection_id}/requests",
        json={
            "name": "List customers",
            "method": detail["method"],
            "url": detail["url"],
            "headers": detail["headers"],
            "query": detail["query"],
            "from_endpoint_id": endpoint["id"],
        },
    )
    assert saved.status_code == 201
    saved_request = saved.json()
    assert saved_request["name"] == "List customers"
    assert saved_request["auth"]["type"] == "none"

    detail_view = client.get(f"/api/collections/{collection_id}").json()
    assert detail_view["request_count"] == 1
    assert detail_view["requests"][0]["id"] == saved_request["id"]

    renamed = client.patch(f"/api/collections/{collection_id}", json={"name": "Payments v2", "description": "Updated"}).json()
    assert renamed["name"] == "Payments v2" and renamed["description"] == "Updated"

    updated = client.put(
        f"/api/collections/{collection_id}/requests/{saved_request['id']}",
        json={"name": "List customers (live)", "method": "GET", "url": detail["url"], "query": detail["query"]},
    ).json()
    assert updated["name"] == "List customers (live)"

    assert client.delete(f"/api/collections/{collection_id}/requests/{saved_request['id']}").status_code == 200
    assert client.get(f"/api/collections/{collection_id}").json()["request_count"] == 0

    assert client.post(f"/api/collections/{collection_id}/requests", json={"method": "GET"}).status_code == 422  # url required
    assert client.post("/api/collections/999/requests", json={"method": "GET", "url": "https://x.example.test"}).status_code == 404

    assert client.delete(f"/api/collections/{collection_id}").status_code == 200
    assert client.get(f"/api/collections/{collection_id}").status_code == 404


def test_delete_import_removes_its_endpoints(client):
    first = client.post("/api/imports", json={"filename": "sample.har", "content": _read("sample.har")}).json()
    client.post("/api/imports", json={"filename": "openapi.json", "content": _read("openapi.json")})
    assert client.get("/api/endpoints").json()["total"] == 12

    deleted = client.delete(f"/api/imports/{first['source']['id']}").json()
    assert deleted["deleted_endpoints"] == 8
    remaining = client.get("/api/endpoints").json()
    assert remaining["total"] == 4
    assert {item["host"] for item in remaining["items"]} == {"inventory.example.test"}
    assert client.delete(f"/api/imports/{first['source']['id']}").status_code == 404


def test_docs_codegen_compare_and_rea_export(client, data_dir):
    client.post("/api/imports", json={"filename": "sample.har", "content": _read("sample.har")})

    openapi = client.post("/api/docs/generate", json={"title": "Northwind", "version": "1.0.0", "format": "openapi"})
    assert openapi.status_code == 200
    assert json.loads(openapi.json()["content"])["openapi"] == "3.1.0"

    markdown = client.post("/api/docs/generate", json={"title": "Northwind", "format": "markdown"})
    assert markdown.json()["filename"] == "northwind.md"

    code = client.post(
        "/api/codegen",
        json={"language": "javascript", "name": "northwind", "mode": "client", "requests": [
            {"name": "Health", "method": "GET", "url": "https://api.northwind-pay.example/v1/health"}
        ]},
    ).json()
    assert "export function health(" in code["content"]

    compare = client.post("/api/compare", json={"left": _read("response-a.json"), "right": _read("response-b.json")}).json()
    assert compare["identical"] is False and compare["summary"]["total"] == 6

    status = client.get("/api/rea/status").json()
    assert status["available"] is False
    assert "github.com/morluto/rea" in status["rea_repo"]

    exported = client.post("/api/rea/export", json={}).json()
    assert exported["entries"] == 8
    directory = config.data_dir() / exported["directory"]
    assert (directory / "evidence.har").is_file()
    har = json.loads((directory / "evidence.har").read_text(encoding="utf-8"))
    assert har["log"]["version"] == "1.2" and len(har["log"]["entries"]) == 8
    assert "live-demo-secret-token" not in json.dumps(har)
    assert "evidence.har" in exported["files"][0]

    # The exported bundle is itself importable as a HAR (round trip).
    reimport = client.post("/api/imports", json={"filename": "evidence.har", "content": json.dumps(har)})
    assert reimport.status_code == 201 and reimport.json()["imported"] == 8

    missing = client.post("/api/rea/export", json={"host": "nope.example.test"})
    assert missing.status_code == 422


def test_unknown_routes_return_json_errors(client):
    response = client.get("/api/does-not-exist")
    assert response.status_code == 404
    # Either the SPA catch-all (when the frontend is built) or FastAPI's default 404 is acceptable.
    assert response.headers["content-type"].startswith("application/json")


def test_openapi_schema_is_valid_and_documented(client):
    schema = client.get("/api/openapi.json").json()
    assert schema["info"]["title"] == "MYRIAD APIXTRACT API"
    paths = schema["paths"]
    for required in (
        "/api/health",
        "/api/dashboard",
        "/api/imports",
        "/api/endpoints",
        "/api/requests/execute",
        "/api/history",
        "/api/collections",
        "/api/docs/generate",
        "/api/codegen",
        "/api/compare",
        "/api/settings",
        "/api/rea/export",
    ):
        assert required in paths, required
