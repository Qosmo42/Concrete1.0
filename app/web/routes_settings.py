"""Availability, household members, plan facts, contacts."""
from __future__ import annotations

from fastapi import APIRouter, Form, HTTPException, Request
from fastapi.responses import RedirectResponse

from .. import models as m
from .. import store
from ..db import session_scope
from .main import render

router = APIRouter()
TRUE_VALUES = ("1", "on", "true", "yes")


def _back() -> RedirectResponse:
    return RedirectResponse("/settings", status_code=303)


@router.get("/settings")
def page(request: Request):
    with session_scope(request.app.state.engine) as s:
        return render(request, "settings.html", availability=store.get_availability(s), members=store.members(s),
                      facts=store.plan_facts(s), contacts=store.contacts(s))


@router.post("/settings/availability")
def availability(request: Request, state: str = Form(...), phone: str = Form(""), until: str = Form("")):
    if state not in ("available", "busy"):
        raise HTTPException(400, "state must be available or busy")
    until_ts = None
    if until.strip():
        try:
            hh, mm = (int(x) for x in until.strip().split(":"))
            until_ts = m.utcnow().replace(hour=hh, minute=mm, second=0, microsecond=0)
        except ValueError:
            raise HTTPException(400, "until must be HH:MM")
    with session_scope(request.app.state.engine) as s:
        store.set_availability(s, state, phone.strip(), until_ts)
    return _back()


@router.post("/settings/members")
def member(request: Request, id: str = Form(""), name: str = Form(...), dob: str = Form(""), member_id: str = Form(""),
           group_id: str = Form(""), phone: str = Form(""), is_primary: str | None = Form(None)):
    if not name.strip():
        raise HTTPException(400, "name required")
    fields = dict(name=name.strip(), dob=dob.strip(), member_id=member_id.strip(), group_id=group_id.strip(), phone=phone.strip())
    if id.strip():
        fields["id"] = int(id)
    # Absent on an update means "leave unchanged" (a browser omits unchecked checkboxes); new members default to False.
    if is_primary is not None or not id.strip():
        fields["is_primary"] = (is_primary or "").lower() in TRUE_VALUES
    with session_scope(request.app.state.engine) as s:
        store.save_member(s, **fields)
    return _back()


@router.post("/settings/plan_facts")
def plan_fact(request: Request, key: str = Form(...), value: str = Form(""), source: str = Form("")):
    key = key.strip().lower().replace(" ", "_")
    if not key:
        raise HTTPException(400, "key required")
    with session_scope(request.app.state.engine) as s:
        store.set_plan_fact(s, key, value.strip(), source.strip())
    return _back()


@router.post("/settings/plan_facts/delete")
def plan_fact_delete(request: Request, key: str = Form(...)):
    with session_scope(request.app.state.engine) as s:
        store.delete_plan_fact(s, key)
    return _back()
