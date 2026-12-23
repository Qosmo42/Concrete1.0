"""HARP Zone Manager – Camera-specific zone definitions, geometry, and visuals.

All zones use normalized image coordinates ``(x1, y1, x2, y2)`` in ``[0, 1]``.
Default presets are illustrative starting templates only and MUST be adjusted
to match each camera's viewpoint and road geometry.
"""

from __future__ import annotations

import base64
import json
import math
from dataclasses import dataclass
from pathlib import Path
from typing import Iterable

import cv2
import numpy as np
import plotly.graph_objects as go

from config.settings import (
    ANNOTATIONS_DIR,
    DEFAULT_CONFLICT_ZONE,
    DEFAULT_HIDDEN_ZONE,
    DEFAULT_OBSTRUCTION_ZONE,
    OBSTRUCTION_CLASSES,
)
from modules.netra.detection import Detection
from utils.video_utils import draw_labeled_rect

NormRect = tuple[float, float, float, float]
ZONES_DIR: Path = ANNOTATIONS_DIR / "zones"


def validate_rect(rect: NormRect, name: str = "zone") -> NormRect:
    """Validate a normalized rectangle ``(x1, y1, x2, y2)``."""
    if len(rect) != 4:
        raise ValueError(f"{name} must contain exactly 4 values (x1, y1, x2, y2).")
    x1, y1, x2, y2 = (float(v) for v in rect)
    if not all(math.isfinite(v) for v in (x1, y1, x2, y2)):
        raise ValueError(f"{name} contains non-finite coordinate values.")
    if not (0.0 <= x1 < x2 <= 1.0 and 0.0 <= y1 < y2 <= 1.0):
        raise ValueError(
            f"{name} must satisfy 0 <= x1 < x2 <= 1 and 0 <= y1 < y2 <= 1; got {rect}."
        )
    return (x1, y1, x2, y2)


def parse_rect_string(value: str, name: str = "zone") -> NormRect:
    """Parse a comma-separated normalized rectangle string ``'x1,y1,x2,y2'``."""
    parts = [p.strip() for p in value.split(",") if p.strip() != ""]
    if len(parts) != 4:
        raise ValueError(
            f"{name}: enter four comma-separated numbers between 0 and 1 (x1,y1,x2,y2)."
        )
    try:
        nums = tuple(float(p) for p in parts)
    except ValueError as exc:
        raise ValueError(f"{name}: coordinates must be numeric values.") from exc
    return validate_rect(nums, name=name)  # type: ignore[arg-type]


def point_in_rect(px: float, py: float, rect: NormRect) -> bool:
    """Return True if point ``(px, py)`` lies inside or on the boundary of ``rect``."""
    x1, y1, x2, y2 = rect
    return x1 <= px <= x2 and y1 <= py <= y2


def rect_center(rect: NormRect) -> tuple[float, float]:
    """Return the center point ``(cx, cy)`` of a rectangle."""
    x1, y1, x2, y2 = rect
    return ((x1 + x2) / 2.0, (y1 + y2) / 2.0)


def rect_area(rect: NormRect) -> float:
    """Return the area of a rectangle (0 if degenerate)."""
    x1, y1, x2, y2 = rect
    return max(0.0, x2 - x1) * max(0.0, y2 - y1)


def rect_iou(rect_a: NormRect, rect_b: NormRect) -> float:
    """Compute Intersection-over-Union (IoU) between two rectangles."""
    ax1, ay1, ax2, ay2 = rect_a
    bx1, by1, bx2, by2 = rect_b
    ix1 = max(ax1, bx1)
    iy1 = max(ay1, by1)
    ix2 = min(ax2, bx2)
    iy2 = min(ay2, by2)
    inter = max(0.0, ix2 - ix1) * max(0.0, iy2 - iy1)
    union = rect_area(rect_a) + rect_area(rect_b) - inter
    if union <= 0.0:
        return 0.0
    return inter / union


def point_to_rect_distance(px: float, py: float, rect: NormRect) -> float:
    """Return Euclidean distance from point to rectangle (0 if inside)."""
    x1, y1, x2, y2 = rect
    dx = max(x1 - px, 0.0, px - x2)
    dy = max(y1 - py, 0.0, py - y2)
    return math.hypot(dx, dy)


def expand_rect(rect: NormRect, margin: float) -> NormRect:
    """Expand a normalized rectangle by ``margin``, clamped to ``[0, 1]``."""
    x1, y1, x2, y2 = rect
    return (
        max(0.0, x1 - margin),
        max(0.0, y1 - margin),
        min(1.0, x2 + margin),
        min(1.0, y2 + margin),
    )


