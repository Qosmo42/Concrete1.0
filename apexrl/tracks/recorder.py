"""Turning a driven lap into a :class:`~apexrl.tracks.geometry.TrackGeometry`.

Telemetry frames arrive at 20-60 Hz whether or not the car is making progress, and
they arrive out of order relative to the lap: the first frame after a pit stop or a
respawn is mid-lap, not at the start line. A recorder therefore has to decide which
samples belong to one clean lap and reject the rest, because a reference line built
from a lap with a spin or a teleport in it is worse than no reference line at all.

The rules here are deliberately strict. A usable reference lap is:

* continuous - no jump in position larger than a plausible distance travelled, and
* long enough to cover the whole circuit, and
* free of implausible vertical steps, which indicate a track-level change.

A lap that fails any of these is reported as rejected with the reason, rather than
silently producing geometry that quietly biases every downstream observation.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field

from apexrl.telemetry.base import TelemetryFrame
from apexrl.tracks.geometry import GeometryError, TrackGeometry
from apexrl.utils.logging_utils import get_logger

_log = get_logger(__name__)

#: A single sample may not claim to have moved further than this, whatever the speed.
#: At 400 km/h and 60 Hz the car covers about 1.9 m per frame, so 25 m is a wide margin
#: that still catches a teleport, a respawn or a session change.
MAX_STEP_DISTANCE_M = 25.0

#: Vertical discontinuity above which the samples are assumed to jump track levels.
MAX_STEP_HEIGHT_M = 5.0

#: Fraction of ``m_trackLength`` a candidate lap must cover to be accepted.
MIN_LAP_COMPLETENESS = 0.90

#: How close the car must be to where the lap began for the lap to count as closed.
#: Generous enough for a driven line that runs a metre or two wide of the centre line,
#: tight enough that a lap that is short by a few per cent is not mistaken for a lap.
LAP_CLOSURE_TOLERANCE_M = 20.0


class LapRejection(GeometryError):
    """Raised or reported when collected samples cannot form a reference line."""


@dataclass
class LapRecord:
    """One candidate lap: the world positions that were collected for it."""

    points: list[tuple[float, float, float]] = field(default_factory=list)
    lap_number: int = 0
    started_unix: float = 0.0

    def __len__(self) -> int:
        return len(self.points)

    def add(self, frame: TelemetryFrame) -> bool:
        """Append a frame's position. Returns ``False`` if the sample was rejected."""
        if len(frame.world_position) != 3:
            return False
        point = (
            float(frame.world_position[0]),
            float(frame.world_position[1]),
            float(frame.world_position[2]),
        )
        if not all(math.isfinite(v) for v in point):
            return False
        if self.points:
            previous = self.points[-1]
            step = math.dist(previous, point)
            if step > MAX_STEP_DISTANCE_M:
                _log.debug("Rejecting sample: %.1f m jump in one frame", step)
                return False
            if abs(point[2] - previous[2]) > MAX_STEP_HEIGHT_M:
                _log.debug("Rejecting sample: %.1f m vertical jump", point[2] - previous[2])
                return False
        self.points.append(point)
        return True


