"""Sector boundaries, and the sector times that go with them.

A sector is a third of a lap, and there are two independent accounts of where one starts
and ends.

The **game** knows where its own sector lines are painted. ``m_sector`` gives the index
the car is currently in, and the sector-time fields give the times. That is authoritative,
and it is the only account that survives a circuit ApexRL has not recorded.

The **position** knows where the car is. Given a reference line, sector boundaries are
fractions of the lap, and a crossing is a threshold on arc length that the manager can see
and timestamp itself.

This module tracks both and does not pick a winner in advance. It records the
disagreement instead, because the two disagreeing is the useful signal: a mismatch means
either the recorded reference line is not this circuit, or the sector lines are not at
the thirds the recording assumed. Either way, a reward weighting sector 2 would be
weighting a sector that may not be the driver's sector 2, and that is worth surfacing
rather than averaging away.

**Sector 3 is derived, not measured.** F1 2021 populates the first two sector times
during a lap and only supplies the third once the lap is done - and its semantics are the
whole lap, not the third sector. So sector 3 here is ``lap - sector1 - sector2``, computed
once the lap closes. That is stated in the F1 2021 adapter's own docstring, and
re-deriving it from there keeps this module consistent with the telemetry contract rather
than with a guess about it.

Two further consequences of the same shape - a line is crossed, and a car moving forward
crosses it once while a car spun back over it crosses it in reverse:

* Crossings are only credited in the **forward** direction. A sector manager that counted
  a reverse crossing would hand a reward for progress the car made by driving the wrong
  way.
* A boundary the car was **never observed before** is not credited. After a dropped packet
  the car can already be past a line, and the time of that crossing is unknown. The
  boundary is skipped and the next sector's clock starts at the current frame, because a
  sector time with no measurement behind it is worse than a missing one.

Both of those need to know whether the car was seen on the far side of the line, which is
the same armed/unarmed hysteresis the lap manager uses for the start line. It is one flag,
:meth:`SectorManager._is_past_next_boundary`, and it is evaluated *after* the crossing
checks so that arriving at a boundary and being armed by the same frame cannot credit it.
"""

from __future__ import annotations

import math
from dataclasses import dataclass

from apexrl.racing.config import SectorSettings
from apexrl.racing.progress import ProgressReading
from apexrl.telemetry.base import TelemetryFrame
from apexrl.utils.logging_utils import get_logger

_log = get_logger(__name__)

__all__ = ["SECTOR_COUNT", "SectorCrossing", "SectorManager", "SectorTimes"]

#: A lap has three sectors. Fixed, not configurable: the game reports three, and a lap
#: divided into any other number of sectors is not comparable to a driver's view of one.
SECTOR_COUNT = 3

#: What a sector time of zero means: not yet set. Chosen over ``(0.0, 0.0, 0.0)`` so that
#: "unfinished" is never a number that can be averaged.
_EMPTY: tuple[float | None, float | None, float | None] = (None, None, None)


@dataclass(frozen=True)
class SectorCrossing:
    """The car crossed a sector line forwards.

    Attributes:
        sector: The sector that was *entered*, 0..2. Crossing the line at the end of
            sector 0 enters sector 1, so this is the destination, not the one closed.
        sector_closed: The sector that just ended, or ``None`` for the first crossing of a
            session, which starts the lap's sector clock without closing anything.
        session_time_s: In-game time of the crossing.
        sector_time_s: Time since the current sector began, or ``None`` for that first
            crossing.
        game_sector: ``m_sector`` at the crossing, or ``None`` if the frame had none.
        agrees_with_game: Whether the derived sector index matched the game's.
        inferred: Whether this crossing was taken from ``m_sector`` rather than from
            position, because the car crossed the line inside a gap in the stream. The time
            is measured, but where on the track it was measured is not, so a consumer that
            needs precision - a sector-time leaderboard, say - can weigh it differently.
    """

    sector: int
    sector_closed: int | None
    session_time_s: float
    sector_time_s: float | None
    game_sector: int | None = None
    agrees_with_game: bool | None = None
    inferred: bool = False

    def summary(self) -> dict[str, object]:
        return {
            "entered_sector": self.sector,
            "closed_sector": self.sector_closed,
            "time_s": None if self.sector_time_s is None else round(self.sector_time_s, 3),
            "game_sector": self.game_sector,
            "agrees_with_game": self.agrees_with_game,
        }


