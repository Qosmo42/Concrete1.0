from __future__ import annotations

import asyncio
import sys
from collections.abc import Callable

EventLoopFactory = Callable[[], asyncio.AbstractEventLoop]


def windows_selector_event_loop_factory() -> asyncio.AbstractEventLoop:
    """Create the selector loop required by psycopg's async Windows support."""

    return asyncio.SelectorEventLoop()


def server_loop_factory(
    platform: str | None = None,
) -> EventLoopFactory | None:
    """Return an explicit server loop factory only when Windows requires one.

    Returning ``None`` on other platforms lets Uvicorn retain its normal loop
    selection (including uvloop when it is installed).  This function changes
    no process-global event-loop policy, so importing or calling it repeatedly
    is side-effect free.
    """

    runtime_platform = sys.platform if platform is None else platform
    if runtime_platform == "win32":
        return windows_selector_event_loop_factory
    return None
