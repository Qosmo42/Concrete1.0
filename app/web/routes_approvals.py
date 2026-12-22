"""Approve / edit / reject what the agent wants to do."""
from __future__ import annotations

import json

from fastapi import APIRouter, Form, HTTPException, Request
from fastapi.responses import RedirectResponse

from .. import models as m
from .. import store
from ..db import session_scope
from .main import render

router = APIRouter()
DECISIONS = {"approve": ("approved", "APPROVED"), "edit": ("approved", "EDIT REQUESTED: {note}"), "reject": ("rejected", "REJECTED: {note}")}


def _load(s, approval_id: int):
    a = store.get_approval(s, approval_id)
    if a is None or store.get_task(s, a.task_id) is None:
        raise HTTPException(404)
    return a


@router.get("/approvals/{approval_id}")
def show(request: Request, approval_id: int):
    with session_scope(request.app.state.engine) as s:
        a = _load(s, approval_id)
        if a.status != "pending":
            return RedirectResponse(f"/tasks/{a.task_id}", status_code=303)
        return render(request, "approval.html", approval=a, payload=json.dumps(json.loads(a.payload or "{}"), indent=2))


@router.post("/approvals/{approval_id}/decide")
def decide(request: Request, approval_id: int, decision: str = Form(...), edit_note: str = Form("")):
    if decision not in DECISIONS:
        raise HTTPException(400, "unknown decision")
    status, template = DECISIONS[decision]
    with session_scope(request.app.state.engine) as s:
        a = _load(s, approval_id)
        task = store.get_task(s, a.task_id)
        if a.status == "pending" and task.status == m.WAITING_APPROVAL:
            store.decide_approval(s, a, status, edit_note.strip())
            store.post_human_reply(s, task, template.format(note=edit_note.strip()))
        task_id = task.id
    return RedirectResponse(f"/tasks/{task_id}", status_code=303)
