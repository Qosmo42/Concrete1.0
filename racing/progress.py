"""Continuous metric projection and signed, episode-relative circuit progress."""

from typing import Tuple

import numpy as np

from racing.tracks import Track


class ProgressTracker:
    """Project onto a closed circuit without rewarding teleports.

    Heading resolves nearby branches; continuity resolves crossings after reset.
    Supplying a timestep checks displacement against ``max_speed``. Rejections
    preserve accepted pose/progress and expose ``valid_transition=False``.
    """

    def __init__(self, track: Track, max_jump_fraction: float = 0.05,
                 timestep: float = None, max_speed: float = 20.0):
        if not 0 < max_jump_fraction < 0.5:
            raise ValueError("max_jump_fraction must be between zero and one half")
        if timestep is not None and (not np.isfinite(timestep) or timestep <= 0):
            raise ValueError("timestep must be finite and positive")
        if not np.isfinite(max_speed) or max_speed <= 0:
            raise ValueError("max_speed must be finite and positive")
        self.track = track
        self.max_jump_fraction = max_jump_fraction
        self.timestep = timestep
        self.max_speed = max_speed
        self._s_unwrapped = 0.0
        self._s_wrapped = 0.0
        self._start_s = 0.0
        self._max_progress = 0.0
        self._last_segment_idx = 0
        self._last_position = None
        self._last_delta = 0.0
        self.valid_transition = True
        self.lateral_distance = 0.0
        self.signed_lateral_distance = 0.0
        self.track_half_width = float("inf")
        self.projected_position = np.zeros(2)

    def _candidates(self, position, heading):
        starts = self.track.centerline[:, :2]
        vectors = self.track.segment_vectors
        lengths = self.track.segment_lengths
        t = np.clip(np.einsum("ij,ij->i", position - starts, vectors) / lengths**2, 0, 1)
        projections = starts + t[:, None] * vectors
        distances = np.linalg.norm(position - projections, axis=1)
        arc = (self.track.cumulative_s + t * lengths) % self.track.total_length
        heading_penalty = 1 - np.cos(self.track.segment_headings - heading)
        return t, projections, distances, arc, heading_penalty

    def _accept_geometry(self, index, t, projections, position):
        self._last_segment_idx = int(index)
        self.projected_position = projections[index].copy()
        offset = position - self.projected_position
        vector = self.track.segment_vectors[index]
        self.signed_lateral_distance = float(
            (vector[0] * offset[1] - vector[1] * offset[0]) / self.track.segment_lengths[index]
        )
        self.lateral_distance = float(np.linalg.norm(offset))
        if self.track.centerline.shape[1] >= 4:
            widths = ((1 - t[index]) * self.track.centerline[index, 2:4]
                      + t[index] * self.track.centerline[(index + 1) % len(t), 2:4])
            self.track_half_width = float(widths[1 if self.signed_lateral_distance >= 0 else 0])
        self._last_position = position.copy()

    def reset(self, position: np.ndarray, heading: float) -> float:
        position = np.asarray(position, dtype=float)[:2]
        if position.shape != (2,) or not np.isfinite(position).all() or not np.isfinite(heading):
            raise ValueError("Reset pose must be finite XY and heading")
        t, projections, distances, arc, heading_penalty = self._candidates(position, heading)
        eligible = distances <= distances.min() + 0.10
        score = distances + 0.15 * heading_penalty
        index = int(np.argmin(np.where(eligible, score, np.inf)))
        self._s_wrapped = float(arc[index])
        self._start_s = self._s_wrapped
        self._s_unwrapped = 0.0
        self._max_progress = 0.0
        self._last_delta = 0.0
        self.valid_transition = True
        self._accept_geometry(index, t, projections, position)
        return self.progress_fraction

    def update(self, position: np.ndarray, heading: float,
               *, timestep: float = None) -> Tuple[float, float, int]:
        if self._last_position is None:
            raise RuntimeError("Call reset before update")
        self.valid_transition = False
        self._last_delta = 0.0
        position = np.asarray(position, dtype=float)[:2]
        dt = self.timestep if timestep is None else timestep
        if (position.shape != (2,) or not np.isfinite(position).all() or not np.isfinite(heading)
                or (dt is not None and (not np.isfinite(dt) or dt <= 0))):
            return 0.0, self.episode_progress, self.laps_completed
        displacement = float(np.linalg.norm(position - self._last_position))
        if dt is not None and displacement > self.max_speed * dt + 0.02:
            return 0.0, self.episode_progress, self.laps_completed
        t, projections, distances, arc, heading_penalty = self._candidates(position, heading)
        length = self.track.total_length
        deltas = (arc - self._s_wrapped + length / 2) % length - length / 2
        # A nearest polyline footpoint can move faster than the vehicle at an
        # inside corner. Its local ambiguity is bounded by the lateral offsets;
        # applying the vehicle speed limit directly to arc displacement falsely
        # rejects continuous simulator motion. The physical XY speed check above
        # still rejects teleports, and the circuit fraction limits branch jumps.
        max_arc = np.minimum(self.max_jump_fraction * length,
                             1.5 * displacement + 2 * np.minimum(self.lateral_distance, distances) + 0.02)
        eligible = (distances <= distances.min() + 0.10) & (np.abs(deltas) <= max_arc + 1e-9)
        if not eligible.any():
            return 0.0, self.episode_progress, self.laps_completed
        score = distances + 0.05 * heading_penalty + 1e-4 * np.abs(deltas)
        index = int(np.argmin(np.where(eligible, score, np.inf)))
        delta = float(deltas[index])
        if displacement < 1e-10:
            self.valid_transition = True
            return 0.0, self.episode_progress, self.laps_completed
        self._s_wrapped = float(arc[index])
        self._s_unwrapped += delta
        self._last_delta = delta / length
        self._max_progress = max(self._max_progress, self.episode_progress)
        self.valid_transition = True
        self._accept_geometry(index, t, projections, position)
        return self._last_delta, self.episode_progress, self.laps_completed

    @property
    def laps_completed(self) -> int:
        """Full signed circuits traveled; LapValidator owns accepted lap events."""
        return max(0, int(np.floor(self.episode_progress + 1e-9)))

    @property
    def progress_fraction(self) -> float:
        return float((self._s_wrapped / self.track.total_length) % 1.0)

    @property
    def episode_progress(self) -> float:
        return float(self._s_unwrapped / self.track.total_length)

    @property
    def max_progress(self) -> float:
        return self._max_progress

    @property
    def start_fraction(self) -> float:
        return self._start_s / self.track.total_length
