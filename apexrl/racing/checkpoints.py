"""Progress markers around the circuit, and how much of them the car reached.

Not to be confused with model checkpoints, which are files the trainer writes. These are
positions along the lap that the reward uses to shape progress: a reward that pays once
per lap gives almost no signal across the first ninety seconds of driving, and a set of
markers gives a gradient for it.

Their only real difficulty is that a car does not move in steps. It sweeps a continuous
interval of the circuit between two frames, and at speed that interval spans several
markers at once. A manager that only tested "is the car exactly on marker N" would credit
almost nothing; one that tested "is the car at or past marker N" would credit everything
the moment the car passed the first one, which is a progress reward that pays out for
teleporting across half a lap.

So each frame credits the markers the car genuinely swept through, computed from the arc
length it moved rather than from its current position alone. The interval is wrapped,
because most interesting sweeps in a lap are the ones that straddle the start line, which
is where a naive subtraction produces a negative span and credits nothing at all. The
markers come from the configured fractions rather than from an even spacing, so a circuit
whose markers are deliberately bunched into the corners is honoured.

``require_sequential`` then stops the car banking every marker in a single frame after a
teleport or a respawn. A forward jump is not credited; it resynchronises the marker index
and is counted, so that ``jumps`` is a live measure of how often the car is moved by
something other than driving.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field

from apexrl.racing.config import CheckpointSettings
from apexrl.racing.progress import ProgressReading
from apexrl.telemetry.base import TelemetryFrame
from apexrl.utils.logging_utils import get_logger

_log = get_logger(__name__)

__all__ = ["CheckpointCrossing", "CheckpointManager", "CheckpointState"]


@dataclass(frozen=True)
class CheckpointCrossing:
    """The car passed one progress marker.

    Attributes:
        index: Which marker, 0-based in ascending lap-fraction order.
        fraction: The marker's lap fraction.
        session_time_s: In-game time of the pass.
        lap_number: The lap the marker was passed on, as last reported by the game.
        via_tolerance: ``True`` when the car came within ``tolerance_m`` of the marker
            rather than sweeping across it - typically because it stopped on it.
    """

    index: int
    fraction: float
    session_time_s: float
    lap_number: int = 0
    via_tolerance: bool = False

    def summary(self) -> dict[str, object]:
        return {
            "checkpoint": self.index,
            "fraction": round(self.fraction, 4),
            "t": round(self.session_time_s, 3),
            "lap": self.lap_number,
            "via_tolerance": self.via_tolerance,
        }


@dataclass
class CheckpointState:
    """How far through the markers the car is.

    Attributes:
        count: How many markers the lap has, kept here so progress can be reported without
            reaching back into the manager.
        next_expected: Index of the marker that should come next.
        passed: Markers credited on the lap in progress.
        highest: Highest marker index credited on the lap in progress, or -1.
        skipped: Markers jumped over rather than passed, on the lap in progress.
        total_passed: Every marker credited since the last :meth:`CheckpointManager.reset`.
    """

    count: int = 0
    next_expected: int = 0
    passed: set[int] = field(default_factory=set)
    highest: int = -1
    skipped: int = 0
    total_passed: int = 0

    def progress(self) -> float:
        """Fraction of the lap's markers credited so far, 0..1.

        Denominator is the *number of markers*, not the highest one reached: a car that
        jumped from marker 2 to marker 12 has not made twelve markers of progress, and
        dividing by the highest index would report it as 100%.
        """
        if self.count <= 0:
            return 0.0
        return len(self.passed) / self.count

    def reset_lap(self) -> None:
        """Begin a new lap's marker sequence, keeping the session total."""
        self.next_expected = 0
        self.passed.clear()
        self.highest = -1
        self.skipped = 0

    def as_dict(self) -> dict[str, float | int | bool]:
        return {
            "passed": len(self.passed),
            "highest": self.highest,
            "skipped": self.skipped,
            "progress": round(self.progress(), 4),
        }


