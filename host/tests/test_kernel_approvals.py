import asyncio
import json

import pytest

from phone_agent.daemon.arbiter import Priority
from phone_agent.memory.store import MemoryStore

from .kernel_support import Phone, call, kernel, run


@pytest.fixture
def rig(tmp_path, observation, notification):
    store = MemoryStore(tmp_path)
    try:
        yield Phone(observation, notification), store
    finally:
        store.close()


async def draft(phone, store):
    k = kernel(
        phone, store, [call("reply_notification", key=phone.event.key, text="draft")]
    )
    run_row = await run(k)
    assert run_row.status == "awaiting_human"
    (approval,) = store.list_approvals("pending")
    assert approval.kind == "draft_reply"
    assert json.loads(approval.proposed_action_json)["args"]["text"] == "draft"
    assert phone.actions == []
    return k, approval


async def test_edited_approval_executes_once_and_records_outbound(rig):
    phone, store = rig
    k, approval = await draft(phone, store)
    k.model = None
    outcomes = await asyncio.gather(
        k.execute_approved(approval.id, "修改后"),
        k.execute_approved(approval.id, "duplicate"),
        return_exceptions=True,
    )
    assert outcomes[0].status == "executed"
    assert isinstance(outcomes[1], ValueError)
    assert phone.actions == [("reply", phone.event.key, "修改后"), "settled"]
    assert store.get_run(approval.run_id).status == "completed"
    (outbound,) = store.recent_messages(phone.event.package_name, phone.event.title)
    assert (outbound.direction, outbound.body) == ("outbound", "修改后")
    assert k.arbiter.holder is None


@pytest.mark.parametrize("change", ["recipient", "event", "policy", "secure"])
async def test_revalidate_recipient_screen_and_policy_before_claim(rig, change):
    phone, store = rig
    k, approval = await draft(phone, store)
    if change == "recipient":
        phone.event.title = "someone else"
    if change == "event":
        phone.event.post_time_ms += 1
    if change == "policy":
        store.set_policy(
            "contact", f"{phone.event.package_name}:{phone.event.title}", "observe_only"
        )
    if change == "secure":
        phone.secure = True
    with pytest.raises(ValueError):
        await k.execute_approved(approval.id)
    assert not phone.actions
    assert store.get_approval(approval.id).status == "pending"


async def test_gui_approval_rejects_stale_snapshot_then_binds_fresh_node(rig):
    phone, store = rig
    k = kernel(phone, store, [call("tap_node", node_id=1)])
    task = await run(k)
    assert task.status == "awaiting_human"
    (approval,) = store.list_approvals()
    old = phone.obs.tree_hash
    phone.obs.tree_hash = "new"
    with pytest.raises(ValueError, match="changed"):
        await k.execute_approved(approval.id)
    assert phone.actions == []
    phone.obs.tree_hash = old
    assert (await k.execute_approved(approval.id)).status == "executed"
    assert phone.actions == [("tap_node", "snap-3", 1)]


async def test_edit_send_button_draft_then_reobserve_before_send(rig):
    phone, store = rig
    phone.obs.nodes.append(
        phone.obs.nodes[0].model_copy(
            update={
                "id": 2,
                "text": "Draft",
                "editable": True,
                "focused": True,
                "role": "input",
                "resource_id": "message",
            }
        )
    )
    k = kernel(phone, store, [call("tap_node", node_id=1)])
    await run(k)
    (approval,) = store.list_approvals()
    assert json.loads(approval.proposed_action_json)["draft_text"] == "Draft"
    await k.execute_approved(approval.id, "Final")
    assert phone.actions == [
        ("input", "snap-2", 2, "Final", True, False),
        ("tap_node", "snap-3", 1),
    ]


async def test_human_requested_external_action_bound_to_exact_recipient(rig):
    phone, store = rig
    k = kernel(
        phone,
        store,
        [
            call(
                "request_human_approval",
                reason="Confirm",
                kind="external_action",
                proposed_text="hello",
                conversation_key=phone.event.title,
            )
        ],
    )
    await run(k)
    (item,) = store.list_approvals()
    assert item.kind == "external_action" and not phone.actions
    await k.execute_approved(item.id)
    assert phone.actions == [("reply", phone.event.key, "hello"), "settled"]


async def test_autonomous_reply_delay_only_precedes_send(rig):
    phone, store = rig
    store.set_policy(
        "contact",
        f"{phone.event.package_name}:{phone.event.title}",
        "autonomous",
        min_reply_delay_s=2.5,
        max_reply_delay_s=2.5,
    )
    k = kernel(
        phone,
        store,
        [call("reply_notification", key=phone.event.key, text="done")],
        [call("finish", summary="sent")],
    )

    async def delay(seconds):
        phone.actions.append(("pace", seconds))

    k.sleep_fn = delay
    task = await run(
        k,
        source="watch",
        platform=phone.event.package_name,
        conversation_key=phone.event.title,
    )
    assert task.status == "completed"
    assert phone.actions == [
        ("pace", 2.5),
        ("reply", phone.event.key, "done"),
        "settled",
    ]
    assert not store.list_approvals()


async def test_observe_only_blocks_mutation(rig):
    phone, store = rig
    store.set_policy("app", phone.obs.package_name, "observe_only")
    k = kernel(phone, store, [call("tap", x=10, y=20)])
    assert (await run(k)).status == "awaiting_human"
    assert phone.actions == []


async def test_preempted_model_cannot_act_on_stale_screen(rig):
    phone, store = rig
    k = kernel(
        phone, store, [call("tap", x=10, y=20)], [call("finish", summary="resumed")]
    )
    started, release = asyncio.Event(), asyncio.Event()
    complete = k.model.complete

    async def suspended(*args, **kwargs):
        started.set()
        await release.wait()
        return await complete(*args, **kwargs)

    k.model.complete = suspended
    async with asyncio.timeout(2):
        running = asyncio.create_task(run(k, source="watch"))
        await started.wait()
        low = k.arbiter.holder

        async def intervene():
            async with k.arbiter.acquire(Priority.HUMAN_TAKEOVER, "operator"):
                assert store.get_run(low.owner_id).status == "paused"
                phone.obs.tree_hash = "replaced"

        high = asyncio.create_task(intervene())
        await low.preempted.wait()
        release.set()
        await high
        result = await running
    assert result.final_summary == "resumed"
    assert not phone.actions
    assert "replaced" in k.model.history[-1][-1]["content"][0]["text"]


async def test_cancel_after_think_prevents_send(rig):
    phone, store = rig
    k = kernel(phone, store, [call("tap", x=10, y=20)])
    event = asyncio.Event()
    complete = k.model.complete

    async def cancel(*args, **kwargs):
        event.set()
        return await complete(*args, **kwargs)

    k.model.complete = cancel
    task = store.create_run("cancel", "web")
    assert (await k.run(task.id, cancel_event=event, max_steps=3)).status == "cancelled"
    assert not phone.actions