@dataclass
class SectorTimes:
    """The sector times of the lap in progress.

    Attributes:
        times_s: Measured time for each sector so far; ``None`` where not yet known. Index
            2 is derived at the lap boundary rather than read.
        game_times_s: What the game reported, for comparison. F1 2021 reports only the
            first two during a lap.
        current: Which sector the car is in, 0..2.
        current_start_time_s: When the current sector began.
        completed: How many sectors of this lap have closed, 0..3.
        disagreements: Times the derived sector index and ``m_sector`` differed.
    """

    times_s: tuple[float | None, float | None, float | None] = _EMPTY
    game_times_s: tuple[float | None, float | None, float | None] = _EMPTY
    current: int = 0
    current_start_time_s: float | None = None
    completed: int = 0
    disagreements: int = 0

    def is_complete(self) -> bool:
        """Whether all three sector times of the lap are known."""
        return self.completed >= SECTOR_COUNT

    def as_dict(self) -> dict[str, float | int | bool | None]:
        return {
            "sector1_s": _round(self.times_s[0]),
            "sector2_s": _round(self.times_s[1]),
            "sector3_s": _round(self.times_s[2]),
            "current": self.current,
            "completed": self.completed,
            "disagreements": self.disagreements,
        }


@dataclass
class _OpenSector:
    index: int
    start_time_s: float
    start_s_m: float


