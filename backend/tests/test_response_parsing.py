"""Response parsing and storage: decoding, JSON detection, endpoint details, history."""

from __future__ import annotations

import json

from backend.models.entities import AuthConfig, HeaderItem, RequestSpec
from backend.services.http_client import _decode_body, _maybe_json
from backend.services.importer import import_document
from backend.services.store import (
    add_saved_request,
    create_collection,
    endpoint_detail,
    endpoint_rows_for_export,
    get_endpoint_row,
    history_out,
    history_request_snapshot,
    insert_history,
)
from backend.tests.conftest import EXAMPLES
from backend.services.text import detect_body_type, detect_content_type, pretty_json, split_url, truncate_body, try_parse_json


def test_decode_body_respects_charset():
    raw = "café".encode("latin-1")
    assert _decode_body(raw, "text/plain; charset=latin-1") == "café"
    assert _decode_body(raw, "application/octet-stream")  # falls back to utf-8 without raising
    assert _decode_body(b"hello", "text/plain; charset=unknown-charset") == "hello"


def test_maybe_json_only_parses_objects_and_arrays():
    assert _maybe_json('{"a": 1}', "application/json") == {"a": 1}
    assert _maybe_json("[1, 2]", "") == [1, 2]
    assert _maybe_json("123", "application/json") is None
    assert _maybe_json("plain", "text/plain") is None
    assert _maybe_json("", "") is None
    assert _maybe_json('{"broken": ', "application/json") is None


def test_text_helpers():
    assert split_url("https://a.test/x?b=1&c=&b=2") == ("https://a.test/x", [
        {"key": "b", "value": "1", "enabled": True},
        {"key": "c", "value": "", "enabled": True},
        {"key": "b", "value": "2", "enabled": True},
    ])
    assert detect_content_type([{"key": "Content-Type", "value": "Application/JSON; charset=utf-8"}]) == "application/json"
    assert detect_body_type('{"a":1}') == "json"
    assert detect_body_type("a=1&b=2", [{"key": "Content-Type", "value": "application/x-www-form-urlencoded"}]) == "form"
    assert detect_body_type("hello") == "raw"
    assert detect_body_type("   ") == "none"
    assert try_parse_json('{"a": 1}') == {"a": 1}
    assert try_parse_json("nope") is None
    assert truncate_body("abcdef", 3) == "abc\n… [truncated by APIXTRACT]"
    assert pretty_json({"a": 1}) == '{\n  "a": 1\n}'


def test_endpoint_detail_parses_json_response(conn):
    import_document(conn, "auto", "sample.har", (EXAMPLES / "sample.har").read_text(encoding="utf-8"))
    rows = endpoint_rows_for_export(conn)
    customers = next(row for row in rows if row["path"] == "/v1/customers" and row["method"] == "GET")
    detail = endpoint_detail(customers)
    assert detail["response_json"]["pagination"] == {"limit": 20, "offset": 0, "total": 2}
    assert detail["response_shape"]["type"] == "object"
    assert detail["response_shape"]["properties"]["data"]["type"] == "array"
    assert [(q["key"], q["value"]) for q in detail["query"]] == [("limit", "20"), ("status", "active")]
    assert [(h["key"], h["value"]) for h in detail["headers"]] == [
        ("Accept", "application/json"),
        ("Authorization", "Bearer ••••••••"),
    ]
    assert detail["auth"]["scheme"] == "bearer"

    health = next(row for row in rows if row["path"] == "/v1/health")
    health_detail = endpoint_detail(health)
    assert health_detail["response_json"]["status"] == "ok"

    delete_row = next(row for row in rows if row["method"] == "DELETE")
    delete_detail = endpoint_detail(delete_row)
    assert delete_detail["status_code"] == 204
    assert delete_detail["response_body"] == ""
    assert delete_detail["response_json"] is None

    non_json = endpoint_detail(get_endpoint_row(conn, delete_row["id"]))
    assert non_json["id"] == delete_row["id"]


def test_history_round_trip_is_masked(conn):
    spec = RequestSpec(
        method="POST",
        url="https://api.example.test/login",
        headers=[HeaderItem(key="Authorization", value="Bearer top-secret")],
        query=[HeaderItem(key="api_key", value="query-secret")],
        body='{"password": "hunter2"}',
        body_type="json",
        auth=AuthConfig(type="basic", username="ada", password="pw"),
    )
    snapshot = history_request_snapshot(spec)
    assert "top-secret" not in json.dumps(snapshot)
    assert "hunter2" not in json.dumps(snapshot)
    assert snapshot["auth"] == {"type": "basic", "username": "ada", "password": ""}

    history_id = insert_history(
        conn,
        method="POST",
        url="https://api.example.test/login?api_key=query-secret",
        request_snapshot=snapshot,
        status_code=200,
        duration_ms=12.3456,
        size_bytes=42,
        response_headers=[{"key": "Set-Cookie", "value": "sid=abc"}, {"key": "Content-Type", "value": "application/json"}],
        response_body='{"token": "response-token"}',
        response_content_type="application/json",
    )
    row = conn.execute("SELECT * FROM history WHERE id = ?", (history_id,)).fetchone()
    assert "query-secret" not in row["url"]
    detail = history_out(row, detail=True)
    assert detail["ok"] is True
    assert detail["duration_ms"] == 12.35
    assert detail["response_headers"][0] == {"key": "Set-Cookie", "value": "••••••••", "masked": True}
    assert json.loads(detail["response_body"])["token"] == "response-token"
    assert detail["request"]["headers"][0]["value"] == "Bearer ••••••••"


def test_saved_requests_never_store_credentials(conn):
    collection = create_collection(conn, "Demo", "desc")
    spec = RequestSpec(
        name="Login",
        method="POST",
        url="https://api.example.test/login",
        headers=[HeaderItem(key="Authorization", value="Bearer top-secret"), HeaderItem(key="Accept", value="application/json")],
        body='{"email": "ada@example.com", "password": "hunter2"}',
        body_type="json",
        auth=AuthConfig(type="bearer", token="auth-secret"),
    )
    saved = add_saved_request(conn, collection["id"], spec)
    dumped = json.dumps(saved)
    assert "top-secret" not in dumped and "hunter2" not in dumped and "auth-secret" not in dumped
    assert saved["headers"][0]["value"] == "Bearer ••••••••"
    assert saved["auth"] == {"type": "bearer", "token": ""}
    assert saved["name"] == "Login"
    row = conn.execute("SELECT * FROM saved_requests WHERE id = ?", (saved["id"],)).fetchone()
    assert "hunter2" not in row["body"]
