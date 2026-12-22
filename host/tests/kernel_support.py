import asyncio
import json
from copy import deepcopy

import pytest

from phone_agent.agent.kernel import AgentKernel
from phone_agent.agent.tools import TOOLS
from phone_agent.config import Settings
from phone_agent.daemon.arbiter import DeviceArbiter
from phone_agent.daemon.events import EventBus
from phone_agent.device.controller import Observation
from phone_agent.device.protocol import (
    ActionResult,
    InputResult,
    NotificationEvent,
    Notifications,
    ObserveResult,
    PortalRpcError,
    RpcError,
    SettleResult,
)
from phone_agent.llm.deepseek import ModelTurn, ToolCall


def call(name, **args):
    return ToolCall(name, name, json.dumps(args))


class Scripted:
    def __init__(self, *turns):
        self.turns = iter(turns)
        self.history = []

    async def complete(
        self, messages, tools, *, on_reasoning_delta, on_content_delta=None
    ):
        assert tools == TOOLS
        self.history.append(deepcopy(messages))
        await on_reasoning_delta("partial")
        return ModelTurn("partial", "", next(self.turns), "tool_calls")


SETTLE = SettleResult(settled=True, elapsed_ms=250, event_count=1)


class Phone:
    def __init__(self, obs, event):
        self.obs = ObserveResult.model_validate(obs)
        self.event = NotificationEvent.model_validate(event)
        self.actions = []
        self.secure = False
        self.i = 0

    async def observe(self, include_screenshot=True, annotate_som=True):
        self.i += 1
        if self.secure:
            raise PortalRpcError(
                RpcError(code=-32011, message="SCREENSHOT_SECURE_WINDOW")
            )
        snapshot = self.obs.model_copy(
            update={"snapshot_id": f"snap-{self.i}"}, deep=True
        )
        return Observation(
            snapshot,
            b"raw" if include_screenshot else None,
            b"marked" if include_screenshot and annotate_som else None,
        )

    async def list_notifications(self):
        return Notifications(active=[self.event], recent=[])

    async def reply(self, key, text):
        self.actions.append(("reply", key, text))
        return ActionResult(ok=True)

    async def wait_idle(self):
        self.actions.append("settled")
        return SETTLE

    async def tap(self, x, y):
        self.actions.append(("tap", x, y))
        return SETTLE

    async def tap_node(self, snapshot_id, node_id):
        self.actions.append(("tap_node", snapshot_id, node_id))
        return SETTLE

    async def global_action(self, action):
        self.actions.append(("global", action))
        return SETTLE

    async def input_text(self, text, snapshot_id, node_id, clear=False, submit=False):
        self.actions.append(("input", snapshot_id, node_id, text, clear, submit))
        self.obs.nodes[node_id - 1].text = text
        self.obs.tree_hash = "updated"
        return InputResult(ok=True, method="set_text"), SETTLE


def kernel(phone, store, *turns):
    async def no_delay(seconds):
        pytest.fail(f"unexpected delay {seconds}")

    return AgentKernel(
        Settings(),
        phone,
        store,
        Scripted(*turns),
        DeviceArbiter(),
        EventBus(),
        sleep_fn=no_delay,
    )


async def run(k, source="web", **kwargs):
    task = k.store.create_run("goal", source)
    return await k.run(task.id, cancel_event=asyncio.Event(), max_steps=8, **kwargs)
