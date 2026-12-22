"""Exclusive device leases, with cooperative priority preemption."""

import asyncio
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager
from dataclasses import dataclass, field
from enum import IntEnum


class Priority(IntEnum):
    PROACTIVE_WATCH = 10
    INTERACTIVE_MISSION = 50
    HUMAN_TAKEOVER = 100


class LeaseUnavailable(RuntimeError):
    """Another owner or a persistent human takeover blocks this lease."""


@dataclass(frozen=True, eq=False)
class DeviceLease:
    priority: Priority
    owner_id: str
    preempted: asyncio.Event = field(default_factory=asyncio.Event)


class DeviceArbiter:
    def __init__(self, on_change: Callable[[], None] | None = None):
        self.holder: DeviceLease | None = None
        self.takeover_active = False
        self._changed = asyncio.Condition()
        self._queue: list[DeviceLease] = []
        self._on_change = on_change

    def _notify(self) -> None:
        self._changed.notify_all()
        if self._on_change is not None:
            self._on_change()

    def _next(self) -> DeviceLease:
        # max returns the first highest-priority waiter, preserving ties FIFO.
        return max(self._queue, key=lambda lease: lease.priority)

    @asynccontextmanager
    async def acquire(
        self, priority: Priority, owner_id: str, wait: bool = True
    ) -> AsyncIterator[DeviceLease]:
        lease = DeviceLease(priority, owner_id)
        async with self._changed:
            if self.takeover_active and priority != Priority.HUMAN_TAKEOVER:
                raise LeaseUnavailable("Emergency takeover is active")
            if not wait and (
                self.holder is not None
                or (self._queue and self._next().priority >= priority)
            ):
                raise LeaseUnavailable("Device is busy")
            if self.holder and priority > self.holder.priority:
                self.holder.preempted.set()
                self._changed.notify_all()
            self._queue.append(lease)
            try:
                await self._changed.wait_for(
                    lambda: (
                        lease.preempted.is_set()
                        or (self.holder is None and self._next() is lease)
                    )
                )
                if lease.preempted.is_set():
                    raise LeaseUnavailable("Lease cancelled by emergency takeover")
                self.holder = lease
            finally:
                self._queue.remove(lease)
                self._changed.notify_all()
        try:
            if self._on_change is not None:
                self._on_change()
            yield lease
        finally:
            async with self._changed:
                self.holder = None
                self._notify()

    async def emergency_stop(self) -> None:
        # Lock admission before the runtime cancels its active and queued run tasks.
        async with self._changed:
            self.takeover_active = True
            if self.holder:
                self.holder.preempted.set()
            for waiter in self._queue:
                if waiter.priority != Priority.HUMAN_TAKEOVER:
                    waiter.preempted.set()
            self._notify()

    async def release_takeover(self) -> None:
        async with self._changed:
            self.takeover_active = False
            self._notify()
