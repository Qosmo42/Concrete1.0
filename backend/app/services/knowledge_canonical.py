from __future__ import annotations

import hashlib
import json
from datetime import UTC, datetime

from app.models.enums import AnalysisCandidateCategory

CANONICAL_KNOWLEDGE_SCHEMA_VERSION = "knowledge-object-index-v1"
LOCAL_LEXICAL_INDEX_MODEL = "local-lexical-v1"


def _canonical_text(value: str) -> str:
    return value.replace("\r\n", "\n").replace("\r", "\n")


def _canonical_due_at(value: datetime | None) -> str | None:
    if value is None:
        return None
    if value.tzinfo is None:
        value = value.replace(tzinfo=UTC)
    normalized = value.astimezone(UTC)
    return normalized.isoformat(timespec="microseconds").replace("+00:00", "Z")


def canonicalize_knowledge_object(
    *,
    object_type: AnalysisCandidateCategory | str,
    title: str,
    content: str,
    owner: str | None,
    due_at: datetime | None,
) -> str:
    payload = {
        "schema_version": CANONICAL_KNOWLEDGE_SCHEMA_VERSION,
        "object_type": (
            object_type.value
            if isinstance(object_type, AnalysisCandidateCategory)
            else str(object_type)
        ),
        "title": _canonical_text(title),
        "content": _canonical_text(content),
        "owner": _canonical_text(owner) if owner is not None else None,
        "due_at": _canonical_due_at(due_at),
    }
    return json.dumps(
        payload,
        ensure_ascii=False,
        sort_keys=True,
        separators=(",", ":"),
    )


def knowledge_object_content_hash(normalized_text: str) -> str:
    return hashlib.sha256(normalized_text.encode("utf-8")).hexdigest()