def box_norm_rect(det: Detection, frame_width: int, frame_height: int) -> NormRect:
    """Convert a Detection pixel bounding box to normalized coordinates."""
    if frame_width <= 0 or frame_height <= 0:
        raise ValueError("Frame width and height must be positive integers.")
    x1, y1, x2, y2 = det.xyxy
    return (
        max(0.0, min(1.0, x1 / frame_width)),
        max(0.0, min(1.0, y1 / frame_height)),
        max(0.0, min(1.0, x2 / frame_width)),
        max(0.0, min(1.0, y2 / frame_height)),
    )


def box_center_norm(det: Detection, frame_width: int, frame_height: int) -> tuple[float, float]:
    """Return normalized bounding-box center."""
    if frame_width <= 0 or frame_height <= 0:
        raise ValueError("Frame width and height must be positive integers.")
    x1, y1, x2, y2 = det.xyxy
    return ((x1 + x2) / 2.0 / frame_width, (y1 + y2) / 2.0 / frame_height)


def box_bottom_center_norm(
    det: Detection,
    frame_width: int,
    frame_height: int,
) -> tuple[float, float]:
    """Return normalized bottom-center point (ground-contact proxy)."""
    if frame_width <= 0 or frame_height <= 0:
        raise ValueError("Frame width and height must be positive integers.")
    x1, y1, x2, y2 = det.xyxy
    return ((x1 + x2) / 2.0 / frame_width, y2 / frame_height)


@dataclass(frozen=True)
class ZoneConfig:
    """Camera-specific HARP zone configuration."""

    zone_id: str = "cam_01_default"
    obstruction_zone: NormRect = DEFAULT_OBSTRUCTION_ZONE
    hidden_zone: NormRect = DEFAULT_HIDDEN_ZONE
    conflict_zone: NormRect = DEFAULT_CONFLICT_ZONE
    description: str = "Illustrative default zone layout — adjust for your video."
    is_manual: bool = True

    def validate(self) -> ZoneConfig:
        """Validate all three rectangles and return self."""
        validate_rect(self.obstruction_zone, name="Obstruction zone")
        validate_rect(self.hidden_zone, name="Hidden candidate zone")
        validate_rect(self.conflict_zone, name="Conflict zone")
        return self


ZONE_PRESETS: dict[str, ZoneConfig] = {
    "Left Bus-Stop Occlusion (Illustrative)": ZoneConfig(
        zone_id="preset_bus_left",
        obstruction_zone=(0.08, 0.25, 0.36, 0.80),
        hidden_zone=(0.30, 0.32, 0.54, 0.82),
        conflict_zone=(0.36, 0.52, 0.78, 0.95),
        description="Illustrative preset for a stopped bus on the left blocking roadside emergence.",
    ),
    "Right Parked-Vehicle Occlusion (Illustrative)": ZoneConfig(
        zone_id="preset_parked_right",
        obstruction_zone=(0.64, 0.30, 0.94, 0.82),
        hidden_zone=(0.46, 0.36, 0.70, 0.82),
        conflict_zone=(0.24, 0.52, 0.64, 0.95),
        description="Illustrative preset for a parked car/van on the right side of the carriageway.",
    ),
    "Center Median Blind Gap (Illustrative)": ZoneConfig(
        zone_id="preset_median_gap",
        obstruction_zone=(0.38, 0.28, 0.62, 0.72),
        hidden_zone=(0.32, 0.42, 0.68, 0.80),
        conflict_zone=(0.20, 0.56, 0.82, 0.95),
        description="Illustrative preset for pedestrians possibly emerging from a central obstruction.",
    ),
}


@dataclass(frozen=True)
class ObstructionMatch:
    """Record of a visible vehicle acting as supporting obstruction evidence."""

    class_name: str
    confidence: float
    track_id: int | None
    iou_with_zone: float
    bbox_norm: NormRect


def detect_visible_obstructions(
    detections: Iterable[Detection],
    frame_width: int,
    frame_height: int,
    obstruction_zone: NormRect,
    iou_threshold: float = 0.12,
    obstruction_classes: frozenset[str] = OBSTRUCTION_CLASSES,
) -> list[ObstructionMatch]:
    """Find visible buses, trucks, or cars overlapping the configured obstruction zone.

    This provides *supporting* evidence that an opaque obstacle is currently present,
    not proof that a hidden person stands behind it.
    """
    matches: list[ObstructionMatch] = []
    for det in detections:
        if det.class_name not in obstruction_classes:
            continue
        bbox_n = box_norm_rect(det, frame_width, frame_height)
        iou = rect_iou(bbox_n, obstruction_zone)
        cx, cy = box_center_norm(det, frame_width, frame_height)
        if iou >= iou_threshold or point_in_rect(cx, cy, obstruction_zone):
            matches.append(
                ObstructionMatch(
                    class_name=det.class_name,
                    confidence=det.confidence,
                    track_id=det.track_id,
                    iou_with_zone=iou,
                    bbox_norm=bbox_n,
                )
            )
    matches.sort(key=lambda m: m.iou_with_zone, reverse=True)
    return matches


