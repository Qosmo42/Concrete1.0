import asyncio
import json

import pytest

from phone_agent.agent.safety import SafetyGate
from phone_agent.agent.tools import DEFERRED, TOOLS, validate_args
from phone_agent.device.protocol import (
    Notifications,
)
from phone_agent.memory.store import MemoryStore

from .kernel_support import SETTLE, Phone, call, kernel, run


@pytest.fixture
def store(tmp_path):
    with_store = MemoryStore(tmp_path)
    try:
        yield with_store
    finally:
        with_store.close()


@pytest.fixture
def phone(observation, notification):
    return Phone(observation, notification)


@pytest.mark.parametrize(
    ("field", "text", "kind"),
    [
        ("text", "确认支付", "payment"),
        ("desc", "Pay NOW", "payment"),
        ("hint", "输入密码", "credentials"),
        ("resource_id", "login_password", "credentials"),
        ("hint", "PIN", "credentials"),
        ("text", "Cloudflare Turnstile", "verification"),
        ("desc", "人机验证", "verification"),
        ("text", "永久删除账号", "account_danger"),
        ("text", "deactivate account", "account_danger"),
    ],
)
def test_sensitive_node_fields(phone, field, text, kind):
    setattr(phone.obs.nodes[0], field, text)
    verdict = SafetyGate().inspect_observation(phone.obs)
    assert not verdict.allowed and verdict.kind == kind


def test_activity_package_and_secure_markers(phone):
    obs = phone.obs
    gate = SafetyGate()
    obs.activity_name = ".ConfirmPaymentActivity"
    assert gate.inspect_observation(obs).kind == "payment"
    obs.package_name = "com.openai.codex"
    assert gate.inspect_observation(obs).kind == "protected_client"
    obs.screenshot_error = "SCREENSHOT_SECURE_WINDOW"
    assert gate.inspect_observation(obs).kind == "secure_window"


def test_coordinate_send_cannot_bypass_policy(phone, store):
    gate = SafetyGate()
    policy = store.resolve_policy("com.tencent.mm", "")
    assert (
        gate.inspect_action("tap", {"x": 950, "y": 2200}, phone.obs, policy).kind
        == "draft_reply"
    )
    assert (
        gate.inspect_action(
            "launch_app", {"package_name": "com.google.antigravity"}, phone.obs, policy
        ).kind
        == "protected_client"
    )
    phone.obs.nodes[0].hint = "enter password"
    assert (
        gate.inspect_action(
            "input_text", {"node_id": 1, "text": "x"}, phone.obs, policy
        ).kind
        == "credentials"
    )


@pytest.mark.parametrize("secure", [True, False])
async def test_hard_stop_before_model_and_no_approval_bypass(phone, store, secure):
    phone.secure = secure
    if not secure:
        phone.obs.activity_name = ".DeleteAccountActivity"
    k = kernel(phone, store)
    task = await run(k)
    assert task.status == "awaiting_human"
    assert k.model.history == [] and k.bus.latest_viewport is None
    (item,) = store.list_approvals("pending")
    assert item.kind == "safety_gate"
    with pytest.raises(ValueError, match="manual"):
        await k.execute_approved(item.id)
    assert phone.actions == []


async def test_parallel_reads_one_mutation_then_stall_warning(phone, store):
    barrier = asyncio.Barrier(2)

    async def apps():
        await barrier.wait()
        return []

    async def notifs():
        await barrier.wait()
        return Notifications(active=[phone.event], recent=[])

    phone.list_apps, phone.list_notifications = apps, notifs
    k = kernel(
        phone,
        store,
        [
            call("app_list"),
            call("tap", x=10, y=20),
            call("notif_list"),
            call("global_action", action="home"),
            call("finish", summary="too early"),
        ],
        [call("tap", x=10, y=20)],
        [call("finish", summary="done")],
    )
    with k.bus.subscribe() as queue:
        async with asyncio.timeout(2):
            task = await run(k)
    assert task.final_summary == "done" and task.steps_count == 3
    assert phone.actions == [("tap", 10, 20), ("tap", 10, 20)]
    journal = store.list_steps(task.id)
    results = json.loads(journal[0].tool_results_json)
    assert [r["result"] for r in results[3:]] == [DEFERRED, DEFERRED]
    assert results[1]["result"]["settle"] == SETTLE.model_dump()
    last = k.model.history[-1][-1]
    assert "[STALL_DETECTED]" in last["content"][0]["text"]
    assert last["content"][1]["image_url"]["url"].endswith("bWFya2Vk")
    assert journal[0].reasoning == "partial"
    events = [queue.get_nowait()["type"] for _ in range(queue.qsize())]
    assert events.count("run.reasoning_delta") == 3 and events.count("run.step") == 3
    assert events[-1] == "run.finished"


