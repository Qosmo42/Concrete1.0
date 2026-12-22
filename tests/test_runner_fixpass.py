"""Tests added in the final-review fix pass."""
import datetime
import json
import threading

import anthropic

from app import models as m
from app import store
from app.agent import prompt as prompt_mod
from app.agent.client import FakeMessage, text_block, tool_use_block
from app.db import session_scope
from tests.test_runner import make_runner, new_task, env  # noqa: F401

BAD = {"name_or_primary": "nobody"}


def test_one_tool_failure_per_turn_still_trips_consecutive_cap(env, settings):
    tid = new_task(env)
    r, _ = make_runner(env, settings, [
        FakeMessage([tool_use_block("get_member", BAD)], stop_reason="tool_use"),
        FakeMessage([tool_use_block("get_member", BAD)], stop_reason="tool_use"),
        FakeMessage([tool_use_block("get_member", BAD)], stop_reason="tool_use"),
    ])
    r.run_once()
    with session_scope(env) as s:
        assert store.get_task(s, tid).status == m.FAILED
    assert len(r.client.calls) == 3


def test_success_resets_consecutive_failure_count(env, settings):
    tid = new_task(env)
    r, _ = make_runner(env, settings, [
        FakeMessage([tool_use_block("get_member", BAD)], stop_reason="tool_use"),
        FakeMessage([tool_use_block("get_member", BAD)], stop_reason="tool_use"),
        FakeMessage([tool_use_block("get_plan_facts", {})], stop_reason="tool_use"),
        FakeMessage([tool_use_block("get_member", BAD)], stop_reason="tool_use"),
        FakeMessage([tool_use_block("finish", {"summary": "ok", "verdict": "unclear"})], stop_reason="tool_use"),
    ])
    r.run_once()
    with session_scope(env) as s:
        assert store.get_task(s, tid).status == m.DONE


def test_human_reply_resets_resume_cap(env, settings):
    tid = new_task(env)
    with session_scope(env) as s:
        t = store.get_task(s, tid); t.run_count = 4; s.add(t)
        store.post_human_reply(s, t, "go on")
    r, _ = make_runner(env, settings, [FakeMessage([tool_use_block("finish", {"summary": "ok", "verdict": "unclear"})], stop_reason="tool_use")])
    r.run_once()
    assert len(r.client.calls) == 1
    with session_scope(env) as s:
        assert store.get_task(s, tid).status == m.DONE


def test_auto_approve_loop_hits_resume_cap_with_summary(env, settings):
    tid = new_task(env, "_approval_demo", {})
    with session_scope(env) as s:
        t = store.get_task(s, tid); t.approve_all = True; s.add(t)
    ask = lambda: FakeMessage([text_block("Still checking the directory."), tool_use_block("request_approval", {"action": "x", "preview": "", "payload": "{}"})], stop_reason="tool_use")  # noqa: E731
    r, notifier = make_runner(env, settings, [ask() for _ in range(10)])
    for _ in range(10):
        if not r.run_once():
            break
    with session_scope(env) as s:
        t = store.get_task(s, tid)
        assert t.status == m.WAITING_HUMAN
        hand = json.loads([st for st in store.steps_for(s, tid) if st.type == "handoff"][-1].payload)
        assert "Still checking the directory." in hand["what_i_need"]
    assert len(r.client.calls) == settings.max_resumes + 1


def test_startup_requeues_every_running_task(env, settings):
    tid = new_task(env)
    with session_scope(env) as s:
        store.claim_next(s)  # running, 0 minutes old
    r, _ = make_runner(env, settings, [FakeMessage([text_block("done")], stop_reason="end_turn")])
    stop = threading.Event()
    th = threading.Thread(target=r.loop, args=(stop, 0.01)); th.start()
    import time
    for _ in range(200):
        with session_scope(env) as s:
            if store.get_task(s, tid).status == m.DONE:
                break
        time.sleep(0.01)
    stop.set(); th.join(timeout=2)
    with session_scope(env) as s:
        assert store.get_task(s, tid).status == m.DONE


def test_unexpected_exception_fails_task_instead_of_sticking_running(env, settings, monkeypatch):
    tid = new_task(env)
    monkeypatch.setattr(prompt_mod, "build_system_prompt", lambda *a, **k: (_ for _ in ()).throw(RuntimeError("boom")))
    import app.agent.runner as runner_mod
    monkeypatch.setattr(runner_mod, "build_system_prompt", prompt_mod.build_system_prompt)
    r, notifier = make_runner(env, settings, [])
    r.run_once()
    with session_scope(env) as s:
        t = store.get_task(s, tid)
        assert t.status == m.FAILED
        assert "boom" in json.loads(store.steps_for(s, tid)[-1].payload)["text"]
    assert notifier.sent == [("failed", tid, "Something went wrong")]


def _finish_msg(summary="ok", verdict="unclear"):
    return FakeMessage([tool_use_block("finish", {"summary": summary, "verdict": verdict})], stop_reason="tool_use")


def test_steps_visible_and_db_writable_while_model_call_is_in_flight(env, settings):
    tid = new_task(env)
    seen = {}

    def during_call(kwargs):
        # Another connection (the web process) while the worker waits on Claude.
        with session_scope(env) as s:
            seen["steps"] = len(store.steps_for(s, tid))
            other = store.create_task(s, "generic", {"text": "from the web"})  # must not raise 'database is locked'
            seen["other"] = other.id
        return _finish_msg()

    r, _ = make_runner(env, settings, [
        FakeMessage([tool_use_block("get_plan_facts", {})], stop_reason="tool_use"),
        during_call,
    ])
    r.run_once()
    assert seen["steps"] >= 2 and seen["other"]
    with session_scope(env) as s:
        assert store.get_task(s, tid).status == m.DONE


def test_cancel_during_run_is_honored(env, settings):
    tid = new_task(env)

    def cancel_then_answer(kwargs):
        with session_scope(env) as s:
            store.cancel_task(s, store.get_task(s, tid))
        return _finish_msg("would be done", "unclear")

    r, notifier = make_runner(env, settings, [
        FakeMessage([tool_use_block("get_plan_facts", {})], stop_reason="tool_use"),
        cancel_then_answer,
    ])
    r.run_once()
    with session_scope(env) as s:
        t = store.get_task(s, tid)
        assert t.status == m.CANCELLED and t.result is None
        tr = store.get_transcript(s, tid)
        assert tr is not None and json.loads(tr.messages)[-1]["role"] == "user"  # saved at a valid boundary
    assert all(kind != "done" for kind, *_ in notifier.sent)


def test_cancel_rejects_pending_approval(env, settings):
    tid = new_task(env, "_approval_demo", {})
    r, _ = make_runner(env, settings, [
        FakeMessage([tool_use_block("request_approval", {"action": "x", "preview": "", "payload": "{}"})], stop_reason="tool_use"),
    ])
    r.run_once()
    with session_scope(env) as s:
        t = store.get_task(s, tid)
        assert t.status == m.WAITING_APPROVAL
        store.cancel_task(s, t)
        assert store.pending_approvals(s) == []
        assert t.status == m.CANCELLED
