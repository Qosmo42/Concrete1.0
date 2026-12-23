"""NEAR-MISS AI – Trajectory and Interaction Analysis Module.

IMPORTANT SCIENTIFIC LIMITATIONS:
- Pixel / normalized image coordinates are NOT equivalent to real-world metres.
- Unless calibrated metric distance and closing speed are explicitly provided,
  all separation, closing-speed, and pseudo-TTC indicators are labeled as
  *image-space proxies* requiring human review.
- PET is computed from conflict-zone entry/exit timestamps of tracked objects
  and should be manually verified against video frames.
- No accuracy claim is made without manually reviewed ground-truth labels.
"""

from __future__ import annotations

import math
from collections import deque
from dataclasses import dataclass, field
from typing import Iterable

from config.settings import (
    DEFAULT_THRESHOLDS,
    POWERED_TWO_WHEELERS,
    RISK_ELEVATED,
    RISK_LOW,
    RISK_MODERATE,
    ThresholdConfig,
)
from modules.harp.zone_manager import NormRect, box_bottom_center_norm, point_in_rect
from modules.netra.detection import Detection


def estimate_ttc(distance_m: float, closing_speed_mps: float) -> float | None:
    """TTC in seconds using calibrated metric distance and closing speed.

    Returns ``None`` when closing speed is non-positive, distance is negative,
    or inputs are non-finite. Do NOT pass uncalibrated pixel distances here.
    """
    if not (math.isfinite(distance_m) and math.isfinite(closing_speed_mps)):
        return None
    if distance_m < 0.0 or closing_speed_mps <= 0.0:
        return None
    return distance_m / closing_speed_mps


def estimate_pet(
    first_road_user_exit_s: float,
    second_road_user_arrival_s: float,
) -> float | None:
    """Post-Encroachment Time (PET) in seconds between zone exit and next arrival.

    Requires appropriately annotated or verified conflict-zone timestamps.
    Returns ``None`` if timestamps are invalid or negative gap occurs.
    """
    if not (math.isfinite(first_road_user_exit_s) and math.isfinite(second_road_user_arrival_s)):
        return None
    if first_road_user_exit_s < 0.0 or second_road_user_arrival_s < 0.0:
        return None
    if second_road_user_arrival_s < first_road_user_exit_s:
        return None
    return second_road_user_arrival_s - first_road_user_exit_s


def classify_candidate_ttc(ttc_s: float | None, threshold_s: float = 2.0) -> str:
    """Simple configurable screening label, not a validated near-miss definition."""
    if ttc_s is None or not math.isfinite(ttc_s):
        return "NOT_ESTIMATED"
    return "REVIEW_CANDIDATE" if 0.0 <= ttc_s <= threshold_s else "NO_TTC_TRIGGER"


def _orientation(
    p: tuple[float, float],
    q: tuple[float, float],
    r: tuple[float, float],
) -> int:
    val = (q[1] - p[1]) * (r[0] - q[0]) - (q[0] - p[0]) * (r[1] - q[1])
    if abs(val) < 1e-9:
        return 0
    return 1 if val > 0 else 2


def _on_segment(
    p: tuple[float, float],
    q: tuple[float, float],
    r: tuple[float, float],
) -> bool:
    return (
        min(p[0], r[0]) - 1e-9 <= q[0] <= max(p[0], r[0]) + 1e-9
        and min(p[1], r[1]) - 1e-9 <= q[1] <= max(p[1], r[1]) + 1e-9
    )


def segments_intersect(
    p1: tuple[float, float],
    q1: tuple[float, float],
    p2: tuple[float, float],
    q2: tuple[float, float],
) -> bool:
    """Return True if 2D line segments p1-q1 and p2-q2 intersect."""
    o1 = _orientation(p1, q1, p2)
    o2 = _orientation(p1, q1, q2)
    o3 = _orientation(p2, q2, p1)
    o4 = _orientation(p2, q2, q1)

    if o1 != o2 and o3 != o4:
        return True
    if o1 == 0 and _on_segment(p1, p2, q1):
        return True
    if o2 == 0 and _on_segment(p1, q2, q1):
        return True
    if o3 == 0 and _on_segment(p2, p1, q2):
        return True
    if o4 == 0 and _on_segment(p2, q1, q2):
        return True
    return False


