"""Deciding that a lap happened.

The naive way to detect a lap is to watch the game's lap counter increment. That is
tempting because it is one line, and it is wrong in three ways that all matter here.

It counts laps the car did not drive. A respawn, a reset to the pits, or a session change
increments the counter having covered a few hundred metres. A training run that rewards
those is a training run that learns to drive into the barriers.

It misses laps the car did drive. The counter is a field in a UDP packet, and a dropped
packet at exactly the wrong moment loses a lap outright. Worse, the environment runs at
telemetry rate, not packet rate, so a frame is a *fusion* of the last several packets and
the counter change can be invisible.

It is untestable without the game. The whole point of the mock mode is that the lap logic
can be exercised offline, and "trust the game's counter" is logic that cannot be.

So the lap is detected from **position along the circuit**, which has one unambiguous
event per lap, and the counter is demoted to a cross-check that can notice a missed
crossing and resynchronise. The rule is:

    A lap is complete when the car is observed just past the line having already been
    observed far enough past the line to rule out a stationary oscillation.

That is a two-state machine rather than a derivative, and it is deliberately not a
derivative. Edge detection on ``s_m`` requires knowing how far the car moved since the last
frame, which is exactly the quantity that is unreliable when a packet is dropped. Asking
instead "are you near the line?" and "have you been away from the line?" is answerable
from a single frame plus one boolean, and stays correct across a gap.

The first crossing of a session starts the first timed lap rather than completing one,
which is how the formation lap is excluded without special-casing the game's lap 0.

Every completed lap is recorded with *both* the measured time and the time the game
reported, and the difference. They should agree to within a frame or two. A growing
disagreement is the early warning that the reference line and the circuit have diverged,
and it is only visible because both numbers are kept.
"""

from __future__ import annotations

import math
from dataclasses import dataclass

from apexrl.racing.config import LapSettings
from apexrl.racing.progress import ProgressReading
from apexrl.telemetry.base import TelemetryFrame
from apexrl.utils.logging_utils import get_logger

_log = get_logger(__name__)

__all__ = [
    "LapCompletion",
    "LapManager",
    "LapStart",
    "SOURCE_GAME_COUNTER",
    "SOURCE_PROGRESS",
    "SOURCE_PROGRESS_WITH_GAME",
]

#: The lap was detected from a position along the circuit.
SOURCE_PROGRESS = "progress"
#: The lap was detected from a position, and the game also reported a time for it.
SOURCE_PROGRESS_WITH_GAME = "progress+game"
#: No position was measurable, so the game's lap counter was the only signal available.
SOURCE_GAME_COUNTER = "game_counter"


@dataclass(frozen=True)
class LapStart:
    """The moment a timed lap began, i.e. a crossing of the line.

    Attributes:
        lap_number: The lap that started, as the game numbered it.
        session_time_s: In-game time of the crossing.
        s_m: Arc length at the crossing, just past the line.
        progress_source: Which source measured the crossing.
    """

    lap_number: int
    session_time_s: float
    s_m: float
    progress_source: str


