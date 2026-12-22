"""Bounded, thread-safe telemetry history.

The receiver thread writes frames; the control loop, dashboard and recorder read
them. This buffer decouples those, and keeps a short rolling history so the
observation builder can use short-window deltas (speed change, acceleration,
steering rate) without the environment having to keep its own state per channel.
"""

from __future__ import annotations

import threading
from collections import deque
from typing import Iterator, Sequence

from apexrl.telemetry.base import TelemetryFrame
from apexrl.utils.logging_utils import get_logger

_log = get_logger(__name__)


class TelemetryBuffer:
    """Thread-safe ring buffer of the most recent telemetry frames.

    Args:
        maxlen: Number of frames retained. ``0`` disables history.
    """

    def __init__(self, maxlen: int = 512):
        if maxlen < 0:
            raise ValueError("maxlen must be >= 0")
        self._frames: deque[TelemetryFrame] = deque(maxlen=maxlen or 1)
        self._maxlen = maxlen
        self._lock = threading.Lock()
        self._latest: TelemetryFrame | None = None
        self._total_written = 0
        self._total_evicted = 0

    # ------------------------------------------------------------------ writing
    def push(self, frame: TelemetryFrame) -> None:
        """Append a frame, evicting the oldest once the buffer is full."""
        with self._lock:
            self._latest = frame
            self._total_written += 1
            if self._maxlen:
                # deque silently drops the leftmost item when full, so the eviction is
                # counted before the append to keep the statistics honest.
                if len(self._frames) == self._maxlen:
                    self._total_evicted += 1
                self._frames.append(frame)

    # ------------------------------------------------------------------ reading
    @property
    def latest(self) -> TelemetryFrame | None:
        """Most recently pushed frame, or ``None``."""
        with self._lock:
            return self._latest

    @property
    def oldest(self) -> TelemetryFrame | None:
        """Oldest frame still retained, or ``None`` when history is empty.

        Together with :attr:`latest` this gives the pair needed to measure a rate or a
        duration across exactly the window that survived eviction.
        """
        with self._lock:
            if self._frames:
                return self._frames[0]
            return self._latest

    @property
    def capacity(self) -> int:
        """Maximum frames retained; ``0`` means history is disabled."""
        return self._maxlen

    @property
    def is_full(self) -> bool:
        """Whether the buffer has reached capacity and the next push evicts."""
        with self._lock:
            return bool(self._maxlen) and len(self._frames) >= self._maxlen

    def snapshot(self, count: int = 1) -> tuple[TelemetryFrame, ...]:
        """Return the newest ``count`` frames, oldest first.

        Args:
            count: Maximum number of frames to return.

        Returns:
            Up to ``count`` frames. Empty when nothing has been written.
        """
        if count <= 0:
            return ()
        with self._lock:
            if not self._frames:
                return (self._latest,) if self._latest is not None else ()
            return tuple(list(self._frames)[-count:])

    def window(self, count: int) -> tuple[TelemetryFrame, ...]:
        """Alias of :meth:`snapshot`, named for its use in windowed features."""
        return self.snapshot(count)

    def field_series(self, attribute: str, count: int) -> list[float]:
        """Extract one numeric attribute across the newest ``count`` frames."""
        frames = self.snapshot(count)
        out: list[float] = []
        for frame in frames:
            value = getattr(frame, attribute, None)
            if isinstance(value, (int, float)) and not isinstance(value, bool):
                out.append(float(value))
        return out

    def previous(self, current: TelemetryFrame | None = None) -> TelemetryFrame | None:
        """The frame immediately before ``current`` (or before the newest frame).

        Args:
            current: Reference frame. When omitted the second-newest frame is used.

        Returns:
            The preceding frame, or ``None`` if there is no history.
        """
        with self._lock:
            if not self._frames:
                return None
            items = list(self._frames)
        if current is None:
            return items[-2] if len(items) >= 2 else None
        for i in range(len(items) - 1, 0, -1):
            if items[i] is current:
                return items[i - 1]
        return items[-1] if items else None

    def __len__(self) -> int:
        with self._lock:
            return len(self._frames)

    def __iter__(self) -> Iterator[TelemetryFrame]:
        return iter(self.snapshot(self._maxlen or 1))

    @property
    def total_written(self) -> int:
        """Total frames ever pushed, including those already evicted."""
        with self._lock:
            return self._total_written

    @property
    def total_evicted(self) -> int:
        """Total frames dropped because the buffer was full."""
        with self._lock:
            return self._total_evicted

    def clear(self) -> None:
        """Drop all history and the cached latest frame, keeping the counters.

        Used when a new session starts but the caller still wants a running total of
        how much data the process has handled. See :meth:`reset` for a full wipe.
        """
        with self._lock:
            self._frames.clear()
            self._latest = None

    def reset(self) -> None:
        """Drop all history *and* the counters, returning the buffer to a fresh state.

        This is the between-session reset: a new session should not inherit the
        previous session's write and eviction totals, or the rate figures below would
        be averaged across the boundary and read as a steady healthy stream.
        """
        with self._lock:
            self._frames.clear()
            self._latest = None
            self._total_written = 0
            self._total_evicted = 0

    def stats(self) -> dict[str, float | int | None]:
        """Summarise occupancy and the observed frame rate.

        The rate is derived from the host timestamps on the retained frames rather than
        wall-clock time, so it describes the data rather than how long the process has
        been running. It is ``None`` when fewer than two stamped frames are retained,
        because a rate needs an interval.

        Returns:
            ``capacity``, ``size``, ``fill_ratio``, ``total_written``,
            ``total_evicted``, ``enabled``, ``first_monotonic_s``,
            ``last_monotonic_s``, ``window_s``, ``frame_rate_hz`` and
            ``mean_interval_s``.
        """
        with self._lock:
            frames = list(self._frames)
            latest = self._latest
            capacity = self._maxlen
            total_written = self._total_written
            total_evicted = self._total_evicted

        if not frames and latest is not None:
            frames = [latest]

        size = len(frames)
        first = frames[0].host_monotonic_s if frames else 0.0
        last = frames[-1].host_monotonic_s if frames else 0.0
        window_s = (last - first) if size >= 2 else 0.0
        rate: float | None = None
        mean_interval: float | None = None
        if window_s > 0.0 and size >= 2:
            mean_interval = window_s / (size - 1)
            rate = 1.0 / mean_interval

        return {
            "capacity": capacity,
            "size": size,
            "fill_ratio": (size / capacity) if capacity else 0.0,
            "total_written": total_written,
            "total_evicted": total_evicted,
            "enabled": bool(capacity),
            "first_monotonic_s": first or None,
            "last_monotonic_s": last or None,
            "window_s": window_s or None,
            "frame_rate_hz": rate,
            "mean_interval_s": mean_interval,
        }

    def describe(self) -> str:
        stats = self.stats()
        rate = stats["frame_rate_hz"]
        rate_text = f"{rate:.1f}Hz" if rate is not None else "n/a"
        return (
            f"TelemetryBuffer(len={stats['size']}/{stats['capacity']}, "
            f"written={stats['total_written']}, "
            f"evicted={stats['total_evicted']}, rate={rate_text})"
        )
