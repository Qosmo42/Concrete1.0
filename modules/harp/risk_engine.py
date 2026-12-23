"""HARP – Hidden-Area Risk Prediction Engine.

Scientific Scope & Limitations:
1. HARP CANNOT see through buses, trucks, parked vehicles, or opaque obstacles.
2. HARP NEVER claims that a hidden pedestrian has been detected without visual evidence.
3. HARP does NOT treat every approaching motorcycle as dangerous.
4. Scores are transparent, rule-based *screening indices* in ``[0, 1]`` — NOT
   calibrated collision probabilities.
5. Manual zone definitions are camera-specific assumptions and must be documented.
6. When scene or motion evidence is insufficient, HARP explicitly returns
   ``INSUFFICIENT EVIDENCE`` instead of fabricating a risk prediction.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Iterable

from config.settings import (
    DEFAULT_THRESHOLDS,
    POWERED_TWO_WHEELERS,
    RISK_ELEVATED,
    RISK_INSUFFICIENT,
    RISK_LOW,
    RISK_MODERATE,
    ThresholdConfig,
)
from modules.harp.trajectory_analysis import TrackMotionState
from modules.harp.zone_manager import (
    NormRect,
    ObstructionMatch,
    ZoneConfig,
    box_center_norm,
    detect_visible_obstructions,
    expand_rect,
    point_in_rect,
    point_to_rect_distance,
    validate_rect,
)
from modules.netra.detection import Detection


@dataclass(frozen=True)
class RiskFactor:
    """Single explainable component contributing to a HARP candidate risk score."""

    name: str
    contribution: float
    detail: str


@dataclass
class RiskResult:
    """Explainable output produced by HARP for a single frame."""

    level: str
    score: float
    confidence: str
    reasons: list[str]
    uncertainty: str = "High — uncalibrated rule-based screening estimate."
    factors: list[RiskFactor] = field(default_factory=list)
    evidence: dict[str, object] = field(default_factory=dict)
    obstruction_detected: bool = False
    approaching_tracks: list[int] = field(default_factory=list)
    sufficient_evidence: bool = True


def _confidence_label(
    has_visual_obstruction: bool,
    has_motion_history: bool,
    max_vehicle_conf: float,
) -> tuple[str, str]:
    """Derive qualitative confidence and uncertainty descriptions."""
    if has_visual_obstruction and has_motion_history and max_vehicle_conf >= 0.55:
        return (
            "Medium (rule-based; visual obstruction + tracked motion)",
            "Moderate — geometry and image-space motion proxies are uncalibrated; "
            "hidden-area occupancy remains unobservable.",
        )
    if has_visual_obstruction or has_motion_history:
        return (
            "Low–Medium (partial visual/motion evidence)",
            "Elevated — either visible obstruction overlap or multi-frame motion "
            "evidence is incomplete. Requires manual video review.",
        )
    return (
        "Low (manual zones / single-frame geometry only)",
        "High — relies on manually configured zones without multi-frame trajectory "
        "confirmation or confirmed visible obstruction.",
    )


def estimate_hidden_area_risk(
    detections: Iterable[Detection],
    frame_width: int,
    frame_height: int,
    hidden_zone: NormRect,
    conflict_zone: NormRect,
    obstruction_zone: NormRect | None = None,
    motion_states: dict[int, TrackMotionState] | None = None,
    zone_id: str = "manual_zone",
    thresholds: ThresholdConfig = DEFAULT_THRESHOLDS,
    frame_index: int | None = None,
    timestamp_s: float | None = None,
    is_manual_zone: bool = True,
) -> RiskResult:
    """Estimate occlusion-aware candidate emergence risk with transparent rules.

    Backward compatible with the starter signature:
    ``estimate_hidden_area_risk(detections, w, h, hidden_zone, conflict_zone)``.
    """
    if frame_width <= 0 or frame_height <= 0:
        return RiskResult(
            level=RISK_INSUFFICIENT,
            score=0.0,
            confidence="None (invalid frame dimensions)",
            reasons=["Frame width and height must be positive integers to evaluate zones."],
            uncertainty="Unable to map detections to configured zones.",
            sufficient_evidence=False,
            evidence={"zone_id": zone_id, "error": "invalid_frame_dimensions"},
        )

    try:
        h_zone = validate_rect(hidden_zone, name="hidden_zone")
        c_zone = validate_rect(conflict_zone, name="conflict_zone")
        o_zone = (
            validate_rect(obstruction_zone, name="obstruction_zone")
            if obstruction_zone is not None
            else None
        )
    except ValueError as exc:
        return RiskResult(
            level=RISK_INSUFFICIENT,
            score=0.0,
            confidence="None (invalid zone configuration)",
            reasons=[f"Invalid HARP zone configuration: {exc}"],
            uncertainty="Zone geometry could not be verified.",
            sufficient_evidence=False,
            evidence={"zone_id": zone_id, "error": str(exc)},
        )

    det_list = list(detections)
    factors: list[RiskFactor] = []
    reasons: list[str] = []

    if is_manual_zone:
        reasons.append(
            f"Zones for '{zone_id}' are manually configured camera assumptions "
            "(HARP cannot see through opaque obstructions)."
        )

    # 1. Check for visible obstruction evidence (bus/truck/car overlapping obstruction zone).
    obs_matches: list[ObstructionMatch] = []
    if o_zone is not None:
        obs_matches = detect_visible_obstructions(
            det_list,
            frame_width,
            frame_height,
            o_zone,
            iou_threshold=thresholds.harp_obstruction_iou_threshold,
        )
    else:
        # Without explicit obstruction_zone, check slightly expanded hidden_zone edge.
        obs_matches = detect_visible_obstructions(
            det_list,
            frame_width,
            frame_height,
            expand_rect(h_zone, 0.08),
            iou_threshold=thresholds.harp_obstruction_iou_threshold,
        )

    obstruction_detected = len(obs_matches) > 0
    if obstruction_detected:
        top_obs = obs_matches[0]
        obs_contrib = 0.22
        tid_text = f" #{top_obs.track_id}" if top_obs.track_id is not None else ""
        detail = (
            f"Visible {top_obs.class_name}{tid_text} (conf {top_obs.confidence:.2f}, "
            f"IoU {top_obs.iou_with_zone:.2f}) overlaps obstruction region."
        )
        factors.append(RiskFactor("Visible obstruction overlap", obs_contrib, detail))
        reasons.append(detail)
    elif o_zone is not None:
        factors.append(
            RiskFactor(
                "Configured obstruction zone only",
                0.08,
                "No visible bus/truck/car overlaps the obstruction zone in this frame; "
                "using manually configured blind-area assumption.",
            )
        )
        reasons.append(
            "No visible bus/truck/car currently overlaps the configured obstruction zone."
        )

    # 2. Evaluate visible powered two-wheelers relative to conflict zone.
    ptw_dets = [d for d in det_list if d.class_name in POWERED_TWO_WHEELERS]
    near_zone = expand_rect(c_zone, thresholds.harp_near_conflict_margin)

    in_conflict_ptws: list[Detection] = []
    near_conflict_ptws: list[Detection] = []
    approaching_track_ids: list[int] = []
    min_eta_proxy_s: float | None = None
    has_motion_history = False
    max_vehicle_conf = 0.0

    for det in ptw_dets:
        cx, cy = box_center_norm(det, frame_width, frame_height)
        if point_in_rect(cx, cy, c_zone):
            in_conflict_ptws.append(det)
            max_vehicle_conf = max(max_vehicle_conf, det.confidence)
        elif point_in_rect(cx, cy, near_zone):
            near_conflict_ptws.append(det)
            max_vehicle_conf = max(max_vehicle_conf, det.confidence)

        if motion_states and det.track_id is not None and det.track_id in motion_states:
            state = motion_states[det.track_id]
            if state.sample_count >= 2:
                has_motion_history = True
            if state.is_approaching_zone:
                approaching_track_ids.append(det.track_id)
                max_vehicle_conf = max(max_vehicle_conf, det.confidence)
                if state.eta_proxy_s is not None:
                    min_eta_proxy_s = (
                        state.eta_proxy_s
                        if min_eta_proxy_s is None
                        else min(min_eta_proxy_s, state.eta_proxy_s)
                    )

    if in_conflict_ptws:
        top = max(in_conflict_ptws, key=lambda d: d.confidence)
        tid_text = f" #{top.track_id}" if top.track_id is not None else ""
        detail = (
            f"Visible {top.class_name}{tid_text} (conf {top.confidence:.2f}) "
            "is inside the configured conflict zone."
        )
        factors.append(RiskFactor("Two-wheeler in conflict zone", 0.34, detail))
        reasons.append(detail)
    elif near_conflict_ptws:
        top = max(near_conflict_ptws, key=lambda d: d.confidence)
        cx, cy = box_center_norm(top, frame_width, frame_height)
        dist = point_to_rect_distance(cx, cy, c_zone)
        tid_text = f" #{top.track_id}" if top.track_id is not None else ""
        detail = (
            f"Visible {top.class_name}{tid_text} (conf {top.confidence:.2f}) "
            f"is near the conflict zone boundary (norm dist {dist:.3f})."
        )
        factors.append(RiskFactor("Two-wheeler near conflict zone", 0.16, detail))
        reasons.append(detail)

    # 3. Trajectory approach evidence (only when tracked across frames).
    if approaching_track_ids:
        id_list = ", ".join(f"#{tid}" for tid in sorted(set(approaching_track_ids)))
        detail = (
            f"Tracked two-wheeler(s) {id_list} show motion toward the conflict zone "
            "(image-space proxy)."
        )
        factors.append(RiskFactor("Approaching trajectory trend", 0.22, detail))
        reasons.append(detail)

    # 4. Time-to-conflict-zone ETA proxy (non-metric).
    if min_eta_proxy_s is not None and 0.0 < min_eta_proxy_s <= thresholds.harp_eta_alert_s:
        detail = (
            f"Estimated conflict-zone ETA proxy: {min_eta_proxy_s:.2f}s "
            "(normalized image-space proxy, NOT calibrated TTC)."
        )
        factors.append(RiskFactor("Short ETA proxy to conflict zone", 0.14, detail))
        reasons.append(detail)

    # 5. Visible pedestrian near hidden/conflict boundary (never claims hidden person).
    visible_emergers = [
        d for d in det_list
        if d.class_name == "person"
        and (
            point_in_rect(*box_center_norm(d, frame_width, frame_height), h_zone)
            or point_in_rect(*box_center_norm(d, frame_width, frame_height), c_zone)
        )
    ]
    if visible_emergers and (in_conflict_ptws or approaching_track_ids):
        detail = (
            f"{len(visible_emergers)} visible person(s) detected inside the "
            "emergence/conflict zone simultaneously with a nearby two-wheeler."
        )
        factors.append(RiskFactor("Visible person & two-wheeler co-presence", 0.18, detail))
        reasons.append(detail)

    # Determine insufficient-evidence state when no scene signal exists at all.
    if not det_list and not obstruction_detected and o_zone is None:
        return RiskResult(
            level=RISK_INSUFFICIENT,
            score=0.0,
            confidence="Low (no detections or obstruction zone)",
            reasons=[
                "No visible road users were detected and no explicit obstruction zone is active.",
                "HARP returns INSUFFICIENT EVIDENCE rather than inventing a risk estimate.",
            ],
            uncertainty="High — scene observability is insufficient.",
            factors=factors,
            evidence={
                "zone_id": zone_id,
                "frame_index": frame_index,
                "timestamp_s": timestamp_s,
                "detection_count": 0,
            },
            obstruction_detected=False,
            approaching_tracks=[],
            sufficient_evidence=False,
        )

    # If no motorcycle is in/near conflict zone and none is approaching:
    if not in_conflict_ptws and not near_conflict_ptws and not approaching_track_ids:
        conf_label, uncertainty = _confidence_label(
            obstruction_detected, has_motion_history, max_vehicle_conf
        )
        if not det_list:
            return RiskResult(
                level=RISK_INSUFFICIENT,
                score=0.05,
                confidence="Low (no visible road users detected in frame)",
                reasons=reasons + [
                    "No visible road users were detected in this frame; insufficient evidence "
                    "to evaluate an active conflict.",
                    "Absence of a trigger does not mean the scene is safe.",
                ],
                uncertainty="High — zero detections may indicate occlusion, blur, or low light.",
                factors=factors,
                evidence={
                    "zone_id": zone_id,
                    "frame_index": frame_index,
                    "timestamp_s": timestamp_s,
                    "detection_count": 0,
                    "obstruction_matches": len(obs_matches),
                },
                obstruction_detected=obstruction_detected,
                approaching_tracks=[],
                sufficient_evidence=False,
            )

        low_score = min(0.25, sum(f.contribution for f in factors))
        return RiskResult(
            level=RISK_LOW,
            score=round(low_score, 3),
            confidence=conf_label,
            reasons=reasons + [
                "No visible powered two-wheeler is inside, near, or confirmed approaching "
                "the conflict zone in this frame.",
                "Absence of a trigger does not confirm that hidden areas are clear.",
            ],
            uncertainty=uncertainty,
            factors=factors,
            evidence={
                "zone_id": zone_id,
                "frame_index": frame_index,
                "timestamp_s": timestamp_s,
                "detection_count": len(det_list),
                "ptw_count": len(ptw_dets),
                "obstruction_matches": len(obs_matches),
            },
            obstruction_detected=obstruction_detected,
            approaching_tracks=[],
            sufficient_evidence=True,
        )

    total_score = round(min(1.0, max(0.0, sum(f.contribution for f in factors))), 3)
    conf_label, uncertainty = _confidence_label(
        obstruction_detected, has_motion_history, max_vehicle_conf
    )

    if total_score >= thresholds.harp_elevated_score:
        level = RISK_ELEVATED
    elif total_score >= thresholds.harp_moderate_score:
        level = RISK_MODERATE
    else:
        level = RISK_LOW

    reasons.append(
        "Candidate screening estimate only — does NOT confirm a hidden pedestrian "
        "or represent a calibrated collision probability."
    )

    return RiskResult(
        level=level,
        score=total_score,
        confidence=conf_label,
        reasons=reasons,
        uncertainty=uncertainty,
        factors=factors,
        evidence={
            "zone_id": zone_id,
            "frame_index": frame_index,
            "timestamp_s": timestamp_s,
            "detection_count": len(det_list),
            "ptw_in_conflict": [d.track_id for d in in_conflict_ptws],
            "ptw_near_conflict": [d.track_id for d in near_conflict_ptws],
            "approaching_tracks": sorted(set(approaching_track_ids)),
            "obstruction_matches": [
                {
                    "class": m.class_name,
                    "track_id": m.track_id,
                    "conf": round(m.confidence, 3),
                    "iou": round(m.iou_with_zone, 3),
                }
                for m in obs_matches
            ],
            "visible_persons_in_zones": len(visible_emergers),
            "min_eta_proxy_s": round(min_eta_proxy_s, 3) if min_eta_proxy_s is not None else None,
            "is_manual_zone": is_manual_zone,
        },
        obstruction_detected=obstruction_detected,
        approaching_tracks=sorted(set(approaching_track_ids)),
        sufficient_evidence=True,
    )


def evaluate_with_zone_config(
    detections: Iterable[Detection],
    frame_width: int,
    frame_height: int,
    zone_config: ZoneConfig,
    motion_states: dict[int, TrackMotionState] | None = None,
    thresholds: ThresholdConfig = DEFAULT_THRESHOLDS,
    frame_index: int | None = None,
    timestamp_s: float | None = None,
) -> RiskResult:
    """Convenience wrapper accepting a ``ZoneConfig`` object."""
    return estimate_hidden_area_risk(
        detections=detections,
        frame_width=frame_width,
        frame_height=frame_height,
        hidden_zone=zone_config.hidden_zone,
        conflict_zone=zone_config.conflict_zone,
        obstruction_zone=zone_config.obstruction_zone,
        motion_states=motion_states,
        zone_id=zone_config.zone_id,
        thresholds=thresholds,
        frame_index=frame_index,
        timestamp_s=timestamp_s,
        is_manual_zone=zone_config.is_manual,
    )
