"""HARP risk engine and trajectory analysis tests (synthetic data only)."""

from config.settings import RISK_ELEVATED, RISK_INSUFFICIENT, RISK_LOW, RISK_MODERATE
from modules.harp.risk_engine import estimate_hidden_area_risk, evaluate_with_zone_config
from modules.harp.trajectory_analysis import HarpTrajectoryTracker
from modules.harp.zone_manager import ZoneConfig
from modules.netra.detection import Detection


def test_insufficient_evidence_on_invalid_dimensions():
    result = estimate_hidden_area_risk(
        detections=[],
        frame_width=0,
        frame_height=720,
        hidden_zone=(0.2, 0.2, 0.5, 0.7),
        conflict_zone=(0.3, 0.5, 0.7, 0.9),
    )
    assert result.level == RISK_INSUFFICIENT
    assert not result.sufficient_evidence


def test_insufficient_evidence_on_empty_frame_no_obstruction_zone():
    result = estimate_hidden_area_risk(
        detections=[],
        frame_width=1000,
        frame_height=1000,
        hidden_zone=(0.2, 0.2, 0.5, 0.7),
        conflict_zone=(0.3, 0.5, 0.7, 0.9),
    )
    assert result.level == RISK_INSUFFICIENT
    assert not result.sufficient_evidence


def test_insufficient_evidence_on_invalid_zone_coords():
    result = estimate_hidden_area_risk(
        detections=[],
        frame_width=1000,
        frame_height=1000,
        hidden_zone=(0.8, 0.2, 0.3, 0.7),
        conflict_zone=(0.3, 0.5, 0.7, 0.9),
    )
    assert result.level == RISK_INSUFFICIENT
    assert not result.sufficient_evidence


def test_low_risk_when_motorcycle_far_away():
    moto = Detection("motorcycle", 0.85, (20, 20, 100, 100), track_id=1)
    result = estimate_hidden_area_risk(
        detections=[moto],
        frame_width=1000,
        frame_height=1000,
        hidden_zone=(0.25, 0.25, 0.55, 0.80),
        conflict_zone=(0.40, 0.55, 0.80, 0.95),
        obstruction_zone=(0.05, 0.30, 0.30, 0.85),
    )
    assert result.level == RISK_LOW
    assert result.sufficient_evidence
    assert result.score < 0.38


def test_moderate_to_elevated_with_obstruction_and_motorcycle():
    bus = Detection("bus", 0.90, (50, 250, 350, 820), track_id=10)
    moto = Detection("motorcycle", 0.88, (480, 620, 620, 820), track_id=2)
    zone_cfg = ZoneConfig(
        zone_id="test_bus_zone",
        obstruction_zone=(0.05, 0.25, 0.35, 0.82),
        hidden_zone=(0.30, 0.32, 0.52, 0.82),
        conflict_zone=(0.38, 0.52, 0.80, 0.95),
    )
    tracker = HarpTrajectoryTracker()
    # Feed synthetic approaching motion over 4 frames toward conflict zone.
    for i, x_shift in enumerate([0, 40, 80, 120]):
        moving = Detection("motorcycle", 0.88, (360 + x_shift, 620, 500 + x_shift, 820), track_id=2)
        tracker.update([moving], 1000, 1000, frame_index=i + 1, timestamp_s=i * 0.1)

    states = tracker.analyze_relative_to_zone(zone_cfg.conflict_zone, active_track_ids=[2])
    result = evaluate_with_zone_config(
        detections=[bus, moto],
        frame_width=1000,
        frame_height=1000,
        zone_config=zone_cfg,
        motion_states=states,
        frame_index=4,
        timestamp_s=0.3,
    )
    assert result.obstruction_detected
    assert result.level in (RISK_MODERATE, RISK_ELEVATED)
    assert result.score >= 0.38
    assert len(result.factors) >= 2
    assert "does NOT confirm a hidden pedestrian" in " ".join(result.reasons)
    assert "not" in result.uncertainty.lower() or "uncalibrated" in result.uncertainty.lower()


def test_backward_compatible_five_argument_call():
    moto = Detection("motorcycle", 0.75, (450, 650, 550, 800), track_id=None)
    result = estimate_hidden_area_risk(
        [moto],
        1000,
        1000,
        (0.25, 0.25, 0.55, 0.80),
        (0.35, 0.55, 0.75, 0.95),
    )
    assert result.sufficient_evidence
    assert result.score > 0.0
    assert isinstance(result.reasons, list)
