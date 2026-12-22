import datetime
import json
import threading
import time

from app import models as m
from app import store
from app.agent.client import FakeMessage, text_block, tool_use_block
from app.db import session_scope
from tests.test_runner import EVID, env, make_runner, new_task  # noqa: F401  (fixtures/helpers)


def test_approval_blocks_then_resumes_with_decision(env, settings):
    tid = new_task(env, "_approval_demo", {})
    r, notifier = make_runner(env, settings, [
        FakeMessage([tool_use_block("request_approval", {"action": "Demo", "preview": "<p>demo</p>", "payload": "{\"demo\": true}"}, id="toolu_ap")], stop_reason="tool_use"),
        FakeMessage([tool_use_block("finish", {"summary": "She said: APPROVED", "verdict": "none"})], stop_reason="tool_use"),
    ])
    r.run_once()
    with session_scope(env) as s:
        t = store.get_task(s, tid)
        assert t.status == m.WAITING_APPROVAL and t.pending_tool_use_id == "toolu_ap"
        a = store.pending_approvals(s)[0]
        assert a.action == "Demo" and json.loads(a.payload) == {"demo": True}
        assert notifier.sent == [("approval", tid, "Needs your approval")]
        store.decide_approval(s, a, "approved")
        store.post_human_reply(s, t, "APPROVED")
    assert r.run_once() is True
    last = r.client.calls[1]["messages"][-1]
    assert last["role"] == "user" and last["content"][-1] == {"type": "tool_result", "tool_use_id": "toolu_ap", "content": "APPROVED"}
    with session_scope(env) as s:
        t = store.get_task(s, tid)
        assert t.status == m.DONE and t.run_count == 1 and t.pending_tool_use_id is None  # her reply reset the resume cap


def test_approve_all_auto_approves(env, settings):
    tid = new_task(env, "_approval_demo", {})
    with session_scope(env) as s:
        t = store.get_task(s, tid); t.approve_all = True; s.add(t)
    r, notifier = make_runner(env, settings, [
        FakeMessage([tool_use_block("request_approval", {"action": "Demo", "preview": "", "payload": "{}"})], stop_reason="tool_use"),
        FakeMessage([tool_use_block("finish", {"summary": "ok", "verdict": "none"})], stop_reason="tool_use"),
    ])
    r.run_once()
    with session_scope(env) as s:
        assert store.get_task(s, tid).status == m.QUEUED
    r.run_once()
    assert "APPROVED (automatically" in r.client.calls[1]["messages"][-1]["content"][-1]["content"]
    with session_scope(env) as s:
        assert store.get_task(s, tid).status == m.DONE
    assert ("approval", tid, "Needs your approval") not in notifier.sent


def test_human_handoff_and_reply(env, settings):
    tid = new_task(env)
    r, _ = make_runner(env, settings, [
        FakeMessage([tool_use_block("get_plan_facts", {}), tool_use_block("request_human", {"what_i_need": "Call the office", "script": "Ask: PHCS?"}, id="toolu_h")], stop_reason="tool_use"),
        FakeMessage([tool_use_block("record_evidence", {**EVID, "source_kind": "office_phone"}), tool_use_block("finish", {"summary": "Confirmed.", "verdict": "yes"})], stop_reason="tool_use"),
    ])
    r.run_once()
    with session_scope(env) as s:
        t = store.get_task(s, tid)
        assert t.status == m.WAITING_HUMAN
        handoff = [st for st in store.steps_for(s, tid) if st.type == "handoff"][0]
        assert json.loads(handoff.payload)["script"] == "Ask: PHCS?"
        store.post_human_reply(s, t, "Called. Maria at billing confirmed PHCS participating.")
    r.run_once()
    content = r.client.calls[1]["messages"][-1]["content"]
    assert content[0]["tool_use_id"] != "toolu_h" and content[-1]["tool_use_id"] == "toolu_h"  # pending result first, human answer last
    with session_scope(env) as s:
        assert json.loads(store.get_task(s, tid).result)["verdict"] == "yes"


