"""NETRA – Computer Vision and Road User Detection & Tracking.

Uses pretrained Ultralytics YOLO weights with optional ByteTrack tracking.
Does NOT train a custom model from scratch.

License note:
    Ultralytics YOLO models are distributed under AGPL-3.0 (or commercial license).
    Verify compliance before commercial or closed-source deployment.
"""

from __future__ import annotations

import time
from collections import Counter
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Iterator

import cv2
import numpy as np

from config.settings import (
    CLASS_COLORS_BGR,
    DEFAULT_CONFIDENCE,
    DEFAULT_MODEL_NAME,
    DEFAULT_TRACKER,
    ROAD_USER_CLASSES,
)
from utils.logger import get_logger
from utils.video_utils import VideoMetadata, create_video_writer, get_video_metadata

logger = get_logger(__name__)

MODEL_ATTRIBUTION = (
    "Pretrained Ultralytics YOLO (e.g., yolo11n.pt) trained on MS COCO "
    "(80 classes; DRISHTI filters to person, bicycle, motorcycle, car, bus, truck). "
    "Ultralytics license: AGPL-3.0 / Enterprise."
)


@dataclass
class Detection:
    """Single detected road user or obstacle in pixel coordinates."""

    class_name: str
    confidence: float
    xyxy: tuple[int, int, int, int]
    track_id: int | None = None

    @property
    def center(self) -> tuple[float, float]:
        x1, y1, x2, y2 = self.xyxy
        return ((x1 + x2) / 2.0, (y1 + y2) / 2.0)

    @property
    def bottom_center(self) -> tuple[float, float]:
        """Ground-contact proxy point (bottom center of bounding box)."""
        x1, y1, x2, y2 = self.xyxy
        return ((x1 + x2) / 2.0, float(y2))


@dataclass
class FramePacket:
    """Structured per-frame output produced by NETRA."""

    frame_index: int
    timestamp_s: float
    frame_bgr: np.ndarray
    detections: list[Detection]
    processing_fps: float
    class_counts: dict[str, int] = field(default_factory=dict)


@dataclass
class ImageDetectionResult:
    """Structured output produced by NETRA single-image inference."""

    image_bgr: np.ndarray
    annotated_bgr: np.ndarray
    detections: list[Detection]
    class_counts: dict[str, int]
    inference_ms: float
    width: int
    height: int


def load_yolo_model(model_name: str = DEFAULT_MODEL_NAME) -> Any:
    """Load an Ultralytics YOLO model with clear, actionable error messages."""
    clean_name = (model_name or "").strip()
    if not clean_name:
        raise ValueError("Model name or weights path cannot be empty.")

    try:
        from ultralytics import YOLO
    except ImportError as exc:
        raise RuntimeError(
            "Ultralytics is not installed in the active environment. "
            "Install dependencies with: pip install -r requirements.txt"
        ) from exc

    candidate_path = Path(clean_name)
    if candidate_path.is_absolute() and not candidate_path.exists():
        raise FileNotFoundError(
            f"YOLO weights file not found at specified path: {candidate_path}"
        )

    try:
        logger.info("Loading YOLO model: %s", clean_name)
        return YOLO(clean_name)
    except Exception as exc:
        raise RuntimeError(
            f"Failed to load YOLO weights '{clean_name}'. "
            "If using pretrained weights on first run, verify internet connectivity "
            "or place the .pt file in the project root directory. "
            f"Original error: {exc}"
        ) from exc


def clamp_xyxy(
    coords: tuple[float, float, float, float],
    width: int,
    height: int,
) -> tuple[int, int, int, int]:
    """Clamp bounding box coordinates to valid frame dimensions."""
    x1, y1, x2, y2 = coords
    ix1 = max(0, min(width - 1, int(round(x1))))
    iy1 = max(0, min(height - 1, int(round(y1))))
    ix2 = max(ix1 + 1, min(width, int(round(x2))))
    iy2 = max(iy1 + 1, min(height, int(round(y2))))
    return (ix1, iy1, ix2, iy2)


