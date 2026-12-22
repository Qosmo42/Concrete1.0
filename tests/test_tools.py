import json

import httpx
import pytest

from app import store
from app.agent.tools import SERVER_TOOLS, TOOL_SPECS, ToolContext, execute
from app.db import init_db, make_engine, session_scope


def _nppes(req: httpx.Request):
    assert req.url.host == "npiregistry.cms.hhs.gov"
    assert req.url.params["last_name"] == "Patel"
    body = {"result_count": 1, "results": [{
        "number": "1234567890",
        "basic": {"first_name": "ANJALI", "last_name": "PATEL", "credential": "MD"},
        "taxonomies": [{"desc": "Internal Medicine", "primary": True}],
        "addresses": [{"address_purpose": "LOCATION", "address_1": "1 Main St", "city": "SUNNYVALE",
                       "state": "CA", "postal_code": "940860000", "telephone_number": "408-555-0100"}],
    }]}
    return httpx.Response(200, json=body)


@pytest.fixture
def ctx(settings):
    engine = make_engine(settings.db_path)
    init_db(engine)
    with session_scope(engine) as s:
        t = store.create_task(s, "verify_provider", {"provider_name": "Anjali Patel"})
        store.save_member(s, name="Partner", dob="1990-01-01", member_id="M1", is_primary=True)
        store.set_plan_fact(s, "network_type", "PHCS", "call")
        task_id = t.id
    with session_scope(engine) as s:
        yield ToolContext(session=s, task_id=task_id, settings=settings, http=httpx.Client(transport=httpx.MockTransport(_nppes)))


def test_specs_are_strict():
    for spec in TOOL_SPECS:
        assert spec["strict"] is True
        assert spec["input_schema"]["additionalProperties"] is False
        assert set(spec["input_schema"]["required"]) == set(spec["input_schema"]["properties"])
    assert {t["name"] for t in SERVER_TOOLS} == {"web_search", "web_fetch"}


def test_plan_facts_and_member(ctx):
    out = execute("get_plan_facts", {}, ctx)
    assert "network_type: PHCS" in out.content
    out = execute("get_member", {"name_or_primary": "primary"}, ctx)
    assert json.loads(out.content)["member_id"] == "M1"
    assert execute("get_member", {"name_or_primary": "zed"}, ctx).is_error


def test_npi_lookup(ctx):
    out = execute("npi_lookup", {"first_name": "Anjali", "last_name": "Patel", "city": "Sunnyvale", "state": "CA"}, ctx)
    data = json.loads(out.content)
    assert data[0]["npi"] == "1234567890"
    assert data[0]["phone"] == "408-555-0100"
    assert data[0]["specialty"] == "Internal Medicine"
    assert "Sunnyvale" in data[0]["address"] or "SUNNYVALE" in data[0]["address"]


def test_contacts(ctx):
    out = execute("upsert_contact", {"name": "Patel Office", "npi": "1234567890", "phone": "408", "fax": "", "email": "", "address": "", "specialty": "", "notes": ""}, ctx)
    assert not out.is_error
    out = execute("find_contact", {"query": "patel"}, ctx)
    assert json.loads(out.content)[0]["npi"] == "1234567890"


def test_record_evidence_then_finish(ctx):
    bad = execute("finish", {"summary": "yes", "verdict": "yes"}, ctx)
    assert bad.is_error and "evidence" in bad.content.lower()
    ok = execute("record_evidence", {"claim": "Dr Patel in PHCS", "verdict": "yes", "source_kind": "phcs_directory",
                                     "source_detail": "multiplan.com search", "quote": "Listed", "observed_at": "2026-10-02"}, ctx)
    assert not ok.is_error and store.has_evidence(ctx.session, ctx.task_id)
    fin = execute("finish", {"summary": "In network", "verdict": "yes"}, ctx)
    assert fin.block == "finish" and fin.data["verdict"] == "yes"
    assert execute("finish", {"summary": "x", "verdict": "maybe"}, ctx).is_error


def test_blocking_tools(ctx):
    a = execute("request_approval", {"action": "Send email", "preview": "<p>hi</p>", "payload": "{\"to\":\"x\"}"}, ctx)
    assert a.block == "approval" and a.data["action"] == "Send email"
    h = execute("request_human", {"what_i_need": "Call office", "script": "Ask: PHCS?"}, ctx)
    assert h.block == "human"
    assert execute("nope", {}, ctx).is_error
