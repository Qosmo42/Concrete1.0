import json
from datetime import timedelta

import pytest

from app import models, store
from app.db import init_db, make_engine, session_scope


@pytest.fixture
def engine(settings):
    e = make_engine(settings.db_path)
    init_db(e)
    return e


def test_create_claim_and_status(engine):
    with session_scope(engine) as s:
        t = store.create_task(s, "generic", {"text": "hi"})
        assert json.loads(t.input) == {"text": "hi"}
    with session_scope(engine) as s:
        c = store.claim_next(s)
        assert c.id == t.id and c.status == models.RUNNING
        assert store.claim_next(s) is None


def test_steps_sequence_and_evidence(engine):
    with session_scope(engine) as s:
        t = store.create_task(s, "generic", {})
        store.add_step(s, t.id, "thought", {"text": "a"})
        store.add_step(s, t.id, "tool_call", {"name": "x"})
        assert [st.seq for st in store.steps_for(s, t.id)] == [1, 2]
        assert not store.has_evidence(s, t.id)
        store.add_evidence(s, t.id, "Dr X in PHCS", "yes", "phcs_directory", "multiplan.com", "listed", "2026-10-02")
        assert store.has_evidence(s, t.id)


def test_approval_roundtrip_and_human_reply(engine):
    with session_scope(engine) as s:
        t = store.create_task(s, "_approval_demo", {})
        store.set_status(s, t, models.WAITING_APPROVAL)
        a = store.create_approval(s, t.id, "toolu_1", "send email", "<p>hi</p>", {"to": "x"})
        assert [p.id for p in store.pending_approvals(s)] == [a.id]
        store.decide_approval(s, a, "approved")
        store.post_human_reply(s, t, "APPROVED")
        assert t.status == models.QUEUED
        tr = store.get_transcript(s, t.id)
        assert tr.pending_human == "APPROVED"
        assert store.steps_for(s, t.id)[-1].type == "human_reply"
        assert store.pending_approvals(s) == []


def test_delete_task_cascades_and_removes_files(engine, settings):
    settings.uploads_dir.mkdir(parents=True)
    f = settings.uploads_dir / "x.png"
    f.write_bytes(b"png")
    with session_scope(engine) as s:
        t = store.create_task(s, "generic", {})
        store.add_step(s, t.id, "thought", {})
        store.add_evidence(s, t.id, "c", "unclear", "web", "", "", "")
        store.create_approval(s, t.id, "tu", "a", "", {})
        store.add_upload(s, t.id, str(f), "image/png", "x.png")
        store.post_human_reply(s, t, "hi")
        store.delete_task(s, t.id, settings.uploads_dir)
    with session_scope(engine) as s:
        assert store.get_task(s, t.id) is None
        assert store.steps_for(s, t.id) == [] and store.evidence_for(s, t.id) == []
        assert store.get_transcript(s, t.id) is None and store.uploads_for(s, t.id) == []
    assert not f.exists()


def test_reset_stale_running(engine):
    with session_scope(engine) as s:
        t = store.create_task(s, "generic", {})
        store.claim_next(s)
        t.updated_at = models.utcnow() - timedelta(minutes=30)
        s.add(t)
    with session_scope(engine) as s:
        assert store.reset_stale_running(s, 10) == 1
        t = store.get_task(s, t.id)
        assert t.status == models.QUEUED
        assert store.steps_for(s, t.id)[-1].type == "system"


def test_plan_facts_members_contacts_availability(engine):
    with session_scope(engine) as s:
        store.set_plan_fact(s, "network_type", "PHCS", "member services call")
        store.set_plan_fact(s, "network_type", "PHCS (confirmed)", "call 2")
        assert [f.value for f in store.plan_facts(s)] == ["PHCS (confirmed)"]
        store.delete_plan_fact(s, "network_type")
        assert store.plan_facts(s) == []

        store.save_member(s, name="Partner", dob="1990-01-01", member_id="M1", is_primary=True)
        store.save_member(s, name="Sam", member_id="M2")
        assert store.get_member(s, "primary").name == "Partner"
        assert store.get_member(s, "sam").member_id == "M2"
        assert store.get_member(s, "nobody") is None

        c = store.upsert_contact(s, {"name": "Dr Patel Office", "npi": "123", "phone": "408"})
        c2 = store.upsert_contact(s, {"name": "Dr Patel Office", "npi": "123", "fax": "409"})
        assert c.id == c2.id and c2.phone == "408" and c2.fax == "409"
        assert store.find_contact(s, "patel")[0].id == c.id

        a = store.get_availability(s)
        assert a.state == "busy"
        store.set_availability(s, "available", "650", None)
        assert store.get_availability(s).phone == "650"


def test_list_tasks_ordering(engine):
    with session_scope(engine) as s:
        done = store.create_task(s, "generic", {}); store.set_status(s, done, models.DONE)
        active = store.create_task(s, "generic", {})
        needs = store.create_task(s, "generic", {}); store.set_status(s, needs, models.WAITING_HUMAN)
        assert [t.id for t in store.list_tasks(s)] == [needs.id, active.id, done.id]
