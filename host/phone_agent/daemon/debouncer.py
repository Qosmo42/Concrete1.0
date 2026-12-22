"""One independent quiet window and maximum deadline per conversation."""

import asyncio
from collections import deque
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from time import monotonic

from pydantic import BaseModel, ConfigDict

from ..device.protocol import NotificationEvent


class NotificationBatch(BaseModel):
    model_config = ConfigDict(strict=True, extra="forbid")
    package_name: str
    conversation_key: str
    events: list[NotificationEvent]


@dataclass
class _Burst:
    batch: NotificationBatch
    deadline: float
    expires: float


class NotificationDebouncer:
    def __init__(
        self,
        quiet_s: float = 4.0,
        max_hold_s: float = 15.0,
        *,
        clock: Callable[[], float] = monotonic,
        sleep_fn: Callable[[float], Awaitable[None]] = asyncio.sleep,
    ):
        self._quiet_s = quiet_s
        self._max_hold_s = max_hold_s
        self._clock = clock
        self._sleep = sleep_fn
        self._pending: dict[tuple[str, str], _Burst] = {}
        self._ready: deque[NotificationBatch] = deque()
        self._arrived = asyncio.Event()

    def push(self, event: NotificationEvent) -> None:
        if event.is_ongoing or event.package_name == "dev.phoneagent.portal":
            return
        conversation = event.conversation_title or event.title or event.key
        key = event.package_name, conversation
        now = self._clock()
        burst = self._pending.get(key)
        if burst is not None and now >= burst.deadline:
            # The producer can run before the timer coroutine at the same instant.
            self._ready.append(burst.batch)
            burst = None
        if burst is None:
            batch = NotificationBatch(
                package_name=event.package_name,
                conversation_key=conversation,
                events=[],
            )
            burst = self._pending[key] = _Burst(batch, now, now + self._max_hold_s)
        burst.batch.events.append(event)
        burst.deadline = min(now + self._quiet_s, burst.expires)
        self._arrived.set()

    def clear(self) -> None:
        self._pending.clear()
        self._ready.clear()
        self._arrived.clear()

    async def next_batch(self) -> NotificationBatch:
        while not self._ready:
            if not self._pending:
                self._arrived.clear()
                await self._arrived.wait()
                continue
            key = min(self._pending, key=lambda item: self._pending[item].deadline)
            burst = self._pending[key]
            remaining = burst.deadline - self._clock()
            if remaining <= 0:
                return self._pending.pop(key).batch
            # A new event can only extend this earliest deadline. Re-evaluate on wake.
            await self._sleep(remaining)
        return self._ready.popleft()
