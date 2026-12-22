"""Inbox, new task, task detail and its actions."""
from __future__ import annotations

import json
import re
from pathlib import Path

from fastapi import APIRouter, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse, RedirectResponse, Response

from .. import models as m
from .. import store
from ..db import session_scope
from ..masking import mask, redact_values
from .main import STATUS_LABEL, render

router = APIRouter()
MAGIC = [(b"\x89PNG", "image/png"), (b"\xff\xd8\xff", "image/jpeg"), (b"GIF8", "image/gif"), (b"%PDF", "application/pdf")]
EXT = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif", ".pdf": "application/pdf"}
MAX_UPLOAD = 25 * 1024 * 1024
# Matches both plain JSON and JSON-escaped-inside-JSON (tool results are stored as strings in step payloads).
SENSITIVE = re.compile(r'(\\?"(?:member_id|dob|group_id)\\?":\s*\\?")([^"\\]+)(\\?")')


def sniff(data: bytes, filename: str) -> str:
    for sig, mime in MAGIC:
        if data.startswith(sig):
            return mime
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return EXT.get(Path(filename).suffix.lower(), "application/octet-stream")


def redact(text: str, values=()) -> str:
    text = SENSITIVE.sub(lambda mo: mo.group(1) + mask(mo.group(2)) + mo.group(3), text)
    return redact_values(text, values)


def sensitive_values(s) -> list[str]:
    """Member ids, DOBs and group ids: masked everywhere outside Settings (spec §8)."""
    out = []
    for mem in store.members(s):
        out += [mem.member_id, mem.dob, mem.group_id]
    return [v for v in out if v]


def one_liner(task: m.Task, last_step: m.Step | None) -> str:
    if task.status == m.WAITING_HUMAN and last_step is not None and last_step.type == "handoff":
        return json.loads(last_step.payload).get("what_i_need", STATUS_LABEL[task.status])
    if task.status == m.DONE and task.result:
        res = json.loads(task.result)
        return {"yes": "✅ In network", "no": "❌ Not in network", "unclear": "⚠️ Unclear"}.get(res.get("verdict"), res.get("summary", "Done"))
    return STATUS_LABEL.get(task.status, task.status)


def subject_of(task: m.Task) -> str:
    inp = json.loads(task.input or "{}")
    return (inp.get("provider_name") or inp.get("text") or task.kind)[:80]


def _task_or_404(s, task_id: int) -> m.Task:
    t = store.get_task(s, task_id)
    if t is None:
        raise HTTPException(404)
    return t


@router.get("/")
def inbox(request: Request):
    with session_scope(request.app.state.engine) as s:
        values = sensitive_values(s)
        rows = []
        for t in store.list_tasks(s):
            steps = store.steps_for(s, t.id)
            rows.append({"task": t, "subject": redact_values(subject_of(t), values),
                         "line": redact_values(one_liner(t, steps[-1] if steps else None), values)})
        needs = [r for r in rows if r["task"].status in m.NEEDS_YOU_STATUSES]
        active = [r for r in rows if r["task"].status in (m.QUEUED, m.RUNNING)]
        done = [r for r in rows if r["task"].status not in m.ACTIVE_STATUSES]
        return render(request, "inbox.html", needs=needs, active=active, done=done)


@router.get("/tasks/new")
def new_form(request: Request):
    kinds = [k for k in m.KINDS if not k.startswith("_") or request.app.state.settings.debug]
    return render(request, "task_new.html", kinds=kinds)


@router.post("/tasks")
async def create(request: Request, text: str = Form(""), kind: str = Form("generic"), provider_name: str = Form(""),
                 specialty: str = Form(""), city: str = Form(""), files: list[UploadFile] = File(default=[])):
    if kind not in m.KINDS:
        raise HTTPException(400, "unknown kind")
    if not text.strip() and not provider_name.strip() and kind != "_approval_demo":
        raise HTTPException(400, "say what you need")
    settings = request.app.state.settings
    payload = {"text": text.strip()}
    if kind == "verify_provider":
        payload.update(provider_name=provider_name.strip(), specialty=specialty.strip(), city=city.strip())
    with session_scope(request.app.state.engine) as s:
        t = store.create_task(s, kind, payload)
        for n, f in enumerate(files or [], start=1):
            data = await f.read()
            if not data:
                continue
            if len(data) > MAX_UPLOAD:
                raise HTTPException(413, "file too large")
            mime = sniff(data, f.filename or "")
            dest = settings.uploads_dir / str(t.id)
            dest.mkdir(parents=True, exist_ok=True)
            path = dest / f"{n}{Path(f.filename or '').suffix.lower() or '.bin'}"
            path.write_bytes(data)
            store.add_upload(s, t.id, str(path), mime, f.filename or path.name)
        task_id = t.id
    return RedirectResponse(f"/tasks/{task_id}", status_code=303)


