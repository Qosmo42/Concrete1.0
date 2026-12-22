"""Claim approvals transactionally, only after validating their original target."""

import asyncio
import json

from phone_agent.daemon.arbiter import (
    DeviceArbiter,
    DeviceLease,
    LeaseUnavailable,
    Priority,
)
from phone_agent.daemon.events import EventBus
from phone_agent.device.controller import PhoneController
from phone_agent.device.protocol import ObserveResult
from phone_agent.memory.models import Approval, ApprovalKind
from phone_agent.memory.store import MemoryStore

from .actions import BoundAction, Scope, bind_action, dumps, safe_screen
from .safety import SafetyGate
from .tools import DEVICE_TOOLS, validate_args


def _active(lease: DeviceLease):
    if lease.preempted.is_set():
        raise LeaseUnavailable("Approval execution preempted")


class Inbox:
    def __init__(
        self,
        phone: PhoneController,
        store: MemoryStore,
        arbiter: DeviceArbiter,
        bus: EventBus,
        gate: SafetyGate,
    ):
        self.phone, self.store, self.arbiter = phone, store, arbiter
        self.bus, self.gate = bus, gate

    def create(
        self,
        run_id: str,
        kind: ApprovalKind,
        title: str,
        proposal: dict,
        reason: str,
        scope: Scope,
    ) -> Approval:
        item = self.store.create_approval(
            run_id, kind, title, dumps(proposal), reason, scope.platform, scope.handle
        )
        self.bus.publish("approval.created", item.model_dump())
        return item

    async def execute(self, approval_id: str, edited_text: str | None) -> Approval:
        async with self.arbiter.acquire(
            Priority.INTERACTIVE_MISSION, approval_id
        ) as lease:
            item = self.store.get_approval(approval_id)
            if item.status != "pending":
                raise ValueError(f"Approval already {item.status}")
            proposal = json.loads(item.proposed_action_json)
            tool = proposal.get("tool")
            if item.kind == "safety_gate" or tool not in DEVICE_TOOLS:
                raise ValueError(
                    "This review requires manual intervention on the device"
                )
            args = proposal["args"]
            edit_field = edited_text is not None and "text" not in args
            if edit_field and "draft_node_id" not in proposal:
                raise ValueError("This approval has no editable message")
            if edited_text is not None and not edit_field:
                args["text"] = edited_text
            args = validate_args(tool, args)
            obs = (await safe_screen(self.phone, self.gate, self.bus)).result
            scope = Scope(item.platform, item.conversation_key)
            action = await bind_action(self.phone, self.store, obs, tool, args, scope)
            if action.scope != scope or action.proposal() != proposal:
                raise ValueError("Approval target has changed")
            action.inspect(self.gate, obs)
            _active(lease)
            # One atomic pending -> approved transition precedes the first side effect.
            # An uncertain delivery cannot be retried by a duplicate approval.
            claimed = self.store.resolve_approval(approval_id, "approved")
            try:
                if edit_field and edited_text != proposal["draft_text"]:
                    obs, action = await self._edit(lease, obs, action, edited_text)
                _active(lease)
                await action.execute(self.phone, self.store, obs)
                executed = self.store.resolve_approval(approval_id, "executed")
            except (Exception, asyncio.CancelledError) as exc:
                # An action may have reached Android before the connection failed.
                self.bus.publish("approval.resolved", claimed.model_dump())
                run = self.store.update_run(
                    item.run_id,
                    "failed",
                    f"Approved action outcome uncertain ({type(exc).__name__}). "
                    "Check the device before acting again.",
                )
                self.bus.publish("run.finished", run.model_dump())
                raise
            self.bus.publish("approval.resolved", executed.model_dump())
            run = self.store.update_run(
                item.run_id, "completed", "Approved action executed"
            )
            self.bus.publish("run.finished", run.model_dump())
            return executed

    async def _edit(
        self, lease: DeviceLease, obs: ObserveResult, action: BoundAction, text: str
    ) -> tuple[ObserveResult, BoundAction]:
        node_id = action.binding["draft_node_id"]
        await self.phone.input_text(
            text=text, node_id=node_id, snapshot_id=obs.snapshot_id, clear=True
        )
        updated = (await safe_screen(self.phone, self.gate, self.bus)).result
        expected = [
            n.model_copy(update={"text": text}) if n.id == node_id else n
            for n in obs.nodes
        ]
        if (
            updated.package_name != obs.package_name
            or updated.activity_name != obs.activity_name
            or updated.nodes != expected
        ):
            raise ValueError("Edited text or send target could not be verified")
        send = await bind_action(
            self.phone, self.store, updated, action.name, action.args, action.scope
        )
        send.inspect(self.gate, updated)
        _active(lease)
        return updated, send