def annotate_detections(
    frame: np.ndarray,
    detections: list[Detection],
    frame_index: int | None = None,
    fps: float | None = None,
) -> np.ndarray:
    """Render bounding boxes, class labels, confidence scores, and tracking IDs."""
    annotated = frame.copy()
    h, w = annotated.shape[:2]

    for det in detections:
        x1, y1, x2, y2 = det.xyxy
        color = CLASS_COLORS_BGR.get(det.class_name, (40, 210, 90))
        label = f"{det.class_name} {det.confidence:.2f}"
        if det.track_id is not None:
            label += f" #{det.track_id}"

        cv2.rectangle(annotated, (x1, y1), (x2, y2), color, 2)
        font = cv2.FONT_HERSHEY_SIMPLEX
        scale = 0.48
        (tw, th), baseline = cv2.getTextSize(label, font, scale, 1)
        ty1 = max(0, y1 - th - baseline - 6)
        ty2 = min(h - 1, ty1 + th + baseline + 6)
        tx2 = min(w - 1, x1 + tw + 6)
        cv2.rectangle(annotated, (x1, ty1), (tx2, ty2), color, -1)
        cv2.putText(
            annotated,
            label,
            (x1 + 3, ty2 - baseline - 2),
            font,
            scale,
            (15, 15, 15),
            1,
            cv2.LINE_AA,
        )

    if frame_index is not None or fps is not None:
        parts = []
        if frame_index is not None:
            parts.append(f"Frame {frame_index}")
        if fps is not None:
            parts.append(f"{fps:.1f} FPS")
        parts.append(f"Objs: {len(detections)}")
        hud = " | ".join(parts)
        cv2.rectangle(annotated, (8, 8), (8 + len(hud) * 8 + 16, 34), (20, 24, 32), -1)
        cv2.putText(
            annotated,
            hud,
            (14, 26),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.52,
            (240, 245, 250),
            1,
            cv2.LINE_AA,
        )

    return annotated


def _extract_detections(
    result: Any,
    width: int,
    height: int,
    allowed_classes: frozenset[str] | set[str],
) -> list[Detection]:
    """Parse an Ultralytics Result object into normalized Detection objects."""
    detections: list[Detection] = []
    if getattr(result, "boxes", None) is None:
        return detections

    names = getattr(result, "names", {}) or {}
    for box in result.boxes:
        cls_id = int(box.cls.item())
        class_name = str(names.get(cls_id, cls_id))
        if class_name not in allowed_classes:
            continue

        raw_coords = tuple(float(v) for v in box.xyxy[0].tolist())
        coords = clamp_xyxy(raw_coords, width, height)

        track_id: int | None = None
        raw_id = getattr(box, "id", None)
        if raw_id is not None:
            try:
                if raw_id.numel() > 0:
                    track_id = int(raw_id.item())
            except Exception:
                track_id = None

        detections.append(
            Detection(
                class_name=class_name,
                confidence=float(box.conf.item()),
                xyxy=coords,
                track_id=track_id,
            )
        )
    return detections


def process_video_stream(
    video_path: str | Path,
    model_name: str = DEFAULT_MODEL_NAME,
    conf: float = DEFAULT_CONFIDENCE,
    use_tracking: bool = True,
    tracker: str = DEFAULT_TRACKER,
    max_frames: int | None = None,
    output_video_path: str | Path | None = None,
    allowed_classes: frozenset[str] | set[str] = ROAD_USER_CLASSES,
    model: Any | None = None,
) -> Iterator[FramePacket]:
    """Stream structured FramePacket outputs from a road video.

    Args:
        video_path: Path to input video.
        model_name: Ultralytics YOLO model identifier or path to `.pt` weights.
        conf: Detection confidence threshold in (0, 1].
        use_tracking: Enable ByteTrack (or configured Ultralytics tracker).
        tracker: Ultralytics tracker configuration file name.
        max_frames: Optional hard limit on number of frames processed.
        output_video_path: Optional path to write the annotated output video.
        allowed_classes: Subset of COCO class names to keep.
        model: Optional preloaded YOLO model instance (useful for caching/testing).

    Yields:
        FramePacket with frame index, timestamp, annotated BGR frame, detections,
        processing FPS, and per-class counts.
    """
    if not (0.0 < conf <= 1.0):
        raise ValueError(f"Confidence threshold must be in (0, 1], got {conf}.")

    meta: VideoMetadata = get_video_metadata(video_path)
    yolo_model = model if model is not None else load_yolo_model(model_name)

    cap = cv2.VideoCapture(str(meta.path))
    if not cap.isOpened():
        raise RuntimeError(f"Could not open video for processing: {meta.path}")

    writer: cv2.VideoWriter | None = None
    actual_output_path: Path | None = None
    tracking_warned = False

    try:
        if output_video_path is not None:
            writer, actual_output_path = create_video_writer(
                output_video_path, meta.width, meta.height, meta.fps
            )

        frame_index = 0
        while True:
            if max_frames is not None and frame_index >= int(max_frames):
                break

            ok, frame = cap.read()
            if not ok or frame is None:
                break

            frame_index += 1
            h, w = frame.shape[:2]
            start = time.perf_counter()

            if use_tracking:
                try:
                    results = yolo_model.track(
                        frame,
                        persist=True,
                        conf=conf,
                        tracker=tracker,
                        verbose=False,
                    )
                except Exception as exc:
                    if not tracking_warned:
                        logger.warning(
                            "Tracking (%s) failed; falling back to detection-only mode. Error: %s",
                            tracker,
                            exc,
                        )
                        tracking_warned = True
                    results = yolo_model.predict(frame, conf=conf, verbose=False)
            else:
                results = yolo_model.predict(frame, conf=conf, verbose=False)

            detections = _extract_detections(results[0], w, h, allowed_classes)
            elapsed = max(time.perf_counter() - start, 1e-6)
            fps_estimate = 1.0 / elapsed

            annotated = annotate_detections(frame, detections, frame_index=frame_index, fps=fps_estimate)
            if writer is not None:
                writer.write(annotated)

            class_counts = dict(Counter(d.class_name for d in detections))
            timestamp_s = (frame_index - 1) / meta.fps if meta.fps > 0 else 0.0

            yield FramePacket(
                frame_index=frame_index,
                timestamp_s=timestamp_s,
                frame_bgr=annotated,
                detections=detections,
                processing_fps=fps_estimate,
                class_counts=class_counts,
            )
    finally:
        cap.release()
        if writer is not None:
            writer.release()
            if actual_output_path is not None:
                logger.info("Saved annotated video: %s", actual_output_path)