@router.get("/tasks/{task_id}")
def detail(request: Request, task_id: int):
    with session_scope(request.app.state.engine) as s:
        t = _task_or_404(s, task_id)
        values = sensitive_values(s)
        steps = [{"step": st, "payload": redact(st.payload, values)} for st in store.steps_for(s, task_id)]
        evidence = store.evidence_for(s, task_id)
        for e in evidence:
            e.claim, e.quote, e.source_detail = (redact_values(x, values) for x in (e.claim, e.quote, e.source_detail))
        uploads = store.uploads_for(s, task_id)
        approval = next((a for a in store.pending_approvals(s) if a.task_id == task_id), None)
        handoff = next((json.loads(x["step"].payload) for x in reversed(steps) if x["step"].type == "handoff"), None)
        if handoff:
            handoff = {k: redact_values(str(v), values) for k, v in handoff.items()}
        result = json.loads(t.result) if t.result else None
        if result and result.get("summary"):
            result["summary"] = redact_values(result["summary"], values)
        s.expunge_all()  # redacted copies must never be flushed back
        return render(request, "task_detail.html", task=t, steps=steps, evidence=evidence, uploads=uploads, approval=approval,
                      handoff=handoff, result=result, active=t.status in m.ACTIVE_STATUSES,
                      can_reply=t.status in (m.WAITING_HUMAN, m.DONE, m.FAILED, m.CANCELLED))


@router.post("/tasks/{task_id}/reply")
def reply(request: Request, task_id: int, text: str = Form(...)):
    with session_scope(request.app.state.engine) as s:
        t = _task_or_404(s, task_id)
        if t.status not in (m.WAITING_HUMAN, m.DONE, m.FAILED, m.CANCELLED):
            raise HTTPException(409, "task is busy")
        store.post_human_reply(s, t, text.strip())
    return RedirectResponse(f"/tasks/{task_id}", status_code=303)


@router.post("/tasks/{task_id}/cancel")
def cancel(request: Request, task_id: int):
    with session_scope(request.app.state.engine) as s:
        t = _task_or_404(s, task_id)
        store.cancel_task(s, t)
    return RedirectResponse(f"/tasks/{task_id}", status_code=303)


@router.post("/tasks/{task_id}/done")
def mark_done(request: Request, task_id: int):
    with session_scope(request.app.state.engine) as s:
        t = _task_or_404(s, task_id)
        if t.status in m.ACTIVE_STATUSES:
            for a in store.pending_approvals(s):
                if a.task_id == task_id:
                    store.decide_approval(s, a, "rejected", "marked done by Partner")
            store.set_status(s, t, m.DONE)
    return RedirectResponse(f"/tasks/{task_id}", status_code=303)


@router.post("/tasks/{task_id}/approve_all")
def approve_all(request: Request, task_id: int):
    with session_scope(request.app.state.engine) as s:
        t = _task_or_404(s, task_id)
        t.approve_all = not t.approve_all
        s.add(t)
    return RedirectResponse(f"/tasks/{task_id}", status_code=303)


@router.post("/tasks/{task_id}/delete")
def delete(request: Request, task_id: int):
    with session_scope(request.app.state.engine) as s:
        _task_or_404(s, task_id)
        store.delete_task(s, task_id, request.app.state.settings.uploads_dir)
    return RedirectResponse("/", status_code=303)


@router.get("/uploads/{upload_id}")
def upload(request: Request, upload_id: int):
    with session_scope(request.app.state.engine) as s:
        u = s.get(m.Upload, upload_id)
        if u is None or not Path(u.path).exists():
            return Response(status_code=404)
        return FileResponse(u.path, media_type=u.mime, filename=u.original_name)
