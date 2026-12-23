"""Anti-spam: a sliding-window limiter with a temporary mute, a minimum gap, and a per-user game cooldown."""
from __future__ import annotations

import time
from collections import deque
from typing import Deque, Dict, Optional, Tuple


class RateLimiter:
    def __init__(self, burst: int = 10, window: float = 10.0, mute: float = 30.0, min_gap: float = 0.3,
                 game_gap: float = 6.0) -> None:
        self.burst, self.window, self.mute, self.min_gap, self.game_gap = burst, window, mute, min_gap, game_gap
        self._hits: Dict[int, Deque[float]] = {}
        self._muted_until: Dict[int, float] = {}
        self._last_game: Dict[int, float] = {}
        self._calls = 0

    def check(self, uid: int, now: Optional[float] = None) -> Tuple[bool, int]:
        """-> (allowed, seconds_muted). A repeat within `min_gap` is dropped silently (muted == 0)."""
        now = time.monotonic() if now is None else now
        self._calls += 1
        if self._calls % 2000 == 0:
            self._gc(now)
        until = self._muted_until.get(uid, 0.0)
        if now < until:
            return False, int(until - now) + 1
        hits = self._hits.setdefault(uid, deque())
        while hits and now - hits[0] > self.window:
            hits.popleft()
        if hits and now - hits[-1] < self.min_gap:
            return False, 0
        if len(hits) >= self.burst:
            self._muted_until[uid] = now + self.mute
            hits.clear()
            return False, int(self.mute)
        hits.append(now)
        return True, 0

    def game_wait(self, uid: int, now: Optional[float] = None) -> int:
        now = time.monotonic() if now is None else now
        left = self._last_game.get(uid, -1e9) + self.game_gap - now
        return int(left) + 1 if left > 0 else 0

    def mark_game(self, uid: int, now: Optional[float] = None) -> None:
        self._last_game[uid] = time.monotonic() if now is None else now

    def _gc(self, now: float) -> None:
        self._hits = {u: h for u, h in self._hits.items() if h and now - h[-1] < self.window}
        self._muted_until = {u: t for u, t in self._muted_until.items() if t > now}
        self._last_game = {u: t for u, t in self._last_game.items() if now - t < self.game_gap}
