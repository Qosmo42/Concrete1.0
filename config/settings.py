"""Centralized configuration for DRISHTI.

All thresholds and zone defaults are configurable research-prototype
parameters, not calibrated real-world safety standards.
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Final

# Project paths
PROJECT_ROOT: Final[Path] = Path(__file__).resolve().parents[1]
DATA_DIR: Final[Path] = PROJECT_ROOT / "data"
SAMPLE_VIDEOS_DIR: Final[Path] = DATA_DIR / "sample_videos"
ANNOTATIONS_DIR: Final[Path] = DATA_DIR / "annotations"
OUTPUTS_DIR: Final[Path] = PROJECT_ROOT / "outputs"
LOGS_DIR: Final[Path] = PROJECT_ROOT / "logs"
DEFAULT_DB_PATH: Final[Path] = DATA_DIR / "drishti_events.sqlite3"
DEFAULT_LOG_PATH: Final[Path] = LOGS_DIR / "drishti.log"

# Video settings
SUPPORTED_VIDEO_EXTENSIONS: Final[tuple[str, ...]] = (".mp4", ".avi", ".mov", ".mkv", ".webm")
DEFAULT_MAX_FRAMES: Final[int] = 300
MIN_MAX_FRAMES: Final[int] = 30
MAX_MAX_FRAMES: Final[int] = 5000

# NETRA detection settings (COCO class names supported by Ultralytics YOLO)
DEFAULT_MODEL_NAME: Final[str] = "yolo11n.pt"
RECOMMENDED_MODELS: Final[tuple[str, ...]] = ("yolo11n.pt", "yolo11s.pt", "yolo11m.pt", "yolov8n.pt")
DEFAULT_CONFIDENCE: Final[float] = 0.35
DEFAULT_TRACKER: Final[str] = "bytetrack.yaml"

ROAD_USER_CLASSES: Final[frozenset[str]] = frozenset({
    "person",
    "bicycle",
    "motorcycle",
    "car",
    "bus",
    "truck",
})

VULNERABLE_ROAD_USERS: Final[frozenset[str]] = frozenset({
    "person",
    "bicycle",
    "motorcycle",
})

POWERED_TWO_WHEELERS: Final[frozenset[str]] = frozenset({
    "motorcycle",
})

OBSTRUCTION_CLASSES: Final[frozenset[str]] = frozenset({
    "bus",
    "truck",
    "car",
})

# Class BGR colors for OpenCV visualization
CLASS_COLORS_BGR: Final[dict[str, tuple[int, int, int]]] = {
    "person": (60, 220, 120),
    "bicycle": (255, 200, 60),
    "motorcycle": (0, 165, 255),
    "car": (220, 180, 100),
    "bus": (200, 100, 220),
    "truck": (180, 100, 180),
}

# Illustrative normalized zone defaults (x1, y1, x2, y2 in [0, 1])
# Users MUST adjust these for their specific camera angle and scene.
DEFAULT_OBSTRUCTION_ZONE: Final[tuple[float, float, float, float]] = (0.10, 0.25, 0.38, 0.80)
DEFAULT_HIDDEN_ZONE: Final[tuple[float, float, float, float]] = (0.30, 0.30, 0.55, 0.82)
DEFAULT_CONFLICT_ZONE: Final[tuple[float, float, float, float]] = (0.38, 0.52, 0.78, 0.95)

# Event categories and review statuses
EVENT_CATEGORIES: Final[tuple[str, ...]] = (
    "HARP_OCCLUSION_CANDIDATE",
    "NEAR_MISS_INTERACTION",
    "CONFLICT_ZONE_PROXIMITY",
)

REVIEW_STATUSES: Final[tuple[str, ...]] = (
    "Pending Review",
    "Confirmed Candidate",
    "False Alert",
    "Needs Further Review",
)

# Risk level labels (standardized across HARP and ROAD MEMORY)
RISK_INSUFFICIENT: Final[str] = "INSUFFICIENT EVIDENCE"
RISK_LOW: Final[str] = "LOW CANDIDATE RISK"
RISK_MODERATE: Final[str] = "MODERATE CANDIDATE RISK"
RISK_ELEVATED: Final[str] = "ELEVATED CANDIDATE RISK"


@dataclass(frozen=True)
class ThresholdConfig:
    """Configurable thresholds for HARP, Near-Miss AI, and event deduplication."""

    # HARP score bands (transparent rule-based index in [0, 1], NOT collision probability)
    harp_moderate_score: float = 0.38
    harp_elevated_score: float = 0.62
    harp_min_speed_norm_per_s: float = 0.02
    harp_near_conflict_margin: float = 0.14
    harp_obstruction_iou_threshold: float = 0.12
    harp_eta_alert_s: float = 3.0

    # Near-Miss AI thresholds (non-calibrated screening proxies)
    near_miss_ttc_threshold_s: float = 2.0
    near_miss_pet_threshold_s: float = 2.5
    near_miss_proximity_norm: float = 0.14
    near_miss_min_closing_norm_per_s: float = 0.03
    near_miss_min_track_points: int = 3
    trajectory_max_history: int = 60

    # Event deduplication cooldown in frames
    event_cooldown_frames: int = 20
    near_miss_cooldown_frames: int = 25


DEFAULT_THRESHOLDS: Final[ThresholdConfig] = ThresholdConfig()
