"""Postman collection import."""

from __future__ import annotations

import json

import pytest

from backend.core.errors import ParseError
from backend.services.importer import detect_kind
from backend.services.parsers.postman import parse_postman
from backend.tests.conftest import EXAMPLES


def test_parse_postman_collection(example):
    items = parse_postman(example("postman_collection.json"))
    assert len(items) == 4

    list_orders = next(item for item in items if item.name == "List orders")
    assert list_orders.method == "GET"
    assert list_orders.url == "https://orders.example.test/api/orders"
    assert [(q.key, q.value) for q in list_orders.query] == [("limit", "10"), ("status", "open")]
    assert list_orders.description == "Returns the most recent orders."
    assert list_orders.status_code == 200
    assert json.loads(list_orders.response_body)["orders"][0]["id"] == "ord_9001"
    assert list_orders.response_content_type == "application/json"
    assert list_orders.tag == "Orders"

    create = next(item for item in items if item.name == "Create order")
    assert create.method == "POST"
    assert create.url == "https://orders.example.test/api/orders"
    auth = next(h for h in create.headers if h.key == "Authorization")
    assert auth.value == "Bearer pm-demo-token"  # {{apiToken}} variable substituted
    assert create.body_type == "json"
    assert json.loads(create.body)["customer_id"] == "cust_1042"

    cancel = next(item for item in items if item.name == "Cancel order")
    assert cancel.method == "DELETE"
    assert cancel.url.endswith("/orders/ord_9001")  # {{orderId}} substituted
    assert any(h.key == "X-Api-Key" for h in cancel.headers)

    search = next(item for item in items if item.name == "Search orders (form)")
    assert search.body_type == "form"
    assert search.body == "query=status%3Aopen"  # disabled field skipped
    assert any(h.key == "Content-Type" and h.value == "application/x-www-form-urlencoded" for h in search.headers)


def test_disabled_items_and_headers_are_skipped():
    doc = {
        "info": {"name": "T", "schema": "https://schema.getpostman.com/json/collection/v2.1.0/collection.json"},
        "item": [
            {"name": "Disabled", "request": {"method": "GET", "url": "https://api.example.test/x"}, "disabled": True},
            {
                "name": "Mixed",
                "request": {
                    "method": "GET",
                    "url": "https://api.example.test/y",
                    "header": [
                        {"key": "X-Keep", "value": "1"},
                        {"key": "X-Drop", "value": "2", "disabled": True},
                    ],
                },
            },
        ],
    }
    items = parse_postman(json.dumps(doc))
    assert len(items) == 1
    assert [h.key for h in items[0].headers] == ["X-Keep"]


def test_apikey_auth_in_query():
    doc = {
        "info": {"name": "T", "schema": "https://schema.getpostman.com/json/collection/v2.1.0/collection.json"},
        "item": [
            {
                "name": "Keyed",
                "request": {
                    "method": "GET",
                    "url": {"raw": "https://api.example.test/items", "host": ["api", "example", "test"], "path": ["items"]},
                    "auth": {"type": "apikey", "apikey": [{"key": "key", "value": "k"}, {"key": "value", "value": "secret"}, {"key": "in", "value": "query"}]},
                },
            }
        ],
    }
    items = parse_postman(json.dumps(doc))
    assert [(q.key, q.value) for q in items[0].query] == [("k", "secret")]


@pytest.mark.parametrize(
    "content",
    [
        "not json",
        json.dumps({"info": {"name": "x"}}),
        json.dumps({"info": {"name": "x", "schema": "https://schema.getpostman.com/json/collection/v1.0.0/collection.json"}, "item": []}),
        json.dumps({"item": []}),
    ],
)
def test_invalid_postman_raises(content):
    with pytest.raises(ParseError):
        parse_postman(content)


def test_detect_kind_postman():
    content = (EXAMPLES / "postman_collection.json").read_text(encoding="utf-8")
    assert detect_kind("orders.json", content) == "postman"
    assert detect_kind("orders.postman_collection.json", content) == "postman"
