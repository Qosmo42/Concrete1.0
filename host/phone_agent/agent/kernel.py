"""Run one mission against a shared, preemptible Android device."""

import asyncio
import json
from dataclasses import asdict

from phone_agent.config import Settings
from phone_agent.daemon.arbiter import DeviceArbiter, Priority
from phone_agent.daemon.events import EventBus
from phone_agent.device.controller import PhoneController
from phone_agent.device.protocol import ObserveResult
from phone_agent.llm.deepseek import ConversationBuilder, ModelClient, ModelTurn
from phone_agent.memory.models import Approval, RunStatus, TaskRun
from phone_agent.memory.store import MemoryStore

from .actions import bind_action, dumps, requested_action, safe_screen
from .approvals import Inbox
from .pacing import Sleeper, pace_reply
from .safety import PROTECTED, SafetyGate, UnsafeAction, outbound, protected_client
from .scope import Scope, screen_scope
from .session import PROMPT, Session, YieldLease
from .tools import DEFERRED, READ_TOOLS, TOOLS, execute_read, validate_args


class AgentKernel:
    def __init__(
        self,
        settings: Settings,
        phone: PhoneController,
        store: MemoryStore,
        model: ModelClient | None,
        arbiter: DeviceArbiter,
        bus: EventBus,
        *,
        sleep_fn: Sleeper = asyncio.sleep,
    ):
        self.settings, self.phone, self.store = settings, phone, store
        self.model, self.arbiter, self.bus = model, arbiter, bus
        self.gate = SafetyGate()
        self.inbox = Inbox(phone, store, arbiter, bus, self.gate)
        self.sleep_fn = sleep_fn

    async def execute_approved(
        self, approval_id: str, edited_text: str | None = None
    ) -> Approval:
        return await self.inbox.execute(approval_id, edited_text)

    def _finish(self, run_id: str, status: RunStatus, summary: str) -> TaskRun:
        run = self.store.update_run(run_id, status, summary)
        self.bus.publish("run.finished", run.model_dump())
        return run

    async def run(
        self,
        run_id: str,
        *,
        cancel_event: asyncio.Event,
        max_steps: int,
        platform: str = "",
        conversation_key: str = "",
        watch_context: str | None = None,
    ) -> TaskRun:
        run = self.store.get_run(run_id)
        priority = (
            Priority.PROACTIVE_WATCH
            if run.source == "watch"
            else Priority.INTERACTIVE_MISSION
        )
        history = ConversationBuilder(PROMPT, self.settings.visual_history_window)
        history.user(watch_context if watch_context is not None else run.goal)
        session = Session(
            run_id, Scope(platform, conversation_key), cancel_event, history
        )
        while not cancel_event.is_set():
            async with self.arbiter.acquire(priority, run_id) as lease:
                session.lease = lease
                running = self.store.update_run(run_id, "running")
                self.bus.publish("run.started", running.model_dump())
                try:
                    if protected_client(platform):
                        raise UnsafeAction(PROTECTED)
                    while True:
                        session.checkpoint()
                        screen = await safe_screen(self.phone, self.gate, self.bus)
                        if session.step >= max_steps:
                            return self._finish(run_id, "failed", "Step limit reached")
                        scope = (
                            session.watch
                            if platform
                            else screen_scope(self.store, screen.result, session.watch)
                        )
                        policy = self.store.resolve_policy(scope.platform, scope.handle)
                        session.observe(screen, policy)
                        turn = await self._think(session)
                        status, summary = await self._step(session, turn, screen.result)
                        if status:
                            return self._finish(run_id, status, summary)
                except YieldLease:
                    self.store.update_run(run_id, "paused")
                except UnsafeAction as blocked:
                    verdict = blocked.verdict
                    self.inbox.create(
                        run_id,
                        "safety_gate",
                        verdict.kind,
                        {},
                        verdict.reason,
                        session.watch,
                    )
                    return self._finish(run_id, "awaiting_human", verdict.reason)
        return self._finish(run_id, "cancelled", "Cancelled by operator")

    async def _think(self, session: Session) -> ModelTurn:
        async def stream(text: str):
            self.bus.publish(
                "run.reasoning_delta", {"run_id": session.run_id, "text": text}
            )

        session.checkpoint()
        if self.model is None:
            raise ValueError("DEEPSEEK_API_KEY is required to run missions")
        turn = await self.model.complete(
            session.history.messages, TOOLS, on_reasoning_delta=stream
        )
        session.checkpoint()
        if turn.finish_reason not in {"stop", "tool_calls"}:
            raise ValueError(f"Incomplete model turn: {turn.finish_reason}")
        if not turn.tool_calls and not turn.content.strip():
            raise ValueError("Empty model turn")
        return turn

    async def _step(
        self, session: Session, turn: ModelTurn, obs: ObserveResult
    ) -> tuple[RunStatus | None, str]:
        reads = {}
        selected = None
        for call in turn.tool_calls:
            if call.name in READ_TOOLS:
                reads[call.id] = call
            elif selected is None:
                selected = call
        # Validate untrusted arguments before executing any part of the batch.
        args: dict[str, dict] = {}
        invalid: dict[str, dict] = {}
        for call in turn.tool_calls:
            if call.id not in reads and call is not selected:
                continue
            try:
                parsed = json.loads(call.arguments)
                if not isinstance(parsed, dict):
                    raise ValueError("Tool arguments must be a JSON object")
                args[call.id] = validate_args(call.name, parsed)
            except ValueError as exc:
                invalid[call.id] = {
                    "status": "error",
                    "error": f"Invalid tool arguments: {exc}",
                }
        if invalid:
            session.invalid_turns += 1
            results = {
                call.id: invalid.get(
                    call.id,
                    {
                        "status": "deferred",
                        "reason": "Batch rejected due to invalid tool arguments.",
                    },
                )
                for call in turn.tool_calls
            }
            status, summary = (
                ("failed", "Repeated invalid tool calls")
                if session.invalid_turns >= 2
                else (None, "")
            )
        else:
            session.invalid_turns = 0
            values = await asyncio.gather(
                *(
                    execute_read(self.phone, self.store, call.name, args[call.id])
                    for call in reads.values()
                )
            )
            results = dict(zip(reads, values, strict=True))
            status, summary = None, ""
            if selected:
                session.checkpoint()
                result = await self._act(session, selected.name, args[selected.id], obs)
                results[selected.id] = result
                if result["status"] == "awaiting_human":
                    status, summary = "awaiting_human", result["reason"]
                elif selected.name == "finish":
                    status, summary = "completed", result["summary"]
            elif not reads:
                status, summary = "completed", turn.content

        session.history.assistant(turn)
        journal = []
        for call in turn.tool_calls:
            result = results.get(call.id, DEFERRED)
            session.history.tool(call, result)
            journal.append(
                {"tool_call_id": call.id, "name": call.name, "result": result}
            )
        session.step += 1
        step = self.store.add_step(
            session.run_id,
            session.step,
            obs.tree_hash,
            turn.reasoning_content,
            dumps([asdict(call) for call in turn.tool_calls]),
            dumps(journal),
        )
        self.bus.publish("run.step", step.model_dump())
        return status, summary

    async def _act(
        self, session: Session, name: str, args: dict, obs: ObserveResult
    ) -> dict:
        if name == "finish":
            return {"status": "completed", "summary": args["summary"]}
        if name == "request_human_approval":
            action = await requested_action(
                self.phone, self.store, obs, args, session.watch
            )
            scope, proposal = session.watch, {"request": args}
            if action:
                action.inspect(self.gate, obs)
                scope, proposal = action.scope, action.proposal()
            session.checkpoint()
            item = self.inbox.create(
                session.run_id,
                args["kind"],
                "Human review",
                proposal,
                args["reason"],
                scope,
            )
            return {"status": "awaiting_human", "reason": item.reason}

        action = await bind_action(
            self.phone, self.store, obs, name, args, session.watch
        )
        verdict = action.inspect(self.gate, obs)
        session.checkpoint()
        if not verdict.allowed:
            item = self.inbox.create(
                session.run_id,
                "draft_reply",
                "Review reply",
                action.proposal(),
                verdict.reason,
                action.scope,
            )
            return {"status": "awaiting_human", "reason": item.reason}

        if action.policy.mode == "autonomous" and outbound(name, args, obs):
            await pace_reply(action.policy, self.sleep_fn)
        # The user may change screens or recipients during thinking.
        session.checkpoint()
        current = (
            await safe_screen(
                self.phone,
                self.gate,
                self.bus,
                annotate_som=False,
                publish_viewport=False,
            )
        ).result
        fresh = await bind_action(
            self.phone, self.store, current, name, args, session.watch
        )
        if (
            not action.matches_live(fresh, obs, current)
            or not fresh.inspect(self.gate, current).allowed
        ):
            return {
                "status": "deferred",
                "reason": "Screen, recipient or policy changed.",
            }
        session.checkpoint()
        result = await fresh.execute(self.phone, self.store, current)
        session.record_action(obs.tree_hash, name, args)
        return result
