"""Telemetry sources that need no game running.

Two sources, because "replay frames I already have" and "produce frames as a car drives"
fail differently and should not pretend to be the same thing:

* :class:`MockTelemetrySource` replays a finite sequence of frames. It is the
  deterministic harness: the same frames every run, so a failing test reproduces.
* :class:`MockSimulatorSource` drives a :class:`~apexrl.mock.simulator.MockDriver` and
  will produce frames indefinitely, optionally in real time, for exercising a whole
  environment or a control loop at wall-clock speed.

Both are stamped so that a frame's provenance is never in question. A frame coming out of
a mock source is :data:`~apexrl.telemetry.base.MOCK_MODE` with ``source="mock"`` and
``extra["is_f1_2021_data"] = False``.

**A real frame replayed through a mock source keeps its LIVE label.** This is the one
place where the obvious convenience is a trap: rewriting ``LIVE`` to ``MOCK`` would make a
run over recorded real telemetry report itself as mock-validated, which is exactly the
false claim this whole layer exists to make impossible. So live frames are passed through
untouched and a warning is logged, and the caller can see in one place that a "mock run"
was not one.
"""

from __future__ import annotations

import dataclasses
import time
from collections import deque
from typing import Any, Iterable, Iterator

from apexrl.mock.simulator import MockDriver
from apexrl.telemetry.base import MOCK_MODE, TelemetryFrame, TelemetrySource
from apexrl.utils.logging_utils import get_logger

_log = get_logger(__name__)

__all__ = ["MockSimulatorSource", "MockTelemetrySource"]


class _MockSourceBase(TelemetrySource):
    """Shared plumbing: stamping, wall-clock pacing, counters, and closing.

    Args:
        realtime: Whether :meth:`read` should pace itself to wall-clock time. Off by
            default so a test runs as fast as the CPU allows; a training run or a control
            loop wants it on, because a controller that is handed 10 000 frames in 20 ms
            has not been tested against any real timing behaviour at all.
        rate_hz: Frame rate to pace to when ``realtime`` is on. Matches F1 2021's default
            telemetry rate, so a consumer's stale-timeout logic is exercised realistically.
        loop: Whether to restart the sequence when it is exhausted.
    """

    mode = MOCK_MODE

    def __init__(
        self,
        *,
        realtime: bool = False,
        rate_hz: float = 20.0,
        loop: bool = False,
    ) -> None:
        if rate_hz <= 0.0:
            raise ValueError(f"rate_hz must be positive, got {rate_hz}")
        self.realtime = bool(realtime)
        self.rate_hz = float(rate_hz)
        self.loop = bool(loop)
        self._closed = False
        self._warned_live = False
        #: Frames handed out, and frames skipped by pacing.
        self.frames_read = 0
        self.frames_waited = 0
        self._next_due = time.monotonic() if self.realtime else 0.0

    @property
    def connected(self) -> bool:
        """Whether the source can still produce a frame.

        ``False`` once closed, and - for a finite replay - once the sequence is exhausted
        without ``loop``, so a consumer's ``while source.connected`` loop terminates instead
        of spinning on a source that will never produce again.
        """
        if self._closed:
            return False
        return self._has_next()

    def read(self, timeout_s: float | None = None) -> TelemetryFrame | None:
        """Return the next frame, pacing to wall-clock time when ``realtime`` is on.

        Args:
            timeout_s: Honoured for pacing only. A mock source is never going to arrive
                late, so a timeout cannot cause a miss; the argument exists so this method
                is a drop-in for the UDP receiver's signature.

        Returns:
            The next frame, or ``None`` when the source is closed or exhausted.
        """
        if self._closed:
            return None
        self._pace()
        frame = self._produce()
        if frame is None:
            if self.loop:
                self._rewind()
                frame = self._produce()
            if frame is None:
                return None
        self.frames_read += 1
        return self._ensure_timing(self._stamp(frame))

    def close(self) -> None:
        """Idempotent, because ``TelemetrySource.__exit__`` may run after an explicit close."""
        self._closed = True

    # ------------------------------------------------------------------ internals

    def _produce(self) -> TelemetryFrame | None:  # pragma: no cover - overridden
        raise NotImplementedError

    def _has_next(self) -> bool:  # pragma: no cover - overridden
        raise NotImplementedError

    def _rewind(self) -> None:  # pragma: no cover - overridden
        raise NotImplementedError

    def _pace(self) -> None:
        """Sleep until the next frame is due, if pacing to wall-clock time."""
        if not self.realtime:
            return
        now = time.monotonic()
        if now < self._next_due:
            self.frames_waited += 1
            time.sleep(self._next_due - now)
        self._next_due = max(now, self._next_due) + 1.0 / self.rate_hz

    def _stamp(self, frame: TelemetryFrame) -> TelemetryFrame:
        """Guarantee the frame's provenance, without lying about real data."""
        extra: dict[str, Any] = dict(frame.extra)
        if frame.mode == MOCK_MODE:
            # Forced rather than merely defaulted: `source` is what a log line and the
            # dashboard read, and it must name the mock even if a caller built the frame
            # by hand and forgot to set it.
            extra["is_f1_2021_data"] = False
            return dataclasses.replace(frame, mode=MOCK_MODE, source="mock", extra=extra)
        if not self._warned_live:
            self._warned_live = True
            _log.warning(
                "A %s frame is being replayed through a mock source. Its LIVE label is "
                "preserved, so this run is NOT mock-validated data.", frame.mode
            )
        extra["replayed_via_mock_source"] = True
        return dataclasses.replace(frame, extra=extra)

    def _ensure_timing(self, frame: TelemetryFrame) -> TelemetryFrame:
        """Attach host timing only if the frame has none.

        A frame that arrives from a recording already carries the timing it was captured
        with, and overwriting it here would make a replayed session look like it was
        captured now. Frames produced live by the simulator get stamped here, so every
        frame leaving a mock source has a usable timestamp.
        """
        if frame.is_stamped:
            return frame
        return dataclasses.replace(
            frame, host_monotonic_s=time.monotonic(), host_unix_s=time.time()
        )

    def describe(self) -> str:
        return (
            f"{type(self).__name__} (mode={self.mode}, connected={self.connected}, "
            f"realtime={self.realtime}, rate_hz={self.rate_hz}, frames_read={self.frames_read})"
        )


