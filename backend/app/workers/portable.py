from __future__ import annotations

import asyncio
from typing import Protocol

from app.portable.runtime import PortableRuntimeGuard


class RunnableWorker(Protocol):
    async def run_once(self) -> bool: ...


async def run_once_with_authorization_monitor(
    worker: RunnableWorker,
    *,
    guard: PortableRuntimeGuard,
    recheck_interval_seconds: float,
) -> bool:
    """Cancel leased work when USB authorization disappears; leases remain recoverable."""

    await asyncio.to_thread(guard.validate_now)
    guard.apply_storage_paths()
    task = asyncio.create_task(worker.run_once())
    try:
        while True:
            done, _ = await asyncio.wait({task}, timeout=recheck_interval_seconds)
            if done:
                return task.result()
            await asyncio.to_thread(guard.validate_now)
            guard.apply_storage_paths()
    except BaseException:
        task.cancel()
        await asyncio.gather(task, return_exceptions=True)
        raise
