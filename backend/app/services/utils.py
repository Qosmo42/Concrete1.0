from __future__ import annotations

import hashlib
import json
from enum import Enum
from typing import Any
from uuid import UUID

from pydantic import BaseModel

_PLAINTEXT_KEYS = {
    "answer",
    "content",
    "document",
    "prompt",
    "question",
    "raw_text",
    "text",
    "transcript",
}


def _json_default(value: object) -> object:
    if isinstance(value, BaseModel):
        return value.model_dump(mode="json")
    if isinstance(value, Enum):
        return value.value
    if isinstance(value, UUID):
        return str(value)
    raise TypeError(f"cannot serialize {type(value)!r}")


def canonical_sha256(value: Any) -> str:
    encoded = json.dumps(
        value,
        default=_json_default,
        ensure_ascii=False,
        sort_keys=True,
        separators=(",", ":"),
    ).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()


def text_sha256(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def contains_plaintext_field(value: Any) -> bool:
    if isinstance(value, dict):
        for key, nested in value.items():
            if str(key).lower() in _PLAINTEXT_KEYS:
                return True
            if contains_plaintext_field(nested):
                return True
    elif isinstance(value, list):
        return any(contains_plaintext_field(item) for item in value)
    return False