def paths_intersect(
    path_a: list[tuple[float, float]],
    path_b: list[tuple[float, float]],
) -> bool:
    """Return True if any segment of ``path_a`` intersects any segment of ``path_b``."""
    if len(path_a) < 2 or len(path_b) < 2:
        return False
    for i in range(len(path_a) - 1):
        for j in range(len(path_b) - 1):
            if segments_intersect(path_a[i], path_a[i + 1], path_b[j], path_b[j + 1]):
                return True
    return False


@dataclass(frozen=True)
class TrackPoint:
    """Single trajectory observation in normalized image coordinates."""

    frame_index: int
    timestamp_s: float
    x: float
    y: float
    class_name: str
    confidence: float


@dataclass
class ZoneVisit:
    """Tracks conflict-zone entry and exit timestamps for a single road user."""

    track_id: int
    class_name: str
    entry_time_s: float
    exit_time_s: float | None = None
    entry_frame: int = 0
    exit_frame: int | None = None


@dataclass(frozen=True)
class NearMissEvent:
    """Candidate near-miss interaction flagged for human review."""

    frame_index: int
    timestamp_s: float
    event_category: str
    risk_level: str
    risk_score: float
    confidence: str
    track_ids: tuple[int, int]
    classes: tuple[str, str]
    separation_norm: float | None
    closing_speed_norm_per_s: float | None
    ttc_proxy_s: float | None
    pet_s: float | None
    trajectory_intersection: bool
    measurement_basis: str
    explanation: str
    review_status: str = "Pending Review"
    limitations: str = (
        "Image-space proxy without camera calibration. Candidate event requires "
        "manual human review before being treated as a near-miss."
    )


@dataclass
class TrackSummary:
    """Summary of a tracked road user's trajectory for dashboard display."""

    track_id: int
    class_name: str
    points: int
    first_frame: int
    last_frame: int
    last_pos_norm: tuple[float, float]
    avg_speed_norm_per_s: float
    in_conflict_zone: bool


