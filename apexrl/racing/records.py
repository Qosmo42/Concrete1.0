"""Session records: the fastest lap, the fastest sectors, and what they add up to.

Three numbers a driver and a reward both care about, kept here rather than recomputed at
each use:

* the **best lap**, which is the session's reference for pace;
* the **best sector times**, which are more informative than the best lap, because they
  separate "slow everywhere" from "slow at one corner";
* the **theoretical best lap**, the sum of the three best sectors.

The theoretical best is the one that earns its keep. It is the fastest lap the car could
have set by taking its best sector in each third, so it says how much time is available
*right now* even when the current lap is nowhere near it. A policy that has never set a
fast lap but has shown one good sector has a theoretical best worth chasing, and a
curriculum gate keyed on the personal best alone would never tell the difference.

Sector 3 is derived rather than measured (see :mod:`apexrl.racing.sectors`), and that
matters here: the theoretical best is a sum, so a derived sector that was wrong would
corrupt the total. It is only summed once all three are known, for the same reason the
sector manager will not derive a remainder from a missing sector.

Only valid laps contribute. A lap the game invalidated, or one that contained a trip
through the gravel, is recorded and excluded here. Mixing a lap driven off the circuit
into the theoretical best would hand a policy a target it could only reach by driving off
the circuit, which is a reward shaping bug that looks like rapid progress.
"""

from __future__ import annotations

import math
import statistics
from dataclasses import dataclass, field

from apexrl.racing.laps import LapCompletion
from apexrl.racing.sectors import SECTOR_COUNT
from apexrl.utils.logging_utils import get_logger

_log = get_logger(__name__)

__all__ = ["BestRecords", "BestUpdate", "no_records"]


@dataclass(frozen=True)
class BestUpdate:
    """What changed in the records when a lap was submitted.

    Attributes:
        is_best_lap: Whether this lap is now the session's fastest.
        previous_best_s: The best before this lap, or ``None`` if it was the first.
        improved_sectors: Which sector indices set a new best, 0..2.
        theoretical_improved: Whether the theoretical best improved.
        theoretical_lap_time_s: The theoretical best after this lap, or ``None``.
    """

    is_best_lap: bool = False
    previous_best_s: float | None = None
    improved_sectors: tuple[int, ...] = ()
    theoretical_improved: bool = False
    theoretical_lap_time_s: float | None = None

    def summary(self) -> dict[str, object]:
        return {
            "best_lap": self.is_best_lap,
            "previous_best_s": None if self.previous_best_s is None else round(self.previous_best_s, 3),
            "improved_sectors": list(self.improved_sectors),
            "theoretical_improved": self.theoretical_improved,
            "theoretical_s": (
                None if self.theoretical_lap_time_s is None
                else round(self.theoretical_lap_time_s, 3)
            ),
        }


def no_records() -> BestUpdate:
    """The update for a lap that changed nothing, e.g. an invalidated one."""
    return BestUpdate()


