"""Standardized JSON response envelopes for Clear Air Window Backend."""

from __future__ import annotations

import math
from datetime import datetime
from typing import Any, Optional, Tuple

from bson import ObjectId
from flask import Response, jsonify


def serialize_value(value: Any) -> Any:
    """Convert MongoDB ObjectIds, datetimes, NaN/Inf, and nested structures to JSON-safe types."""
    if value is None or isinstance(value, (bool, int, str)):
        return value
    if isinstance(value, float):
        if math.isnan(value) or math.isinf(value):
            return None
        return value
    if isinstance(value, ObjectId):
        return str(value)
    if isinstance(value, datetime):
        return value.isoformat()
    if isinstance(value, dict):
        out = {}
        for k, v in value.items():
            key = "id" if k == "_id" else str(k)
            out[key] = serialize_value(v)
        return out
    if isinstance(value, (list, tuple)):
        return [serialize_value(v) for v in value]
    if hasattr(value, "item"):
        try:
            return serialize_value(value.item())
        except Exception:
            pass
    return str(value)


def success_response(
    message: str,
    data: Any = None,
    status_code: int = 200,
    meta: Optional[dict] = None,
) -> Tuple[Response, int]:
    body: dict[str, Any] = {
        "success": True,
        "message": message,
        "data": serialize_value(data) if data is not None else {},
    }
    if meta is not None:
        body["meta"] = serialize_value(meta)
    return jsonify(body), status_code


def error_response(
    message: str,
    error_code: str = "ERROR",
    status_code: int = 400,
    details: Any = None,
) -> Tuple[Response, int]:
    body: dict[str, Any] = {
        "success": False,
        "message": message,
        "error_code": error_code,
    }
    if details is not None:
        body["details"] = serialize_value(details)
    return jsonify(body), status_code