class NearMissAnalyzer:
    """Stateful trajectory and interaction analyzer consuming NETRA detections."""

    PEDESTRIAN_LIKE: frozenset[str] = frozenset({"person", "bicycle"})
    VEHICLE_LIKE: frozenset[str] = POWERED_TWO_WHEELERS

    def __init__(
        self,
        conflict_zone: NormRect | None = None,
        thresholds: ThresholdConfig = DEFAULT_THRESHOLDS,
    ) -> None:
        self.conflict_zone = conflict_zone
        self.thresholds = thresholds
        self._tracks: dict[int, deque[TrackPoint]] = {}
        self._active_visits: dict[int, ZoneVisit] = {}
        self._completed_visits: list[ZoneVisit] = []
        self._untracked_observations: int = 0
        self.events: list[NearMissEvent] = []

    @property
    def untracked_observations(self) -> int:
        """Count of detections skipped because no tracking ID was available."""
        return self._untracked_observations

    def reset(self) -> None:
        """Clear trajectory history, zone visits, and recorded candidate events."""
        self._tracks.clear()
        self._active_visits.clear()
        self._completed_visits.clear()
        self._untracked_observations = 0
        self.events.clear()

    def get_track_points(self, track_id: int) -> list[TrackPoint]:
        """Return stored points for a track ID."""
        hist = self._tracks.get(track_id)
        return list(hist) if hist is not None else []

    def get_track_summaries(self) -> list[TrackSummary]:
        """Return tabular summaries for all tracked road users."""
        summaries: list[TrackSummary] = []
        for tid, hist in sorted(self._tracks.items()):
            if not hist:
                continue
            first = hist[0]
            last = hist[-1]
            total_dist = 0.0
            for i in range(1, len(hist)):
                total_dist += math.hypot(hist[i].x - hist[i - 1].x, hist[i].y - hist[i - 1].y)
            dt = max(last.timestamp_s - first.timestamp_s, 1e-6)
            avg_speed = (total_dist / dt) if len(hist) >= 2 else 0.0
            in_zone = tid in self._active_visits
            summaries.append(
                TrackSummary(
                    track_id=tid,
                    class_name=last.class_name,
                    points=len(hist),
                    first_frame=first.frame_index,
                    last_frame=last.frame_index,
                    last_pos_norm=(round(last.x, 4), round(last.y, 4)),
                    avg_speed_norm_per_s=round(avg_speed, 4),
                    in_conflict_zone=in_zone,
                )
            )
        return summaries

    def _update_zone_visits(
        self,
        det_track_id: int,
        class_name: str,
        x: float,
        y: float,
        frame_index: int,
        timestamp_s: float,
    ) -> list[NearMissEvent]:
        """Track conflict-zone entry/exit and compute PET proxy between differing users."""
        new_events: list[NearMissEvent] = []
        if self.conflict_zone is None:
            return new_events

        inside = point_in_rect(x, y, self.conflict_zone)
        active = self._active_visits.get(det_track_id)

        if inside and active is None:
            # Entering conflict zone: compare against most recent exit of another track.
            visit = ZoneVisit(
                track_id=det_track_id,
                class_name=class_name,
                entry_time_s=timestamp_s,
                entry_frame=frame_index,
            )
            self._active_visits[det_track_id] = visit

            for prev in reversed(self._completed_visits[-15:]):
                if prev.track_id == det_track_id or prev.exit_time_s is None:
                    continue
                pair_classes = {prev.class_name, class_name}
                relevant = bool(pair_classes & self.PEDESTRIAN_LIKE) and bool(
                    pair_classes & self.VEHICLE_LIKE
                )
                if not relevant:
                    continue

                pet = estimate_pet(prev.exit_time_s, timestamp_s)
                if pet is not None and pet <= self.thresholds.near_miss_pet_threshold_s:
                    score = round(
                        min(1.0, max(0.35, 1.0 - (pet / (self.thresholds.near_miss_pet_threshold_s + 1.0)))),
                        3,
                    )
                    level = RISK_ELEVATED if pet <= 1.2 else RISK_MODERATE
                    explanation = (
                        f"Conflict-zone PET proxy: {prev.class_name} #{prev.track_id} exited at "
                        f"{prev.exit_time_s:.2f}s (frame {prev.exit_frame}) and {class_name} "
                        f"#{det_track_id} entered at {timestamp_s:.2f}s (frame {frame_index}); "
                        f"PET = {pet:.2f}s. Verify timestamps manually."
                    )
                    new_events.append(
                        NearMissEvent(
                            frame_index=frame_index,
                            timestamp_s=timestamp_s,
                            event_category="NEAR_MISS_INTERACTION",
                            risk_level=level,
                            risk_score=score,
                            confidence="Low–Medium (timestamp-based zone PET proxy)",
                            track_ids=(prev.track_id, det_track_id),
                            classes=(prev.class_name, class_name),
                            separation_norm=None,
                            closing_speed_norm_per_s=None,
                            ttc_proxy_s=None,
                            pet_s=round(pet, 3),
                            trajectory_intersection=False,
                            measurement_basis="conflict_zone_pet_proxy",
                            explanation=explanation,
                        )
                    )
                    break

        elif not inside and active is not None:
            active.exit_time_s = timestamp_s
            active.exit_frame = frame_index
            self._completed_visits.append(active)
            del self._active_visits[det_track_id]

        return new_events

    def update(
        self,
        detections: Iterable[Detection],
        frame_width: int,
        frame_height: int,
        frame_index: int,
        timestamp_s: float,
    ) -> list[NearMissEvent]:
        """Update trajectories with one frame of NETRA detections and return candidate events."""
        if frame_width <= 0 or frame_height <= 0:
            return []

        new_events: list[NearMissEvent] = []
        active_peds: list[int] = []
        active_ptws: list[int] = []

        for det in detections:
            if det.track_id is None:
                self._untracked_observations += 1
                continue

            bx, by = box_bottom_center_norm(det, frame_width, frame_height)
            hist = self._tracks.get(det.track_id)
            if hist is None:
                hist = deque(maxlen=self.thresholds.trajectory_max_history)
                self._tracks[det.track_id] = hist

            hist.append(
                TrackPoint(
                    frame_index=frame_index,
                    timestamp_s=timestamp_s,
                    x=bx,
                    y=by,
                    class_name=det.class_name,
                    confidence=det.confidence,
                )
            )

            if det.class_name in self.PEDESTRIAN_LIKE:
                active_peds.append(det.track_id)
            elif det.class_name in self.VEHICLE_LIKE:
                active_ptws.append(det.track_id)

            new_events.extend(
                self._update_zone_visits(
                    det.track_id, det.class_name, bx, by, frame_index, timestamp_s
                )
            )

        # Pairwise pedestrian/bicycle <-> motorcycle interaction checks (image-space proxies).
        for ped_id in active_peds:
            ped_hist = self._tracks[ped_id]
            if len(ped_hist) < self.thresholds.near_miss_min_track_points:
                continue
            for ptw_id in active_ptws:
                ptw_hist = self._tracks[ptw_id]
                if len(ptw_hist) < self.thresholds.near_miss_min_track_points:
                    continue

                ped_now, ped_prev = ped_hist[-1], ped_hist[-min(5, len(ped_hist))]
                ptw_now, ptw_prev = ptw_hist[-1], ptw_hist[-min(5, len(ptw_hist))]

                dist_now = math.hypot(ped_now.x - ptw_now.x, ped_now.y - ptw_now.y)
                dist_prev = math.hypot(ped_prev.x - ptw_prev.x, ptw_prev.y - ptw_prev.y)
                dt = max(
                    min(ped_now.timestamp_s - ped_prev.timestamp_s, ptw_now.timestamp_s - ptw_prev.timestamp_s),
                    1e-6,
                )
                closing_norm_per_s = (dist_prev - dist_now) / dt

                ped_coords = [(p.x, p.y) for p in list(ped_hist)[-12:]]
                ptw_coords = [(p.x, p.y) for p in list(ptw_hist)[-12:]]
                intersected = paths_intersect(ped_coords, ptw_coords)

                close_and_closing = (
                    dist_now <= self.thresholds.near_miss_proximity_norm
                    and closing_norm_per_s >= self.thresholds.near_miss_min_closing_norm_per_s
                )

                if not (close_and_closing or intersected):
                    continue

                # Normalized-space pseudo-TTC (NOT metric TTC!).
                ttc_proxy: float | None = None
                if closing_norm_per_s > 1e-4:
                    ttc_proxy = dist_now / closing_norm_per_s

                score = 0.0
                reasons: list[str] = []
                if close_and_closing:
                    score += 0.36
                    reasons.append(
                        f"normalized separation {dist_now:.3f} closing at "
                        f"{closing_norm_per_s:.3f} norm-units/s"
                    )
                if intersected:
                    score += 0.32
                    reasons.append("recent image-space trajectory segments intersect")
                if ttc_proxy is not None and ttc_proxy <= self.thresholds.near_miss_ttc_threshold_s:
                    score += 0.18
                    reasons.append(f"pseudo-TTC proxy {ttc_proxy:.2f}s (uncalibrated)")

                score = round(min(1.0, score), 3)
                if score >= 0.65:
                    level = RISK_ELEVATED
                elif score >= 0.35:
                    level = RISK_MODERATE
                else:
                    level = RISK_LOW

                explanation = (
                    f"Candidate interaction between {ped_now.class_name} #{ped_id} and "
                    f"{ptw_now.class_name} #{ptw_id} at frame {frame_index} ({timestamp_s:.2f}s): "
                    + "; ".join(reasons)
                    + ". Image-space proxy only — camera calibration unavailable."
                )

                new_events.append(
                    NearMissEvent(
                        frame_index=frame_index,
                        timestamp_s=timestamp_s,
                        event_category="NEAR_MISS_INTERACTION",
                        risk_level=level,
                        risk_score=score,
                        confidence="Low (uncalibrated image-space trajectory proxy)",
                        track_ids=(ped_id, ptw_id),
                        classes=(ped_now.class_name, ptw_now.class_name),
                        separation_norm=round(dist_now, 4),
                        closing_speed_norm_per_s=round(closing_norm_per_s, 4),
                        ttc_proxy_s=round(ttc_proxy, 3) if ttc_proxy is not None else None,
                        pet_s=None,
                        trajectory_intersection=intersected,
                        measurement_basis="image_space_proxy",
                        explanation=explanation,
                    )
                )

        self.events.extend(new_events)
        return new_events

    def all_trajectory_points(self) -> list[dict[str, object]]:
        """Flatten all track points into row dicts for Plotly/Pandas visualization."""
        rows: list[dict[str, object]] = []
        for tid, hist in sorted(self._tracks.items()):
            for pt in hist:
                rows.append(
                    {
                        "track_id": tid,
                        "class_name": pt.class_name,
                        "frame_index": pt.frame_index,
                        "timestamp_s": round(pt.timestamp_s, 3),
                        "x_norm": round(pt.x, 4),
                        "y_norm": round(pt.y, 4),
                        "confidence": round(pt.confidence, 3),
                    }
                )
        return rows
