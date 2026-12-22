"""Message history per task, saved only at turn boundaries so it is always API-valid."""
from __future__ import annotations

import json

from sqlmodel import Session

from .. import models as m


def serialize_content(blocks) -> list[dict]:
    out = []
    for b in blocks:
        out.append(b.model_dump(mode="json", exclude_none=True) if hasattr(b, "model_dump") else dict(b))
    return out


def load(s: Session, task_id: int) -> tuple[list[dict], list[dict], str | None]:
    tr = s.get(m.Transcript, task_id)
    if tr is None:
        return [], [], None
    return json.loads(tr.messages or "[]"), json.loads(tr.pending_results or "[]"), tr.pending_human


def save(s: Session, task_id: int, messages: list[dict], pending_results=(), pending_human: str | None = None) -> None:
    tr = s.get(m.Transcript, task_id) or m.Transcript(task_id=task_id)
    tr.messages = json.dumps(messages)
    tr.pending_results = json.dumps(list(pending_results))
    tr.pending_human = pending_human
    tr.updated_at = m.utcnow()
    s.add(tr)
    s.flush()