class LapRecorder:
    """Accumulates frames and emits a :class:`TrackGeometry` for a clean lap.

    Args:
        track_length_m: ``m_trackLength`` from the Session packet, used to decide when
            a lap has been covered and to sanity-check the finished line length.
        game_track_id: ``m_trackId``, stored with the geometry.
        name: Circuit name.
        spacing_m: Arc length between reference samples.
        closure_tolerance_m: How close to the lap's starting point the car must be for
            the lap to count as closed. See :meth:`_is_complete` for why distance alone
            is not a sufficient test.
        on_progress: Optional callback invoked with the running lap percentage each time
            a sample is added, for progress logging during a long recording.

    Usage:
        recorder = LapRecorder(track_length_m=5303.0, name="silverstone")
        for frame in receiver.frames():          # or however frames are iterated
            result = recorder.offer(frame)
            if result and result.geometry is not None:
                save(result.geometry)
    """

    def __init__(
        self,
        *,
        track_length_m: float | None = None,
        game_track_id: int | None = None,
        name: str = "unknown",
        spacing_m: float = 1.0,
        min_completeness: float = MIN_LAP_COMPLETENESS,
        closure_tolerance_m: float = LAP_CLOSURE_TOLERANCE_M,
        on_progress: object = None,
    ) -> None:
        self.track_length_m = float(track_length_m) if track_length_m else None
        self.game_track_id = game_track_id
        self.name = name
        self.spacing_m = float(spacing_m)
        self.min_completeness = float(min_completeness)
        self.closure_tolerance_m = float(closure_tolerance_m)
        self._on_progress = on_progress
        self._record: LapRecord | None = None
        self._distance_m = 0.0
        self.samples_seen = 0
        self.samples_rejected = 0
        self.laps_completed = 0

    # ------------------------------------------------------------------ intake
    def offer(self, frame: TelemetryFrame) -> "LapBuildResult | None":
        """Feed one telemetry frame.

        Args:
            frame: The frame to consider. Only frames that are valid, on track and not
                in the pit lane contribute, because a lap through the pits is not a
                reference lap.

        Returns:
            ``None`` while the lap is still being collected, or a
            :class:`LapBuildResult` when the lap finished or was rejected. Check
            ``result.geometry`` - it is ``None`` for a rejected lap.
        """
        self.samples_seen += 1
        if not self._is_usable(frame):
            return None

        if self._record is None:
            self._begin(frame)
            return None

        assert self._record is not None
        before = len(self._record)
        if self._record.add(frame):
            if len(self._record) > 1:
                self._distance_m += math.dist(self._record.points[-2], self._record.points[-1])
            self._notify_progress()
            if self._is_complete():
                return self._finish()
        else:
            self.samples_rejected += 1
            if before >= 2:
                # A rejected sample in mid-lap means the line is discontinuous, so the
                # lap is abandoned rather than silently stitched across the gap.
                reason = (
                    f"sample {self.samples_seen} was not continuous with the lap; "
                    f"restarting after {self._distance_m:.0f} m"
                )
                self._abandon(reason)
        return None

    def finish(self) -> "LapBuildResult":
        """Close the current lap explicitly, e.g. when the session ends."""
        if self._record is None:
            return LapBuildResult(geometry=None, reason="no lap in progress", distance_m=0.0)
        return self._finish()

    def abandon(self, reason: str = "abandoned by caller") -> "LapBuildResult":
        """Discard the lap in progress and report why.

        The distance covered so far is read *before* the record is cleared, so a
        half-finished lap reports how far the driver actually got rather than a
        misleading zero.
        """
        distance = self._distance_m
        self._abandon(reason)
        return LapBuildResult(geometry=None, reason=reason, distance_m=distance)

    # --------------------------------------------------------------- internals
    def _is_complete(self) -> bool:
        """Whether the candidate lap has come all the way round and closed.

        Distance alone is not enough. ``m_trackLength`` is the length of the *centre
        line*, but a driven line cuts apexes and runs wider, so it is normally one to
        three per cent longer. Triggering purely on distance therefore fires a little
        *before* the car crosses the line, and the resulting reference line is short by
        the same few per cent - leaving a gap at the seam where the loop closes, which
        then shows up as a permanent lateral-offset error at the start/finish line.

        Requiring the car to be back within :attr:`closure_tolerance_m` of where the lap
        began makes closure the authority, and distance only a floor. A lap started
        mid-circuit satisfies both at the same moment one full length later, so joining
        a session late still produces a complete - merely rotated - loop.
        """
        if self._record is None or len(self._record) < 2:
            return False
        if self.track_length_m and self._distance_m < self.track_length_m:
            return False
        first = self._record.points[0]
        last = self._record.points[-1]
        return math.dist(first, last) <= self.closure_tolerance_m

    def _is_usable(self, frame: TelemetryFrame) -> bool:
        if not frame.valid:
            return False
        if frame.in_pit_lane:
            return False
        return True

    def _begin(self, frame: TelemetryFrame) -> None:
        import time

        self._record = LapRecord(
            lap_number=int(frame.current_lap_num),
            started_unix=time.time(),
        )
        self._record.add(frame)
        self._distance_m = 0.0
        _log.info(
            "Recording a reference lap for '%s' from lap %d", self.name, frame.current_lap_num
        )

    def _finish(self) -> "LapBuildResult":
        assert self._record is not None
        record = self._record
        distance = self._distance_m
        self._record = None
        self._distance_m = 0.0
        self.laps_completed += 1

        if self.track_length_m:
            completeness = distance / self.track_length_m
            if completeness < self.min_completeness:
                reason = (
                    f"lap covered only {completeness * 100:.0f}% of "
                    f"{self.track_length_m:.0f} m (minimum {self.min_completeness * 100:.0f}%)"
                )
                _log.warning("Rejecting reference lap: %s", reason)
                return LapBuildResult(geometry=None, reason=reason, distance_m=distance)

        # An explicit finish() can arrive mid-lap, for instance when the session ends.
        # Distance alone would accept a lap that is 95% complete, so the seam is checked
        # here too rather than trusting the caller to have waited for the line.
        if len(record.points) >= 2:
            gap = math.dist(record.points[0], record.points[-1])
            if gap > self.closure_tolerance_m:
                reason = (
                    f"lap stopped {gap:.0f} m from where it started; the loop does not close"
                )
                _log.warning("Rejecting reference lap: %s", reason)
                return LapBuildResult(geometry=None, reason=reason, distance_m=distance)

        try:
            geometry = TrackGeometry.from_points(
                record.points,
                spacing_m=self.spacing_m,
                name=self.name,
                game_track_id=self.game_track_id,
                game_track_length_m=self.track_length_m,
                source=f"recorded lap {record.lap_number}",
            )
        except GeometryError as exc:
            _log.warning("Rejecting reference lap: %s", exc)
            return LapBuildResult(geometry=None, reason=str(exc), distance_m=distance)

        discrepancy = geometry.length_discrepancy_m()
        if discrepancy is not None and discrepancy < 0:
            _log.warning(
                "Reference line for '%s' is %.0f m shorter than the game's track length; "
                "lap_percentage derived from it will be wrong",
                self.name,
                -discrepancy,
            )
        _log.info("Built %s", geometry.describe())
        return LapBuildResult(geometry=geometry, reason=None, distance_m=distance)

    def _abandon(self, reason: str) -> None:
        if self._record is not None:
            _log.info("Abandoning reference lap: %s", reason)
        self._record = None
        self._distance_m = 0.0

    def _notify_progress(self) -> None:
        if self._on_progress is None or not self.track_length_m:
            return
        percentage = min(100.0, 100.0 * self._distance_m / self.track_length_m)
        try:
            self._on_progress(percentage)  # type: ignore[operator]
        except Exception:  # noqa: BLE001 - progress display must never break recording
            _log.debug("Progress callback raised", exc_info=True)


@dataclass(frozen=True)
class LapBuildResult:
    """Outcome of finishing a candidate reference lap.

    Attributes:
        geometry: The finished reference line, or ``None`` when the lap was rejected.
        reason: Why the lap was rejected, or ``None`` on success.
        distance_m: Distance covered by the candidate lap.
    """

    geometry: TrackGeometry | None
    reason: str | None
    distance_m: float

    @property
    def ok(self) -> bool:
        return self.geometry is not None