def draw_harp_zones(
    frame: np.ndarray,
    zone_config: ZoneConfig,
    risk_level: str | None = None,
) -> np.ndarray:
    """Overlay obstruction, hidden candidate, and conflict zones onto a BGR frame."""
    draw_labeled_rect(frame, zone_config.obstruction_zone, "OBSTRUCTION ZONE", (200, 90, 210), alpha=0.12)
    draw_labeled_rect(frame, zone_config.hidden_zone, "HIDDEN CANDIDATE ZONE", (0, 185, 255), alpha=0.15)
    conflict_color = (40, 70, 235) if risk_level and "ELEVATED" in risk_level else (0, 120, 255)
    draw_labeled_rect(frame, zone_config.conflict_zone, "CONFLICT ZONE", conflict_color, alpha=0.16)
    return frame


def build_zone_diagram_figure(
    zone_config: ZoneConfig,
    detections: Iterable[Detection] = (),
    frame_width: int = 1280,
    frame_height: int = 720,
    title: str = "HARP Configured Zone Geometry (Normalized Frame Space)",
    background_rgb: np.ndarray | None = None,
    trajectories: list[dict[str, object]] | None = None,
) -> go.Figure:
    """Build an interactive Plotly schematic of configured HARP zones, detections, and trajectories.

    If ``background_rgb`` is provided, the actual camera frame is rendered beneath the
    normalized purple/amber/red zone overlays so judges can verify geometry visually.
    """
    fig = go.Figure()

    if background_rgb is not None and background_rgb.size > 0:
        bgr_img = cv2.cvtColor(background_rgb, cv2.COLOR_RGB2BGR)
        ok_enc, buf = cv2.imencode(".jpg", bgr_img, [int(cv2.IMWRITE_JPEG_QUALITY), 85])
        if ok_enc:
            encoded = base64.b64encode(buf.tobytes()).decode("ascii")
            fig.add_layout_image(
                dict(
                    source=f"data:image/jpeg;base64,{encoded}",
                    xref="x",
                    yref="y",
                    x=0.0,
                    y=0.0,
                    sizex=1.0,
                    sizey=1.0,
                    sizing="stretch",
                    opacity=0.82,
                    layer="below",
                )
            )

    zone_specs = [
        (zone_config.obstruction_zone, "Obstruction Zone", "rgba(168, 85, 247, 0.24)", "#A855F7"),
        (zone_config.hidden_zone, "Hidden Candidate Zone", "rgba(245, 158, 11, 0.22)", "#F59E0B"),
        (zone_config.conflict_zone, "Conflict Zone", "rgba(239, 68, 68, 0.22)", "#EF4444"),
    ]

    for rect, label, fill, line_color in zone_specs:
        x1, y1, x2, y2 = rect
        fig.add_shape(
            type="rect",
            x0=x1,
            y0=y1,
            x1=x2,
            y1=y2,
            fillcolor=fill,
            line=dict(color=line_color, width=2.4),
        )
        fig.add_annotation(
            x=(x1 + x2) / 2,
            y=min(0.97, y1 + 0.045),
            text=f"<b>{label}</b>",
            showarrow=False,
            font=dict(color=line_color, size=11),
            bgcolor="rgba(11, 18, 32, 0.78)",
            borderpad=3,
        )

    # Optional tracked trajectory overlays (normalized image space).
    if trajectories:
        grouped: dict[str, tuple[list[float], list[float]]] = {}
        for pt in trajectories:
            key = f"{pt.get('class_name', 'obj')} #{pt.get('track_id', '?')}"
            xs_t, ys_t = grouped.setdefault(key, ([], []))
            xs_t.append(float(pt.get("x_norm", 0.0)))
            ys_t.append(float(pt.get("y_norm", 0.0)))
        for label_t, (xs_t, ys_t) in list(grouped.items())[:12]:
            if len(xs_t) >= 2:
                fig.add_trace(
                    go.Scatter(
                        x=xs_t,
                        y=ys_t,
                        mode="lines",
                        line=dict(width=2, dash="dot"),
                        opacity=0.85,
                        name=f"Path {label_t}",
                    )
                )

    xs: list[float] = []
    ys: list[float] = []
    texts: list[str] = []
    colors: list[str] = []
    color_map = {
        "person": "#14B8A6",
        "bicycle": "#38BDF8",
        "motorcycle": "#F59E0B",
        "car": "#94A3B8",
        "bus": "#A855F7",
        "truck": "#C084FC",
    }

    for det in detections:
        cx, cy = box_center_norm(det, frame_width, frame_height)
        xs.append(cx)
        ys.append(cy)
        tid = f" #{det.track_id}" if det.track_id is not None else ""
        texts.append(f"{det.class_name}{tid} ({det.confidence:.2f})")
        colors.append(color_map.get(det.class_name, "#22D3EE"))

    if xs:
        fig.add_trace(
            go.Scatter(
                x=xs,
                y=ys,
                mode="markers+text",
                text=texts,
                textposition="top center",
                marker=dict(size=12, color=colors, line=dict(width=1.5, color="#0B1220")),
                textfont=dict(color="#F1F5F9", size=11),
                name="Detected Road Users",
            )
        )

    fig.update_layout(
        title=dict(text=title, font=dict(color="#F1F5F9", size=14)),
        paper_bgcolor="rgba(0,0,0,0)",
        plot_bgcolor="#121D2E",
        font=dict(color="#CBD5E1"),
        xaxis=dict(
            title="Normalized X (0 = left, 1 = right)",
            range=[0, 1],
            constrain="domain",
            gridcolor="rgba(148, 163, 184, 0.14)",
            zerolinecolor="rgba(148, 163, 184, 0.25)",
        ),
        yaxis=dict(
            title="Normalized Y (0 = top, 1 = bottom)",
            range=[1, 0],
            scaleanchor="x",
            scaleratio=1,
            gridcolor="rgba(148, 163, 184, 0.14)",
            zerolinecolor="rgba(148, 163, 184, 0.25)",
        ),
        height=450,
        margin=dict(l=42, r=20, t=50, b=42),
        template="plotly_dark",
        showlegend=bool(xs or trajectories),
    )
    return fig


