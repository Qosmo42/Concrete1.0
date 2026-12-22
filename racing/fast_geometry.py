"""Cached, full-circuit geometry for the clean-lap training path."""

import numpy as np
from numba import njit

from racing.actions import STEERING_MAX
from racing.lap_validator import LapValidator
from racing.progress import ProgressTracker
from racing.race_env import RaceEnv


@njit(cache=True)
def _project_to_segments(position, points, vectors, length_squared, fractions, projections, distances_squared):
    for index in range(len(points)):
        x, y = points[index]
        vx, vy = vectors[index]
        fraction = ((position[0] - x) * vx + (position[1] - y) * vy) / length_squared[index]
        fraction = min(max(fraction, 0.), 1.)
        px, py = x + fraction * vx, y + fraction * vy
        dx, dy = px - position[0], py - position[1]
        fractions[index] = fraction
        projections[index, 0] = px
        projections[index, 1] = py
        distances_squared[index] = dx * dx + dy * dy


class _SegmentProjection:
    def __init__(self, track):
        self.points = np.ascontiguousarray(track.centerline[:, :2])
        self.vectors = track.segment_vectors
        self.length_squared = track.segment_lengths ** 2
        self.fractions = np.empty(len(self.points))
        self.projections = np.empty_like(self.points)
        self.distances_squared = np.empty(len(self.points))

    def project(self, position):
        _project_to_segments(position, self.points, self.vectors, self.length_squared,
                             self.fractions, self.projections, self.distances_squared)


class FastProgressTracker(ProgressTracker):
    """Use the same tracker gates and scores with cached segment projection."""

    def __init__(self, track, **kwargs):
        super().__init__(track, **kwargs)
        self._projection = _SegmentProjection(track)

    def _candidates(self, position, heading):
        projection = self._projection
        projection.project(position)
        distances = np.sqrt(projection.distances_squared)
        arc = (self.track.cumulative_s + projection.fractions * self.track.segment_lengths) % self.track.total_length
        heading_penalty = 1 - np.cos(self.track.segment_headings - heading)
        return projection.fractions, projection.projections, distances, arc, heading_penalty


class FastTrainingRaceEnv(RaceEnv):
    """Preserve RaceEnv observations, collision detector, and episode semantics."""

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self._progress_tracker = FastProgressTracker(self._track, timestep=self.timestep, max_speed=10.)
        self._lap_validator = LapValidator(self._track, self._progress_tracker)


class PurePursuitController:
    """Track-specific expert with the reference pure-pursuit steering formula."""

    def __init__(self, track, lookahead_distance=1., wheelbase=.3302):
        if not np.isfinite(lookahead_distance) or lookahead_distance <= 0:
            raise ValueError("lookahead_distance must be positive and finite")
        self._geometry = _SegmentProjection(track)
        self._geometry.length_squared = np.maximum(self._geometry.length_squared, 1e-12)
        self._lengths = track.segment_lengths
        self._cumulative = np.concatenate(([0.], np.cumsum(self._lengths)))
        self._lookahead_distance = lookahead_distance
        self._wheelbase = wheelbase

    def __call__(self, position, heading):
        position = np.asarray(position, dtype=float)[:2]
        geometry = self._geometry
        geometry.project(position)
        nearest = int(np.argmin(geometry.distances_squared))
        target_s = (self._cumulative[nearest] + geometry.fractions[nearest] * self._lengths[nearest]
                    + self._lookahead_distance) % self._cumulative[-1]
        segment = min(int(np.searchsorted(self._cumulative, target_s, side="right") - 1), len(self._lengths) - 1)
        fraction = (target_s - self._cumulative[segment]) / max(self._lengths[segment], 1e-12)
        delta = geometry.points[segment] + fraction * geometry.vectors[segment] - position
        lateral = -delta[0] * np.sin(heading) + delta[1] * np.cos(heading)
        steering = np.arctan2(2 * self._wheelbase * lateral, np.dot(delta, delta))
        return float(np.clip(steering, -STEERING_MAX, STEERING_MAX))
