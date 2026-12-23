"""Unit tests for NETRA single-image inference & new dataset helpers (synthetic mocks)."""

from types import SimpleNamespace
import numpy as np
import pytest

from modules.netra.detection import ImageDetectionResult, detect_image
from utils.dataset_utils import (
    find_extracted_frames_for_video,
    load_image_metadata,
    save_image_metadata,
)


class _Scalar:
    def __init__(self, value):
        self._value = value

    def item(self):
        return self._value

    def numel(self):
        return 1


class _Coords:
    def __init__(self, vals):
        self._vals = vals

    def tolist(self):
        return self._vals


class _FakeBox:
    def __init__(self, cls_id, conf, xyxy):
        self.cls = _Scalar(cls_id)
        self.conf = _Scalar(conf)
        self.xyxy = [_Coords(xyxy)]
        self.id = None


class _FakeModel:
    def predict(self, image, conf=0.35, verbose=False):
        return [
            SimpleNamespace(
                names={0: "person", 2: "car", 3: "motorcycle", 5: "bus", 16: "dog"},
                boxes=[
                    _FakeBox(0, 0.91, [10, 20, 60, 120]),
                    _FakeBox(3, 0.82, [80, 40, 150, 110]),
                    _FakeBox(16, 0.95, [200, 10, 240, 50]),  # ignored (not road user)
                ],
            )
        ]


def test_detect_image_with_numpy_array_mock():
    frame = np.zeros((240, 320, 3), dtype=np.uint8)
    result = detect_image(frame, conf=0.35, model=_FakeModel())
    assert isinstance(result, ImageDetectionResult)
    assert len(result.detections) == 2
    assert result.class_counts == {"person": 1, "motorcycle": 1}
    assert result.annotated_bgr.shape == frame.shape
    assert result.width == 320 and result.height == 240


def test_detect_image_invalid_inputs(tmp_path):
    with pytest.raises(FileNotFoundError):
        detect_image(tmp_path / "missing.jpg", model=_FakeModel())
    with pytest.raises(ValueError):
        detect_image(np.zeros((10, 10, 3), dtype=np.uint8), conf=0.0, model=_FakeModel())


def test_image_metadata_roundtrip_and_video_lookup(tmp_path):
    meta_file = tmp_path / "image_metadata.json"
    ext_dir = tmp_path / "extracted_frames"
    ext_dir.mkdir(parents=True)
    img1 = ext_dir / "video1_demo_frame_001.jpg"
    img1.write_bytes(b"placeholder-for-path-test")

    save_image_metadata(
        [
            {
                "filename": "video1_demo_frame_001.jpg",
                "source_video": "demo.mp4",
                "timestamp_s": 1.2,
                "categories": ["extracted_frames", "pedestrians"],
                "origin_type": "extracted_video_frame",
            }
        ],
        metadata_path=meta_file,
    )

    loaded = load_image_metadata(meta_file)
    assert "video1_demo_frame_001.jpg" in loaded
    assert loaded["video1_demo_frame_001.jpg"]["origin_type"] == "extracted_video_frame"

    matches = find_extracted_frames_for_video(
        "demo.mp4",
        extracted_dir=ext_dir,
        metadata_path=meta_file,
    )
    assert matches == [img1]