class CheckpointManager:
    """Credits progress markers as the car sweeps over them.

    Args:
        settings: Marker positions and strictness, from ``racing.checkpoint``.

    Attributes:
        crossings: Every marker credited, oldest first.
        jumps: Forward jumps detected, i.e. times the car was moved rather than drove.
    """

    def __init__(self, settings: CheckpointSettings | None = None) -> None:
        self.settings = (settings or CheckpointSettings()).validated()
        self.state = CheckpointState(count=self.settings.count)
        self.crossings: list[CheckpointCrossing] = []
        self.jumps = 0
        self._prev_s_m: float | None = None

    def reset(self) -> None:
        """Clear everything, for a new episode."""
        self.state = CheckpointState(count=self.settings.count)
        self.crossings.clear()
        self.jumps = 0
        self._prev_s_m = None

    def new_lap(self) -> None:
        """Begin a new lap's marker sequence, keeping the session totals."""
        self.state.reset_lap()
        self._prev_s_m = None

    def update(
        self, frame: TelemetryFrame, progress: ProgressReading
    ) -> list[CheckpointCrossing]:
        """Credit the markers the car swept through since the previous frame.

        Args:
            frame: The telemetry frame, for the session clock and lap number.
            progress: The shared position reading for this frame.

        Returns:
            The markers credited, oldest first. Empty when the car is not moving, when the
            position is unknown, or when every swept marker was a jump.
        """
        if not progress.available or not progress.length_m or progress.length_m <= 0.0:
            return []
        s_m = progress.s_m or 0.0
        length_m = progress.length_m
        now_s = _time_of(frame)
        lap_number = max(_int_of(getattr(frame, "current_lap_num", 0)), 0)

        if self._prev_s_m is None:
            # First measurable frame. The sweep is armed from here rather than crediting
            # everything behind the car, which is unknowable.
            self._prev_s_m = s_m
            return []

        swept = self._swept(self._prev_s_m, s_m, length_m)
        self._prev_s_m = s_m
        if not swept:
            return []

        if self.settings.require_sequential:
            credited = self._credit_sequential(swept, now_s, lap_number)
        else:
            credited = [self._credit(i, now_s, lap_number, via_tolerance=False) for i in swept]

        if credited:
            self._credit_by_tolerance(now_s, lap_number, s_m, length_m)
        return credited

    # ------------------------------------------------------------------ internals

    def _marker_s(self, index: int, length_m: float) -> float:
        """Arc length of marker ``index``, from the configured fraction rather than a
        nominal even spacing."""
        return self.settings.fractions[index] * length_m

    def _swept(self, prev_s: float, cur_s: float, length_m: float) -> list[int]:
        """Marker indices swept between two arc lengths, forwards, in ascending order."""
        delta = cur_s - prev_s
        if abs(delta) < 1e-9:
            return []
        if delta < -0.5 * length_m:
            # Forward wrap across the start line: the tail of the lap, then the head.
            return [
                i for i in range(self.settings.count)
                if prev_s < self._marker_s(i, length_m) <= length_m
                or 0.0 < self._marker_s(i, length_m) <= cur_s
            ]
        if delta > 0.5 * length_m:
            # More than half a lap in one frame. Driving cannot do this, so the car either
            # teleported or reversed, and the position alone cannot tell the two apart: both
            # end up at a high `s`. The forward set is returned anyway, because returning
            # empty would be the worst of the options - a teleport would bank no marker *and*
            # raise no jump, leaving the count quietly disagreeing with where the car is. As
            # a side effect a large reversal is also counted as a jump, which is fair: a car
            # that reverses half a lap between frames is worth an alarm.
            return [i for i in range(self.settings.count) if prev_s < self._marker_s(i, length_m)]
        lo, hi = (prev_s, cur_s) if delta > 0 else (cur_s, prev_s)
        return [i for i in range(self.settings.count) if lo < self._marker_s(i, length_m) <= hi]

    def _credit_sequential(
        self, swept: list[int], now_s: float, lap_number: int
    ) -> list[CheckpointCrossing]:
        """Credit only the marker that was due next; resynchronise on a jump."""
        expected = self.state.next_expected
        if expected in swept:
            credited = [self._credit(expected, now_s, lap_number, via_tolerance=False)]
            # Any marker *past* the one that was due is now behind the car and can never be
            # credited later, so writing them off is the only accounting left. Leaving
            # `skipped` at zero here would be the quiet version of this failure: the count
            # stops matching the lap and nothing says why. Crediting the rest instead would
            # be worse - it pays out markers the car demonstrably did not reach in order.
            lost = [i for i in swept if i > expected]
            if lost:
                self.jumps += 1
                self.state.skipped += len(lost)
                _log.info(
                    "Checkpoint jump: marker %d was due, but %s were crossed in the same "
                    "frame; %d written off", expected, lost, len(lost),
                )
            return credited
        ahead = [i for i in swept if i > expected]
        if ahead:
            # The car passed markers that were not the next one, so it did not drive there.
            # Crediting the top of the jump keeps later markers reachable, but nothing is
            # paid out for the gap.
            skipped = ahead[0] - expected
            self.jumps += 1
            self.state.skipped += skipped
            _log.info(
                "Checkpoint jump: expected marker %d, swept %s; %d skipped",
                expected, ahead, skipped,
            )
            self.state.next_expected = ahead[-1] + 1
        return []

    def _credit_by_tolerance(
        self, now_s: float, lap_number: int, s_m: float, length_m: float
    ) -> None:
        """Credit the next marker if the car is simply sitting on it.

        The sweep only credits markers the car moved across. A car that stops with a wheel
        on a marker - which is what a policy learning a racing line does at every apex -
        has passed it by any reasonable reading, and the tolerance is what lets that count
        when frames are further apart than the marker spacing.
        """
        expected = self.state.next_expected
        if expected >= self.settings.count:
            return
        if abs(s_m - self._marker_s(expected, length_m)) <= self.settings.tolerance_m:
            self._credit(expected, now_s, lap_number, via_tolerance=True)

    def _credit(
        self, index: int, now_s: float, lap_number: int, *, via_tolerance: bool
    ) -> CheckpointCrossing:
        """Record one marker, ignoring a repeat so the same position cannot pay twice."""
        if index in self.state.passed:
            return self.crossings[-1]
        crossing = CheckpointCrossing(
            index=index,
            fraction=self.settings.fractions[index],
            session_time_s=now_s,
            lap_number=lap_number,
            via_tolerance=via_tolerance,
        )
        self.state.passed.add(index)
        self.state.highest = max(self.state.highest, index)
        self.state.total_passed += 1
        # Advanced on every credit, not only on the tolerance path. Leaving it to the
        # tolerance path strands the sequence: the sweep credits marker 0, nothing moves
        # the expectation, and every later marker is then reported as a jump.
        self.state.next_expected = max(self.state.next_expected, index + 1)
        self.crossings.append(crossing)
        return crossing


def _time_of(frame: TelemetryFrame) -> float:
    value = getattr(frame, "session_time_s", 0.0)
    try:
        number = float(value)
    except (TypeError, ValueError):
        return 0.0
    return number if math.isfinite(number) else 0.0


def _int_of(value: object) -> int:
    try:
        return int(value)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return 0
