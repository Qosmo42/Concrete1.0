"""Video validation, metadata inspection, writer, and overlay utilities."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

import cv2
import numpy as np

from config.settings import SUPPORTED_VIDEO_EXTENSIONS
from utils.logger import get_logger

logger = get_logger(__name__)

NormRect = tuple[float, float, float, float]


@dataclass(frozen=True)
class VideoMetadata:
    """Basic properties read from a video container."""

    path: str
    width: int
    height: int
    fps: float
    frame_count: int
    duration_s: float


def validate_video_path(video_path: str | Path) -> Path:
    """Validate that a video path exists, is a file, and has a supported extension.

    Raises:
        FileNotFoundError: If the video path does not exist.
        ValueError: If the path is not a regular file, empty, or unsupported format.
    """
    path = Path(video_path)
    if not path.exists():
        raise FileNotFoundError(f"Video file not found: {path}")
    if not path.is_file():
        raise ValueError(f"Video path is not a file: {path}")
    if path.stat().st_size == 0:
        raise ValueError(f"Video file is empty (0 bytes): {path}")
    if path.suffix.lower() not in SUPPORTED_VIDEO_EXTENSIONS:
        supported = ", ".join(SUPPORTED_VIDEO_EXTENSIONS)
        raise ValueError(
            f"Unsupported video format '{path.suffix}'. Supported formats: {supported}"
        )
    return path


def get_video_metadata(video_path: str | Path) -> VideoMetadata:
    """Read video metadata using OpenCV and validate that at least one frame decodes."""
    path = validate_video_path(video_path)
    cap = cv2.VideoCapture(str(path))
    if not cap.isOpened():
        raise ValueError(f"OpenCV could not open video file: {path}")

    try:
        width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 0)
        height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 0)
        fps = float(cap.get(cv2.CAP_PROP_FPS) or 0.0)
        frame_count = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)

        # Verify first frame is actually decodable.
        ok, frame = cap.read()
        if not ok or frame is None:
            raise ValueError(f"Video contains no readable frames: {path}")
        if width <= 0 or height <= 0:
            height, width = frame.shape[:2]

        safe_fps = fps if fps > 0 else 25.0
        duration_s = (frame_count / safe_fps) if frame_count > 0 else 0.0
        return VideoMetadata(
            path=str(path),
            width=width,
            height=height,
            fps=safe_fps,
            frame_count=frame_count,
            duration_s=duration_s,
        )
    finally:
        cap.release()


def create_video_writer(
    output_path: str | Path,
    width: int,
    height: int,
    fps: float,
) -> tuple[cv2.VideoWriter, Path]:
    """Create an OpenCV VideoWriter with graceful codec fallback.

    Tries ``mp4v`` first for MP4 output, then ``avc1``, then ``XVID`` (with `.avi`).
    """
    target = Path(output_path)
    target.parent.mkdir(parents=True, exist_ok=True)
    safe_fps = fps if fps and fps > 0 else 20.0
    size = (int(width), int(height))

    candidates: list[tuple[str, Path]] = []
    if target.suffix.lower() == ".mp4":
        candidates.extend([
            ("mp4v", target),
            ("avc1", target),
            ("XVID", target.with_suffix(".avi")),
        ])
    else:
        candidates.extend([
            ("XVID", target),
            ("mp4v", target.with_suffix(".mp4")),
        ])

    for fourcc_code, candidate_path in candidates:
        fourcc = cv2.VideoWriter_fourcc(*fourcc_code)
        writer = cv2.VideoWriter(str(candidate_path), fourcc, safe_fps, size)
        if writer.isOpened():
            logger.info("Opened VideoWriter: %s (codec=%s, fps=%.2f)", candidate_path, fourcc_code, safe_fps)
            return writer, candidate_path
        writer.release()

    raise RuntimeError(
        f"Could not initialize a video writer for {target}. "
        "Check OpenCV codec support in your environment."
    )


def draw_labeled_rect(
    frame: np.ndarray,
    rect_norm: NormRect,
    label: str,
    color_bgr: tuple[int, int, int],
    alpha: float = 0.14,
    thickness: int = 2,
) -> np.ndarray:
    """Draw a semi-transparent normalized rectangle with a crisp label tag."""
    h, w = frame.shape[:2]
    x1 = max(0, min(w - 1, int(rect_norm[0] * w)))
    y1 = max(0, min(h - 1, int(rect_norm[1] * h)))
    x2 = max(0, min(w - 1, int(rect_norm[2] * w)))
    y2 = max(0, min(h - 1, int(rect_norm[3] * h)))

    if x2 <= x1 or y2 <= y1:
        return frame

    overlay = frame.copy()
    cv2.rectangle(overlay, (x1, y1), (x2, y2), color_bgr, -1)
    cv2.addWeighted(overlay, alpha, frame, 1.0 - alpha, 0, dst=frame)
    cv2.rectangle(frame, (x1, y1), (x2, y2), color_bgr, thickness)

    font = cv2.FONT_HERSHEY_SIMPLEX
    scale = 0.48
    (tw, th), baseline = cv2.getTextSize(label, font, scale, 1)
    tag_y1 = max(0, y1 - th - baseline - 6)
    tag_y2 = tag_y1 + th + baseline + 6
    tag_x2 = min(w - 1, x1 + tw + 8)
    cv2.rectangle(frame, (x1, tag_y1), (tag_x2, tag_y2), color_bgr, -1)
    cv2.putText(
        frame,
        label,
        (x1 + 4, tag_y2 - baseline - 2),
        font,
        scale,
        (255, 255, 255),
        1,
        cv2.LINE_AA,
    )
    return frame


def bgr_to_rgb(frame: np.ndarray) -> np.ndarray:
    """Convert an OpenCV BGR image to RGB."""
    return cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