def test_normal_chat_and_pin_buttons_do_not_false_trigger(phone):
    gate = SafetyGate()
    obs = phone.obs
    obs.nodes[0].text = "Pin chat"
    obs.nodes[0].desc = "Pin"
    obs.nodes[0].resource_id = "btn_pin"
    assert gate.inspect_observation(obs).allowed
    obs.nodes[0].text = "老板，我登录网站收不到验证码，WiFi 密码是多少？"
    obs.nodes[0].desc = ""
    obs.nodes[0].resource_id = "msg_body"
    assert gate.inspect_observation(obs).allowed
    obs.nodes[0].hint = "验证码"
    assert gate.inspect_observation(obs).kind == "verification"
    obs.nodes[0].hint = ""
    obs.nodes[0].editable = True
    obs.nodes[0].text = "密码"
    assert gate.inspect_observation(obs).kind == "credentials"


async def test_dynamic_clock_tick_does_not_defer_navigation(phone, store):
    clock = phone.obs.nodes[0].model_copy(
        update={
            "id": 2,
            "role": "text",
            "text": "16:58",
            "clickable": False,
            "resource_id": "clock",
            "bounds": [20, 10, 120, 40],
        }
    )
    phone.obs.nodes[0].text = "设置"
    phone.obs.nodes[0].resource_id = "btn_settings"
    phone.obs.nodes.append(clock)
    k = kernel(
        phone,
        store,
        [call("tap_node", node_id=1)],
        [call("finish", summary="opened")],
    )
    complete = k.model.complete
    ticked = False

    async def tick(*args, **kwargs):
        nonlocal ticked
        if not ticked:
            ticked = True
            phone.obs.nodes[1].text = "16:59"
            phone.obs.tree_hash = "clock-ticked"
        return await complete(*args, **kwargs)

    k.model.complete = tick
    task = await run(k)
    assert task.status == "completed" and task.final_summary == "opened"
    assert phone.actions == [("tap_node", "snap-2", 1)]


async def test_single_invalid_tool_call_recovers_while_repeated_fails(phone, store):
    k = kernel(
        phone,
        store,
        [call("tap_node", node_id=0)],
        [call("finish", summary="recovered")],
    )
    recovered = await run(k)
    assert recovered.status == "completed" and recovered.final_summary == "recovered"
    step_results = json.loads(store.list_steps(recovered.id)[0].tool_results_json)
    assert step_results[0]["result"]["status"] == "error"

    k2 = kernel(
        phone,
        store,
        [call("tap_node", node_id=0)],
        [call("tap_node", node_id=0)],
    )
    failed = await run(k2)
    assert (
        failed.status == "failed"
        and "Repeated invalid tool calls" in failed.final_summary
    )


async def test_global_back_does_not_defer_when_toast_activity_changes(phone, store):
    k = kernel(
        phone,
        store,
        [call("global_action", action="back")],
        [call("finish", summary="returned")],
    )
    complete = k.model.complete
    flickered = False

    async def toast_fade(*args, **kwargs):
        nonlocal flickered
        if not flickered:
            flickered = True
            phone.obs.activity_name = ".NoteDetailActivity"
        return await complete(*args, **kwargs)

    phone.obs.activity_name = "android.widget.Toast"
    k.model.complete = toast_fade
    task = await run(k)
    assert task.status == "completed" and task.final_summary == "returned"
    assert phone.actions == [("global", "back")]


def test_registry_strict_args_and_contract():
    assert len(TOOLS) == 16
    for tool in TOOLS:
        assert tool["function"]["parameters"]["additionalProperties"] is False
    for args in [
        {"node_id": True},
        {"node_id": 0},
        {"node_id": 1, "snapshot_id": "foreign"},
    ]:
        with pytest.raises(ValueError):
            validate_args("tap_node", args)
