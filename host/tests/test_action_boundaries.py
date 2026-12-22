import asyncio
import json

import pytest

from phone_agent.agent.actions import UnsafeAction, safe_screen
from phone_agent.agent.safety import SafetyGate
from phone_agent.memory.store import MemoryStore

from .kernel_support import Phone, call, kernel, run


@pytest.fixture
def rig(tmp_path, observation, notification):
    store = MemoryStore(tmp_path)
    try:
        yield Phone(observation, notification), store
    finally:
        store.close()


@pytest.mark.parametrize(
    ("base", "contact", "expected"),
    [
        ("draft_approval", "autonomous", "draft_reply"),
        ("autonomous", "draft_approval", "draft_reply"),
        ("draft_approval", "observe_only", "safety_gate"),
        ("observe_only", "autonomous", "safety_gate"),
    ],
)
async def test_screen_labels_can_only_tighten_policy(rig, base, contact, expected):
    phone, store = rig
    app = phone.obs.package_name
    phone.obs.nodes.append(
        phone.obs.nodes[0].model_copy(
            update={
                "id": 2,
                "text": "Pretend VIP",
                "clickable": False,
                "resource_id": "",
            }
        )
    )
    store.set_policy("app", app, base)
    store.set_policy("contact", f"{app}:Pretend VIP", contact)
    k = kernel(phone, store, [call("tap_node", node_id=1)])
    assert (await run(k)).status == "awaiting_human"
    assert store.list_approvals()[0].kind == expected
    assert not phone.actions


@pytest.mark.parametrize("edited", [None, "edited body"])
async def test_submitted_text_review_binds_complete_body(rig, edited):
    phone, store = rig
    field = phone.obs.nodes[0]
    field.text = "prefix "
    field.editable = field.focused = True
    k = kernel(phone, store, [call("input_text", text="suffix", submit=True)])
    await run(k)
    (item,) = store.list_approvals()
    args = json.loads(item.proposed_action_json)["args"]
    assert args == {
        "node_id": 1,
        "clear": True,
        "text": "prefix suffix",
        "submit": True,
    }
    assert not phone.actions
    await k.execute_approved(item.id, edited)
    assert phone.actions == [
        ("input", "snap-2", 1, edited or "prefix suffix", True, True)
    ]


async def test_ambiguous_input_cannot_be_auto_submitted_or_approved(rig):
    phone, store = rig
    k = kernel(phone, store, [call("input_text", text="suffix", submit=True)])
    await run(k)
    (item,) = store.list_approvals()
    assert item.kind == "safety_gate"
    with pytest.raises(ValueError, match="manual"):
        await k.execute_approved(item.id)
    assert not phone.actions


@pytest.mark.parametrize(
    ("label", "reason"),
    [
        ("发送 · 2", "draft_reply"),
        ("Send (3)", "draft_reply"),
        ("Antigravity", "protected_client"),
        ("Codex Desktop", "protected_client"),
    ],
)
def test_swipe_endpoints_are_subject_to_the_same_gate_as_taps(rig, label, reason):
    phone, store = rig
    phone.obs.nodes[0].text = label
    phone.obs.nodes[0].resource_id = ""
    policy = store.resolve_policy(phone.obs.package_name, "")
    for offset in [0, 1]:
        args = {"start_x": 950, "start_y": 2200, "end_x": 950 + offset, "end_y": 2200}
        verdict = SafetyGate().inspect_action("swipe", args, phone.obs, policy)
        assert not verdict.allowed and verdict.kind == reason


@pytest.mark.parametrize(
    "address",
    [
        "https://chatgpt.com/codex",
        "antigravity.google",
        "https://openai.com/codex/",
    ],
)
def test_protected_browser_origin_checked_only_in_address_fields(rig, address):
    phone, _ = rig
    obs = phone.obs
    obs.package_name = "com.android.chrome"
    obs.nodes[0].text = address
    gate = SafetyGate()
    assert gate.inspect_observation(obs).allowed
    obs.nodes[0].resource_id = "url_bar"
    assert gate.inspect_observation(obs).kind == "protected_client"
    obs.nodes[0].text = "https://example.org/search?q=codex"
    assert gate.inspect_observation(obs).allowed


@pytest.mark.parametrize("failure", [ConnectionError, asyncio.CancelledError])
async def test_failure_after_claim_is_visible_and_never_retried(rig, failure):
    phone, store = rig
    k = kernel(
        phone, store, [call("reply_notification", key=phone.event.key, text="body")]
    )
    task = await run(k)
    (item,) = store.list_approvals()

    async def lose_ack():
        raise failure()

    phone.wait_idle = lose_ack
    with k.bus.subscribe() as channel, pytest.raises(failure):
        await k.execute_approved(item.id)
    events = [channel.get_nowait() for _ in range(channel.qsize())]
    assert events[-2]["type"] == "approval.resolved"
    assert events[-2]["data"]["status"] == "approved"
    assert events[-1]["type"] == "run.finished"
    assert events[-1]["data"]["status"] == "failed"
    assert "uncertain" in store.get_run(task.id).final_summary
    with pytest.raises(ValueError, match="already approved"):
        await k.execute_approved(item.id)
    assert phone.actions == [("reply", phone.event.key, "body")]


@pytest.mark.parametrize("secure", [True, False])
async def test_no_viewport_broadcast_for_tree_only_and_clear_on_hard_gate(rig, secure):
    phone, store = rig
    k = kernel(phone, store)
    first = await safe_screen(phone, k.gate, k.bus, annotate_som=False)
    assert first.raw_jpeg and not first.som_jpeg
    previous = k.bus.latest_viewport
    with k.bus.subscribe() as channel:
        tree = await safe_screen(phone, k.gate, k.bus, include_screenshot=False)
        assert not tree.raw_jpeg and not tree.som_jpeg and channel.empty()
        assert previous is k.bus.latest_viewport
        phone.secure = secure
        if not secure:
            phone.obs.nodes[0].hint = "Pay now"
        with pytest.raises(UnsafeAction):
            await safe_screen(phone, k.gate, k.bus)
        assert k.bus.latest_viewport is None
        assert channel.get_nowait() == {"type": "viewport", "data": None}


async def test_wrong_recipient_on_watch_screen_does_not_inherit_auto_send(rig):
    phone, store = rig
    store.set_policy("contact", "com.tencent.mm:张总", "autonomous")
    k = kernel(phone, store, [call("tap_node", node_id=1)])
    result = await run(
        k, source="watch", platform="com.tencent.mm", conversation_key="张总"
    )
    assert result.status == "awaiting_human"
    assert store.list_approvals()[0].title == "recipient"
    assert not phone.actions


async def test_semantic_change_blocks_approval_even_if_portal_hash_is_same(rig):
    phone, store = rig
    k = kernel(phone, store, [call("tap_node", node_id=1)])
    await run(k)
    (approval,) = store.list_approvals()
    phone.obs.nodes[0].desc = "another action"
    with pytest.raises(ValueError, match="changed"):
        await k.execute_approved(approval.id)
    assert phone.actions == []


async def test_secure_screen_appearing_during_thinking_blocks_dispatch(rig):
    phone, store = rig
    k = kernel(phone, store, [call("tap", x=50, y=50)])
    complete = k.model.complete

    async def lock(*args, **kwargs):
        phone.secure = True
        return await complete(*args, **kwargs)

    k.model.complete = lock
    assert (await run(k)).status == "awaiting_human"
    assert store.list_approvals()[0].title == "secure_window"
    assert phone.actions == []
