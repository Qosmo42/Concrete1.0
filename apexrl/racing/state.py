"""One call per frame, and one object that says what happened.

Four managers, four independent questions, one frame. Assembling them here rather than in
the environment is a deliberate choice about who owns the shared measurement: the
position reading is taken exactly once per frame, by :func:`read_progress`, and every
manager is given that same reading.

The alternative - each manager reading the position itself - is not just three times the
work. It is three answers to the same question that can disagree, because a projection can
fail partway through a frame's processing, and a lap that completes against one reading
while its sector times are measured against another produces a lap whose parts do not add
up. That failure is invisible in the reward, which is why it is worth preventing at the
seam.

The order within a frame is also load-bearing:

1. Read the position, once.
2. Off-track first, because the distance measurement it needs is the one the other
   managers are about to trust, and an excursion has to be attributed to the lap it
   happened on.
3. Sectors and checkpoints, which both need to have seen the pre-crossing state.
4. Laps last, because a line crossing closes the sector that just finished and resets the
   checkpoint sequence, and those resets have to happen after the sectors have been
   credited rather than before.

When a lap completes, the sector times the sector manager measured are attached to it
before the record is published, which is what makes
``LapCompletion.sector_times_s`` - including the derived third - a property of the lap
rather than a race between two managers' state.

Nothing here computes a reward. :class:`RacingUpdate` is the event surface a reward
function reads, and it is deliberately a plain dataclass so that the reward's weights can
change without this package changing.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from apexrl.racing.checkpoints import CheckpointCrossing, CheckpointManager
from apexrl.racing.config import RacingConfig, load_racing_config
from apexrl.racing.laps import LapCompletion, LapManager
from apexrl.racing.offtrack import OffTrackEvent, OffTrackManager, OffTrackState
from apexrl.racing.progress import ProgressReading, read_progress
from apexrl.racing.records import BestRecords, BestUpdate
from apexrl.racing.sectors import SectorCrossing, SectorManager
from apexrl.telemetry.base import TelemetryFrame
from apexrl.utils.logging_utils import get_logger

_log = get_logger(__name__)

__all__ = ["RacingState", "RacingUpdate"]


@dataclass(frozen=True)
class RacingUpdate:
    """Everything that changed on one frame.

    Attributes:
        frame: The frame that was folded in.
        progress: The position reading, shared by every manager.
        lap_completed: The lap that finished on this frame, or ``None``.
        best: What the lap changed in the records, or ``None`` when no lap finished.
        sector_crossings: Sector lines crossed forwards on this frame.
        checkpoint_crossings: Progress markers credited on this frame.
        offtrack_event: An excursion that *ended* on this frame, or ``None``.
        went_offtrack: Whether the car went off on this frame.
        came_ontrack: Whether the car came back on this frame.
        records: The session records, for reading a best lap mid-episode.
    """

    frame: TelemetryFrame
    progress: ProgressReading
    lap_completed: LapCompletion | None = None
    best: BestUpdate | None = None
    sector_crossings: tuple[SectorCrossing, ...] = ()
    checkpoint_crossings: tuple[CheckpointCrossing, ...] = ()
    offtrack_event: OffTrackEvent | None = None
    went_offtrack: bool = False
    came_ontrack: bool = False
    records: BestRecords = field(default_factory=BestRecords)

    def has_event(self) -> bool:
        """Whether anything reward-relevant happened, so a caller can skip a no-op frame."""
        return bool(
            self.lap_completed is not None
            or self.sector_crossings
            or self.checkpoint_crossings
            or self.offtrack_event is not None
            or self.went_offtrack
            or self.came_ontrack
        )

    def as_dict(self) -> dict[str, Any]:
        """Plain data for logging, the dashboard, or a JSONL trace."""
        return {
            "session_time_s": round(float(self.frame.session_time_s), 3),
            "mode": self.frame.mode,
            "source": self.frame.source,
            "progress": {
                "available": self.progress.available,
                "source": self.progress.source,
                "fraction": None if self.progress.fraction is None else round(self.progress.fraction, 5),
                "s_m": None if self.progress.s_m is None else round(self.progress.s_m, 2),
                "distance_to_line_m": (
                    None if self.progress.distance_to_line_m is None
                    else round(self.progress.distance_to_line_m, 2)
                ),
            },
            "lap": None if self.lap_completed is None else self.lap_completed.summary(),
            "best": None if self.best is None else self.best.summary(),
            "sectors": [c.summary() for c in self.sector_crossings],
            "checkpoints": [c.summary() for c in self.checkpoint_crossings],
            "offtrack": {
                "went_off": self.went_offtrack,
                "came_on": self.came_ontrack,
                "event": None if self.offtrack_event is None else str(self.offtrack_event),
            },
        }


class RacingState:
    """Lap, sector, checkpoint and off-track bookkeeping over a telemetry stream.

    Args:
        config: The racing rules. Loaded from ``racing.yaml`` when omitted.
        provider: Optional :class:`~apexrl.tracks.provider.CurvatureProvider`, so the
            position is measured against a recorded reference line rather than against
            ``m_lapDistance``. Built by the caller because the circuit comes from the track
            layer, not from here.

    Usage:
        state = RacingState()
        for frame in source:
            update = state.update(frame)
            if update.lap_completed:
                print(update.lap_completed.summary())
    """

    def __init__(
        self,
        config: RacingConfig | None = None,
        provider: Any = None,
    ) -> None:
        self.config = (config or load_racing_config()).validated()
        self.provider = provider
        self.laps = LapManager(self.config.lap)
        self.sectors = SectorManager(self.config.sector)
        self.checkpoints = CheckpointManager(self.config.checkpoint)
        self.offtrack = OffTrackManager(self.config.offtrack)
        self.records = BestRecords()
        #: Frames folded in, for a health check against the telemetry rate.
        self.frames = 0

    def update(self, frame: TelemetryFrame) -> RacingUpdate:
        """Fold one frame in and report what changed.

        Args:
            frame: The telemetry frame to process.

        Returns:
            A :class:`RacingUpdate`. A frame too broken to place still returns an update,
            with ``progress.available`` false and no events, rather than raising - a
            control loop must not be taken down by bookkeeping.
        """
        self.frames += 1
        progress = read_progress(frame, self.provider)

        if not frame.valid:
            # An invalid frame's position cannot be trusted, so it is not used to close a
            # lap or a sector. The off-track manager still sees it: an invalid frame is
            # often exactly the frame that was taken during a collision.
            _log.debug("Invalid frame at %.2fs (%s); not advancing race state",
                       float(frame.session_time_s), frame.invalid_reason)

        was_offtrack = self.offtrack.state.off_track
        offtrack_state = self.offtrack.update(frame, progress)
        went_off = offtrack_state.off_track and not was_offtrack
        came_on = was_offtrack and not offtrack_state.off_track
        offtrack_event = offtrack_state.last_event() if came_on else None

        sector_crossings = tuple(
            self.sectors.update(frame, progress) if frame.valid else ()
        )
        checkpoint_crossings = tuple(
            self.checkpoints.update(frame, progress) if frame.valid else ()
        )

        # Laps last: a line crossing resets the sector and marker state, and those resets
        # must happen after the sector that just ended has been credited.
        if not frame.valid:
            completion = None
        elif progress.available:
            completion = self.laps.update(frame, progress)
        else:
            # No position to place the car: the counter is the only signal left.
            completion = self.laps.update_without_progress(frame)

        best: BestUpdate | None = None
        if completion is not None:
            completion = self._attach_sector_times(completion)
            completion = self._attach_offtrack_totals(completion)
            # Both attachments above produce replacements, because a completion is frozen.
            # The manager's history is swapped for the same object so that reading
            # `laps.completions` and reading the published event cannot disagree.
            completion = self.laps.replace_latest(completion)
            best = self.records.submit(completion)
            self.checkpoints.new_lap()
            _log.info(
                "Lap %d complete: %.3fs (source=%s, valid=%s)",
                completion.lap_number, completion.lap_time_s,
                completion.progress_source, completion.valid,
            )

        return RacingUpdate(
            frame=frame,
            progress=progress,
            lap_completed=completion,
            best=best,
            sector_crossings=sector_crossings,
            checkpoint_crossings=checkpoint_crossings,
            offtrack_event=offtrack_event,
            went_offtrack=went_off,
            came_ontrack=came_on,
            records=self.records,
        )

    def reset(self) -> None:
        """Clear all race state, for a new episode on the same circuit.

        The records go too: a best lap from a previous episode is not a reference for
        this one, and keeping it would make the first lap of every episode look like a
        regression.
        """
        self.laps.reset()
        self.sectors.reset()
        self.checkpoints.reset()
        self.offtrack.reset()
        self.records = BestRecords()
        self.frames = 0

    def summary(self) -> dict[str, Any]:
        """Everything worth logging at the end of a session, in one mapping."""
        return {
            "frames": self.frames,
            "records": self.records.summary(),
            "checkpoints": self.checkpoints.state.as_dict(),
            "checkpoints_jumps": self.checkpoints.jumps,
            # Two sector readings, because they answer different questions and reporting
            # only the first is misleading. `sectors` is the lap *in progress*, so after a
            # lap boundary it is legitimately empty and `completed` is 0 - it was reset at
            # the seam, and the sector times for the lap that just ended are not in it. Left
            # under the key `sectors` beside `records.best_sectors_s` that reads as "the last
            # lap's sectors went missing" rather than "a new lap has not reached a boundary
            # yet", so the completed lap's times are reported explicitly as well.
            "sectors": self.sectors.state.as_dict(),
            "sectors_last_lap_s": list(self.sectors.last_lap_times_s),
            "offtrack": self.offtrack.state.summary(),
            "frames_without_distance": self.offtrack.frames_without_distance,
            "unknown_position_frames": self.offtrack.unknown_position_frames,
            "lap_rejected": self.laps.rejected,
            "lap_resyncs": self.laps.resyncs,
        }

    # ------------------------------------------------------------------ internals

    def _attach_sector_times(self, completion: LapCompletion) -> LapCompletion:
        """Close the sector clock and write the three sector times onto the lap.

        The third sector is derived here rather than read, because the game reports only
        the first two during a lap and its third field is the whole lap. Doing it at the
        seam means a :class:`LapCompletion` is complete the moment it is published.
        """
        first, second, third = self.sectors.close_lap(completion.lap_time_s)
        # `new_lap`, not `reset`: the session is still in progress, so the next line crossing
        # is a real sector boundary rather than the end of the out-lap.
        self.sectors.new_lap()
        return _with_sectors(completion, (first, second, third))

    def _attach_offtrack_totals(self, completion: LapCompletion) -> LapCompletion:
        """Fold the excursion totals into the lap, and reset them for the next one.

        The excursion count is derived from the events list rather than counted per frame,
        so it is the number of *separate* trips, which is the number a driver would give.
        """
        state: OffTrackState = self.offtrack.state
        events = len(state.events)
        offtrack_s = state.duration_s
        self.offtrack.reset()
        return _with_offtrack(completion, offtrack_s, events)


def _with_sectors(
    completion: LapCompletion, times: tuple[float | None, float | None, float | None]
) -> LapCompletion:
    """A copy of ``completion`` carrying the sector times.

    Frozen dataclass, so the copy is explicit rather than a mutation. A completion that
    has already been published must not change underneath whoever is holding it.
    """
    from dataclasses import replace

    return replace(
        completion,
        sector_times_s=times,
        sector_count=sum(1 for t in times if t is not None),
    )


def _with_offtrack(completion: LapCompletion, offtrack_s: float, events: int) -> LapCompletion:
    from dataclasses import replace

    return replace(
        completion,
        off_track_time_s=offtrack_s,
        off_track_events=events,
    )
