"""Local application Kanban store, independent of profession or folder structure."""
from __future__ import annotations

from datetime import datetime
from pathlib import Path
from typing import Any

from vagaxcore.core.storage import locked, read_json, write_json

STATUSES = (
    "saved",
    "shortlisted",
    "applied",
    "interview",
    "offer",
    "rejected",
    "archived",
)

TEXT_FIELDS = ("title", "company", "url", "note", "deadline", "feedback", "applied_at", "folder", "origin", "referred_by")


class ApplicationStore:
    """Process-safe local JSON store for tracked applications."""

    def __init__(self, path: Path):
        self.path = Path(path)

    def all(self) -> dict[str, dict[str, Any]]:
        data = read_json(self.path, {})
        if not isinstance(data, dict):
            raise ValueError("Applications store must contain a JSON object")
        return data

    def get(self, job_id: str) -> dict[str, Any] | None:
        return self.all().get(job_id)

    def update(self, job_id: str, payload: dict[str, Any]) -> dict[str, Any]:
        if not isinstance(payload, dict) or payload.get("status") not in STATUSES:
            raise ValueError("Invalid application status")
        if not job_id or not isinstance(job_id, str) or len(job_id) > 512:
            raise ValueError("Invalid job identifier")
        for field in TEXT_FIELDS:
            if field in payload and payload[field] is not None:
                if not isinstance(payload[field], str) or len(payload[field]) > 10000:
                    raise ValueError(f"Invalid field: {field}")
        if "priority_evidence" in payload and payload["priority_evidence"] is not None:
            if not isinstance(payload["priority_evidence"], dict):
                raise ValueError("Invalid field: priority_evidence")

        with locked(self.path):
            entries = self.all()
            record = entries.get(job_id, {"job_id": job_id, "history": []})
            now = datetime.now().astimezone().isoformat(timespec="seconds")
            previous_status = record.get("status")
            new_status = payload["status"]
            if previous_status != new_status:
                history = list(record.get("history") or [])
                history.append({"status": new_status, "at": now})
                record["history"] = history
            for field in ("status", *TEXT_FIELDS):
                if field in payload and payload[field] is not None:
                    record[field] = payload[field]
            if new_status == "applied" and not record.get("applied_at"):
                record["applied_at"] = now[:10]
            if "priority_evidence" in payload and payload["priority_evidence"]:
                # Freeze application-time evidence once; do not overwrite later.
                record.setdefault("priority_evidence", payload["priority_evidence"])
            record["updated_at"] = now
            entries[job_id] = record
            write_json(self.path, entries)
            return record

    def remove(self, job_id: str) -> bool:
        """Delete one tracked application. Return whether it existed."""
        with locked(self.path):
            entries = self.all()
            if entries.pop(job_id, None) is None:
                return False
            write_json(self.path, entries)
            return True
