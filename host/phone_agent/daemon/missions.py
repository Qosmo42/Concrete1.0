"""The daemon owns every background mission, including those queued for a lease."""

import asyncio
import logging
from dataclasses import dataclass

from ..agent.kernel import AgentKernel
from ..device.protocol import PortalRpcError
from ..memory.models import RunSource, RunStatus, TaskRun
from ..memory.store import MemoryStore
from .arbiter import LeaseUnavailable
from .events import EventBus

log = logging.getLogger(__name__)


@dataclass
class ActiveRun:
    task: asyncio.Task
    cancel_event: asyncio.Event


class Missions:
    def __init__(self, store: MemoryStore, bus: EventBus):
        self.store = store
        self.bus = bus
        self.active: dict[str, ActiveRun] = {}

    def submit(
        self,
        kernel: AgentKernel,
        goal: str,
        source: RunSource,
        max_steps: int,
        platform: str,
        conversation_key: str,
    ) -> TaskRun:
        # Never broadcast the entire notification history as a run title.
        title = (
            f"Watch · {platform} · {conversation_key}" if source == "watch" else goal
        )
        run = self.store.create_run(title, source)
        cancel = asyncio.Event()

        async def execute():
            try:
                await kernel.run(
                    run.id,
                    cancel_event=cancel,
                    max_steps=max_steps,
                    platform=platform,
                    conversation_key=conversation_key,
                    watch_context=goal if source == "watch" else None,
                )
            except LeaseUnavailable as exc:
                self.finish(run.id, "cancelled", str(exc))
            except PortalRpcError as exc:
                log.error("Mission %s failed with Portal error %s", run.id, exc.code)
                self.finish(run.id, "failed", str(exc))
            except Exception as exc:
                # The task has no synchronous caller. Persist its terminal failure.
                log.exception("Mission %s failed", run.id)
                self.finish(run.id, "failed", type(exc).__name__)
            finally:
                self.active.pop(run.id, None)

        task = asyncio.create_task(execute(), name=run.id)
        self.active[run.id] = ActiveRun(task, cancel)
        return run

    def finish(self, run_id: str, status: RunStatus, reason: str) -> TaskRun:
        run = self.store.update_run(run_id, status, reason)
        self.bus.publish("run.finished", run.model_dump())
        return run

    async def wait(self, run_id: str, timeout_s: float = 300.0) -> TaskRun:
        active = self.active.get(run_id)
        if active is not None:
            await asyncio.wait_for(asyncio.shield(active.task), timeout=timeout_s)
        return self.store.get_run(run_id)

    async def cancel(self, run_id: str) -> TaskRun:
        active = self.active.get(run_id)
        if active is None:
            self.store.get_run(run_id)
            raise ValueError("Run is not active")
        await self._cancel({run_id: active}, "Cancelled by operator")
        return self.store.get_run(run_id)

    async def stop(self) -> None:
        if self.active:
            await self._cancel(dict(self.active), "Device takeover or shutdown")

    async def _cancel(self, runs: dict[str, ActiveRun], reason: str) -> None:
        # Set every flag before giving any other task a chance to mutate the device.
        for active in runs.values():
            active.cancel_event.set()
            active.task.cancel()
        await asyncio.wait({run.task for run in runs.values()})
        for run_id, active in runs.items():
            if not active.task.cancelled():
                active.task.result()
            # A queued task can be cancelled before its first instruction.
            self.active.pop(run_id, None)
            if self.store.get_run(run_id).status in {"queued", "running", "paused"}:
                self.finish(run_id, "cancelled", reason)
