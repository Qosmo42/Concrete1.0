"""Every database operation lives here; web and worker never write SQL elsewhere."""
from __future__ import annotations

import json
import os
from datetime import datetime, timedelta
from pathlib import Path

from sqlalchemy import func
from sqlmodel import Session, col, delete, select

from . import models as m


def _touch(task: m.Task) -> None:
    task.updated_at = m.utcnow()


# -- tasks -------------------------------------------------------------------

def create_task(s: Session, kind: str, input: dict, parent_task_id: int | None = None) -> m.Task:
    t = m.Task(kind=kind, input=json.dumps(input), parent_task_id=parent_task_id)
    s.add(t)
    s.flush()
    return t


def get_task(s: Session, task_id: int) -> m.Task | None:
    return s.get(m.Task, task_id)


def claim_next(s: Session) -> m.Task | None:
    t = s.exec(select(m.Task).where(m.Task.status == m.QUEUED).order_by(m.Task.id)).first()
    if t is None:
        return None
    t.status = m.RUNNING
    _touch(t)
    s.add(t)
    s.flush()
    return t


def set_status(s: Session, task: m.Task, status: str) -> None:
    task.status = status
    _touch(task)
    s.add(task)
    s.flush()


def cancel_task(s: Session, task: m.Task) -> bool:
    """Cancel an active task and reject anything waiting on Partner. Returns False if not active."""
    if task.status not in m.ACTIVE_STATUSES:
        return False
    for a in pending_approvals(s):
        if a.task_id == task.id:
            decide_approval(s, a, "rejected", "task cancelled")
    set_status(s, task, m.CANCELLED)
    return True


def list_tasks(s: Session) -> list[m.Task]:
    rows = s.exec(select(m.Task).order_by(col(m.Task.updated_at).desc())).all()
    needs = [t for t in rows if t.status in m.NEEDS_YOU_STATUSES]
    active = [t for t in rows if t.status in (m.QUEUED, m.RUNNING)]
    rest = [t for t in rows if t.status not in m.ACTIVE_STATUSES][:20]
    return needs + active + rest


def heartbeat(s: Session) -> None:
    hb = s.get(m.WorkerHeartbeat, 1) or m.WorkerHeartbeat(id=1)
    hb.at = m.utcnow()
    s.add(hb)


def requeue_all_running(s: Session) -> int:
    """Worker startup: there is exactly one worker, so every `running` task is an orphan."""
    orphans = s.exec(select(m.Task).where(m.Task.status == m.RUNNING)).all()
    for t in orphans:
        add_step(s, t.id, "system", {"text": "Worker restarted mid-run; task requeued."})
        set_status(s, t, m.QUEUED)
    return len(orphans)


def reset_stale_running(s: Session, minutes: int) -> int:
    cutoff = m.utcnow() - timedelta(minutes=minutes)
    stale = s.exec(select(m.Task).where(m.Task.status == m.RUNNING, m.Task.updated_at < cutoff)).all()
    for t in stale:
        add_step(s, t.id, "system", {"text": "Worker restarted mid-run; task requeued."})
        set_status(s, t, m.QUEUED)
    return len(stale)


# -- steps / evidence --------------------------------------------------------

def add_step(s: Session, task_id: int, type: str, payload: dict) -> m.Step:
    seq = len(s.exec(select(m.Step.id).where(m.Step.task_id == task_id)).all()) + 1
    st = m.Step(task_id=task_id, seq=seq, type=type, payload=json.dumps(payload, default=str))
    s.add(st)
    s.flush()
    return st


def steps_for(s: Session, task_id: int) -> list[m.Step]:
    return s.exec(select(m.Step).where(m.Step.task_id == task_id).order_by(m.Step.seq)).all()


def add_evidence(s: Session, task_id: int, claim: str, verdict: str, source_kind: str,
                 source_detail: str, quote: str, observed_at: str) -> m.Evidence:
    e = m.Evidence(task_id=task_id, claim=claim, verdict=verdict, source_kind=source_kind,
                   source_detail=source_detail, quote=quote, observed_at=observed_at)
    s.add(e)
    add_step(s, task_id, "evidence", {"claim": claim, "verdict": verdict, "source_kind": source_kind})
    s.flush()
    return e


def evidence_for(s: Session, task_id: int) -> list[m.Evidence]:
    return s.exec(select(m.Evidence).where(m.Evidence.task_id == task_id).order_by(m.Evidence.id)).all()


def has_evidence(s: Session, task_id: int) -> bool:
    return s.exec(select(m.Evidence.id).where(m.Evidence.task_id == task_id)).first() is not None


# -- approvals / human replies ----------------------------------------------

def create_approval(s: Session, task_id: int, tool_use_id: str, action: str, preview: str, payload: dict) -> m.Approval:
    a = m.Approval(task_id=task_id, tool_use_id=tool_use_id, action=action, preview=preview, payload=json.dumps(payload))
    s.add(a)
    s.flush()
    return a


def get_approval(s: Session, approval_id: int) -> m.Approval | None:
    return s.get(m.Approval, approval_id)


