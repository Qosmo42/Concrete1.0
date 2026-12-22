import pytest
from fastapi.testclient import TestClient

from app import store
from app.db import session_scope
from tests.test_web_auth import LAN, app, login  # noqa: F401


@pytest.fixture
def client(app):
    c = TestClient(app, client=LAN)
    login(c)
    return c


def test_availability_roundtrip(client, app):
    r = client.post("/settings/availability", data={"state": "available", "phone": "650-555-0100", "until": "17:30"}, follow_redirects=False)
    assert r.status_code == 303
    with session_scope(app.state.engine) as s:
        a = store.get_availability(s)
        assert a.state == "available" and a.phone == "650-555-0100" and a.until_ts is not None and a.until_ts.hour == 17
    assert client.post("/settings/availability", data={"state": "weird", "phone": "", "until": ""}, follow_redirects=False).status_code == 400


def test_members_and_plan_facts(client, app):
    client.post("/settings/members", data={"name": "Partner", "dob": "1985-06-15", "member_id": "MEM123456", "group_id": "G1", "phone": "", "is_primary": "on"}, follow_redirects=False)
    client.post("/settings/plan_facts", data={"key": "network_type", "value": "PHCS", "source": "member services 2026-10-02"}, follow_redirects=False)
    html = client.get("/settings").text
    assert "MEM123456" in html and "1985-06-15" in html  # unmasked here only
    assert "network_type" in html and "PHCS" in html
    with session_scope(app.state.engine) as s:
        mem = store.get_member(s, "primary")
        assert mem.name == "Partner" and mem.member_id == "MEM123456"
        mid = mem.id
    client.post("/settings/members", data={"id": str(mid), "name": "Partner G", "dob": "1985-06-15", "member_id": "MEM123456", "group_id": "G1", "phone": "1"}, follow_redirects=False)
    client.post("/settings/plan_facts/delete", data={"key": "network_type"}, follow_redirects=False)
    with session_scope(app.state.engine) as s:
        assert store.get_member(s, "primary").name == "Partner G"
        assert store.plan_facts(s) == []


def test_contacts_listed(client, app):
    with session_scope(app.state.engine) as s:
        store.upsert_contact(s, {"name": "Patel Office", "phone": "408"})
    assert "Patel Office" in client.get("/settings").text
