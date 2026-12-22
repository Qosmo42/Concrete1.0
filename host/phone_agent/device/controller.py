"""High-level device operations over a connected Portal and its ADB transport."""

import base64
from dataclasses import dataclass

from pydantic import TypeAdapter

from .adb import AdbShell
from .protocol import (
    ActionResult,
    AppInfo,
    ErrorCode,
    GlobalAction,
    InputResult,
    Method,
    Notifications,
    ObserveResult,
    PingResult,
    PortalRpcError,
    RpcError,
    SettleResult,
)
from .som import annotate_screenshot
from .ws_client import PortalClient


@dataclass(frozen=True)
class Observation:
    """Keep the original wire result separate from host-produced images."""

    result: ObserveResult
    raw_jpeg: bytes | None
    som_jpeg: bytes | None


class PhoneController:
    def __init__(self, client: PortalClient, adb: AdbShell):
        self.client = client
        self.adb = adb

    async def ping(self) -> PingResult:
        return PingResult.model_validate(await self.client.call("system.ping"))

    async def observe(
        self, include_screenshot: bool = True, annotate_som: bool = True
    ) -> Observation:
        payload = await self.client.call(
            "ui.observe", {"include_screenshot": include_screenshot}
        )
        result = ObserveResult.model_validate(payload)
        if result.screenshot_error == "SCREENSHOT_SECURE_WINDOW":
            raise PortalRpcError(
                RpcError(
                    code=ErrorCode.SCREENSHOT_SECURE_WINDOW.value,
                    message=result.screenshot_error,
                )
            )
        if not include_screenshot:
            if result.screenshot is not None or result.screenshot_error is not None:
                raise ValueError(
                    "Unexpected screenshot response for a tree-only request"
                )
            return Observation(result, None, None)
        if result.screenshot_error == "SCREENSHOT_COOLDOWN":
            raw = await self.adb.screencap_jpeg()
        elif result.screenshot is not None:
            raw = base64.b64decode(result.screenshot.base64, validate=True)
        else:
            raise ValueError("Missing requested screenshot and screenshot_error")
        marked = None
        if annotate_som:
            size = (result.screen.width, result.screen.height)
            marked = annotate_screenshot(raw, result.nodes, size)
        return Observation(result, raw, marked)

    async def wait_idle(
        self, quiet_ms: int = 250, timeout_ms: int = 4000
    ) -> SettleResult:
        payload = await self.client.call(
            "ui.wait_idle",
            {"quiet_ms": quiet_ms, "timeout_ms": timeout_ms},
            timeout_s=timeout_ms / 1000 + 10,
        )
        return SettleResult.model_validate(payload)

    async def _mutate(
        self,
        method: Method,
        *,
        duration_ms: int | None = None,
        quiet_ms: int = 250,
        timeout_ms: int = 4000,
        **params: object,
    ) -> SettleResult:
        timeout_s = 10.0
        if duration_ms is not None:
            params["duration_ms"] = duration_ms
            timeout_s += duration_ms / 1000
        payload = await self.client.call(method, params, timeout_s=timeout_s)
        ActionResult.model_validate(payload)
        return await self.wait_idle(quiet_ms=quiet_ms, timeout_ms=timeout_ms)

    async def tap_node(self, snapshot_id: str, node_id: int) -> SettleResult:
        return await self._mutate(
            "action.tap_node", snapshot_id=snapshot_id, node_id=node_id
        )

    async def tap(self, x: int, y: int, duration_ms: int = 55) -> SettleResult:
        return await self._mutate("action.tap", x=x, y=y, duration_ms=duration_ms)

    async def long_press(self, x: int, y: int, duration_ms: int = 650) -> SettleResult:
        return await self._mutate(
            "action.long_press", x=x, y=y, duration_ms=duration_ms
        )

    async def swipe(
        self, start_x: int, start_y: int, end_x: int, end_y: int, duration_ms: int = 360
    ) -> SettleResult:
        return await self._mutate(
            "action.swipe",
            start_x=start_x,
            start_y=start_y,
            end_x=end_x,
            end_y=end_y,
            duration_ms=duration_ms,
        )

    async def input_text(
        self,
        text: str,
        snapshot_id: str | None = None,
        node_id: int | None = None,
        clear: bool = False,
        submit: bool = False,
    ) -> tuple[InputResult, SettleResult]:
        if (snapshot_id is None) != (node_id is None):
            raise ValueError("snapshot_id and node_id must be provided together")
        params: dict[str, object] = {"text": text, "clear": clear, "submit": submit}
        if node_id is not None:
            params.update(snapshot_id=snapshot_id, node_id=node_id)
        result = InputResult.model_validate(
            await self.client.call("action.input_text", params)
        )
        return result, await self.wait_idle()

    async def global_action(self, action: GlobalAction) -> SettleResult:
        return await self._mutate("action.global", action=action)

    async def launch_app(
        self, package_name: str, deep_link: str | None = None
    ) -> SettleResult:
        params = {"package_name": package_name}
        if deep_link is not None:
            params["deep_link"] = deep_link
        return await self._mutate("app.launch", quiet_ms=450, timeout_ms=5000, **params)

    async def list_apps(self) -> list[AppInfo]:
        return TypeAdapter(list[AppInfo]).validate_python(
            await self.client.call("app.list")
        )

    async def list_notifications(self) -> Notifications:
        return Notifications.model_validate(await self.client.call("notif.list"))

    async def reply(self, key: str, text: str) -> ActionResult:
        payload = await self.client.call("notif.reply", {"key": key, "text": text})
        return ActionResult.model_validate(payload)