def detect_image(
    image_input: str | Path | np.ndarray,
    model_name: str = DEFAULT_MODEL_NAME,
    conf: float = DEFAULT_CONFIDENCE,
    allowed_classes: frozenset[str] | set[str] = ROAD_USER_CLASSES,
    model: Any | None = None,
) -> ImageDetectionResult:
    """Run NETRA YOLO object detection on a single image path or BGR NumPy array.

    Reuses the exact same model loading, class filtering, bounding-box clamping,
    and annotation helpers as video processing.
    """
    if not (0.0 < conf <= 1.0):
        raise ValueError(f"Confidence threshold must be in (0, 1], got {conf}.")

    if isinstance(image_input, (str, Path)):
        img_path = Path(image_input)
        if not img_path.exists():
            raise FileNotFoundError(f"Image file not found: {img_path}")
        if not img_path.is_file():
            raise ValueError(f"Image path is not a file: {img_path}")
        image_bgr = cv2.imread(str(img_path))
        if image_bgr is None or image_bgr.size == 0:
            raise ValueError(f"Could not decode image file: {img_path}")
    elif isinstance(image_input, np.ndarray):
        if image_input.size == 0 or image_input.ndim < 2:
            raise ValueError("Input image array is empty or invalid.")
        image_bgr = image_input.copy()
    else:
        raise TypeError("image_input must be a file path (str/Path) or a BGR NumPy array.")

    h, w = image_bgr.shape[:2]
    yolo_model = model if model is not None else load_yolo_model(model_name)

    start = time.perf_counter()
    results = yolo_model.predict(image_bgr, conf=conf, verbose=False)
    detections = _extract_detections(results[0], w, h, allowed_classes)
    inference_ms = (time.perf_counter() - start) * 1000.0

    annotated = annotate_detections(image_bgr, detections)
    class_counts = dict(Counter(d.class_name for d in detections))

    return ImageDetectionResult(
        image_bgr=image_bgr,
        annotated_bgr=annotated,
        detections=detections,
        class_counts=class_counts,
        inference_ms=inference_ms,
        width=w,
        height=h,
    )


def analyze_video(
    video_path: str | Path,
    model_name: str = DEFAULT_MODEL_NAME,
    conf: float = DEFAULT_CONFIDENCE,
    use_tracking: bool = True,
) -> Iterator[tuple[np.ndarray, list[Detection], float]]:
    """Backward-compatible wrapper yielding ``(annotated_frame, detections, fps)``."""
    for packet in process_video_stream(
        video_path=video_path,
        model_name=model_name,
        conf=conf,
        use_tracking=use_tracking,
    ):
        yield packet.frame_bgr, packet.detections, packet.processing_fps