@dataclass
class BestRecords:
    """Session records, fed one completed lap at a time.

    Attributes:
        laps: Every submitted lap, valid and invalid alike, oldest first.
        best_lap: The fastest valid lap, or ``None``.
        best_sectors: Fastest valid time for each sector, ``None`` where not yet set.
        theoretical_lap_time_s: Sum of the best sectors, once all three are known.
    """

    laps: list[LapCompletion] = field(default_factory=list)
    best_lap: LapCompletion | None = None
    best_sectors: list[float | None] = field(
        default_factory=lambda: [None, None, None]
    )
    theoretical_lap_time_s: float | None = None

    def submit(self, completion: LapCompletion) -> BestUpdate:
        """Record a completed lap and report what it changed.

        Args:
            completion: A lap from :class:`~apexrl.racing.laps.LapManager`.

        Returns:
            A :class:`BestUpdate`. An invalid lap returns :func:`no_records`, having been
            kept in :attr:`laps` - "this lap happened and it was bad" is worth having even
            though it cannot set a record.
        """
        self.laps.append(completion)
        if not completion.valid:
            return no_records()

        previous_best = self.best_lap.lap_time_s if self.best_lap is not None else None
        is_best = self.best_lap is None or completion.lap_time_s < self.best_lap.lap_time_s
        if is_best:
            self.best_lap = completion
            _log.info("New best lap: %.3fs (lap %d)", completion.lap_time_s, completion.lap_number)

        improved: list[int] = []
        for index in range(SECTOR_COUNT):
            value = completion.sector_times_s[index] if index < len(completion.sector_times_s) else None
            if value is None or value <= 0.0:
                continue
            if self.best_sectors[index] is None or value < self.best_sectors[index]:
                self.best_sectors[index] = value
                improved.append(index)

        theoretical_before = self.theoretical_lap_time_s
        self._recompute_theoretical()
        return BestUpdate(
            is_best_lap=is_best,
            previous_best_s=previous_best,
            improved_sectors=tuple(improved),
            theoretical_improved=(
                theoretical_before is not None
                and self.theoretical_lap_time_s is not None
                and self.theoretical_lap_time_s < theoretical_before
            ),
            theoretical_lap_time_s=self.theoretical_lap_time_s,
        )

    def _recompute_theoretical(self) -> None:
        """Sum the best sectors, but only once all three exist.

        Summing a partial set would produce a number smaller than any real lap, and it
        would be a number that *falls* as more sectors are learned, which is exactly the
        wrong direction for a curriculum gate to move in.
        """
        if all(value is not None for value in self.best_sectors):
            total = sum(value for value in self.best_sectors if value is not None)
            if math.isfinite(total) and total > 0.0:
                self.theoretical_lap_time_s = total

    def delta_to_best_s(self, lap_time_s: float | None) -> float | None:
        """How much slower a lap was than the session best, in seconds.

        Positive is slower. ``None`` when there is no best yet, which is the first lap of
        every session and must not be reported as a zero delta.
        """
        if lap_time_s is None or self.best_lap is None:
            return None
        return lap_time_s - self.best_lap.lap_time_s

    def delta_to_theoretical_s(self, lap_time_s: float | None) -> float | None:
        """How much slower a lap was than the sum of the best sectors."""
        if lap_time_s is None or self.theoretical_lap_time_s is None:
            return None
        return lap_time_s - self.theoretical_lap_time_s

    def on_theoretical_pace_s(self, current_lap_time_s: float) -> bool:
        """Whether a lap in progress is currently ahead of the theoretical best.

        Compared at the fraction of the lap elapsed, so that a car which is slower than
        the theoretical lap halfway through is genuinely behind rather than merely early in
        a lap it has not finished. Only meaningful once all three sectors are known.
        """
        if self.theoretical_lap_time_s is None or current_lap_time_s <= 0.0:
            return False
        return current_lap_time_s < self.theoretical_lap_time_s

    def consistency_std_s(self) -> float | None:
        """Standard deviation of the valid lap times, in seconds.

        The usual consistency measure. ``None`` below two laps, because the standard
        deviation of one value is zero, and reporting zero consistency for a single lap
        would claim a precision the data cannot support.
        """
        times = [lap.lap_time_s for lap in self.laps if lap.valid]
        if len(times) < 2:
            return None
        return statistics.stdev(times)

    def valid_lap_count(self) -> int:
        return sum(1 for lap in self.laps if lap.valid)

    def summary(self) -> dict[str, object]:
        """A log line or dashboard tile's worth of records."""
        return {
            "laps": len(self.laps),
            "valid_laps": self.valid_lap_count(),
            "best_lap_s": None if self.best_lap is None else round(self.best_lap.lap_time_s, 3),
            "best_lap_number": None if self.best_lap is None else self.best_lap.lap_number,
            "best_sectors_s": [None if v is None else round(v, 3) for v in self.best_sectors],
            "theoretical_s": (
                None if self.theoretical_lap_time_s is None
                else round(self.theoretical_lap_time_s, 3)
            ),
            "consistency_std_s": (
                None if self.consistency_std_s() is None
                else round(self.consistency_std_s() or 0.0, 3)
            ),
        }
