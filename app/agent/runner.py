"""The agent loop. One task at a time; every step persisted; blocking tools end the run."""
from __future__ import annotations

import json
import logging
import threading
import time

import anthropic
import httpx
from sqlmodel import Session

from .. import models as m
from .. import store
from ..config import Settings
from ..notify import Notifier
from . import transcript
from .prompt import build_initial_user_content, build_system_prompt
from .tools import BLOCKING, SERVER_TOOLS, TOOL_SPECS, ToolContext, ToolOutcome, execute

log = logging.getLogger(__name__)
MAX_TOKENS = 16000
EFFORT = "high"
MAX_API_TRIES = 10
MAX_CONSECUTIVE_TOOL_FAILURES = 3


def _is_retryable(exc: BaseException) -> bool:
    if isinstance(exc, (anthropic.RateLimitError, anthropic.APIConnectionError)):
        return True
    return isinstance(exc, anthropic.APIStatusError) and getattr(exc, "status_code", 0) >= 500


class Runner:
    def __init__(self, client, settings: Settings, session_factory, notifier: Notifier,
                 http: httpx.Client | None = None, sleep=time.sleep):
        self.client = client
        self.settings = settings
        self.session_factory = session_factory
        self.notifier = notifier
        self.http = http or httpx.Client(timeout=20)
        self.sleep = sleep

    # -- scheduling ----------------------------------------------------------

    def run_once(self) -> bool:
        with self.session_factory() as s:
            store.heartbeat(s)
            task = store.claim_next(s)
            task_id = task.id if task else None
        if task_id is None:
            return False
        try:
            self.run_task(task_id)
        except Exception as exc:  # noqa: BLE001 - never leave a task stuck in `running`
            log.exception("run_task(%s) crashed", task_id)
            with self.session_factory() as s:
                task = store.get_task(s, task_id)
                if task is not None and task.status == m.RUNNING:
                    messages, pending, _ = transcript.load(s, task_id)
                    self._fail(s, task, messages, f"Unexpected error: {exc!r}", pending)
        return True

    def loop(self, stop: threading.Event, idle_seconds: float = 2.0) -> None:
        with self.session_factory() as s:
            n = store.requeue_all_running(s)
            if n:
                log.info("requeued %d orphaned running task(s)", n)
        while not stop.is_set():
            try:
                worked = self.run_once()
            except Exception:
                log.exception("run_once crashed")
                worked = False
            if not worked:
                stop.wait(idle_seconds)

    # -- one run -------------------------------------------------------------

    def run_task(self, task_id: int) -> None:
        with self.session_factory() as s:
            task = store.get_task(s, task_id)
            if task is None:
                return
            if task.status != m.RUNNING:
                store.set_status(s, task, m.RUNNING)
            ctx = ToolContext(session=s, task_id=task_id, settings=self.settings, http=self.http)
            messages, pending, human = transcript.load(s, task_id)
            if not messages:
                messages = [{"role": "user", "content": build_initial_user_content(self.settings, s, task)}]
            elif human is not None:
                messages.append(self._human_message(task, pending, human))
                task.pending_tool_use_id = None
            task.run_count += 1
            if task.run_count > self.settings.max_resumes + 1:
                known = self._last_thought(s, task.id)
                self._force_handoff(s, task, messages, [],
                                    "I have resumed this task too many times without finishing. "
                                    + (f"Here is what I know so far: {known} " if known else "")
                                    + "Please take it from here or reply with a new instruction.")
                return
            system = build_system_prompt(self.settings, s, task)
            s.commit()  # release the write lock before the first model call
            self._turns(s, task, ctx, system, messages)

    def _turns(self, s: Session, task: m.Task, ctx: ToolContext, system: str, messages: list[dict]) -> None:
        calls = 0
        fails = 0  # consecutive failing client-tool calls across turns
        while True:
            if self._cancelled(s, task):
                return
            resp = self._call_model(system, messages)
            if self._cancelled(s, task):
                return  # transcript is still at the last boundary; nothing from this turn is kept
            if resp is None:
                self._fail(s, task, messages, "Claude API error after retries (see worker log).")
                return
            task.token_in += resp.usage.input_tokens
            task.token_out += resp.usage.output_tokens
            messages.append({"role": "assistant", "content": transcript.serialize_content(resp.content)})
            texts = [b.text for b in resp.content if b.type == "text" and b.text.strip()]
            for text in texts:
                store.add_step(s, task.id, "thought", {"text": text})
            if resp.stop_reason == "refusal":
                self._fail(s, task, messages, "The model declined this request (safety policy).")
                return
            if resp.stop_reason == "pause_turn":
                transcript.save(s, task.id, messages)
                continue
            tool_uses = [b for b in resp.content if b.type == "tool_use"]
            if not tool_uses:
                transcript.save(s, task.id, messages)
                self._finish(s, task, {"summary": texts[-1] if texts else "(no summary)",
                                       "verdict": "unclear" if task.kind == "verify_provider" else None})
                return
            results: list[dict] = []
            blocking: tuple | None = None
            for tu in tool_uses:
                calls += 1
                task.tool_calls += 1
                store.add_step(s, task.id, "tool_call", {"id": tu.id, "name": tu.name, "input": tu.input})
                if blocking is not None and (tu.name in BLOCKING or calls > self.settings.max_tool_calls):
                    outcome = ToolOutcome("Only one blocking request per turn; re-issue this after the current one resolves.", is_error=True)
                elif calls > self.settings.max_tool_calls:
                    outcome = ToolOutcome("Tool-call cap reached.", block="human",
                                          data={"what_i_need": "I hit my tool-call limit for this run. Please review what I found and tell me how to proceed.", "script": ""})
                else:
                    outcome = execute(tu.name, tu.input, ctx)
                store.add_step(s, task.id, "tool_result", {"id": tu.id, "name": tu.name, "content": outcome.content[:4000], "is_error": outcome.is_error})
                s.commit()  # steps are visible to the web process as they happen
                if outcome.block:
                    blocking = (tu, outcome)
                    continue
                fails = fails + 1 if outcome.is_error else 0
                results.append(self._tool_result(tu.id, outcome))
            if blocking is not None:
                tu, outcome = blocking
                if outcome.block == "finish":
                    results.append(self._tool_result(tu.id, outcome))
                    messages.append({"role": "user", "content": results})
                    transcript.save(s, task.id, messages)
                    self._finish(s, task, outcome.data)
                    return
                auto_reply = self._handle_block(s, task, tu, outcome)
                transcript.save(s, task.id, messages, pending_results=results)
                if auto_reply is not None:
                    store.post_human_reply(s, task, auto_reply, human=False)
                return
            messages.append({"role": "user", "content": results})
            transcript.save(s, task.id, messages)
            if fails >= MAX_CONSECUTIVE_TOOL_FAILURES:
                self._fail(s, task, messages, f"{fails} consecutive tool failures.")
                return

    # -- helpers -------------------------------------------------------------

    @staticmethod
    def _cancelled(s: Session, task: m.Task) -> bool:
        """Re-read the status the web process may have changed. Our own pending edits are committed first."""
        s.commit()
        s.refresh(task, attribute_names=["status"])
        return task.status == m.CANCELLED

    def _call_model(self, system: str, messages: list[dict]):
        for attempt in range(MAX_API_TRIES):
            try:
                return self.client.messages.create(
                    model=self.settings.model, max_tokens=MAX_TOKENS, system=system, messages=messages,
                    tools=TOOL_SPECS + SERVER_TOOLS, output_config={"effort": EFFORT},
                )
            except Exception as exc:  # noqa: BLE001 - classified below
                if _is_retryable(exc) and attempt < MAX_API_TRIES - 1:
                    delay = min(60, 2 ** attempt)
                    log.warning("Claude API retryable error (%s); retry in %ss", type(exc).__name__, delay)
                    self.sleep(delay)
                    continue
                log.error("Claude API error: %r", exc)
                return None
        return None

    @staticmethod
    def _tool_result(tool_use_id: str, outcome: ToolOutcome) -> dict:
        r = {"type": "tool_result", "tool_use_id": tool_use_id, "content": outcome.content}
        if outcome.is_error:
            r["is_error"] = True
        return r

    @staticmethod
    def _human_message(task: m.Task, pending: list[dict], human: str) -> dict:
        if task.pending_tool_use_id:
            return {"role": "user", "content": list(pending) + [{"type": "tool_result", "tool_use_id": task.pending_tool_use_id, "content": human}]}
        return {"role": "user", "content": human}

    def _handle_block(self, s: Session, task: m.Task, tu, outcome: ToolOutcome) -> str | None:
        """Park the task on a blocking tool. Returns an automatic reply text when no human is needed
        (approve-everything), which the caller posts only after the transcript is saved."""
        if self._cancelled(s, task):
            return None
        d = outcome.data or {}
        task.pending_tool_use_id = tu.id
        if outcome.block == "approval":
            approval = store.create_approval(s, task.id, tu.id, d["action"], d["preview"], d.get("payload") or {})
            if task.approve_all:
                store.decide_approval(s, approval, "approved")
                return "APPROVED (automatically: approve-everything is on for this task)"
            store.set_status(s, task, m.WAITING_APPROVAL)
            self.notifier.send("approval", task.id, "Needs your approval")
        else:
            store.add_step(s, task.id, "handoff", {"what_i_need": d.get("what_i_need", ""), "script": d.get("script", "")})
            store.set_status(s, task, m.WAITING_HUMAN)
            self.notifier.send("human", task.id, "Needs you")
        return None

    def _force_handoff(self, s: Session, task: m.Task, messages: list[dict], results: list[dict], text: str) -> None:
        store.add_step(s, task.id, "handoff", {"what_i_need": text, "script": ""})
        task.pending_tool_use_id = None
        store.set_status(s, task, m.WAITING_HUMAN)
        transcript.save(s, task.id, messages, pending_results=results)
        self.notifier.send("human", task.id, "Needs you")

    def _finish(self, s: Session, task: m.Task, data: dict) -> None:
        if self._cancelled(s, task):
            return
        data = dict(data)
        child = self._maybe_redispatch(s, task, data.get("summary", ""))
        if child is not None:
            data["redispatched_task_id"] = child
        task.result = json.dumps(data)
        store.set_status(s, task, m.DONE)
        verdict = data.get("verdict")
        kind = "unclear" if verdict == "unclear" else "done"
        self.notifier.send(kind, task.id, f"Done: {verdict or 'finished'}")

    def _maybe_redispatch(self, s: Session, task: m.Task, summary: str) -> int | None:
        if task.kind != "generic":
            return None
        for line in summary.splitlines():
            line = line.strip()
            if line.startswith("{"):
                try:
                    obj = json.loads(line)
                except ValueError:
                    continue
                rd = obj.get("redispatch") if isinstance(obj, dict) else None
                if rd and rd.get("kind") in m.KINDS:
                    child = store.create_task(s, rd["kind"], rd.get("input") or {}, parent_task_id=task.id)
                    store.add_step(s, task.id, "system", {"text": f"Redispatched as task #{child.id} ({rd['kind']})."})
                    return child.id
        return None

    @staticmethod
    def _last_thought(s: Session, task_id: int) -> str:
        for st in reversed(store.steps_for(s, task_id)):
            if st.type == "thought":
                return json.loads(st.payload).get("text", "")
        return ""

    def _fail(self, s: Session, task: m.Task, messages: list[dict], reason: str, pending_results=()) -> None:
        if self._cancelled(s, task):
            transcript.save(s, task.id, messages, pending_results=pending_results)
            return
        store.add_step(s, task.id, "system", {"text": f"Failed: {reason}"})
        task.result = json.dumps({"summary": reason, "verdict": None, "failed": True})
        store.set_status(s, task, m.FAILED)
        transcript.save(s, task.id, messages, pending_results=pending_results)
        self.notifier.send("failed", task.id, "Something went wrong")
