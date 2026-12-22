"""Offline device and streamed model used through the actual runtime and HTTP API."""

import asyncio
import json

from phone_agent.config import Settings
from phone_agent.daemon.runtime import PhoneAgentRuntime
from phone_agent.device.controller import Observation
from phone_agent.device.protocol import (
    ActionResult,
    InputResult,
    NotificationEvent,
    Notifications,
    ObserveResult,
    PingResult,
    SettleResult,
)
from phone_agent.device.som import annotate_screenshot
from phone_agent.llm.deepseek import ModelTurn, ToolCall


class LocalPhone:
    def __init__(self, observation, jpeg, notification):
        self.client = self.adb = self
        self.obs = ObserveResult.model_validate(observation)
        self.jpeg = jpeg
        self.notification = NotificationEvent.model_validate(notification)
        self.trace = []
        self.stream = asyncio.Queue()

    async def events(self):
        while True:
            event = await self.stream.get()
            if event is None:
                raise ConnectionError("USB disconnected")
            yield event

    async def ping(self):
        return PingResult(
            ok=True,
            version="0.1.0",
            a11y_connected=True,
            notif_connected=True,
            sdk_int=34,
            screen={"width": 1080, "height": 2388, "rotation": 0},
        )

    async def observe(self, include_screenshot=True, annotate_som=True):
        raw = self.jpeg if include_screenshot else None
        marked = (
            annotate_screenshot(raw, self.obs.nodes, (1080, 2388))
            if raw and annotate_som
            else None
        )
        return Observation(self.obs, raw, marked)

    async def list_notifications(self):
        return Notifications(active=[self.notification], recent=[self.notification])

    async def wait_idle(self):
        return SettleResult(settled=True, elapsed_ms=250, event_count=1)

    async def tap(self, x, y):
        self.trace.append(("tap", x, y))
        return await self.wait_idle()

    async def swipe(self, start_x, start_y, end_x, end_y, duration_ms):
        self.trace.append(("swipe", start_x, start_y, end_x, end_y, duration_ms))
        return await self.wait_idle()

    async def global_action(self, action):
        self.trace.append(("global", action))
        return await self.wait_idle()

    async def launch_app(self, package_name, deep_link=None):
        self.trace.append(("launch", package_name, deep_link))
        return await self.wait_idle()

    async def reply(self, key, text):
        self.trace.append(("reply", key, text))
        return ActionResult(ok=True)

    async def input_text(
        self, text, snapshot_id=None, node_id=None, clear=False, submit=False
    ):
        self.trace.append(("input", text, snapshot_id, node_id, clear, submit))
        return InputResult(ok=True, method="set_text"), await self.wait_idle()

    async def push_media(self, path, remote_dir):
        self.trace.append(("media", path.name))
        return remote_dir + "/" + path.name


class ScriptedModel:
    def __init__(self, key):
        self.key = key
        self.started = asyncio.Event()
        self.goal = None

    async def complete(
        self, messages, tools, *, on_reasoning_delta=None, on_content_delta=None
    ):
        await on_reasoning_delta("test-delta")
        self.started.set()
        self.goal = messages[1]["content"]
        if self.goal == "hold":
            await asyncio.Event().wait()
        args = json.dumps({"key": self.key, "text": "待审草稿"})
        return ModelTurn(
            "test-delta", "", [ToolCall("t1", "reply_notification", args)], "tool_calls"
        )


def local_runtime(tmp_path, observation, jpeg, notification):
    return PhoneAgentRuntime(
        Settings(data_dir=tmp_path),
        phone=LocalPhone(observation, jpeg, notification),
        model=ScriptedModel(notification["key"]),
    )