def _safe_zone_filename(zone_id: str) -> str:
    cleaned = "".join(ch if ch.isalnum() or ch in ("-", "_") else "_" for ch in zone_id.strip())
    return (cleaned or "default_zone") + ".json"


def save_camera_zone_config(
    zone_config: ZoneConfig,
    zones_dir: Path | str = ZONES_DIR,
) -> Path:
    """Validate and save a camera-specific HARP zone config as JSON."""
    zone_config.validate()
    target_dir = Path(zones_dir)
    target_dir.mkdir(parents=True, exist_ok=True)
    path = target_dir / _safe_zone_filename(zone_config.zone_id)
    payload = {
        "zone_id": zone_config.zone_id,
        "obstruction_zone": list(zone_config.obstruction_zone),
        "hidden_zone": list(zone_config.hidden_zone),
        "conflict_zone": list(zone_config.conflict_zone),
        "description": zone_config.description,
        "is_manual": zone_config.is_manual,
    }
    path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    return path


def load_camera_zone_config(
    zone_id_or_path: str | Path,
    zones_dir: Path | str = ZONES_DIR,
) -> ZoneConfig:
    """Load and validate a saved camera-specific HARP zone JSON config."""
    candidate = Path(zone_id_or_path)
    if candidate.suffix.lower() == ".json" and candidate.exists():
        path = candidate
    else:
        path = Path(zones_dir) / _safe_zone_filename(str(zone_id_or_path))
    if not path.exists():
        raise FileNotFoundError(f"Saved zone configuration not found: {path.name}")

    payload = json.loads(path.read_text(encoding="utf-8"))
    cfg = ZoneConfig(
        zone_id=str(payload.get("zone_id", path.stem)),
        obstruction_zone=tuple(float(v) for v in payload["obstruction_zone"]),  # type: ignore[arg-type]
        hidden_zone=tuple(float(v) for v in payload["hidden_zone"]),  # type: ignore[arg-type]
        conflict_zone=tuple(float(v) for v in payload["conflict_zone"]),  # type: ignore[arg-type]
        description=str(payload.get("description", "Loaded camera-specific zone config.")),
        is_manual=bool(payload.get("is_manual", True)),
    )
    return cfg.validate()


def list_saved_zone_configs(zones_dir: Path | str = ZONES_DIR) -> list[str]:
    """Return sorted list of saved camera zone IDs (without .json extension)."""
    target_dir = Path(zones_dir)
    if not target_dir.exists():
        return []
    return sorted(p.stem for p in target_dir.glob("*.json") if p.is_file())
