"""Progress reporting for the control room. Kept in settings.jobs (a short list), so no extra table is needed."""
import time, uuid
from datetime import datetime, timezone
from common import log

KEEP = 12


def _now():
    return datetime.now(timezone.utc).isoformat()


class Jobs:
    def __init__(self, db):
        self.db = db

    def _load(self):
        rows = self.db.select("settings", "select=value&key=eq.jobs")
        return rows[0]["value"] if rows else []

    def _save(self, jobs):
        self.db.upsert("settings", [{"key": "jobs", "value": jobs[:KEEP]}], "key")

    def start(self, kind, label, stage="Starting", progress=2, eta_s=None):
        jid = uuid.uuid4().hex[:8]
        try:
            self._start(jid, kind, label, stage, progress, eta_s)
        except Exception as e:
            log("progress start skipped:", e)
        return jid

    def _start(self, jid, kind, label, stage, progress, eta_s):
        jobs = [j for j in self._load()]
        jobs.insert(0, {"id": jid, "kind": kind, "label": label, "stage": stage, "progress": progress,
                        "state": "running", "started_at": _now(), "updated_at": _now(), "eta_s": eta_s})
        self._save(jobs)

    def update(self, jid, stage=None, progress=None, state=None, detail=None):
        try:
            self._update(jid, stage, progress, state, detail)
        except Exception as e:          # progress is nice to have; a network blip must never stop the real work
            log("progress update skipped:", e)

    def _update(self, jid, stage, progress, state, detail):
        jobs = self._load()
        for j in jobs:
            if j["id"] == jid:
                if stage is not None: j["stage"] = stage
                if progress is not None: j["progress"] = max(0, min(100, round(progress)))
                if state is not None: j["state"] = state
                if detail is not None: j["detail"] = str(detail)[:300]
                j["updated_at"] = _now()
                if state in ("done", "failed"):
                    j["finished_at"] = _now()
        try:
            self._save(jobs)
        except Exception as e:          # progress is nice to have; never break the real work
            log("progress update failed:", e)

    def done(self, jid, stage="Done"):
        self.update(jid, stage=stage, progress=100, state="done")

    def fail(self, jid, why):
        self.update(jid, stage="Failed", state="failed", detail=why)
