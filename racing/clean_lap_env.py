"""Continuous multi-lap evaluation on the same F110 physics and sensors."""

from numbers import Integral

from racing.lap_validator import LapValidator, TerminationReason
from racing.race_env import RaceEnv
from racing.verified_simulator import VerifiedF1TenthAdapter


class ConsecutiveLapValidator(LapValidator):
    """Count each directed circuit while keeping collision and route failures terminal."""

    def __init__(self, track, progress_tracker, target_laps):
        if isinstance(target_laps, bool) or not isinstance(target_laps, Integral) or target_laps < 1:
            raise ValueError("target_laps must be a positive integer")
        self.target_laps = int(target_laps)
        super().__init__(track, progress_tracker)

    def update(self, progress_fraction, collision=False, off_track=False):
        previous_laps = self.laps_completed
        completed, reason = super().update(progress_fraction, collision, off_track)
        if completed:
            self._laps_completed = previous_laps + 1
            if self._laps_completed < self.target_laps:
                self._termination_reason = TerminationReason.NONE
                return False, TerminationReason.NONE
        return completed, reason


class CleanLapRaceEnv(RaceEnv):
    """Run consecutive circuits with no physical reset between accepted laps.

    A lap requires ordered forward sectors and a full circuit before arrival at
    the fixed finish. The episode ends on any native TTC or occupied-map body
    contact, centerline corridor exit, invalid state, timeout, or target lap.
    """

    def __init__(self, track_name="Melbourne", *, target_laps=1, collision_detector="native", **kwargs):
        super().__init__(track_name, **kwargs)
        self._lap_validator = ConsecutiveLapValidator(self._track, self._progress_tracker, target_laps)
        if "max_episode_steps" not in kwargs:
            self._max_episode_steps *= self._lap_validator.target_laps
        self._adapter = VerifiedF1TenthAdapter(self._track.filepath, self._track.ext,
                                               timestep=self.timestep, collision_detector=collision_detector)

    def _info(self, *args, **kwargs):
        return dict(super()._info(*args, **kwargs), collision_detector=self._adapter.collision_detector,
                    wall_contact=bool(self._adapter.wall_contact), ttc_triggered=self._adapter.ttc_triggered,
                    exact_body_contact_check=True, target_laps=self._lap_validator.target_laps)
