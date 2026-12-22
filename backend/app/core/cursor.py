from __future__ import annotations

import base64
import binascii
import json
from datetime import UTC, datetime
from uuid import UUID

from app.core.errors import AppError


def encode_timestamp_cursor(*, kind: str, timestamp: datetime, item_id: UUID) -> str:
    if timestamp.tzinfo is None or timestamp.utcoffset() is None:
        timestamp = timestamp.replace(tzinfo=UTC)
    payload = json.dumps(
        {
            "v": 1,
            "kind": kind,
            "timestamp": timestamp.isoformat(),
            "id": str(item_id),
        },
        separators=(",", ":"),
    ).encode("utf-8")
    return base64.urlsafe_b64encode(payload).rstrip(b"=").decode("ascii")


def decode_timestamp_cursor(cursor: str, *, kind: str) -> tuple[datetime, UUID]:
    try:
        padding = "=" * (-len(cursor) % 4)
        raw = base64.b64decode(cursor + padding, altchars=b"-_", validate=True)
        payload = json.loads(raw.decode("utf-8"))
        if (
            not isinstance(payload, dict)
            or payload.get("v") != 1
            or payload.get("kind") != kind
        ):
            raise ValueError
        timestamp = datetime.fromisoformat(payload["timestamp"])
        if timestamp.tzinfo is None or timestamp.utcoffset() is None:
            raise ValueError
        item_id = UUID(payload["id"])
    except (
        binascii.Error,
        UnicodeDecodeError,
        json.JSONDecodeError,
        KeyError,
        TypeError,
        ValueError,
    ) as exc:
        raise AppError(
            code="INVALID_CURSOR",
            message="The pagination cursor is invalid or unsupported.",
            status_code=422,
        ) from exc
    return timestamp, item_id
