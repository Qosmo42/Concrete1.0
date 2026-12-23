"""Response comparison."""

from __future__ import annotations

import json

from backend.services.comparison import compare_documents
from backend.tests.conftest import EXAMPLES


def test_compare_identical_json():
    result = compare_documents('{"a": 1, "b": [1, 2]}', '{"b": [1, 2], "a": 1}')
    assert result["identical"] is True
    assert result["mode"] == "json"
    assert result["diffs"] == []
    assert result["summary"]["total"] == 0


def test_compare_detects_all_change_kinds(example):
    result = compare_documents(example("response-a.json"), example("response-b.json"))
    assert result["identical"] is False
    assert result["mode"] == "json"
    by_path = {diff["path"]: diff for diff in result["diffs"]}

    assert by_path["$.status"]["kind"] == "changed"
    assert by_path["$.status"]["left"] == "active" and by_path["$.status"]["right"] == "suspended"
    assert by_path["$.balance.amount"]["kind"] == "changed"
    assert by_path["$.tags[2]"]["kind"] == "added" and by_path["$.tags[2]"]["right"] == "churn-risk"
    assert by_path["$.legacy_id"]["kind"] == "removed" and by_path["$.legacy_id"]["left"] == "cust-1042"
    assert by_path["$.suspended_at"]["kind"] == "added"
    assert by_path["$.pagination.limit"]["kind"] == "changed"
    assert result["summary"] == {"total": 6, "added": 2, "removed": 1, "changed": 3, "type_changed": 0}


def test_compare_type_changes_and_nested_arrays():
    left = json.dumps({"id": 1, "flag": True, "items": [{"name": "a", "qty": 1}]})
    right = json.dumps({"id": "1", "flag": 1, "items": [{"name": "a", "qty": 2}, {"name": "b"}]})
    result = compare_documents(left, right)
    by_path = {diff["path"]: diff for diff in result["diffs"]}
    assert by_path["$.id"]["kind"] == "type_changed"
    assert by_path["$.flag"]["kind"] == "type_changed"  # booleans are not numbers
    assert by_path["$.items[0].qty"]["kind"] == "changed"
    assert by_path["$.items[1]"]["kind"] == "added"
    assert result["summary"]["type_changed"] == 2


def test_compare_text_fallback():
    same = compare_documents("line one\nline two", "line one\nline two")
    assert same["identical"] is True and same["mode"] == "text"

    result = compare_documents("<html>a</html>", "<html>b</html>")
    assert result["mode"] == "text"
    assert result["identical"] is False
    assert "-<html>a</html>" in result["unified_diff"]
    assert "+<html>b</html>" in result["unified_diff"]
    assert result["summary"]["added"] == 1 and result["summary"]["removed"] == 1

    mixed = compare_documents('{"a": 1}', "not json")
    assert mixed["mode"] == "text"
    assert "not valid JSON" in mixed["note"]


def test_compare_endpoint(client):
    response = client.post("/api/compare", json={"left": '{"a": 1}', "right": '{"a": 2}'})
    assert response.status_code == 200
    payload = response.json()
    assert payload["identical"] is False
    assert payload["diffs"][0]["path"] == "$.a"