class MockTelemetrySource(_MockSourceBase):
    """Replays a sequence of frames.

    Args:
        frames: The frames to replay. Any iterable, so a generator works and is not
            materialised twice.
        realtime: Pace to wall-clock time. See :class:`_MockSourceBase`.
        rate_hz: Frame rate to pace to when ``realtime`` is on.
        loop: Restart the sequence when exhausted, for a continuous-consumer test.

    Usage:
        with MockTelemetrySource(recorded_frames) as source:
            while source.connected:
                frame = source.read(timeout_s=0.05)
    """

    def __init__(
        self,
        frames: Iterable[TelemetryFrame],
        *,
        realtime: bool = False,
        rate_hz: float = 20.0,
        loop: bool = False,
    ) -> None:
        super().__init__(realtime=realtime, rate_hz=rate_hz, loop=loop)
        # A deque rather than a list, so exhaustion is O(1) and `loop` can rotate without
        # copying. A list would also mean the whole session is resident in memory twice
        # over, which for a two-hour recording is not a small thing.
        self._queue: deque[TelemetryFrame] = deque(frames)
        self._original: deque[TelemetryFrame] = deque(self._queue)
        #: How many times the sequence has been restarted.
        self.loops_completed = 0

    @property
    def remaining(self) -> int:
        """Frames left before exhaustion."""
        return len(self._queue)

    def _produce(self) -> TelemetryFrame | None:
        return self._queue.popleft() if self._queue else None

    def _has_next(self) -> bool:
        return bool(self._queue)

    def _rewind(self) -> None:
        if not self._original:
            return
        self._queue.extend(self._original)
        self.loops_completed += 1

    def rewind(self) -> None:
        """Restart from the beginning, for running the same sequence twice."""
        self._queue = deque(self._original)
        self._next_due = time.monotonic() if self.realtime else 0.0


class MockSimulatorSource(_MockSourceBase):
    """Produces frames by driving a :class:`~apexrl.mock.simulator.MockDriver`.

    Args:
        driver: The car to simulate.
        realtime: Pace to wall-clock time. This is the source to use with ``realtime=True``
            when a consumer's timing behaviour is part of what is being tested.
        rate_hz: Frame rate to pace to when ``realtime`` is on. Ignored by the driver,
            which uses its own ``dt_s``; a mismatch is logged rather than silently allowed,
            because it means the consumer is being fed at a rate the car was not simulated
            at.
        max_frames: Optional cap, so a test cannot ask for an unbounded stream by accident.
        loop: Refused. Accepted only so the failure is an immediate ``TypeError``-clear
            error at construction, rather than an exception surfacing mid-run after a
            cap has been reached and the caller has no idea why.

    Usage:
        driver = MockDriver(TrackGeometry.stadium_loop())
        with MockSimulatorSource(driver, realtime=True) as source:
            frame = source.read(timeout_s=0.05)
    """

    def __init__(
        self,
        driver: MockDriver,
        *,
        realtime: bool = False,
        rate_hz: float | None = None,
        max_frames: int | None = None,
        loop: bool = False,
    ) -> None:
        if loop:
            raise ValueError(
                "MockSimulatorSource cannot loop; build a new driver to restart the session"
            )
        super().__init__(realtime=realtime, rate_hz=rate_hz or 1.0 / driver.dt_s)
        self.driver = driver
        self.max_frames = max_frames
        if rate_hz is not None and abs(rate_hz - 1.0 / driver.dt_s) > 1e-6:
            _log.warning(
                "Pacing at %.2f Hz but the driver steps at %.2f Hz; the consumer will see a "
                "different rate than the car was simulated at.",
                rate_hz, 1.0 / driver.dt_s,
            )
        self._produced = 0

    @property
    def exhausted(self) -> bool:
        """Whether the optional frame cap has been reached."""
        return self.max_frames is not None and self._produced >= self.max_frames

    def _produce(self) -> TelemetryFrame | None:
        if self.exhausted:
            return None
        self._produced += 1
        return self.driver.step()

    def _has_next(self) -> bool:
        return not self.exhausted

    def _rewind(self) -> None:  # pragma: no cover - unreachable, refused in __init__
        raise RuntimeError("MockSimulatorSource does not support looping")

    def __iter__(self) -> Iterator[TelemetryFrame]:
        while self.connected:
            frame = self.read()
            if frame is None:
                return
            yield frame