@dataclass(frozen=True)
class LapCompletion:
    """A completed lap, before the sector times are attached.

    Attributes:
        lap_number: The lap that was completed, as the game numbered it.
        lap_time_s: The lap time, from the game if it reported one, else measured.
        measured_lap_time_s: Time between the two line crossings, always measured here.
        game_lap_time_s: ``m_lastLapTime``, or ``None`` when the game did not report it.
        delta_s: ``measured - game``, or ``None`` when only one is known. A value beyond a
            frame or two means the reference line and the circuit disagree.
        completeness: Fraction of the circuit actually reached before the crossing.
        distance_m: Path length driven since the lap started, metres.
        sector_count: How many sectors the sector manager had closed, 0..3.
        sector_times_s: Sector times for this lap; the third is derived by the sector
            manager because the game reports only the first two.
        valid: ``False`` when the game invalidated the lap, or when the car spent time off
            track. An invalid lap is still recorded, because "this lap happened and it was
            bad" is information a reward needs.
        off_track_time_s: Time spent off the circuit during the lap.
        off_track_events: Number of excursions off the circuit during the lap.
        crashes: Deceleration events during the lap, by the configured threshold.
        progress_source: Which source detected the lap.
        session_time_s: In-game time the lap was completed.
    """

    lap_number: int
    lap_time_s: float
    measured_lap_time_s: float
    game_lap_time_s: float | None = None
    delta_s: float | None = None
    completeness: float = 1.0
    distance_m: float = 0.0
    sector_count: int = 0
    sector_times_s: tuple[float | None, float | None, float | None] = (None, None, None)
    valid: bool = True
    invalid_reason: str | None = None
    off_track_time_s: float = 0.0
    off_track_events: int = 0
    crashes: int = 0
    progress_source: str = SOURCE_PROGRESS
    session_time_s: float = 0.0

    def summary(self) -> dict[str, object]:
        return {
            "lap": self.lap_number,
            "lap_time_s": round(self.lap_time_s, 3),
            "measured_s": round(self.measured_lap_time_s, 3),
            "game_s": None if self.game_lap_time_s is None else round(self.game_lap_time_s, 3),
            "delta_s": None if self.delta_s is None else round(self.delta_s, 3),
            "completeness": round(self.completeness, 3),
            "valid": self.valid,
            "invalid_reason": self.invalid_reason,
            "offtrack_s": round(self.off_track_time_s, 2),
            "offtrack_events": self.off_track_events,
            "crashes": self.crashes,
            "source": self.progress_source,
        }


@dataclass
class _LapInProgress:
    """Bookkeeping for the lap currently being driven."""

    number: int
    start_time_s: float
    start_s_m: float
    max_fraction: float = 0.0
    distance_m: float = 0.0
    off_track_time_s: float = 0.0
    off_track_events: int = 0
    crashes: int = 0
    last_progress_source: str = SOURCE_PROGRESS


