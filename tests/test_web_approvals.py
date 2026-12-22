import pytest
from fastapi.testclient import TestClient

from app import models as m
from app import store
from app.db import session_scope
from tests.test_web_auth import LAN, app, login  # noqa: F401


@pytest.fixture
def client(app):
    c = TestClient(app, client=LAN)
    login(c)
    return c


def _pending(app):
    with session_scope(app.state.engine) as s:
        t = store.create_task(s, "_approval_demo", {})
        store.set_status(s, t, m.WAITING_APPROVAL)
        t.pending_tool_use_id = "toolu_1"; s.add(t)
        a = store.create_approval(s, t.id, "toolu_1", "Send email to office", "Subject: PHCS\n<script>alert(1)</script>", {"to": "x"})
        return t.id, a.id


def test_page_escapes_preview(client, app):
    tid, aid = _pending(app)
    html = client.get(f"/approvals/{aid}").text
    assert "Send email to office" in html and "&lt;script&gt;" in html and "<script>alert" not in html


@pytest.mark.parametrize("decision,note,expected", [("approve", "", "APPROVED"), ("edit", "shorter", "EDIT REQUESTED: shorter"), ("reject", "no", "REJECTED: no")])
def test_decide(client, app, decision, note, expected):
    tid, aid = _pending(app)
    r = client.post(f"/approvals/{aid}/decide", data={"decision": decision, "edit_note": note}, follow_redirects=False)
    assert r.status_code == 303 and r.headers["location"] == f"/tasks/{tid}"
    with session_scope(app.state.engine) as s:
        a = store.get_approval(s, aid)
        assert a.status == ("rejected" if decision == "reject" else "approved") and a.edit_note == note
        t = store.get_task(s, tid)
        assert t.status == m.QUEUED and store.get_transcript(s, tid).pending_human == expected
    assert client.get(f"/approvals/{aid}", follow_redirects=False).status_code == 303  # decided → back to task


def test_bad_decision_and_missing(client, app):
    tid, aid = _pending(app)
    assert client.post(f"/approvals/{aid}/decide", data={"decision": "maybe"}, follow_redirects=False).status_code == 400
    assert client.get("/approvals/999").status_code == 404
    with session_scope(app.state.engine) as s:
        store.delete_task(s, tid, app.state.settings.uploads_dir)
    assert client.get(f"/approvals/{aid}").status_code == 404
