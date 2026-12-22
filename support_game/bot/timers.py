"""Background countdown for one game session."""

import asyncio
import contextlib
import logging
from collections.abc import Awaitable, Callable
from datetime import datetime, timedelta

from support_game.game.models import Timer

logger = logging.getLogger(__name__)

OnFire = Callable[[Timer, bool], Awaitable[None]]


class TimerManager:
    def __init__(self, on_fire: OnFire, warning_minutes: int, clock: Callable[[], datetime]) -> None:
        self._on_fire = on_fire
        self._warning = timedelta(minutes=warning_minutes)
        self._clock = clock
        self._task: asyncio.Task[None] | None = None
        self._key: tuple[int, datetime] | None = None
        self._deliveries: set[asyncio.Task[None]] = set()
        self._closed = False

    def sync(self, timer: Timer | None) -> None:
        """Make the running countdown match the game state's timer."""
        key = (timer.id, timer.deadline) if timer is not None else None
        if self._closed or key == self._key:
            return
        self._key = key
        self._cancel()
        if timer is not None:
            self._task = asyncio.create_task(self._run(timer), name=f"game-timer-{timer.id}")

    async def shutdown(self) -> None:
        self._closed = True
        self._key = None
        task, self._task = self._task, None
        if task is not None and not task.done():
            task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await task
        await asyncio.gather(*self._deliveries, return_exceptions=True)

    def _cancel(self) -> None:
        task, self._task = self._task, None
        if task is not None and not task.done():
            task.cancel()

    async def _run(self, timer: Timer) -> None:
        try:
            warn_at = timer.deadline - self._warning
            if self._warning and not timer.warning_sent and warn_at > self._clock():
                await self._sleep_until(warn_at)
                # Shielded: a host action that reschedules the timer must not cut a broadcast in half.
                await self._fire(timer, True)
            await self._sleep_until(timer.deadline)
            await self._fire(timer, False)
        except asyncio.CancelledError:
            raise
        except Exception:
            logger.exception("Timer %s failed", timer.id)

    async def _fire(self, timer: Timer, is_warning: bool) -> None:
        task = asyncio.create_task(self._on_fire(timer, is_warning))
        self._deliveries.add(task)
        task.add_done_callback(self._delivery_finished)
        await asyncio.shield(task)

    def _delivery_finished(self, task: asyncio.Task[None]) -> None:
        self._deliveries.discard(task)
        if not task.cancelled() and (error := task.exception()) is not None:
            logger.error("Timer delivery failed", exc_info=error)

    async def _sleep_until(self, moment: datetime) -> None:
        delay = (moment - self._clock()).total_seconds()
        if delay > 0:
            await asyncio.sleep(delay)
