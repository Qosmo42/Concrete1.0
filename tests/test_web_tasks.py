import json
from pathlib import Path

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


def test_inbox_sections_and_one_liners(client, app):
    engine = app.state.engine
    with session_scope(engine) as s:
        t1 = store.create_task(s, "verify_provider", {"provider_name": "Dr Patel"})
        store.set_status(s, t1, m.WAITING_HUMAN)
        store.add_step(s, t1.id, "handoff", {"what_i_need": "Call the office", "script": ""})
        t2 = store.create_task(s, "generic", {"text": "Claim question"})
    html = client.get("/").text
    assert "Needs you" in html and "Call the office" in html and "Claim question" in html
    assert html.index("Dr Patel") < html.index("Claim question")


def test_new_task_with_uploads(client, app, settings):
    r = client.post("/tasks", data={"text": "Is Dr Patel covered?", "kind": "verify_provider", "provider_name": "Anjali Patel", "specialty": "", "city": "Sunnyvale"},
                    files=[("files", ("card.png", b"\x89PNG\r\n\x1a\nxxxx", "image/png")), ("files", ("x.heic", b"garbage", "application/octet-stream"))],
                    follow_redirects=False)
    assert r.status_code == 303
    tid = int(r.headers["location"].rsplit("/", 1)[1])
    with session_scope(app.state.engine) as s:
        t = store.get_task(s, tid)
        assert t.kind == "verify_provider" and json.loads(t.input) == {"text": "Is Dr Patel covered?", "provider_name": "Anjali Patel", "specialty": "", "city": "Sunnyvale"}
        ups = store.uploads_for(s, tid)
        assert [u.mime for u in ups] == ["image/png", "application/octet-stream"]
        assert all(settings.uploads_dir.resolve() in Path(u.path).resolve().parents for u in ups)
    page = client.get(f"/tasks/{tid}")
    assert page.status_code == 200 and "card.png" in page.text and 'http-equiv="refresh"' in page.text
    assert client.get(f"/uploads/{ups[0].id}").content.startswith(b"\x89PNG")


def test_new_task_rejects_bad_kind_and_empty(client):
    assert client.post("/tasks", data={"text": "", "kind": "generic"}, follow_redirects=False).status_code == 400
    assert client.post("/tasks", data={"text": "x", "kind": "evil"}, follow_redirects=False).status_code == 400


def test_detail_shows_verdict_evidence_and_masks(client, app):
    with session_scope(app.state.engine) as s:
        t = store.create_task(s, "verify_provider", {"provider_name": "Dr Patel"})
        store.add_evidence(s, t.id, "Dr Patel in PHCS", "yes", "phcs_directory", "multiplan.com", "Listed as participating", "2026-10-02")
        store.add_step(s, t.id, "tool_result", {"name": "get_member", "content": json.dumps({"member_id": "MEM123456"})})
        t.result = json.dumps({"summary": "In network.", "verdict": "yes"}); store.set_status(s, t, m.DONE)
        tid = t.id
    html = client.get(f"/tasks/{tid}").text
    assert "In network" in html and "Listed as participating" in html and "multiplan.com" in html
    assert 'http-equiv="refresh"' not in html
    assert "MEM123456" not in html and "3456" in html  # masked in the step timeline


def test_actions(client, app):
    with session_scope(app.state.engine) as s:
        t = store.create_task(s, "generic", {"text": "hi"}); store.set_status(s, t, m.WAITING_HUMAN); tid = t.id
    assert client.post(f"/tasks/{tid}/reply", data={"text": "done it"}, follow_redirects=False).status_code == 303
    with session_scope(app.state.engine) as s:
        t = store.get_task(s, tid)
        assert t.status == m.QUEUED and store.get_transcript(s, tid).pending_human == "done it"
    assert client.post(f"/tasks/{tid}/reply", data={"text": "again"}, follow_redirects=False).status_code == 409  # queued: not accepting replies
    client.post(f"/tasks/{tid}/approve_all", follow_redirects=False)
    client.post(f"/tasks/{tid}/cancel", follow_redirects=False)
    with session_scope(app.state.engine) as s:
        t = store.get_task(s, tid)
        assert t.approve_all is True and t.status == m.CANCELLED
    assert client.post(f"/tasks/{tid}/delete", follow_redirects=False).headers["location"] == "/"
    assert client.get(f"/tasks/{tid}").status_code == 404


def test_mark_done_and_decide_ignore_incompatible_states(client, app):
    with session_scope(app.state.engine) as s:
        t = store.create_task(s, "generic", {"text": "hi"}); store.set_status(s, t, m.CANCELLED); tid = t.id
        a = store.create_approval(s, tid, "tu", "x", "", {}); aid = a.id
    client.post(f"/tasks/{tid}/done", follow_redirects=False)
    r = client.post(f"/approvals/{aid}/decide", data={"decision": "approve"}, follow_redirects=False)
    assert r.status_code == 303
    with session_scope(app.state.engine) as s:
        t = store.get_task(s, tid)
        assert t.status == m.CANCELLED  # neither action resurrected a cancelled task
        assert store.get_transcript(s, tid) is None


def test_member_values_masked_in_free_text(client, app):
    with session_scope(app.state.engine) as s:
        store.save_member(s, name="Partner", dob="1985-06-15", member_id="MEM123456", group_id="G777", is_primary=True)
        t = store.create_task(s, "verify_provider", {"provider_name": "Dr Patel"})
        store.set_status(s, t, m.WAITING_HUMAN)
        store.add_step(s, t.id, "thought", {"text": "Her member id is MEM123456 and DOB 1985-06-15."})
        store.add_step(s, t.id, "handoff", {"what_i_need": "Call the office with MEM123456", "script": "Say: member MEM123456, group G777, DOB 1985-06-15"})
        tid = t.id
    for html in (client.get(f"/tasks/{tid}").text, client.get("/").text):
        assert "MEM123456" not in html and "1985-06-15" not in html and "G777" not in html
    assert "3456" in client.get(f"/tasks/{tid}").text  # masked, not removed
    assert "MEM123456" in client.get("/settings").text  # the one place it is shown in full
