"""Contratos de interação da planta sem depender de instalação do Qt."""
from pathlib import Path

from parkflow.domain.map_definition import build_seed_edges

ROOT = Path(__file__).parents[1]
SOURCE = ROOT / "src/parkflow/presentation/map_view.py"


def test_elevator_access_streets_are_not_drawn_in_map_or_preview():
    map_source = SOURCE.read_text(encoding="utf-8")
    preview_source = (ROOT / "scripts/generate_layout_preview.py").read_text(encoding="utf-8")

    assert "scene.addLine(180, 535, 230, 535" not in map_source
    assert "scene.addLine(1060, 535, 1010, 535" not in map_source
    assert 'M180 535 H230 M1060 535 H1010' not in preview_source


def test_elevators_remain_connected_in_pedestrian_graph_without_visible_streets():
    edges = {edge.edge_id: edge for edge in build_seed_edges()}
    assert "ELEVATOR_WEST_ACCESS" in edges
    assert "ELEVATOR_EAST_ACCESS" in edges
    assert not edges["ELEVATOR_WEST_ACCESS"].blocked
    assert not edges["ELEVATOR_EAST_ACCESS"].blocked


def test_every_graphic_item_has_native_mouse_and_selection_disabled():
    source = SOURCE.read_text(encoding="utf-8")
    configure = source.split("def _configure_scene_interaction", 1)[1].split("def _interactive_target_at", 1)[0]
    assert "for item in scene.items()" in configure
    assert "item.setAcceptedMouseButtons(Qt.MouseButton.NoButton)" in configure
    assert "ItemIsSelectable, False" in configure
    assert "ItemIsMovable, False" in configure
    assert "ItemIsFocusable, False" in configure


def test_only_topmost_visual_item_can_resolve_to_an_interactive_target():
    source = SOURCE.read_text(encoding="utf-8")
    resolver = source.split("def _interactive_target_at", 1)[1].split("def _begin_pan", 1)[0]
    assert "hits = self.items(viewport_pos)" in resolver
    assert "if not hits:" in resolver
    assert "return resolve_interactive_target(hits[0])" in resolver
    assert "for hit in hits" not in resolver
    policy = (ROOT / "src/parkflow/presentation/interaction_policy.py").read_text(encoding="utf-8")
    assert "while current is not None" in policy
    assert "current = current.parentItem()" in policy


def test_all_mouse_events_are_consumed_before_default_qgraphicsview_dispatch():
    source = SOURCE.read_text(encoding="utf-8")
    viewport = source.split("def viewportEvent", 1)[1].split("def _handle_mouse_press", 1)[0]
    assert "QEvent.Type.MouseButtonPress" in viewport
    assert "QEvent.Type.MouseMove" in viewport
    assert "QEvent.Type.MouseButtonRelease" in viewport
    assert "QEvent.Type.MouseButtonDblClick" in viewport
    assert "return True" in viewport
    assert "super().viewportEvent(event)" in viewport
    assert "super().mousePressEvent(event)" not in source
    assert "super().mouseReleaseEvent(event)" not in source
    assert "super().mouseDoubleClickEvent(event)" not in source
    assert "ScrollHandDrag" not in source
    assert "QGraphicsView.DragMode.NoDrag" in source


def test_non_target_click_does_not_search_underlying_items_or_rebuild_scene():
    source = SOURCE.read_text(encoding="utf-8")
    handler = source.split("def _handle_mouse_press", 1)[1].split("def _handle_mouse_move", 1)[0]
    assert "target = self._interactive_target_at(position)" in handler
    assert "if target is not None:" in handler
    assert "self._begin_pan(button, position)" in handler
    assert "self.spot_clicked.emit(value)" in handler
    assert "self.node_clicked.emit(value)" in handler
    assert "self.refresh_map" not in handler


def test_panning_is_custom_and_does_not_delegate_clicks_to_scene():
    source = SOURCE.read_text(encoding="utf-8")
    move_handler = source.split("def _handle_mouse_move", 1)[1].split("def _handle_mouse_release", 1)[0]
    assert "self.horizontalScrollBar().setValue" in move_handler
    assert "self.verticalScrollBar().setValue" in move_handler
    assert "delta_from_start.manhattanLength() >= 8" in move_handler
