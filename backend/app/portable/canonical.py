from __future__ import annotations

import json
from collections.abc import Mapping
from typing import Any


def canonical_json_bytes(value: Mapping[str, Any]) -> bytes:
    """Serialize signed JSON deterministically as UTF-8 without insignificant space."""

    return json.dumps(
        value,
        ensure_ascii=False,
        allow_nan=False,
        sort_keys=True,
        separators=(",", ":"),
    ).encode("utf-8")
