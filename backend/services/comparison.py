"""Structured comparison of two API responses (JSON-aware, text fallback)."""

from __future__ import annotations

import difflib
import json
from typing import Any

from backend.models.entities import DiffEntry
from backend.services.text import try_parse_json

MAX_DIFFS = 500
MAX_DEPTH = 40


def _kind_of(value: Any) -> str:
    if value is None:
        return "null"
    if isinstance(value, bool):
        return "boolean"
    if isinstance(value, (int, float)):
        return "number"
    if isinstance(value, str):
        return "string"
    if isinstance(value, list):
        return "array"
    if isinstance(value, dict):
        return "object"
    return type(value).__name__


def _same_type(left: Any, right: Any) -> bool:
    left_is_number = isinstance(left, (int, float)) and not isinstance(left, bool)
    right_is_number = isinstance(right, (int, float)) and not isinstance(right, bool)
    if left_is_number and right_is_number:
        return True
    return type(left) is type(right)


def _short(value: Any) -> Any:
    """Trim very large values embedded in diff entries."""
    try:
        text = json.dumps(value, ensure_ascii=False, default=str)
    except (TypeError, ValueError):
        return str(value)
    if len(text) > 600:
        return text[:599] + "…"
    return value


def _walk(left: Any, right: Any, path: str, diffs: list[DiffEntry], depth: int) -> None:
    if len(diffs) >= MAX_DIFFS:
        return
    if not _same_type(left, right):
        diffs.append(DiffEntry(path=path, kind="type_changed", left=_short(left), right=_short(right)))
        return
    if isinstance(left, dict) and isinstance(right, dict):
        for key in left:
            child = f"{path}.{key}"
            if key not in right:
                diffs.append(DiffEntry(path=child, kind="removed", left=_short(left[key]), right=None))
            else:
                _walk(left[key], right[key], child, diffs, depth + 1)
        for key in right:
            if key not in left:
                diffs.append(DiffEntry(path=f"{path}.{key}", kind="added", left=None, right=_short(right[key])))
        return
    if isinstance(left, list) and isinstance(right, list):
        for index in range(max(len(left), len(right))):
            child = f"{path}[{index}]"
            if index >= len(left):
                diffs.append(DiffEntry(path=child, kind="added", left=None, right=_short(right[index])))
            elif index >= len(right):
                diffs.append(DiffEntry(path=child, kind="removed", left=_short(left[index]), right=None))
            else:
                _walk(left[index], right[index], child, diffs, depth + 1)
        return
    if left != right:
        diffs.append(DiffEntry(path=path, kind="changed", left=_short(left), right=_short(right)))


def _summary(diffs: list[DiffEntry]) -> dict:
    counts = {"added": 0, "removed": 0, "changed": 0, "type_changed": 0}
    for diff in diffs:
        counts[diff.kind] = counts.get(diff.kind, 0) + 1
    return {"total": len(diffs), **counts}


def compare_documents(left_text: str, right_text: str) -> dict:
    """Compare two response bodies. JSON inputs get structural diffs; text gets a unified diff."""
    left_text = left_text or ""
    right_text = right_text or ""
    left_json = try_parse_json(left_text) if left_text.strip()[:1] in ("{", "[") else None
    right_json = try_parse_json(right_text) if right_text.strip()[:1] in ("{", "[") else None

    if left_json is not None and right_json is not None:
        diffs: list[DiffEntry] = []
        _walk(left_json, right_json, "$", diffs, 0)
        truncated = len(diffs) >= MAX_DIFFS
        return {
            "mode": "json",
            "identical": not diffs,
            "diffs": [diff.model_dump() for diff in diffs],
            "truncated": truncated,
            "summary": _summary(diffs),
            "left_type": _kind_of(left_json),
            "right_type": _kind_of(right_json),
            "unified_diff": "",
        }

    if left_text.strip() == right_text.strip():
        return {
            "mode": "text",
            "identical": True,
            "diffs": [],
            "truncated": False,
            "summary": {"total": 0, "added": 0, "removed": 0, "changed": 0, "type_changed": 0},
            "left_type": "text",
            "right_type": "text",
            "unified_diff": "",
        }

    diff_lines = list(
        difflib.unified_diff(
            left_text.splitlines(),
            right_text.splitlines(),
            fromfile="left (A)",
            tofile="right (B)",
            lineterm="",
            n=2,
        )
    )
    added = sum(1 for line in diff_lines if line.startswith("+") and not line.startswith("+++"))
    removed = sum(1 for line in diff_lines if line.startswith("-") and not line.startswith("---"))
    note = ""
    left_looks_json = left_text.strip()[:1] in ("{", "[")
    right_looks_json = right_text.strip()[:1] in ("{", "[")
    if (left_looks_json or right_looks_json) and (left_json is None or right_json is None):
        note = "At least one input is not valid JSON, so a line-based comparison was used."
    return {
        "mode": "text",
        "identical": False,
        "diffs": [],
        "truncated": False,
        "summary": {"total": added + removed, "added": added, "removed": removed, "changed": 0, "type_changed": 0},
        "left_type": "text",
        "right_type": "text",
        "unified_diff": "\n".join(diff_lines[:2000]),
        "note": note,
    }
