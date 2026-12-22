import dataclasses
import functools
import json

import httpx
import pytest

from app import models as m
from app import store
from app.agent.client import FakeClient, FakeMessage, text_block, tool_use_block
from app.agent.runner import Runner
from app.db import init_db, make_engine, session_scope
from app.notify import Notifier


class Recorder(Notifier):
    def __init__(self, settings):
        super().__init__(settings, transport=httpx.MockTransport(lambda r: httpx.Response(200)))
        self.sent = []

    def send(self, kind, task_id, title):
        self.sent.append((kind, task_id, title))
        return True


@pytest.fixture
def env(settings):
    engine = make_engine(settings.db_path)
    init_db(engine)
    settings.uploads_dir.mkdir(parents=True)
    with session_scope(engine) as s:
        store.set_plan_fact(s, "network_type", "PHCS", "call")
        store.save_member(s, name="Partner", is_primary=True)
    return engine


def make_runner(env, settings, responses, **over):
    notifier = Recorder(settings)
    r = Runner(FakeClient(responses), settings, functools.partial(session_scope, env), notifier,
               http=httpx.Client(transport=httpx.MockTransport(lambda r: httpx.Response(500))), sleep=lambda _s: None, **over)
    return r, notifier


def new_task(env, kind="verify_provider", inp=None):
    with session_scope(env) as s:
        return store.create_task(s, kind, inp or {"provider_name": "Anjali Patel", "city": "Sunnyvale"}).id


EVID = {"claim": "Dr Patel in PHCS", "verdict": "yes", "source_kind": "phcs_directory",
        "source_detail": "multiplan.com", "quote": "Listed", "observed_at": "2026-10-02"}


def test_happy_path_persists_steps_and_finishes(env, settings):
    tid = new_task(env)
    r, notifier = make_runner(env, settings, [
        FakeMessage([text_block("Checking."), tool_use_block("get_plan_facts", {}), tool_use_block("record_evidence", EVID)], stop_reason="tool_use"),
        FakeMessage([tool_use_block("finish", {"summary": "In network.", "verdict": "yes"})], stop_reason="tool_use"),
    ])
    assert r.run_once() is True
    with session_scope(env) as s:
        t = store.get_task(s, tid)
        assert t.status == m.DONE
        assert json.loads(t.result) == {"summary": "In network.", "verdict": "yes"}
        assert t.token_in == 20 and t.token_out == 10 and t.tool_calls == 3 and t.run_count == 1
        types = [st.type for st in store.steps_for(s, tid)]
        assert types == ["thought", "tool_call", "tool_result", "tool_call", "evidence", "tool_result", "tool_call", "tool_result"]
    call = r.client.calls[0]
    assert call["model"] == "claude-opus-5-5" and call["max_tokens"] == 16000
    assert call["output_config"] == {"effort": "high"} and "thinking" not in call and "tool_choice" not in call
    assert {t["name"] for t in call["tools"]} >= {"finish", "web_search", "web_fetch"}
    assert "Playbook: verify_provider" in call["system"]
    second = r.client.calls[1]["messages"]
    assert second[-1]["role"] == "user" and len(second[-1]["content"]) == 2  # both tool results in ONE user message
    assert notifier.sent == [("done", tid, "Done: yes")]
    assert r.run_once() is False


def test_end_turn_without_finish_marks_done_unclear(env, settings):
    tid = new_task(env)
    r, _ = make_runner(env, settings, [FakeMessage([text_block("I think so.")], stop_reason="end_turn")])
    r.run_once()
    with session_scope(env) as s:
        t = store.get_task(s, tid)
        assert t.status == m.DONE and json.loads(t.result) == {"summary": "I think so.", "verdict": "unclear"}


def test_finish_yes_without_evidence_is_rejected_then_recovers(env, settings):
    tid = new_task(env)
    r, _ = make_runner(env, settings, [
        FakeMessage([tool_use_block("finish", {"summary": "yes!", "verdict": "yes"})], stop_reason="tool_use"),
        FakeMessage([tool_use_block("finish", {"summary": "Directory only.", "verdict": "unclear"})], stop_reason="tool_use"),
    ])
    r.run_once()
    err = r.client.calls[1]["messages"][-1]["content"][0]
    assert err["is_error"] is True and "evidence" in err["content"]
    with session_scope(env) as s:
        assert json.loads(store.get_task(s, tid).result)["verdict"] == "unclear"


def test_tool_call_cap_forces_handoff(env, settings):
    tid = new_task(env)
    small = dataclasses.replace(settings, max_tool_calls=2)
    r, notifier = make_runner(env, small, [
        FakeMessage([tool_use_block("get_plan_facts", {}), tool_use_block("get_plan_facts", {}), tool_use_block("get_plan_facts", {})], stop_reason="tool_use"),
    ])
    r.run_once()
    with session_scope(env) as s:
        t = store.get_task(s, tid)
        assert t.status == m.WAITING_HUMAN and t.pending_tool_use_id is not None
        assert [st.type for st in store.steps_for(s, tid)][-1] == "handoff"
        tr = store.get_transcript(s, tid)
        assert len(json.loads(tr.pending_results)) == 2
    assert notifier.sent[0][0] == "human"
