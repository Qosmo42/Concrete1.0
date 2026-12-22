import asyncio
import json
from contextlib import closing

import pytest

from phone_agent.daemon.arbiter import LeaseUnavailable
from phone_agent.daemon.errors import DeviceOffline
from phone_agent.daemon.events import EventBus
from phone_agent.daemon.watch import WatchDaemon
from phone_agent.device.protocol import Posted, Removed
from phone_agent.memory.store import MemoryStore


class PortalStream:
    def __init__(self):
        self.incoming = asyncio.Queue()

    async def events(self):
        while True:
            frame = await self.incoming.get()
            if frame is None:
                raise ConnectionError("Portal disconnected")
            yield frame
            self.incoming.task_done()

    async def post(self, event):
        self.incoming.put_nowait(event)
        await self.incoming.join()


def posted(data):
    return Posted(jsonrpc="2.0", method="event.notification_posted", params=data)


@pytest.fixture
def store(tmp_path):
    with closing(MemoryStore(tmp_path)) as db:
        yield db


@pytest.mark.parametrize("mode", ["observe_only", "draft_approval", "autonomous"])
async def test_watch_persists_messages_publishes_and_submits_context(
    store, notification, mode
):
    bus, portal = EventBus(), PortalStream()
    package, key = notification["package_name"], notification["title"]
    store.upsert_contact(package, key, notes="同事", style_hint="简短")
    store.set_policy("contact", f"{package}:{key}", mode, instructions="请用中文")
    store.log_message(package, key, "me", "outbound", "已发", 5)
    previous = notification["messages"][0]
    store.log_message(
        package,
        key,
        previous["sender"],
        "inbound",
        previous["text"],
        previous["time_ms"],
    )
    submissions = []

    def submit(goal, **kwargs):
        submissions.append((json.loads(goal.split("\n", 1)[1]), kwargs))
        return store.create_run(goal, kwargs["source"])

    watcher = WatchDaemon(store, bus, submit, 0, 15)
    await watcher.set_enabled(True)
    task = asyncio.create_task(watcher.run(portal))
    with bus.subscribe() as events:
        async with asyncio.timeout(2):
            await portal.post(posted(notification))
            event = await events.get()
            await portal.post(posted(notification))
            assert await events.get() == event
        assert event["type"] == "notification.batch"
        assert event["data"]["events"] == [notification]
    await watcher.close()
    await task
    rows = store.recent_messages(package, key)
    assert [row.body for row in rows] == ["已发", "在吗", "明天的方案发我一下"]
    assert [row.direction for row in rows] == ["outbound", "inbound", "inbound"]
    if mode == "observe_only":
        assert not submissions
        return
    [(context, request)] = submissions
    assert request == {"source": "watch", "platform": package, "conversation_key": key}
    assert context["policy"]["mode"] == mode
    assert context["policy"]["instructions"] == "请用中文"
    assert context["contact"]["style_hint"] == "简短"
    assert context["history"][0]["body"] == "已发"
    assert context["batch"] == event["data"]


async def test_disabled_watch_drains_portal_and_ignores_protected_clients(
    store, notification
):
    bus, portal = EventBus(), PortalStream()
    watcher = WatchDaemon(store, bus, pytest.fail, 0, 15)
    task = asyncio.create_task(watcher.run(portal))
    with bus.subscribe() as events:
        async with asyncio.timeout(2):
            await portal.post(posted(notification))
            await watcher.set_enabled(True)
            await portal.post(
                posted(notification | {"package_name": "com.openai.chatgpt"})
            )
            await portal.post(
                Removed(
                    jsonrpc="2.0",
                    method="event.notification_removed",
                    params={"key": "k", "package_name": "app", "timestamp_ms": 0},
                )
            )
            await watcher.set_enabled(False)
            portal.incoming.put_nowait(None)
            with pytest.raises(ConnectionError, match="disconnected"):
                await task
        assert events.empty()
    assert (
        store.recent_messages(notification["package_name"], notification["title"]) == []
    )


@pytest.mark.parametrize("error", [LeaseUnavailable, DeviceOffline])
async def test_missing_model_or_takeover_keeps_watch_alive(
    store, notification, caplog, error
):
    bus, portal = EventBus(), PortalStream()

    def unavailable(goal, **kwargs):
        raise error("unavailable")

    watcher = WatchDaemon(store, bus, unavailable, 0, 15)
    await watcher.set_enabled(True)
    task = asyncio.create_task(watcher.run(portal))
    with bus.subscribe() as events:
        async with asyncio.timeout(2):
            for title in ("张总", "陈总"):
                await portal.post(
                    posted(notification | {"title": title, "messages": []})
                )
                event = await events.get()
                assert event["data"]["conversation_key"] == title
        assert not task.done()
    await watcher.close()
    await task
    assert caplog.text.count("Watch mission unavailable") == 2
    assert (
        store.recent_messages(notification["package_name"], "陈总")[0].body
        == notification["text"]
    )
