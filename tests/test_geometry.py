"""Geometry and zone validation unit tests (synthetic inputs)."""

import math
import pytest

from modules.harp.zone_manager import (
    ZoneConfig,
    box_bottom_center_norm,
    box_center_norm,
    box_norm_rect,
    expand_rect,
    list_saved_zone_configs,
    load_camera_zone_config,
    parse_rect_string,
    point_in_rect,
    point_to_rect_distance,
    rect_area,
    rect_center,
    rect_iou,
    save_camera_zone_config,
    validate_rect,
)
from modules.netra.detection import Detection


def test_point_inside():
    assert point_in_rect(0.5, 0.5, (0.2, 0.2, 0.8, 0.8))


def test_point_outside():
    assert not point_in_rect(0.1, 0.5, (0.2, 0.2, 0.8, 0.8))


def test_point_on_boundary():
    assert point_in_rect(0.2, 0.8, (0.2, 0.2, 0.8, 0.8))


def test_validate_rect_valid_and_invalid():
    assert validate_rect((0.1, 0.2, 0.8, 0.9)) == (0.1, 0.2, 0.8, 0.9)
    with pytest.raises(ValueError):
        validate_rect((0.8, 0.2, 0.1, 0.9))
    with pytest.raises(ValueError):
        validate_rect((-0.1, 0.2, 0.5, 0.5))
    with pytest.raises(ValueError):
        validate_rect((0.1, 0.2, 1.2, 0.9))


def test_parse_rect_string():
    assert parse_rect_string("0.1, 0.2, 0.5, 0.8") == (0.1, 0.2, 0.5, 0.8)
    with pytest.raises(ValueError):
        parse_rect_string("0.1, 0.2, 0.5")
    with pytest.raises(ValueError):
        parse_rect_string("a, b, c, d")


def test_rect_iou_and_area():
    assert math.isclose(rect_area((0.0, 0.0, 0.5, 0.5)), 0.25)
    assert math.isclose(rect_iou((0.0, 0.0, 0.5, 0.5), (0.0, 0.0, 0.5, 0.5)), 1.0)
    assert math.isclose(rect_iou((0.0, 0.0, 0.2, 0.2), (0.5, 0.5, 0.8, 0.8)), 0.0)
    assert math.isclose(rect_iou((0.0, 0.0, 0.5, 0.5), (0.25, 0.0, 0.75, 0.5)), 1.0 / 3.0, rel_tol=1e-6)


def test_point_to_rect_distance():
    rect = (0.2, 0.2, 0.6, 0.6)
    assert math.isclose(point_to_rect_distance(0.4, 0.4, rect), 0.0)
    assert math.isclose(point_to_rect_distance(0.1, 0.4, rect), 0.1)
    assert math.isclose(point_to_rect_distance(0.6, 0.9, rect), 0.3)


def test_expand_rect_clamped():
    expanded = expand_rect((0.05, 0.1, 0.95, 0.9), 0.2)
    assert expanded == (0.0, 0.0, 1.0, 1.0)


def test_rect_center_and_box_helpers():
    assert rect_center((0.2, 0.2, 0.6, 0.8)) == (0.4, 0.5)
    det = Detection(class_name="motorcycle", confidence=0.8, xyxy=(100, 200, 300, 400), track_id=1)
    assert box_norm_rect(det, 1000, 500) == (0.1, 0.4, 0.3, 0.8)
    assert box_center_norm(det, 1000, 500) == (0.2, 0.6)
    assert box_bottom_center_norm(det, 1000, 500) == (0.2, 0.8)


def test_save_load_list_camera_zone_config(tmp_path):
    cfg = ZoneConfig(
        zone_id="cam_bus_stop_demo",
        obstruction_zone=(0.10, 0.20, 0.35, 0.80),
        hidden_zone=(0.30, 0.30, 0.52, 0.82),
        conflict_zone=(0.40, 0.52, 0.78, 0.94),
        description="Test camera layout",
        is_manual=True,
    )
    saved_path = save_camera_zone_config(cfg, zones_dir=tmp_path)
    assert saved_path.exists()
    assert "cam_bus_stop_demo" in list_saved_zone_configs(zones_dir=tmp_path)

    loaded = load_camera_zone_config("cam_bus_stop_demo", zones_dir=tmp_path)
    assert loaded.zone_id == cfg.zone_id
    assert loaded.obstruction_zone == cfg.obstruction_zone
    assert loaded.hidden_zone == cfg.hidden_zone
    assert loaded.conflict_zone == cfg.conflict_zone


def test_build_zone_diagram_with_background_and_trajectories():
    import numpy as np
    from modules.harp.zone_manager import build_zone_diagram_figure

    cfg = ZoneConfig(zone_id="cam_overlay_test")
    bg = np.zeros((180, 320, 3), dtype=np.uint8)
    trajs = [
        {"track_id": 7, "class_name": "motorcycle", "x_norm": 0.2, "y_norm": 0.7},
        {"track_id": 7, "class_name": "motorcycle", "x_norm": 0.5, "y_norm": 0.65},
    ]
    fig = build_zone_diagram_figure(
        zone_config=cfg,
        detections=[Detection("motorcycle", 0.85, (140, 100, 180, 140), track_id=7)],
        frame_width=320,
        frame_height=180,
        background_rgb=bg,
        trajectories=trajs,
    )
    assert len(fig.layout.images) == 1
    assert len(fig.data) >= 2