class SectorManager:
    """Splits a lap into sectors and times them.

    Args:
        settings: Boundary and cross-check rules, from ``racing.sector``.

    Attributes:
        crossings: Every forward sector-line crossing this session, oldest first.
        last_lap_times_s: Sector times of the most recently completed lap, kept across
            :meth:`reset` so a session summary can still show them after the live state has
            been cleared for the next lap.
    """

    def __init__(self, settings: SectorSettings | None = None) -> None:
        self.settings = (settings or SectorSettings()).validated()
        self.state = SectorTimes()
        self.crossings: list[SectorCrossing] = []
        self.last_lap_times_s: tuple[float | None, float | None, float | None] = _EMPTY
        self._open: _OpenSector | None = None
        self._armed = False
        self._entered_lap = False
        self._last_game_sector: int | None = None

    def new_lap(self) -> None:
        """Begin the sector clock for a new lap, keeping the session in progress.

        Distinct from :meth:`reset` on purpose. The first line crossing of a *session* ends
        the out-lap and starts timed lap 1, and must not be credited as a sector. The first
        line crossing of every *later* lap is a real sector boundary, and treating it the
        same way loses the third sector of every lap - which is the sector the game does not
        report, so nothing downstream would notice the loss.
        """
        if self.state.completed:
            self.last_lap_times_s = self.state.times_s
        self.state = SectorTimes()
        # `_open` is left alone: the crossing that ended the last lap already pointed it at
        # sector 0 starting at that moment, which is exactly where the new lap begins.
        self._armed = False

    def reset(self) -> None:
        """Clear everything, for a new episode.

        Unlike :meth:`new_lap` this also clears ``_entered_lap``, so the next line crossing
        is treated as the out-lap ending.
        """
        if self.state.completed:
            self.last_lap_times_s = self.state.times_s
        self.state = SectorTimes()
        self.crossings.clear()
        self._open = None
        self._armed = False
        self._entered_lap = False
        self._last_game_sector = None

    def update(
        self, frame: TelemetryFrame, progress: ProgressReading
    ) -> list[SectorCrossing]:
        """Fold one frame in and return any sector lines crossed.

        Args:
            frame: The telemetry frame, for ``m_sector`` and the reported sector times.
            progress: The shared position reading for this frame.

        Returns:
            Zero or more :class:`SectorCrossing` objects, newest last. More than one is
            possible after a gap in the stream, when the car is already further along than
            one boundary; each is reported rather than collapsed, so a caller can see that
            the crossings were inferred from a sparse stream.
        """
        now_s = _time_of(frame)
        game_sector = _game_sector(frame)
        self._adopt_game_times(frame)
        # Captured before the position logic below can move the index, so an inferred
        # crossing can be told apart from one this frame's position already accounted for.
        index_at_entry = self._open.index if self._open is not None else None

        if not progress.available:
            # An unplaceable frame cannot close a sector on its own, and must not reset one
            # either - but the game may still have seen a crossing inside the gap, and that
            # crossing is as real as any other, so it is returned rather than credited on the
            # side. A caller that ignores the return value would still bank the time and
            # never hear about the sector it belongs to, which is the worst combination:
            # state that moved with no event to explain it.
            return self._adopt_game_sector(game_sector, now_s, index_at_entry)

        if self._open is None:
            self._open = _OpenSector(
                index=self.settings.sector_of_fraction(progress.fraction or 0.0),
                start_time_s=now_s,
                start_s_m=progress.s_m or 0.0,
            )
            self.state.current = self._open.index
            self.state.current_start_time_s = now_s

        crossings: list[SectorCrossing] = []
        # Arming is a statement about what the car was *observed* doing, and this is the
        # only place the distinction matters. A boundary crossed on the very first frame of
        # a session must not be credited: the car was never seen on the near side of it, so
        # there is no elapsed time to attribute and crediting it would report however much of
        # the sector the session happened to join as a flown sector. A boundary crossed after
        # the car has already been seen this session is the opposite case - the near side
        # was observed, the far side is being observed now, and the crossing is real. The
        # arming frame is where that credit would otherwise be lost, because
        # :meth:`_cross_internal_boundaries` is evaluated before the arm lands, leaving the
        # game's account to claim a crossing the position had already established. Arming
        # first when the session was already open keeps the position authoritative for it
        # without opening the door to crediting a boundary that was never approached.
        #
        # The arm is OR'd rather than recomputed, so it can only ever be raised here. That
        # matters because the test is per-boundary: the start line is "past the line", so a
        # frame that is sitting *on* the line would otherwise re-arm nothing and actively
        # disarm the crossing that frame is in the middle of making.
        observed_before = self._open is not None
        if observed_before and not self._armed:
            self._armed = self._is_past_next_boundary(progress)
        crossings.extend(self._cross_internal_boundaries(progress, now_s))
        crossings.extend(self._cross_start_line(progress, now_s, game_sector))

        # Re-armed after the crossing checks, so that a single frame which both arrives
        # at a line and would otherwise arm it cannot credit the crossing.
        self._armed = self._is_past_next_boundary(progress)
        crossings.extend(self._adopt_game_sector(game_sector, now_s, index_at_entry))
        return crossings

    def close_lap(
        self, lap_time_s: float | None
    ) -> tuple[float | None, float | None, float | None]:
        """Close the lap and derive sector 3.

        Args:
            lap_time_s: The completed lap time, or ``None`` to leave sector 3 unknown.

        Returns:
            The three sector times, with sector 3 derived as the remainder. The remainder
            is only computed when both earlier sectors are known, because
            ``lap - s1 - s2`` with an unknown ``s1`` or ``s2`` yields a number that looks
            like a sector time and is not one.
        """
        first, second, _ = self.state.times_s
        third: float | None = None
        if lap_time_s is not None and first is not None and second is not None:
            third = lap_time_s - first - second
            if third < 0.0:
                # A negative remainder means the two sector times overlap, so one of them
                # is wrong. Left unknown rather than reported as negative, which anything
                # that trusts it would quietly fold into a lap time.
                _log.warning(
                    "Sector 3 derived negative (%.3fs) from lap %.3fs; leaving it unknown",
                    third, lap_time_s,
                )
                third = None
        self.state.times_s = (first, second, third)
        return self.state.times_s

    # ------------------------------------------------------------------ internals

    def _is_past_next_boundary(self, progress: ProgressReading) -> bool:
        """Whether the car has been observed on the far side of the line it must next cross.

        This is the hysteresis, and it is one rule for all three boundaries: for the two
        internal ones it is "at or past the boundary fraction", and for sector 2 - which
        ends at the start line rather than at a fraction - it is "far enough past the line
        to be unambiguous".
        """
        assert self._open is not None
        index = self._open.index
        if index < len(self.settings.boundaries):
            return (progress.fraction or 0.0) >= self.settings.boundaries[index]
        return (progress.s_m or 0.0) > self._line_tolerance(progress)

    def _cross_internal_boundaries(
        self, progress: ProgressReading, now_s: float
    ) -> list[SectorCrossing]:
        """Credit the two boundaries inside the lap, forwards only."""
        crossings: list[SectorCrossing] = []
        fraction = progress.fraction or 0.0
        # Bounded by the sector count so that a long gap in the stream cannot spin.
        for _ in range(SECTOR_COUNT):
            index = self._open.index if self._open else 0
            if index >= len(self.settings.boundaries):
                break
            if fraction < self.settings.boundaries[index]:
                break
            if not self._armed:
                _log.debug(
                    "Sector %d boundary not credited: the car was never observed before it", index
                )
                break
            crossings.append(self._advance(now_s, None))
            self._armed = False
        return crossings

    def _cross_start_line(
        self, progress: ProgressReading, now_s: float, game_sector: int | None
    ) -> list[SectorCrossing]:
        """The start/finish line is a sector boundary too, and the lap's own boundary."""
        if (progress.s_m or 0.0) > self._line_tolerance(progress):
            return []
        if not self._armed:
            return []
        if not self._entered_lap:
            # The first line crossing of a session starts the lap's sector clock. Crediting
            # the sliver between "behind the line" and "past the line" as a sector is how a
            # 0.1 s sector 3 gets into a lap, and it is the same out-lap artefact the lap
            # manager excludes.
            self._entered_lap = True
            self._open = _OpenSector(index=0, start_time_s=now_s, start_s_m=progress.s_m or 0.0)
            self.state.current = 0
            self.state.current_start_time_s = now_s
            _log.debug("First line crossing at %.2fs: sector clock started", now_s)
            return []
        return [self._advance(now_s, game_sector)]

    def _advance(
        self, now_s: float, game_sector: int | None, *, inferred: bool = False
    ) -> SectorCrossing:
        """Close the open sector and start the next one."""
        assert self._open is not None
        closed = self._open
        sector_time = max(0.0, now_s - closed.start_time_s)
        times = list(self.state.times_s)
        if 0 <= closed.index < SECTOR_COUNT:
            times[closed.index] = sector_time
        self.state.times_s = (times[0], times[1], times[2])
        self.state.completed += 1

        next_index = (closed.index + 1) % SECTOR_COUNT
        self._open = _OpenSector(index=next_index, start_time_s=now_s, start_s_m=0.0)
        self.state.current = next_index
        self.state.current_start_time_s = now_s

        agrees: bool | None = None
        if self.settings.track_game_sector and game_sector is not None:
            agrees = game_sector == next_index
            if not agrees:
                self.state.disagreements += 1
                _log.debug(
                    "Sector index disagrees with game: derived %d, game %d at %.2fs",
                    next_index, game_sector, now_s,
                )
        crossing = SectorCrossing(
            sector=next_index,
            sector_closed=closed.index,
            session_time_s=now_s,
            sector_time_s=sector_time,
            game_sector=game_sector,
            agrees_with_game=agrees,
            inferred=inferred,
        )
        self.crossings.append(crossing)
        return crossing

    def _line_tolerance(self, progress: ProgressReading) -> float:
        """How near a line the car must be for a crossing to be seen.

        At telemetry rate the car covers several metres per frame at speed, so demanding
        a sample within a couple of metres of the line would miss crossings outright. The
        tolerance is a small fraction of the lap instead: generous at low speed, and still
        far tighter than a third of the circuit, so a car half way round cannot be mistaken
        for one at the line.
        """
        length = progress.length_m or 0.0
        return max(5.0, 0.005 * length) if length > 0.0 else 5.0

    def _adopt_game_times(self, frame: TelemetryFrame) -> None:
        """Copy the game's reported sector times, deriving nothing from them."""
        reported = getattr(frame, "sector_times_s", _EMPTY)
        if not isinstance(reported, (tuple, list)):
            return
        values: list[float | None] = [None, None, None]
        for index in range(min(SECTOR_COUNT, len(reported))):
            number = _finite(reported[index])
            # Zero means "not set yet" in the game, not a sector completed instantaneously.
            if number is not None and number > 0.0:
                values[index] = number
        self.state.game_times_s = (values[0], values[1], values[2])

    def _adopt_game_sector(
        self, game_sector: int | None, now_s: float, index_at_entry: int | None
    ) -> list[SectorCrossing]:
        """Credit a sector change only the game saw, and return it as an inferred crossing.

        The car can cross a line between two frames, so ``m_sector`` is the only way to
        notice a sector that was passed entirely inside a gap. The *time* is measured, so it
        is credited rather than discarded; the *location* is not, hence ``inferred``.

        The index is only moved when the game's account is a clean single forward step from
        the sector this update started in. Anything else is a disagreement to be counted,
        not obeyed: adopting a sector index the position data contradicts would file a real
        time under the wrong sector, and a wrong sector time is worse than a missing one.
        Position is checked first, because a crossing this frame's own position logic
        already handled must not be credited twice - and the two cases are told apart by
        whether the index moved, not by its value, since "still at sector 0" looks the same
        either way from here.
        """
        if not self.settings.track_game_sector or game_sector is None:
            return []
        changed = self._last_game_sector is not None and game_sector != self._last_game_sector
        self._last_game_sector = game_sector
        if not changed or self._open is None:
            return []
        if self._open.index == game_sector:
            return []  # already in agreement
        if self._open.index != index_at_entry:
            # Position moved this frame, to somewhere the game does not confirm. Believing
            # the game now would credit the time to the wrong sector.
            self.state.disagreements += 1
            return []
        if index_at_entry is not None and index_at_entry == (game_sector - 1) % SECTOR_COUNT:
            _log.debug(
                "Game reported entering sector %d at %.2fs; crediting the inferred crossing",
                game_sector, now_s,
            )
            return [self._advance(now_s, game_sector, inferred=True)]
        self.state.disagreements += 1
        _log.debug(
            "Game sector %d contradicts position (holding sector %d, entered at %s); not obeying",
            game_sector, self._open.index, index_at_entry,
        )
        return []


def _game_sector(frame: TelemetryFrame) -> int | None:
    """``m_sector`` as 0..2, or ``None`` when absent or out of range."""
    value = getattr(frame, "sector", None)
    if value is None:
        return None
    try:
        index = int(value)
    except (TypeError, ValueError):
        return None
    return index if 0 <= index < SECTOR_COUNT else None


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


def _round(value: float | None) -> float | None:
    return None if value is None else round(value, 3)
