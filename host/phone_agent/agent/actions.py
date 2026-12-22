"""Bind a tool to the actual foreground app or active notification recipient."""

import json
from dataclasses import dataclass
from hashlib import sha256
from time import time_ns

from phone_agent.daemon.events import EventBus
from phone_agent.device.controller import Observation, PhoneController
from phone_agent.device.protocol import (
    ErrorCode,
    NotificationEvent,
    ObserveResult,
    PortalRpcError,
    RpcError,
)
from phone_agent.memory.models import Policy
from phone_agent.memory.store import MemoryStore

from .safety import (
    PROTECTED,
    SECURE,
    SafetyGate,
    SafetyVerdict,
    UnsafeAction,
    outbound,
    protected_client,
)
from .scope import Scope, bind_submission, screen_scope
from .tools import execute_device, validate_args


async def safe_screen(
    phone: PhoneController,
    gate: SafetyGate,
    bus: EventBus,
    *,
    include_screenshot: bool = True,
    annotate_som: bool = True,
    publish_viewport: bool = True,
) -> Observation:
    try:
        screen = await phone.observe(
            include_screenshot=include_screenshot, annotate_som=annotate_som
        )
    except PortalRpcError as exc:
        if exc.code == ErrorCode.SCREENSHOT_SECURE_WINDOW:
            bus.clear_viewport()
            raise UnsafeAction(SECURE) from exc
        raise
    verdict = gate.inspect_observation(screen.result)
    if not verdict.allowed:
        bus.clear_viewport()
        raise UnsafeAction(verdict)
    if include_screenshot and publish_viewport:
        bus.viewport(screen)
    return screen


def recipient(event: NotificationEvent) -> str:
    return event.conversation_title or event.title or event.key


@dataclass(frozen=True)
class BoundAction:
    name: str
    args: dict
    scope: Scope
    policy: Policy
    binding: dict

    def proposal(self) -> dict:
        return {"tool": self.name, "args": self.args, **self.binding}

    def inspect(self, gate: SafetyGate, obs: ObserveResult) -> SafetyVerdict:
        verdict = gate.inspect_action(self.name, self.args, obs, self.policy)
        if not verdict.allowed and verdict.kind != "draft_reply":
            raise UnsafeAction(verdict)
        return verdict

    def matches_live(
        self, other: "BoundAction", before: ObserveResult, after: ObserveResult
    ) -> bool:
        if self.name == "reply_notification" or other.name == "reply_notification":
            return other == self
        if (
            other.name != self.name
            or other.args != self.args
            or other.scope != self.scope
            or other.policy != self.policy
            or after.screen != before.screen
            or other.binding.get("draft_text") != self.binding.get("draft_text")
        ):
            return False
        # Navigation actions (back/home/launch) must not defer when a transient
        # Toast or video overlay briefly flips activity_name.
        if self.name in {"global_action", "launch_app"}:
            return after.package_name == before.package_name
        if (
            after.package_name != before.package_name
            or after.activity_name != before.activity_name
        ):
            return False
        if "node_id" in self.args:
            node_id = self.args["node_id"]
            old = next((n for n in before.nodes if n.id == node_id), None)
            new = next((n for n in after.nodes if n.id == node_id), None)
            if old is None or new is None:
                return False
            return (
                old.role,
                old.text,
                old.desc,
                old.hint,
                old.resource_id,
                old.bounds,
                old.enabled,
            ) == (
                new.role,
                new.text,
                new.desc,
                new.hint,
                new.resource_id,
                new.bounds,
                new.enabled,
            )
        return True

    async def execute(
        self, phone: PhoneController, store: MemoryStore, obs: ObserveResult
    ) -> dict:
        result = await execute_device(phone, self.name, self.args, obs)
        if outbound(self.name, self.args, obs):
            text = self.args.get("text", self.binding.get("draft_text"))
            if text:
                store.log_message(
                    self.scope.platform,
                    self.scope.handle,
                    "self",
                    "outbound",
                    text,
                    time_ns() // 1_000_000,
                )
        return result