def decide_approval(s: Session, approval: m.Approval, status: str, edit_note: str = "") -> None:
    approval.status = status
    approval.edit_note = edit_note
    approval.decided_at = m.utcnow()
    s.add(approval)
    s.flush()


def pending_approvals(s: Session) -> list[m.Approval]:
    return s.exec(select(m.Approval).where(m.Approval.status == "pending").order_by(m.Approval.id)).all()


def get_transcript(s: Session, task_id: int) -> m.Transcript | None:
    return s.get(m.Transcript, task_id)


def post_human_reply(s: Session, task: m.Task, text: str, human: bool = True) -> None:
    """Queue the task with a reply. A real human reply resets the resume cap; automatic replies
    (approve-everything) do not, so a runaway auto-approval loop still hits the cap."""
    tr = get_transcript(s, task.id) or m.Transcript(task_id=task.id)
    tr.pending_human = text
    tr.updated_at = m.utcnow()
    s.add(tr)
    add_step(s, task.id, "human_reply", {"text": text})
    if human:
        task.run_count = 0
    set_status(s, task, m.QUEUED)


def delete_task(s: Session, task_id: int, uploads_dir: Path) -> None:
    for u in uploads_for(s, task_id):
        p = Path(u.path)
        if p.exists() and uploads_dir.resolve() in p.resolve().parents:
            os.remove(p)
    for table in (m.Step, m.Evidence, m.Approval, m.Upload, m.Transcript):
        s.exec(delete(table).where(table.task_id == task_id))
    t = get_task(s, task_id)
    if t is not None:
        s.delete(t)
    s.flush()


# -- plan facts / members / contacts / availability --------------------------

def plan_facts(s: Session) -> list[m.PlanFact]:
    return s.exec(select(m.PlanFact).order_by(m.PlanFact.key)).all()


def set_plan_fact(s: Session, key: str, value: str, source: str) -> m.PlanFact:
    f = s.get(m.PlanFact, key) or m.PlanFact(key=key)
    f.value, f.source, f.updated_at = value, source, m.utcnow()
    s.add(f)
    s.flush()
    return f


def delete_plan_fact(s: Session, key: str) -> None:
    f = s.get(m.PlanFact, key)
    if f is not None:
        s.delete(f)
        s.flush()


def members(s: Session) -> list[m.HouseholdMember]:
    return s.exec(select(m.HouseholdMember).order_by(col(m.HouseholdMember.is_primary).desc(), m.HouseholdMember.id)).all()


def get_member(s: Session, name_or_primary: str) -> m.HouseholdMember | None:
    if name_or_primary.lower() == "primary":
        return s.exec(select(m.HouseholdMember).where(m.HouseholdMember.is_primary == True)).first()  # noqa: E712
    for mem in members(s):
        if mem.name.lower() == name_or_primary.lower():
            return mem
    return None


def save_member(s: Session, **fields) -> m.HouseholdMember:
    member_id = fields.pop("id", None)
    mem = s.get(m.HouseholdMember, member_id) if member_id else m.HouseholdMember(name=fields["name"])
    for k, v in fields.items():
        setattr(mem, k, v)
    if mem.is_primary:
        for other in members(s):
            if other is not mem and other.is_primary:
                other.is_primary = False
                s.add(other)
    s.add(mem)
    s.flush()
    return mem


def contacts(s: Session) -> list[m.Contact]:
    return s.exec(select(m.Contact).order_by(m.Contact.name)).all()


def find_contact(s: Session, query: str) -> list[m.Contact]:
    q = f"%{query.lower()}%"
    return s.exec(select(m.Contact).where(func.lower(m.Contact.name).like(q) | (m.Contact.npi == query))).all()


def upsert_contact(s: Session, fields: dict) -> m.Contact:
    c = None
    if fields.get("npi"):
        c = s.exec(select(m.Contact).where(m.Contact.npi == fields["npi"])).first()
    if c is None and fields.get("name"):
        c = s.exec(select(m.Contact).where(m.Contact.name == fields["name"])).first()
    if c is None:
        c = m.Contact(name=fields.get("name", "unknown"))
    for k, v in fields.items():
        if k != "id" and v not in (None, "") and hasattr(c, k):
            setattr(c, k, v)
    c.updated_at = m.utcnow()
    s.add(c)
    s.flush()
    return c


def get_availability(s: Session) -> m.Availability:
    a = s.get(m.Availability, 1)
    if a is None:
        a = m.Availability(id=1)
        s.add(a)
        s.flush()
    return a


def set_availability(s: Session, state: str, phone: str, until_ts: datetime | None) -> m.Availability:
    a = get_availability(s)
    a.state, a.phone, a.until_ts, a.updated_at = state, phone, until_ts, m.utcnow()
    s.add(a)
    s.flush()
    return a


# -- uploads -----------------------------------------------------------------

def add_upload(s: Session, task_id: int, path: str, mime: str, original_name: str) -> m.Upload:
    u = m.Upload(task_id=task_id, path=path, mime=mime, original_name=original_name)
    s.add(u)
    s.flush()
    return u


def uploads_for(s: Session, task_id: int) -> list[m.Upload]:
    return s.exec(select(m.Upload).where(m.Upload.task_id == task_id)).all()
