"""Directed sector gates and physical finish crossings, independent of reward."""

from enum import Enum
from typing import Tuple

import numpy as np

from racing.progress import ProgressTracker
from racing.tracks import Track


class TerminationReason(Enum):
    NONE = "none"
    LAP_COMPLETED = "lap_completed"
    COLLISION = "collision"
    OFF_TRACK = "off_track"
    TIMEOUT = "timeout"
    INVALID_STATE = "invalid_state"


class LapValidator:
    """Require a full circuit, ordered forward sectors and fixed finish line.

    A random spawn cannot earn its partial lap up to the first finish crossing.
    It requires a full circuit followed by arrival at s=0; its horizon may need
    almost twice the circuit length. Terminal reasons latch until reset, so a
    successful lap is emitted exactly once.
    """

    def __init__(self, track: Track, progress_tracker: ProgressTracker,
                 n_sectors: int = 8, min_progress_for_lap: float = 0.9):
        if not isinstance(n_sectors, int) or n_sectors < 2:
            raise ValueError("n_sectors must be an integer >= 2")
        if not 0 < min_progress_for_lap <= 1:
            raise ValueError("min_progress_for_lap must be in (0,1]")
        self.track = track
        self.progress_tracker = progress_tracker
        self.n_sectors = n_sectors
        self.min_progress_for_lap = min_progress_for_lap
        self.reset()

    def reset(self):
        self._last_progress = self.progress_tracker.episode_progress
        self._start_fraction = self.progress_tracker.start_fraction
        self._last_absolute = self._start_fraction + self._last_progress
        self._next_sector = int(np.floor(self._last_absolute * self.n_sectors + 1e-9)) + 1
        self._sectors_completed = 0
        self._laps_completed = 0
        self._termination_reason = TerminationReason.NONE

    def update(self, progress_fraction: float, collision: bool = False,
               off_track: bool = False) -> Tuple[bool, TerminationReason]:
        if self._termination_reason != TerminationReason.NONE:
            return False, self._termination_reason
        if collision:
            self._termination_reason = TerminationReason.COLLISION
        elif off_track:
            self._termination_reason = TerminationReason.OFF_TRACK
        elif not self.progress_tracker.valid_transition or not np.isfinite(progress_fraction):
            self._termination_reason = TerminationReason.INVALID_STATE
        if self._termination_reason != TerminationReason.NONE:
            return False, self._termination_reason
        current = self.progress_tracker.episode_progress
        absolute = self._start_fraction + current
        wrapped_error = (progress_fraction - self.progress_tracker.progress_fraction + .5) % 1 - .5
        if abs(wrapped_error) > 1e-6:
            self._termination_reason = TerminationReason.INVALID_STATE
            return False, self._termination_reason
        if current > self._last_progress + 1e-12:
            while absolute + 1e-9 >= self._next_sector / self.n_sectors:
                checkpoint = self._next_sector / self.n_sectors
                if self._last_absolute < checkpoint + 1e-9:
                    self._sectors_completed += 1
                is_finish = self._next_sector % self.n_sectors == 0
                self._next_sector += 1
                if (is_finish and self._sectors_completed >= self.n_sectors
                        and current >= max(1.0, self.min_progress_for_lap) - 1e-9):
                    self._laps_completed = 1
                    self._termination_reason = TerminationReason.LAP_COMPLETED
                    self._last_progress = current
                    self._last_absolute = absolute
                    return True, self._termination_reason
        self._last_progress = current
        self._last_absolute = absolute
        return False, self._termination_reason

    @property
    def laps_completed(self) -> int:
        return self._laps_completed

    @property
    def sectors_completed(self) -> int:
        return min(self._sectors_completed, self.n_sectors)

    @property
    def termination_reason(self) -> TerminationReason:
        return self._termination_reason
