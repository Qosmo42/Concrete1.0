"""HARP Trajectory Analysis – Short-horizon motion proxies in image space.

IMPORTANT: Without camera calibration or homography to a metric ground plane,
speeds and ETAs produced here are *normalized image-space proxies*, NOT true
physical metres-per-second or calibrated collision times.
"""

from __future__ import annotations

import math
from collections import deque
from dataclasses import dataclass
from typing import Iterable

from config.settings import DEFAULT_THRESHOLDS
from modules.harp.zone_manager import (
    NormRect,
    box_bottom_center_norm,
    point_in_rect,
    point_to_rect_distance,
    rect_center,
)
from modules.netra.detection import Detection


@dataclass(frozen=True)
class TrackSample:
    """Single observed position of a tracked object in normalized coordinates."""

    frame_index: int
    timestamp_s: float
    x: float
    y: float
    class_name: str
    confidence: float


@dataclass(frozen=True)
class TrackMotionState:
    """Derived motion proxy for a tracked object relative to a target zone."""

    track_id: int
    class_name: str
    confidence: float
    current_pos: tuple[float, float]
    velocity_norm_per_s: tuple[float, float]
    speed_norm_per_s: float
    distance_to_zone: float
    in_zone: bool
    is_approaching_zone: bool
    closing_speed_norm_per_s: float
    eta_proxy_s: float | None
    sample_count: int
    measurement_note: str


class HarpTrajectoryTracker:
    """Maintains short normalized-space trajectories for HARP risk estimation."""

    def __init__(self, max_history: int = DEFAULT_THRESHOLDS.trajectory_max_history) -> None:
        self.max_history = max(4, int(max_history))
        self._histories: dict[int, deque[TrackSample]] = {}

    def reset(self) -> None:
        """Clear all stored track histories."""
        self._histories.clear()

    def update(
        self,
        detections: Iterable[Detection],
        frame_width: int,
        frame_height: int,
        frame_index: int,
        timestamp_s: float,
    ) -> None:
        """Ingest tracked detections for the current frame.

        Detections without a ``track_id`` are skipped for multi-frame motion
        estimation (they are still handled by single-frame HARP checks).
        """
        for det in detections:
            if det.track_id is None:
                continue
            bx, by = box_bottom_center_norm(det, frame_width, frame_height)
            history = self._histories.get(det.track_id)
            if history is None:
                history = deque(maxlen=self.max_history)
                self._histories[det.track_id] = history
            history.append(
                TrackSample(
                    frame_index=frame_index,
                    timestamp_s=timestamp_s,
                    x=bx,
                    y=by,
                    class_name=det.class_name,
                    confidence=det.confidence,
                )
            )

    def get_history(self, track_id: int) -> list[TrackSample]:
        """Return recorded samples for ``track_id``."""
        hist = self._histories.get(track_id)
        return list(hist) if hist is not None else []

    def analyze_relative_to_zone(
        self,
        target_zone: NormRect,
        active_track_ids: Iterable[int] | None = None,
        min_speed_norm_per_s: float = DEFAULT_THRESHOLDS.harp_min_speed_norm_per_s,
        lookback_samples: int = 5,
    ) -> dict[int, TrackMotionState]:
        """Estimate velocity, approach direction, and ETA proxy toward ``target_zone``."""
        ids = (
            set(active_track_ids)
            if active_track_ids is not None
            else set(self._histories.keys())
        )
        zone_cx, zone_cy = rect_center(target_zone)
        states: dict[int, TrackMotionState] = {}

        for tid in ids:
            hist = self._histories.get(tid)
            if not hist:
                continue

            latest = hist[-1]
            in_zone = point_in_rect(latest.x, latest.y, target_zone)
            dist_now = point_to_rect_distance(latest.x, latest.y, target_zone)

            if len(hist) < 2:
                states[tid] = TrackMotionState(
                    track_id=tid,
                    class_name=latest.class_name,
                    confidence=latest.confidence,
                    current_pos=(latest.x, latest.y),
                    velocity_norm_per_s=(0.0, 0.0),
                    speed_norm_per_s=0.0,
                    distance_to_zone=dist_now,
                    in_zone=in_zone,
                    is_approaching_zone=False,
                    closing_speed_norm_per_s=0.0,
                    eta_proxy_s=None,
                    sample_count=1,
                    measurement_note="Insufficient frame history (1 sample) for motion proxy.",
                )
                continue

            anchor_idx = max(0, len(hist) - max(2, lookback_samples))
            anchor = hist[anchor_idx]
            dt = latest.timestamp_s - anchor.timestamp_s
            if dt <= 1e-6:
                dt = max(1, latest.frame_index - anchor.frame_index) / 25.0

            vx = (latest.x - anchor.x) / dt
            vy = (latest.y - anchor.y) / dt
            speed = math.hypot(vx, vy)

            dist_prev = point_to_rect_distance(anchor.x, anchor.y, target_zone)
            closing_speed = (dist_prev - dist_now) / dt

            to_zone_x = zone_cx - latest.x
            to_zone_y = zone_cy - latest.y
            to_zone_norm = math.hypot(to_zone_x, to_zone_y)
            dot_align = 0.0
            if speed > 1e-6 and to_zone_norm > 1e-6:
                dot_align = (vx * to_zone_x + vy * to_zone_y) / (speed * to_zone_norm)

            approaching = (
                not in_zone
                and speed >= min_speed_norm_per_s
                and (closing_speed > 0.005 or dot_align >= 0.45)
            )

            eta_proxy_s: float | None = None
            if in_zone:
                eta_proxy_s = 0.0
            elif approaching and closing_speed > 1e-4:
                eta_proxy_s = dist_now / closing_speed

            note = (
                "Normalized image-space proxy only (not calibrated m/s or metric TTC)."
                if len(hist) >= 3
                else "Short track history (2 samples); motion proxy has high uncertainty."
            )

            states[tid] = TrackMotionState(
                track_id=tid,
                class_name=latest.class_name,
                confidence=latest.confidence,
                current_pos=(latest.x, latest.y),
                velocity_norm_per_s=(vx, vy),
                speed_norm_per_s=speed,
                distance_to_zone=dist_now,
                in_zone=in_zone,
                is_approaching_zone=approaching,
                closing_speed_norm_per_s=max(0.0, closing_speed),
                eta_proxy_s=eta_proxy_s,
                sample_count=len(hist),
                measurement_note=note,
            )

        return states
