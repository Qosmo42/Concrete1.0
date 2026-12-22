"""Deciding that the car has left the circuit, and remembering when it came back.

This is the one piece of lap bookkeeping that a reward cannot be trusted to derive for
itself, because a reward term is a *weight* on an event and this module defines what the
event is. It is also the measurement the safety gate already wants and does not have:
``stop_on_offtrack_m`` in ``controller.yaml`` asks for a distance from the reference
line, and the thing that knows that distance is here.

Three things are deliberately kept apart, because collapsing them is the mistake this
module exists to prevent:

* **Off track** - the car is more than ``enter_distance_m`` from the reference line, or
  is on a surface that is not part of the racing line. This is a *state*, held open
  until the car comes back.
* **Off-track event** - one excursion, from leaving to returning, with how far it went
  and how long it lasted. A lap that reports "3 off-track events" means three separate
  mistakes, not three hundred frames of one mistake.
* **Unknown** - no position could be measured. This is not off track, and the default
  says so explicitly, because the alternative makes the AI unengageable on any circuit
  whose reference line has not been recorded. A gate that stops the car because it
  cannot see it is a gate that will never let the car move again.

The enter/exit pair is hysteresis. Without a gap between them, a car whose wheels sit on
the boundary produces a transition every frame, and the event count becomes a measure of
the telemetry rate rather than of the driving. The reason string records which signal
fired, so a circuit whose reference line runs through the kerbs - where the distance
signal and the surface signal disagree - is visible rather than averaged away.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field

from apexrl.racing.config import OffTrackSettings
from apexrl.racing.progress import ProgressReading
from apexrl.telemetry.base import TelemetryFrame
from apexrl.utils.logging_utils import get_logger

_log = get_logger(__name__)

__all__ = ["OffTrackEvent", "OffTrackManager", "OffTrackState", "REASON_DISTANCE", "REASON_SURFACE", "REASON_UNKNOWN"]

#: The car was too far from the reference line.
REASON_DISTANCE = "distance"
#: A wheel was on a surface that is not part of the racing line.
REASON_SURFACE = "surface"
#: No position could be measured, and the configuration says that counts.
REASON_UNKNOWN = "unknown"


@dataclass(frozen=True)
class OffTrackEvent:
    """One completed excursion off the circuit.

    Attributes:
        start_session_time_s: In-game time the car went off.
        end_session_time_s: In-game time it came back.
        duration_s: How long the excursion lasted.
        max_distance_m: Furthest the car got from the reference line, metres. ``None``
            when the excursion was detected from the surface rather than the distance.
        distance_m: Distance at the end of the excursion, or ``None``.
        reason: Which signal detected it, or several joined by ``+``.
    """

    start_session_time_s: float
    end_session_time_s: float
    duration_s: float
    max_distance_m: float | None = None
    distance_m: float | None = None
    reason: str = REASON_DISTANCE

    def __str__(self) -> str:  # pragma: no cover - display helper
        return (
            f"off track {self.duration_s:.2f}s ({self.reason}, "
            f"max {self.max_distance_m if self.max_distance_m is None else round(self.max_distance_m, 1)} m)"
        )


@dataclass
class OffTrackState:
    """Whether the car is off the circuit right now, plus the excursions so far.

    Mutable, because it is a running tally rather than a value. Everything a reward or a
    lap record needs is on here, so a caller never has to keep its own copy in step.

    Attributes:
        off_track: Whether the car is currently off the circuit.
        since_session_time_s: When the current excursion began, ``None`` while on track.
        duration_s: Total time spent off the circuit so far.
        events: Every completed excursion, oldest first.
        peak_distance_m: Furthest distance from the line seen while off track.
    """

    off_track: bool = False
    since_session_time_s: float | None = None
    duration_s: float = 0.0
    events: list[OffTrackEvent] = field(default_factory=list)
    peak_distance_m: float = 0.0

    @property
    def event_count(self) -> int:
        return len(self.events)

    @property
    def current_duration_s(self) -> float:
        """Seconds the excursion in progress has lasted, or 0.0 while on track."""
        return 0.0 if self.since_session_time_s is None else self._open_for

    #: Set by the manager each frame; kept as a field rather than a parameter so that a
    #: caller reading the state mid-episode does not need to pass the clock along.
    _open_for: float = 0.0

    def last_event(self) -> OffTrackEvent | None:
        return self.events[-1] if self.events else None

    def reset(self) -> None:
        self.off_track = False
        self.since_session_time_s = None
        self.duration_s = 0.0
        self.events.clear()
        self.peak_distance_m = 0.0
        self._open_for = 0.0

    def summary(self) -> dict[str, float | int | bool]:
        """Counters for a log line or a dashboard tile."""
        return {
            "off_track": self.off_track,
            "offtrack_time_s": round(self.duration_s, 3),
            "offtrack_events": len(self.events),
            "peak_distance_m": round(self.peak_distance_m, 2),
        }


class OffTrackManager:
    """Turns per-frame measurements into an off-track state and a list of excursions.

    Args:
        settings: Hysteresis and detection rules, validated by
            :meth:`~apexrl.racing.config.OffTrackSettings.validated`.
    """

    def __init__(self, settings: OffTrackSettings | None = None) -> None:
        self.settings = (settings or OffTrackSettings()).validated()
        self.state = OffTrackState()
        self._last_time_s: float | None = None
        self._open_reason = REASON_DISTANCE
        self._open_max_m: float | None = None
        #: Frames with no distance-to-line measurement. Non-zero on any source that carries
        #: no reference line, and *not* an error: without geometry the distance signal is
        #: absent by design and the surface signal carries the whole decision.
        self.frames_without_distance = 0
        #: Frames whose position could not be measured at all.
        self.unknown_position_frames = 0

    def reset(self) -> None:
        """Clear the tally, for a new episode on the same circuit."""
        self.state.reset()
        self._last_time_s = None
        self._open_reason = REASON_DISTANCE
        self._open_max_m = None

    def update(self, frame: TelemetryFrame, progress: ProgressReading) -> OffTrackState:
        """Fold one frame into the state and return it.

        Args:
            frame: The telemetry frame, used for the surface under the wheels.
            progress: The shared position reading for this frame.

        Returns:
            The updated :class:`OffTrackState`.
        """
        now_s = _time_of(frame)
        dt_s = self._step(now_s)
        distance = progress.distance_to_line_m
        if distance is None:
            self.frames_without_distance += 1
        if not progress.available:
            self.unknown_position_frames += 1

        if self.state.off_track:
            # Already off: hold the trip open until every signal has cleared. Using the
            # *enter* threshold to end one is the bug this branch exists to prevent - it
            # makes the state flip the moment the car dips back under the distance that
            # started it, so a car running along the boundary flickers between the two on
            # consecutive frames, and anything wired to this signal (a shutdown trigger)
            # flickers with it.
            reason = self._still_off(distance, frame)
            if reason is None:
                self._return_to_track(now_s, distance)
            else:
                self._go_off_track(reason, now_s, distance)
        else:
            reason = self._reason_for(distance, frame)
            if reason is None:
                pass  # already on track; nothing to close
            else:
                self._go_off_track(reason, now_s, distance)

        if self.state.off_track:
            self.state.duration_s += dt_s
            self.state._open_for = (
                0.0 if self.state.since_session_time_s is None
                else max(0.0, now_s - self.state.since_session_time_s)
            )
            if distance is not None and distance > self.state.peak_distance_m:
                self.state.peak_distance_m = distance
        self._last_time_s = now_s
        return self.state

    def finish(self, now_s: float | None = None) -> OffTrackState:
        """Close an excursion that is still open, e.g. because the session ended."""
        if not self.state.off_track:
            return self.state
        end = self._last_time_s if now_s is None else now_s
        self._return_to_track(end)
        self._last_time_s = end
        return self.state

    # ------------------------------------------------------------------ internals

    def _step(self, now_s: float) -> float:
        """Seconds since the previous frame, so a stalled link cannot inflate the total."""
        if self._last_time_s is None:
            return 0.0
        elapsed = now_s - self._last_time_s
        if not math.isfinite(elapsed) or elapsed <= 0.0:
            return 0.0
        return elapsed

    def _reason_for(self, distance: float | None, frame: TelemetryFrame) -> str | None:
        """Which signal, if any, starts saying the car is off the circuit.

        ``None`` means on track, so every reason that counts is returned instead of a
        boolean. Keeping them apart is what lets a log line say *why* the car was
        considered off, which is the difference between a kerb and the grass.

        This is the *entering* test, and it uses ``enter_distance_m``. Ending a trip is
        :meth:`_still_off`'s job and uses the smaller ``exit_distance_m``.
        """
        reasons: list[str] = []
        if distance is not None:
            if distance > self.settings.enter_distance_m:
                reasons.append(REASON_DISTANCE)
        elif self.settings.unknown_is_offtrack:
            reasons.append(REASON_UNKNOWN)
        if self.settings.bad_surface_counts and not _on_racing_surface(frame):
            reasons.append(REASON_SURFACE)
        return "+".join(reasons) if reasons else None

    def _still_off(self, distance: float | None, frame: TelemetryFrame) -> str | None:
        """Which signal, if any, says a trip that has started is still going.

        Same signals as :meth:`_reason_for` but measured against ``exit_distance_m``, which
        is deliberately smaller than ``enter_distance_m``. The gap between the two is the
        hysteresis band: inside it the state does not change, so a car hovering on the
        threshold cannot oscillate.
        """
        reasons: list[str] = []
        if distance is not None:
            if distance > self.settings.exit_distance_m:
                reasons.append(REASON_DISTANCE)
        elif self.settings.unknown_is_offtrack:
            reasons.append(REASON_UNKNOWN)
        if self.settings.bad_surface_counts and not _on_racing_surface(frame):
            reasons.append(REASON_SURFACE)
        return "+".join(reasons) if reasons else None

    def _go_off_track(self, reason: str, now_s: float, distance: float | None) -> None:
        if not self.state.off_track:
            self.state.off_track = True
            self.state.since_session_time_s = now_s
            self._open_reason = reason
            self._open_max_m = distance
            _log.info("Car off track at %.2f s (%s)", now_s, reason)
            return
        # Already off: remember the furthest point reached and the strongest signal, so
        # the event that eventually closes says how bad it got rather than how it ended.
        if distance is not None:
            if self._open_max_m is None or distance > self._open_max_m:
                self._open_max_m = distance
        if REASON_SURFACE not in self._open_reason and REASON_SURFACE in reason:
            self._open_reason = f"{self._open_reason}+{REASON_SURFACE}"

    def _return_to_track(self, now_s: float, distance_m: float | None = None) -> None:
        """Close an open excursion.

        ``distance_m`` is the distance at the moment the car came back, which is what a
        driver would quote. :attr:`OffTrackEvent.max_distance_m` keeps the furthest point
        reached, and the two are separate fields because "how far out did it go" and "how
        far out was it when it ended" answer different questions.
        """
        if not self.state.off_track:
            return
        started = self.state.since_session_time_s
        duration = 0.0 if started is None else max(0.0, now_s - started)
        event = OffTrackEvent(
            start_session_time_s=0.0 if started is None else started,
            end_session_time_s=now_s,
            duration_s=duration,
            max_distance_m=self._open_max_m,
            distance_m=distance_m,
            reason=self._open_reason,
        )
        self.state.events.append(event)
        self.state.off_track = False
        self.state.since_session_time_s = None
        self.state._open_for = 0.0
        self._open_reason = REASON_DISTANCE
        self._open_max_m = None
        _log.info("Car back on track: %s", event)


def _time_of(frame: TelemetryFrame) -> float:
    """The frame's in-game clock, which is the only time base monotonic across a session."""
    value = _finite(getattr(frame, "session_time_s", 0.0))
    return 0.0 if value is None else value


def _on_racing_surface(frame: TelemetryFrame) -> bool:
    """Whether every wheel is on tarmac, kerb, cobbles or ridges.

    Delegated to the frame so that the surface table stays in one place. A frame that
    cannot answer is treated as on the racing surface, because the distance signal is the
    primary one and this is a corroborating check; a frame that guesses "grass" because it
    could not read the surface would mark the car off track for no reason.
    """
    try:
        return bool(frame.on_racing_surface)
    except Exception:  # noqa: BLE001 - an unreadable surface is not evidence of a trip
        return True


def _finite(value: object) -> float | None:
    try:
        number = float(value)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return None
    return number if math.isfinite(number) else None