def test_two_blocking_calls_in_one_turn(env, settings):
    tid = new_task(env)
    r, _ = make_runner(env, settings, [
        FakeMessage([tool_use_block("request_human", {"what_i_need": "a", "script": ""}, id="t1"),
                     tool_use_block("request_approval", {"action": "b", "preview": "", "payload": "{}"}, id="t2")], stop_reason="tool_use"),
    ])
    r.run_once()
    with session_scope(env) as s:
        t = store.get_task(s, tid)
        assert t.status == m.WAITING_HUMAN and t.pending_tool_use_id == "t1"
        pend = json.loads(store.get_transcript(s, tid).pending_results)
        assert pend[0]["tool_use_id"] == "t2" and pend[0]["is_error"] is True
        assert store.pending_approvals(s) == []


def test_follow_up_after_done_appends_plain_user_message(env, settings):
    tid = new_task(env, "generic", {"text": "hello"})
    r, _ = make_runner(env, settings, [
        FakeMessage([tool_use_block("finish", {"summary": "Hi.", "verdict": "none"})], stop_reason="tool_use"),
        FakeMessage([tool_use_block("finish", {"summary": "Again.", "verdict": "none"})], stop_reason="tool_use"),
    ])
    r.run_once()
    with session_scope(env) as s:
        store.post_human_reply(s, store.get_task(s, tid), "What about Dr Lee?")
    r.run_once()
    msgs = r.client.calls[1]["messages"]
    assert msgs[-1] == {"role": "user", "content": "What about Dr Lee?"}
    assert msgs[-2]["role"] == "user" and msgs[-2]["content"][0]["type"] == "tool_result"  # finish result kept → no dangling tool_use


def test_generic_redispatch_creates_child_task(env, settings):
    tid = new_task(env, "generic", {"text": "Is Dr Patel in Sunnyvale covered?"})
    summary = 'Redispatching as verify_provider\n{"redispatch": {"kind": "verify_provider", "input": {"provider_name": "Anjali Patel", "city": "Sunnyvale"}}}'
    r, _ = make_runner(env, settings, [FakeMessage([tool_use_block("finish", {"summary": summary, "verdict": "none"})], stop_reason="tool_use")])
    r.run_once()
    with session_scope(env) as s:
        t = store.get_task(s, tid)
        child_id = json.loads(t.result)["redispatched_task_id"]
        child = store.get_task(s, child_id)
        assert child.kind == "verify_provider" and child.parent_task_id == tid and child.status == m.QUEUED
        assert json.loads(child.input)["city"] == "Sunnyvale"


def test_resume_cap_forces_handoff(env, settings):
    tid = new_task(env)
    with session_scope(env) as s:
        t = store.get_task(s, tid); t.run_count = 4; s.add(t)
        store.post_human_reply(s, t, "APPROVED (automatically)", human=False)  # automatic requeue does not reset the cap
    r, notifier = make_runner(env, settings, [])
    r.run_once()
    with session_scope(env) as s:
        t = store.get_task(s, tid)
        assert t.status == m.WAITING_HUMAN
        assert "too many times" in json.loads(store.steps_for(s, tid)[-1].payload)["what_i_need"]
    assert r.client.calls == []


def test_loop_resets_stale_running_and_stops(env, settings):
    tid = new_task(env)
    with session_scope(env) as s:
        t = store.claim_next(s)
        t.updated_at = m.utcnow() - datetime.timedelta(minutes=30); s.add(t)
    r, _ = make_runner(env, settings, [FakeMessage([text_block("done")], stop_reason="end_turn")])
    stop = threading.Event()
    th = threading.Thread(target=r.loop, args=(stop, 0.01))
    th.start()
    for _ in range(200):
        with session_scope(env) as s:
            if store.get_task(s, tid).status == m.DONE:
                break
        time.sleep(0.01)
    stop.set(); th.join(timeout=2)
    with session_scope(env) as s:
        t = store.get_task(s, tid)
        assert t.status == m.DONE
        assert any(st.type == "system" and "requeued" in json.loads(st.payload)["text"] for st in store.steps_for(s, tid))
