import asyncio

import pytest

from phone_agent.daemon.arbiter import DeviceArbiter, LeaseUnavailable, Priority
from phone_agent.daemon.debouncer import NotificationDebouncer
from phone_agent.device.protocol import NotificationEvent


async def test_exclusive_lease_priority_fifo_and_cooperative_preemption():
    order = []
    changes = []
    arbiter = DeviceArbiter(on_change=lambda: changes.append(arbiter.holder))

    async def acquire(priority, owner, started):
        started.set()
        async with arbiter.acquire(priority, owner) as lease:
            assert arbiter.holder is lease
            order.append(lease.owner_id)

    async with arbiter.acquire(Priority.PROACTIVE_WATCH, "current") as watch:
        tasks = []
        for priority, owner in (
            (Priority.PROACTIVE_WATCH, "watch"),
            (Priority.INTERACTIVE_MISSION, "one"),
            (Priority.INTERACTIVE_MISSION, "two"),
            (Priority.HUMAN_TAKEOVER, "human"),
        ):
            started = asyncio.Event()
            tasks.append(asyncio.create_task(acquire(priority, owner, started)))
            await started.wait()
            assert watch.preempted.is_set() == (owner != "watch")
            assert arbiter.holder is watch
        assert order == []
    await asyncio.gather(*tasks)
    assert order == ["human", "one", "two", "watch"]
    assert arbiter.holder is None
    assert [lease.owner_id for lease in changes if lease] == ["current", *order]
    assert changes.count(None) == 5


async def test_human_preemption_and_waiter_cancellation_do_not_leak_a_lease():
    arbiter = DeviceArbiter()

    async def human():
        async with arbiter.acquire(Priority.HUMAN_TAKEOVER, "human"):
            pytest.fail("A cancelled waiter must not acquire the device")

    async with arbiter.acquire(Priority.INTERACTIVE_MISSION, "mission") as lease:
        with pytest.raises(LeaseUnavailable):
            async with arbiter.acquire(Priority.PROACTIVE_WATCH, "watch", wait=False):
                pytest.fail("A non-waiting request cannot displace an owner")
        human_task = asyncio.create_task(human())
        await lease.preempted.wait()
        human_task.cancel()
        with pytest.raises(asyncio.CancelledError):
            await human_task
    async with arbiter.acquire(Priority.PROACTIVE_WATCH, "next", wait=False):
        assert arbiter.holder.owner_id == "next"


async def test_stop_preempts_owner_and_cancels_waiters_until_explicit_release():
    arbiter = DeviceArbiter()
    entered = asyncio.Event()

    async def queued():
        entered.set()
        async with arbiter.acquire(Priority.PROACTIVE_WATCH, "queued"):
            pytest.fail("Queued mission survived emergency stop")

    async with arbiter.acquire(Priority.INTERACTIVE_MISSION, "mission") as lease:
        waiter = asyncio.create_task(queued())
        await entered.wait()
        await arbiter.emergency_stop()
        assert arbiter.takeover_active and lease.preempted.is_set()
        with pytest.raises(LeaseUnavailable):
            await waiter
    for priority in (Priority.PROACTIVE_WATCH, Priority.INTERACTIVE_MISSION):
        with pytest.raises(LeaseUnavailable):
            async with arbiter.acquire(priority, "blocked"):
                pytest.fail("Autonomous acquisition during emergency stop")
    async with arbiter.acquire(Priority.HUMAN_TAKEOVER, "manual"):
        assert arbiter.takeover_active
    await arbiter.release_takeover()
    async with arbiter.acquire(Priority.PROACTIVE_WATCH, "resumed") as next_lease:
        assert not next_lease.preempted.is_set()


class Clock:
    now = 0.0

    async def advance(self, delay):
        assert delay > 0
        self.now += delay

    def scheduler(self):
        return NotificationDebouncer(clock=lambda: self.now, sleep_fn=self.advance)


@pytest.mark.parametrize(
    ("times", "deadline"), [([0, 1, 2, 3], 7), ([0, 3, 6, 9, 12, 14], 15)]
)
async def test_quiet_window_and_max_hold(notification, times, deadline):
    clock = Clock()
    debouncer = clock.scheduler()
    for instant in times:
        clock.now = instant
        debouncer.push(
            NotificationEvent.model_validate(notification | {"text": str(instant)})
        )
    batch = await debouncer.next_batch()
    assert clock.now == deadline
    assert batch.conversation_key == notification["title"]
    assert [event.text for event in batch.events] == list(map(str, times))


async def test_bursts_are_isolated_by_package_and_conversation(notification):
    clock = Clock()
    scheduler = clock.scheduler()
    event = NotificationEvent.model_validate(notification)
    scheduler.push(event.model_copy(update={"is_ongoing": True}))
    scheduler.push(event.model_copy(update={"package_name": "dev.phoneagent.portal"}))
    scheduler.push(event.model_copy(update={"conversation_title": "群聊"}))
    clock.now = 1
    scheduler.push(
        event.model_copy(update={"package_name": "other", "conversation_title": "群聊"})
    )
    clock.now = 2
    scheduler.push(event.model_copy(update={"title": ""}))
    first = await scheduler.next_batch()
    second = await scheduler.next_batch()
    third = await scheduler.next_batch()
    assert (first.package_name, first.conversation_key) == (event.package_name, "群聊")
    assert (second.package_name, second.conversation_key) == ("other", "群聊")
    assert third.conversation_key == event.key
    assert clock.now == 6


async def test_exact_deadline_starts_another_burst(notification):
    clock = Clock()
    scheduler = clock.scheduler()
    event = NotificationEvent.model_validate(notification)
    scheduler.push(event)
    clock.now = 4
    scheduler.push(event)
    assert (await scheduler.next_batch()).events == [event]
    assert clock.now == 4
    assert (await scheduler.next_batch()).events == [event]
    assert clock.now == 8