class LapManager:
    """Detects completed laps from a position along the circuit.

    Args:
        settings: Completion rules, from ``racing.lap``.

    Usage:
        manager = LapManager(settings)
        for frame, progress in stream:
            completion = manager.update(frame, progress)
            if completion is not None:
                print(completion.summary())
    """

    def __init__(self, settings: LapSettings | None = None) -> None:
        self.settings = (settings or LapSettings()).validated()
        #: Every completed lap, oldest first.
        self.completions: list[LapCompletion] = []
        #: Every line crossing, including the one that started the first timed lap.
        self.starts: list[LapStart] = []
        self._lap: _LapInProgress | None = None
        self._armed = False
        self._prev_s_m: float | None = None
        self._prev_time_s: float | None = None
        self._prev_speed_kmh: float | None = None
        self._last_game_lap_num: int = 0
        #: Crossings missed because the game's counter moved further than a lap in one
        #: frame. Non-zero means the reference line and the circuit have diverged.
        self.resyncs = 0
        #: Lap completions discarded as artefacts rather than recorded as laps.
        self.rejected = 0

    def reset(self) -> None:
        """Forget the lap in progress, for a new episode on the same circuit."""
        self._lap = None
        self._armed = False
        self._prev_s_m = None
        self._prev_time_s = None
        self._prev_speed_kmh = None

    def update(
        self, frame: TelemetryFrame, progress: ProgressReading
    ) -> LapCompletion | None:
        """Fold one frame in and return a completed lap, if one completed.

        Args:
            frame: The telemetry frame.
            progress: The shared position reading for this frame.

        Returns:
            A :class:`LapCompletion` if a lap was completed and passed every check, else
            ``None``. A lap that crossed the line but failed a check is counted in
            :attr:`rejected` and logged, never returned.
        """
        now_s = _time_of(frame)
        self._count_crash(frame, now_s)

        if not frame.valid or not progress.available:
            # A frame we cannot place, or cannot trust at all, must not advance a lap - but
            # it also must not reset one. Dropping the lap here would mean a single bad
            # packet destroys a lap the car is in the middle of driving. Returning early
            # rather than checking only the position matters: a stale frame can carry a
            # perfectly plausible `lap_distance_m`, and it is the staleness, not the number,
            # that makes it unusable. RacingState filters these too, but a manager that is
            # handed an unvetted frame should refuse it rather than trust the coincidence.
            self._prev_time_s = now_s
            return None

        self._resync_on_counter_jump(frame, now_s, progress)
        self._accumulate(progress)

        if self._lap is None:
            # First measurable frame of the session. The car is normally behind the line,
            # so this is the formation lap and nothing is timed from here.
            self._lap = _LapInProgress(
                number=max(frame.current_lap_num, 0),
                start_time_s=now_s,
                start_s_m=progress.s_m or 0.0,
                max_fraction=progress.fraction or 0.0,
                last_progress_source=progress.source,
            )

        if (progress.fraction or 0.0) >= self.settings.arming_fraction:
            self._armed = True

        completion = self._detect_crossing(frame, progress, now_s)
        self._prev_time_s = now_s
        self._prev_speed_kmh = _finite(getattr(frame, "speed_kmh", 0.0))
        return completion

    # ------------------------------------------------------------------ internals

    def _detect_crossing(
        self, frame: TelemetryFrame, progress: ProgressReading, now_s: float
    ) -> LapCompletion | None:
        """A lap is complete when the car is at the line and has been away from it."""
        if not self._armed:
            return None
        s_m = progress.s_m or 0.0
        if s_m > self.settings.line_tolerance_m:
            return None

        lap = self._lap
        assert lap is not None  # guaranteed by the caller's initialisation
        self._armed = False
        game_lap_num = max(frame.current_lap_num, 0)

        if self.settings.ignore_formation_lap and lap.number <= 0:
            # The line was crossed but the timed laps have not begun: this is the out-lap
            # ending. The timer restarts here rather than a lap being recorded, and it is
            # not counted as rejected, because the car did not fail at anything.
            _log.debug(
                "Out-lap ended at %.2fs: starting timed lap, not recording one", now_s
            )
            self._begin(
                max(lap.number + 1, game_lap_num), now_s, s_m, progress.source
            )
            return None

        completion = self._build_completion(frame, lap, now_s, s_m, progress.source)
        if completion is not None:
            self.completions.append(completion)

        # Restart whether or not the candidate passed: a rejected crossing is still a line
        # crossing, and leaving the timer running would let it accumulate all session.
        # The game's number wins when it is ahead, so a missed crossing cannot leave this
        # manager counting laps the game has already passed.
        self._begin(max(lap.number + 1, game_lap_num), now_s, s_m, progress.source)
        return completion

    def _build_completion(
        self,
        frame: TelemetryFrame,
        lap: _LapInProgress,
        now_s: float,
        s_m: float,
        progress_source: str,
    ) -> LapCompletion | None:
        """Apply every validity rule to a candidate lap, or discard it."""
        measured = now_s - lap.start_time_s
        game_lap = _finite(getattr(frame, "last_lap_time_s", None))
        # The game's number is authoritative for a lap the game itself timed, so it wins
        # when it is present and sane. Ours is kept regardless, because the gap between
        # them is the health check on the reference line.
        lap_time = game_lap if game_lap is not None and game_lap > 0.0 else measured
        delta = (measured - game_lap) if game_lap is not None and game_lap > 0.0 else None

        reasons: list[str] = []
        if lap.max_fraction < self.settings.min_completeness:
            reasons.append(
                f"covered only {lap.max_fraction * 100:.0f}% of the circuit, "
                f"needed {self.settings.min_completeness * 100:.0f}%"
            )
        if not (self.settings.min_lap_time_s <= lap_time <= self.settings.max_lap_time_s):
            reasons.append(
                f"lap time {lap_time:.1f}s outside "
                f"[{self.settings.min_lap_time_s:.0f}, {self.settings.max_lap_time_s:.0f}]s"
            )
        if delta is not None and abs(delta) > 1.0:
            # One second is far beyond a frame or two of disagreement, so this is a real
            # divergence rather than rounding. Warned about but not fatal: the game still
            # timed the lap, so the lap is real even if our geometry disagrees.
            _log.warning(
                "Lap %d: measured %.2fs vs game %.2fs (delta %+.2fs); the reference line "
                "and the circuit may disagree",
                lap.number, measured, game_lap, delta,
            )

        valid = not reasons and bool(getattr(frame, "lap_valid", True))
        invalid_reason = None
        if reasons:
            invalid_reason = "; ".join(reasons)
            self.rejected += 1
            _log.info("Lap %d discarded: %s", lap.number, invalid_reason)
            # Structural rejections are not laps at all: a respawn must not become a lap
            # event that a reward can pay out on. Distinct from a lap the game invalidated,
            # which is returned with valid=False so a reward can see it and decide.
            return None
        if not valid:
            invalid_reason = "the game flagged the lap invalid"

        source = progress_source
        if game_lap is not None:
            source = SOURCE_PROGRESS_WITH_GAME
        return LapCompletion(
            lap_number=lap.number,
            lap_time_s=lap_time,
            measured_lap_time_s=measured,
            game_lap_time_s=game_lap,
            delta_s=delta,
            completeness=lap.max_fraction,
            distance_m=lap.distance_m,
            valid=valid,
            invalid_reason=invalid_reason,
            off_track_time_s=lap.off_track_time_s,
            off_track_events=lap.off_track_events,
            crashes=lap.crashes,
            progress_source=source,
            session_time_s=now_s,
        )

    def _resync_on_counter_jump(
        self, frame: TelemetryFrame, now_s: float, progress: ProgressReading
    ) -> None:
        """Notice a line crossing the position-based detector missed.

        If the game's lap counter advances by more than one, at least one crossing was
        not seen - a dropped packet, or a pause. Rather than continue with a timer that
        now spans an unknown amount of circuit, the lap is restarted and counted. Silent
        resynchronisation is how a lap manager ends up reporting plausible nonsense.
        """
        game_lap_num = max(frame.current_lap_num, 0)
        if game_lap_num - self._last_game_lap_num > 1:
            self.resyncs += 1
            _log.warning(
                "Lap counter jumped %d -> %d at %.1fs; %d crossing(s) missed, restarting lap",
                self._last_game_lap_num, game_lap_num, now_s,
                game_lap_num - self._last_game_lap_num - 1,
            )
            self._begin(game_lap_num, now_s, progress.s_m or 0.0, progress.source)
        if game_lap_num > self._last_game_lap_num:
            self._last_game_lap_num = game_lap_num

    def _accumulate(self, progress: ProgressReading) -> None:
        """Track how far the car actually went, and how far round the lap it got."""
        s_m = progress.s_m or 0.0
        length_m = progress.length_m or 0.0
        if self._prev_s_m is not None and length_m > 0.0 and self._lap is not None:
            delta = s_m - self._prev_s_m
            # Wrap the delta rather than the raw subtraction: without it, the jump from
            # the end of the lap to the start reads as a colossal step and every lap
            # looks like a teleport.
            if delta < -0.5 * length_m:
                delta += length_m
            elif delta > 0.5 * length_m:
                delta -= length_m
            self._lap.distance_m += abs(delta)
        self._prev_s_m = s_m
        lap = self._lap
        if lap is not None:
            lap.max_fraction = max(lap.max_fraction, progress.fraction or 0.0)
            lap.last_progress_source = progress.source

    def replace_latest(self, completion: LapCompletion) -> LapCompletion:
        """Swap the most recent entry of :attr:`completions` for an enriched copy of itself.

        A :class:`LapCompletion` is frozen, so the sector times and off-track totals that
        :class:`~apexrl.racing.state.RacingState` computes at the seam have to arrive as a
        replacement object. Without this, :attr:`completions` would keep the original and
        the two views of the same lap would disagree permanently - the published lap would
        carry sector times while the manager's own history showed ``None`` for ever, which
        is the kind of gap that only shows up when something reads the history rather than
        the live event, and then looks like a timing bug rather than a bookkeeping one.

        Args:
            completion: The replacement, normally ``dataclasses.replace`` of the latest
                entry.

        Returns:
            ``completion``, so the call can be chained into the publish path.
        """
        if self.completions:
            self.completions[-1] = completion
        return completion

    def _begin(self, number: int, now_s: float, s_m: float, source: str) -> None:
        """Start a new timed lap at a line crossing."""
        self._lap = _LapInProgress(
            number=number,
            start_time_s=now_s,
            start_s_m=s_m,
            last_progress_source=source,
        )
        self.starts.append(
            LapStart(lap_number=number, session_time_s=now_s, s_m=s_m, progress_source=source)
        )

    def _count_crash(self, frame: TelemetryFrame, now_s: float) -> None:
        """Add a deceleration event to the lap in progress, if the speed dropped sharply."""
        speed = _finite(getattr(frame, "speed_kmh", None))
        lap = self._lap
        if speed is None or lap is None or self._prev_speed_kmh is None or self._prev_time_s is None:
            return
        dt_s = now_s - self._prev_time_s
        if dt_s <= 0.0 or dt_s > 1.0:
            # A gap of over a second is a stall, not a collision, and averaging across it
            # would invent a deceleration that never happened.
            return
        decel_kph_per_s = (speed - self._prev_speed_kmh) / dt_s
        if decel_kph_per_s <= -self.settings.crash_deceleration_kph_per_s:
            lap.crashes += 1
            _log.info("Crash detected on lap %d: %.0f kph/s", lap.number, decel_kph_per_s)

    # ------------------------------------------------------------------ fallback

    def update_without_progress(
        self, frame: TelemetryFrame
    ) -> LapCompletion | None:
        """Fall back to the game's lap counter when no position can be measured.

        This only runs on a circuit with no recorded reference line *and* a telemetry
        frame with no ``m_trackLength``, which for F1 2021 telemetry never happens - the
        field is in the same packet as the counter. It exists so a hand-built source, or a
        future game whose packets change shape, degrades to a worse detector rather than to
        no detector. The resulting laps are marked :data:`SOURCE_GAME_COUNTER`, and are
        only as trustworthy as the counter, for all the reasons at the top of this module.
        """
        game_lap_num = max(frame.current_lap_num, 0)
        if game_lap_num - self._last_game_lap_num != 1 or game_lap_num <= 1:
            self._last_game_lap_num = game_lap_num
            return None
        self._last_game_lap_num = game_lap_num
        game_lap = _finite(getattr(frame, "last_lap_time_s", None))
        now_s = _time_of(frame)
        if game_lap is None or game_lap <= 0.0:
            return None
        if not (self.settings.min_lap_time_s <= game_lap <= self.settings.max_lap_time_s):
            self.rejected += 1
            return None
        completion = LapCompletion(
            lap_number=game_lap_num - 1,
            lap_time_s=game_lap,
            measured_lap_time_s=game_lap,
            game_lap_time_s=game_lap,
            delta_s=0.0,
            completeness=1.0,
            valid=bool(getattr(frame, "lap_valid", True)),
            progress_source=SOURCE_GAME_COUNTER,
            session_time_s=now_s,
        )
        self.completions.append(completion)
        return completion


def _time_of(frame: TelemetryFrame) -> float:
    value = _finite(getattr(frame, "session_time_s", 0.0))
    return 0.0 if value is None else value


def _finite(value: object) -> float | None:
    if value is None:
        return None
    try:
        number = float(value)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return None
    return number if math.isfinite(number) else None
