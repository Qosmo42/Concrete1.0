"""Pipeline helper, video validation, and error-handling tests."""

import pytest

from modules.netra.detection import clamp_xyxy, load_yolo_model
from utils.video_utils import validate_video_path


def test_validate_video_path_missing(tmp_path):
    with pytest.raises(FileNotFoundError):
        validate_video_path(tmp_path / "does_not_exist.mp4")


def test_validate_video_path_unsupported_extension(tmp_path):
    bad = tmp_path / "notes.txt"
    bad.write_text("not a video", encoding="utf-8")
    with pytest.raises(ValueError, match="Unsupported video format"):
        validate_video_path(bad)


def test_validate_video_path_empty_file(tmp_path):
    empty = tmp_path / "empty.mp4"
    empty.write_bytes(b"")
    with pytest.raises(ValueError, match="empty"):
        validate_video_path(empty)


def test_clamp_xyxy():
    assert clamp_xyxy((-10, -5, 1500, 900), width=1280, height=720) == (0, 0, 1280, 720)


def test_load_yolo_model_empty_name():
    with pytest.raises(ValueError):
        load_yolo_model("   ")


def test_load_yolo_model_missing_absolute_path(tmp_path):
    missing_pt = tmp_path / "missing_weights.pt"
    with pytest.raises(FileNotFoundError):
        load_yolo_model(str(missing_pt))
