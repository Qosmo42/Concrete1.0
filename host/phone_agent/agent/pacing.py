"""Intentional delay for autonomous outbound replies only."""

import asyncio
import random
from collections.abc import Awaitable, Callable

from phone_agent.memory.models import Policy

Sleeper = Callable[[float], Awaitable[None]]


async def pace_reply(policy: Policy, sleep_fn: Sleeper = asyncio.sleep) -> None:
    await sleep_fn(random.uniform(policy.min_reply_delay_s, policy.max_reply_delay_s))
