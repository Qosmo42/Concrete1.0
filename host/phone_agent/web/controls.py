"""Device endpoints share the kernel's lease, action validation and policy checks."""

from pathlib import Path
from typing import Literal

from fastapi import APIRouter, HTTPException, Request

from ..agent.actions import bind_action, dumps, safe_screen
from ..agent.safety import (
    PROTECTED,
    SafetyGate,
    UnsafeAction,
    outbound,
    protected_client,
)
from ..agent.scope import Scope
from ..agent.tools import Args, Launch, Name, execute_device, validate_args
from ..daemon.arbiter import LeaseUnavailable, Priority
from ..daemon.events import viewport_data
from ..daemon.runtime import PhoneAgentRuntime
from ..device.protocol import GlobalAction


class Observe(Args):
    include_screenshot: bool = True
    annotate_som: bool = True


class Action(Args):
    action: Literal["tap_node", "tap", "long_press", "swipe", "input_text", "global"]
    source: Literal["web", "mcp"] = "web"
    node_id: int | None = None
    x: int | None = None
    y: int | None = None
    end_x: int | None = None
    end_y: int | None = None
    text: str | None = None
    clear: bool = False
    submit: bool = False
    global_action: GlobalAction | None = None

    def device_args(self) -> tuple[str, dict]:
        name = self.action
        args = self.model_dump(exclude={"action", "source"}, exclude_none=True)
        if name != "input_text":
            if args.pop("clear") or args.pop("submit"):
                raise ValueError("clear and submit require input_text")
        if name == "global":
            name = "global_action"
            args["action"] = args.pop("global_action", None)
        elif name == "swipe":
            args["start_x"] = args.pop("x", None)
            args["start_y"] = args.pop("y", None)
        return name, validate_args(name, args)


class Media(Args):
    local_path: Name
    remote_dir: Name = "/sdcard/Pictures/PhoneAgent"


def device_routes(runtime: PhoneAgentRuntime) -> APIRouter:
    api = APIRouter(prefix="/api")
    gate = SafetyGate()

    @api.post("/observe")
    async def observe(body: Observe, request: Request):
        phone = runtime.require_phone()
        priority = Priority.INTERACTIVE_MISSION
        if runtime.arbiter.takeover_active and "origin" in request.headers:
            priority = Priority.HUMAN_TAKEOVER
        async with runtime.arbiter.acquire(priority, "observe"):
            # A raw-only MCP read must leave the shared SoM viewport usable.
            view = await safe_screen(
                phone,
                gate,
                runtime.bus,
                include_screenshot=body.include_screenshot,
                annotate_som=body.include_screenshot,
            )
            if not body.include_screenshot:
                return viewport_data(view)
            payload = runtime.bus.latest_viewport
            return payload if body.annotate_som else {**payload, "som_base64": None}

    async def act(source: str, name: str, args: dict):
        phone = runtime.require_phone()
        human = source == "web"
        priority = Priority.HUMAN_TAKEOVER if human else Priority.INTERACTIVE_MISSION
        previous = runtime.bus.latest_viewport
        async with runtime.arbiter.acquire(priority, source) as lease:
            if human:
                obs = (
                    await phone.observe(include_screenshot=False, annotate_som=False)
                ).result
                if (
                    protected_client(obs.package_name)
                    or protected_client(obs.activity_name)
                    or (
                        name == "launch_app"
                        and (
                            protected_client(args["package_name"])
                            or protected_client(args.get("deep_link") or "")
                        )
                    )
                ):
                    raise UnsafeAction(PROTECTED)
                if (
                    previous
                    and name not in {"global_action", "launch_app"}
                    and (
                        previous["package_name"] != obs.package_name
                        or previous["activity_name"] != obs.activity_name
                        or previous["screen"] != obs.screen.model_dump()
                    )
                ):
                    raise HTTPException(
                        409, "Screen changed. Review the updated viewport."
                    )
                if lease.preempted.is_set():
                    raise LeaseUnavailable("Action preempted")
                result = await execute_device(phone, name, args, obs)
                try:
                    await safe_screen(phone, gate, runtime.bus)
                except UnsafeAction:
                    return {**result, "viewport_hidden": True}
                return result

            screen = await safe_screen(
                phone, gate, runtime.bus, annotate_som=False, publish_viewport=False
            )
            obs = screen.result
            strict_hash = name == "tap_node" or outbound(name, args, obs)
            if (
                previous
                and name not in {"global_action", "launch_app"}
                and (
                    previous["package_name"] != obs.package_name
                    or previous["activity_name"] != obs.activity_name
                    or previous["screen"] != obs.screen.model_dump()
                    or (strict_hash and previous["tree_hash"] != obs.tree_hash)
                )
            ):
                raise HTTPException(409, "Screen changed. Review the updated viewport.")
            action = await bind_action(phone, runtime.store, obs, name, args, Scope())
            verdict = action.inspect(gate, obs)
            if not verdict.allowed:
                run = runtime.store.create_run(f"Review {name}", source)
                approval = runtime.store.create_approval(
                    run.id,
                    "draft_reply",
                    f"Review {name}",
                    dumps(action.proposal()),
                    verdict.reason,
                    action.scope.platform,
                    action.scope.handle,
                )
                runtime.missions.finish(run.id, "awaiting_human", verdict.reason)
                runtime.bus.publish("approval.created", approval.model_dump())
                return {"status": "awaiting_human", "approval_id": approval.id}
            if lease.preempted.is_set():
                raise LeaseUnavailable("Action preempted")
            result = await action.execute(phone, runtime.store, obs)
            await safe_screen(phone, gate, runtime.bus)
            return result

    @api.post("/act")
    async def manual(body: Action):
        return await act(body.source, *body.device_args())

    @api.post("/apps/launch")
    async def launch(body: Launch):
        return await act("mcp", "launch_app", body.model_dump(exclude_none=True))

    @api.post("/media/push")
    async def push(body: Media):
        phone = runtime.require_phone()
        async with runtime.arbiter.acquire(Priority.INTERACTIVE_MISSION, "media"):
            try:
                remote = await phone.adb.push_media(
                    Path(body.local_path), body.remote_dir
                )
            except RuntimeError as exc:
                raise HTTPException(502, str(exc)) from exc
            return {"remote_path": remote}

    @api.get("/notifications")
    async def notifications():
        return await runtime.require_phone().list_notifications()

    return api
