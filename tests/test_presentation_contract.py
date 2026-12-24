from pathlib import Path

from parkflow.domain.map_definition import build_seed_edges


def test_map_renderer_uses_supported_qgraphicsscene_api():
    source = (Path(__file__).parents[1] / "src/parkflow/presentation/map_view.py").read_text(encoding="utf-8")
    assert "scene.addRoundedRect(" not in source
    assert "parking_outline.addRoundedRect(" in source
    assert "scene.addPath(parking_outline" in source
    assert "QPainterPath" in source


def test_map_source_removes_internal_vertical_bars_and_uses_circular_elevators():
    source = (Path(__file__).parents[1] / "src/parkflow/presentation/map_view.py").read_text(encoding="utf-8")
    assert "for x in (270.0, 950.0)" not in source
    assert "QGraphicsEllipseItem(QRectF(-15, -15, 30, 30))" in source
    assert "scene.addLine(180, 535, 230, 535" not in source
    assert "scene.addLine(1060, 535, 1010, 535" not in source


def test_preview_has_no_elevator_connector_streets_or_extra_side_bay_roads():
    source = (Path(__file__).parents[1] / "scripts/generate_layout_preview.py").read_text(encoding="utf-8")
    assert "for x in (270,950)" not in source
    assert "for x in SIDE_AISLE_X.values()" in source
    assert 'M180 535 H230 M1060 535 H1010' not in source


def test_logical_elevator_connections_remain_for_pedestrian_routing():
    edges = {edge.edge_id: edge for edge in build_seed_edges()}
    assert "ELEVATOR_WEST_ACCESS" in edges
    assert "ELEVATOR_EAST_ACCESS" in edges
    assert edges["ELEVATOR_WEST_ACCESS"].distance > 0
    assert edges["ELEVATOR_EAST_ACCESS"].distance > 0


def test_main_window_advances_by_instruction_steps_and_displays_meters():
    source = (Path(__file__).parents[1] / "src/parkflow/presentation/main_window.py").read_text(encoding="utf-8")
    assert "total_steps = route.step_count" in source
    assert "progress * 100 / total_steps" in source
    assert "map_units_to_meters(route.distance)" in source
    assert "Distância estimada:" in source
    assert "unidades da planta" not in source
