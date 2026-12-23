"""HAR import: parsing, normalisation, merging and secret masking."""

from __future__ import annotations

import base64
import json

import pytest

from backend.core.errors import ParseError
from backend.services.importer import detect_kind, import_document
from backend.services.parsers.har import parse_har
from backend.tests.conftest import EXAMPLES, import_example


def test_parse_sample_har(example):
    items = parse_har(example("sample.har"))
    assert len(items) == 9
    first = items[0]
    assert first.method == "GET"
    assert first.url == "https://api.northwind-pay.example/v1/customers"
    assert [(q.key, q.value) for q in first.query] == [("limit", "20"), ("status", "active")]
    assert any(h.key == "Authorization" for h in first.headers)
    assert first.status_code == 200
    assert json.loads(first.response_body)["pagination"]["total"] == 2

    post = items[3]
    assert post.method == "POST"
    assert post.body_type == "json"
    assert json.loads(post.body)["email"] == "alan@example.com"
    assert post.status_code == 201
    assert post.response_content_type == "application/json"

    # postData.params are converted into an urlencoded body
    token = items[4]
    assert token.body_type == "form"
    assert "grant_type=client_credentials" in token.body


def test_base64_bodies_are_decoded_and_binary_skipped():
    def entry(content: dict) -> dict:
        return {
            "request": {"method": "GET", "url": "https://api.example.test/data", "headers": []},
            "response": {"status": 200, "headers": [], "content": content},
        }

    text_payload = base64.b64encode(b'{"hello": "world"}').decode()
    binary_payload = base64.b64encode(bytes([0xFF, 0xFE, 0x00, 0x01])).decode()
    doc = {"log": {"entries": [entry({"text": text_payload, "encoding": "base64"}), entry({"text": binary_payload, "encoding": "base64"})]}}
    items = parse_har(json.dumps(doc))
    assert json.loads(items[0].response_body) == {"hello": "world"}
    assert items[1].response_body == ""


@pytest.mark.parametrize(
    "content",
    [
        "not json at all",
        json.dumps({"hello": "world"}),
        json.dumps({"log": {"entries": "nope"}}),
        json.dumps({"log": {"entries": []}}),
    ],
)
def test_invalid_har_raises_parse_error(content):
    with pytest.raises(ParseError):
        parse_har(content)


def test_detect_kind_identifies_har():
    content = (EXAMPLES / "sample.har").read_text(encoding="utf-8")
    assert detect_kind("capture.har", content) == "har"
    assert detect_kind("capture.json", content) == "har"
    assert detect_kind("pasted.txt", content) == "har"


def test_import_merges_duplicates_and_masks_secrets(conn):
    result = import_document(conn, "auto", "sample.har", (EXAMPLES / "sample.har").read_text(encoding="utf-8"))
    assert result["kind"] == "har"
    assert result["requests"] == 9
    assert result["imported"] == 8  # GET /v1/customers/1042 and /1043 merge into /v1/customers/{id}
    assert any("merged" in warning for warning in result["warnings"])

    rows = conn.execute("SELECT * FROM endpoints ORDER BY id").fetchall()
    by_key = {(row["method"], row["path"]): row for row in rows}
    customers = by_key[("GET", "/v1/customers/{id}")]
    assert customers["occurrences"] == 2
    query_keys = {item["key"] for item in json.loads(customers["query"])}
    assert query_keys == {"include"}

    # Secrets never reach the database in clear text.
    dump = json.dumps([dict(row) for row in rows])
    assert "live-demo-secret-token" not in dump
    assert "super-secret-value" not in dump
    assert "exec(" not in dump

    auth_header = next(h for h in json.loads(customers["headers"]) if h["key"] == "Authorization")
    assert auth_header["value"] == "Bearer ••••••••"
    assert auth_header["masked"] is True

    token_endpoint = by_key[("POST", "/v1/auth/token")]
    assert "super-secret-value" not in token_endpoint["body"]
    assert "client_secret=••••••••" in token_endpoint["body"]
    assert "client_credentials" in token_endpoint["body"]

    assert json.loads(customers["auth"])["scheme"] == "bearer"
    assert json.loads(by_key[("GET", "/v1/health")]["auth"])["scheme"] == "none"


def test_import_records_source_and_is_isolated(conn):
    first = import_example(conn, "sample.har")
    second = import_example(conn, "sample.har")
    assert first["source"]["id"] != second["source"]["id"]
    assert conn.execute("SELECT COUNT(*) FROM endpoints").fetchone()[0] == 16
    assert conn.execute("SELECT COUNT(*) FROM sources").fetchone()[0] == 2
