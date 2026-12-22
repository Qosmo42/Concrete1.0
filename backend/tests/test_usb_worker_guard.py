from __future__ import annotations

import asyncio

import pytest

from app.portable.errors import PortableAuthorizationError
from app.workers.portable import run_once_with_authorization_monitor


class _Guard:
    def __init__(self) -> None:
        self.checks = 0

    def validate_now(self) -> None:
        self.checks += 1
        if self.checks > 1:
            raise PortableAuthorizationError("USB_NOT_FOUND")

    def apply_storage_paths(self) -> None:
        return None


class _Worker:
    def __init__(self) -> None:
        self.started = asyncio.Event()
        self.cancelled = False

    async def run_once(self) -> bool:
        self.started.set()
        try:
            await asyncio.Event().wait()
        except asyncio.CancelledError:
            self.cancelled = True
            raise
        return True


class _InitiallyUnauthorizedGuard:
    def validate_now(self) -> None:
        raise PortableAuthorizationError("USB_NOT_FOUND")

    def apply_storage_paths(self) -> None:
        raise AssertionError("storage paths must not be applied without authorization")


class _NeverClaimWorker:
    def __init__(self) -> None:
        self.calls = 0

    async def run_once(self) -> bool:
        self.calls += 1
        return True


@pytest.mark.asyncio
async def test_running_task_is_cancelled_when_usb_authorization_disappears() -> None:
    worker = _Worker()
    guard = _Guard()
    with pytest.raises(PortableAuthorizationError) as captured:
        await run_once_with_authorization_monitor(
            worker,
            guard=guard,  # type: ignore[arg-type]
            recheck_interval_seconds=0.01,
        )
    assert captured.value.code == "USB_NOT_FOUND"
    assert worker.started.is_set()
    assert worker.cancelled


@pytest.mark.asyncio
async def test_worker_does_not_claim_when_initial_usb_authorization_fails() -> None:
    worker = _NeverClaimWorker()
    with pytest.raises(PortableAuthorizationError) as captured:
        await run_once_with_authorization_monitor(
            worker,
            guard=_InitiallyUnauthorizedGuard(),  # type: ignore[arg-type]
            recheck_interval_seconds=0.01,
        )
    assert captured.value.code == "USB_NOT_FOUND"
    assert worker.calls == 0