async def bind_action(
    phone: PhoneController,
    store: MemoryStore,
    obs: ObserveResult,
    name: str,
    args: dict,
    watch: Scope,
) -> BoundAction:
    if name == "reply_notification":
        notifications = await phone.list_notifications()
        event = next((n for n in notifications.active if n.key == args["key"]), None)
        if event is None or not event.has_inline_reply:
            code = (
                ErrorCode.NOTIFICATION_NOT_FOUND
                if event is None
                else ErrorCode.NO_INLINE_REPLY
            )
            raise PortalRpcError(RpcError(code=code.value, message=code.name))
        scope = Scope(event.package_name, recipient(event))
        binding = {
            "post_time_ms": event.post_time_ms,
            "notification_digest": sha256(event.model_dump_json().encode()).hexdigest(),
        }
        if watch.platform and scope != watch:
            raise UnsafeAction(
                SafetyVerdict(False, "recipient", "Notification recipient changed.")
            )
    else:
        scope = screen_scope(store, obs, watch)
        # The Portal hash omits focus and some labels. Bind approvals to those too.
        surface = obs.model_dump_json(
            exclude={"snapshot_id", "timestamp_ms", "screenshot", "screenshot_error"}
        )
        binding = {
            "tree_hash": obs.tree_hash,
            "package_name": obs.package_name,
            "activity_name": obs.activity_name,
            "surface_digest": sha256(surface.encode()).hexdigest(),
        }
        if name == "launch_app":
            destination = args["package_name"]
            if store.resolve_policy(destination, "").mode == "observe_only":
                raise UnsafeAction(
                    SafetyVerdict(False, "observe_only", "Target is observe-only.")
                )
        else:
            destination = scope.platform
        if watch.platform and destination != watch.platform:
            raise UnsafeAction(
                SafetyVerdict(False, "recipient", "Outside watched conversation.")
            )
        if watch.handle and (name == "input_text" or outbound(name, args, obs)):
            if not any(watch.handle in (n.text, n.desc) for n in obs.nodes):
                raise UnsafeAction(
                    SafetyVerdict(False, "recipient", "Cannot verify chat recipient.")
                )
        if name == "input_text" and args.get("submit"):
            args = bind_submission(obs, args)
        elif outbound(name, args, obs):
            inputs = [node for node in obs.nodes if node.editable and node.enabled]
            if len(inputs) == 1:
                binding.update(draft_text=inputs[0].text, draft_node_id=inputs[0].id)
    if protected_client(scope.platform) or protected_client(scope.handle):
        raise UnsafeAction(PROTECTED)
    return BoundAction(
        name, args, scope, store.resolve_policy(scope.platform, scope.handle), binding
    )


async def requested_action(
    phone: PhoneController,
    store: MemoryStore,
    obs: ObserveResult,
    args: dict,
    watch: Scope,
) -> BoundAction | None:
    """An open-ended question stays review-only unless a target is unambiguous."""
    text = args.get("proposed_text")
    if not text:
        return None
    handle = args.get("conversation_key", watch.handle)
    if handle:
        matches = [
            n
            for n in (await phone.list_notifications()).active
            if n.has_inline_reply
            and recipient(n) == handle
            and (not watch.platform or watch.platform == n.package_name)
        ]
        if len(matches) != 1:
            return None
        name, payload = "reply_notification", {"key": matches[0].key, "text": text}
    else:
        focused = [n for n in obs.nodes if n.focused and n.editable]
        if len(focused) != 1:
            return None
        name, payload = (
            "input_text",
            {
                "text": text,
                "node_id": focused[0].id,
                "clear": True,
                "submit": args["kind"] == "draft_reply",
            },
        )
    return await bind_action(
        phone, store, obs, name, validate_args(name, payload), watch
    )


def dumps(value: object) -> str:
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
