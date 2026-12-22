import json

import anthropic

from app import models as m
from app import store
from app.agent.client import FakeMessage, tool_use_block
from app.agent.runner import _is_retryable
from app.db import session_scope
from tests.test_runner import env, make_runner, new_task  # noqa: F401


def _err(cls, status=None):
    # Build an SDK error instance without an HTTP response (constructor needs one we do not have offline).
    e = cls.__new__(cls)
    if status is not None:
        e.status_code = status
    return e


def test_is_retryable_classification():
    assert _is_retryable(_err(anthropic.RateLimitError, 429))
    assert _is_retryable(_err(anthropic.APIConnectionError))
    assert _is_retryable(_err(anthropic.InternalServerError, 500))
    assert not _is_retryable(_err(anthropic.BadRequestError, 400))
    assert not _is_retryable(ValueError("x"))


def test_retryable_errors_back_off_then_succeed(env, settings):
    tid = new_task(env)
    delays = []
    r, _ = make_runner(env, settings, [
        _err(anthropic.RateLimitError, 429), _err(anthropic.InternalServerError, 500),
        FakeMessage([tool_use_block("finish", {"summary": "ok", "verdict": "unclear"})], stop_reason="tool_use"),
    ])
    r.sleep = delays.append
    r.run_once()
    assert delays == [1, 2]
    with session_scope(env) as s:
        assert store.get_task(s, tid).status == m.DONE


def test_non_retryable_error_fails_task(env, settings):
    tid = new_task(env)
    r, notifier = make_runner(env, settings, [_err(anthropic.BadRequestError, 400)])
    r.run_once()
    with session_scope(env) as s:
        t = store.get_task(s, tid)
        assert t.status == m.FAILED and json.loads(t.result)["failed"] is True
    assert notifier.sent == [("failed", tid, "Something went wrong")]


def test_retries_exhausted_fails_task(env, settings):
    tid = new_task(env)
    r, _ = make_runner(env, settings, [_err(anthropic.RateLimitError, 429)] * 10)
    r.sleep = lambda _d: None
    r.run_once()
    with session_scope(env) as s:
        assert store.get_task(s, tid).status == m.FAILED


def test_three_consecutive_tool_failures_fail_task(env, settings):
    tid = new_task(env)
    bad = {"name_or_primary": "nobody"}
    r, _ = make_runner(env, settings, [
        FakeMessage([tool_use_block("get_member", bad), tool_use_block("get_member", bad), tool_use_block("get_member", bad)], stop_reason="tool_use"),
    ])
    r.run_once()
    with session_scope(env) as s:
        t = store.get_task(s, tid)
        assert t.status == m.FAILED
        msgs = json.loads(store.get_transcript(s, tid).messages)
        assert msgs[-1]["role"] == "user" and len(msgs[-1]["content"]) == 3  # results still appended: transcript stays API-valid


def test_refusal_fails_task(env, settings):
    tid = new_task(env)
    r, _ = make_runner(env, settings, [FakeMessage([], stop_reason="refusal")])
    r.run_once()
    with session_scope(env) as s:
        t = store.get_task(s, tid)
        assert t.status == m.FAILED and "declined" in json.loads(t.result)["summary"]
