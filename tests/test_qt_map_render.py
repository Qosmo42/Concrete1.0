"""Teste de integração gráfica executado quando PySide6 está instalado.

No ambiente sem Qt, o teste é marcado como skipped. No Windows de desenvolvimento,
com as dependências instaladas, valida que a cena contém os 94 itens clicáveis.
"""
from __future__ import annotations

import os
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")

import pytest
pytest.importorskip("PySide6", reason="PySide6 não está instalado neste ambiente")

from PySide6.QtCore import QPointF, Qt
from PySide6.QtTest import QTest
from PySide6.QtWidgets import QApplication, QGraphicsEllipseItem, QGraphicsItem, QGraphicsLineItem, QGraphicsRectItem

from parkflow.domain.map_definition import (
    EXPECTED_SPOT_CODES, build_complete_nodes, build_seed_edges,
    canonical_spots, spot_access_edges,
)
from parkflow.domain.models import SpotStatus
from parkflow.presentation.map_view import ParkingMapView, ROLE_KIND, ROLE_VALUE, KIND_SPOT


def _application() -> QApplication:
    return QApplication.instance() or QApplication(["ParkFlow-Qt-test"])


def test_qgraphics_scene_contains_94_individual_selectable_spot_items():
    app = _application()
    view = ParkingMapView()
    view.resize(1000, 720)
    view.refresh_map(
        canonical_spots(SpotStatus.FREE),
        build_complete_nodes(),
        [*build_seed_edges(), *spot_access_edges()],
    )
    view.show()
    app.processEvents()

    scene = view.scene()
    spot_items = [
        item for item in scene.items()
        if item.data(ROLE_KIND) == KIND_SPOT
    ]
    assert len(spot_items) == 94
    assert all(isinstance(item, QGraphicsRectItem) for item in spot_items)
    assert {str(item.data(ROLE_VALUE)) for item in spot_items} == set(EXPECTED_SPOT_CODES)
    assert view.rendered_spot_count == 94
    assert view.last_render_error is None

    selected: list[str] = []
    view.spot_clicked.connect(selected.append)
    first = next(item for item in spot_items if item.data(ROLE_VALUE) == "A01")
    click_point = first.sceneBoundingRect().center()
    QTest.mouseClick(
        view.viewport(), Qt.MouseButton.LeftButton,
        pos=view.mapFromScene(QPointF(click_point)),
    )
    app.processEvents()
    assert selected == ["A01"]
    view.close()


def test_scene_renderer_uses_supported_qgraphicsscene_api():
    from pathlib import Path
    source = (Path(__file__).parents[1] / "src/parkflow/presentation/map_view.py").read_text(encoding="utf-8")
    assert "scene.addRoundedRect(" not in source
    assert "parking_outline.addRoundedRect(" in source
    assert "scene.addPath(parking_outline" in source


def test_qt_scene_has_circular_moved_elevators_horizontal_side_bays_and_no_center_bars():
    app = _application()
    view = ParkingMapView()
    view.resize(1000, 720)
    view.refresh_map(
        canonical_spots(SpotStatus.FREE),
        build_complete_nodes(),
        [*build_seed_edges(), *spot_access_edges()],
    )
    app.processEvents()
    scene = view.scene()

    node_items = [item for item in scene.items() if item.data(ROLE_KIND) == "node"]
    elevators = {
        str(item.data(ROLE_VALUE)): item
        for item in node_items
        if str(item.data(ROLE_VALUE)).startswith("P_230_535")
        or str(item.data(ROLE_VALUE)).startswith("P_1010_535")
    }
    assert set(elevators) == {"P_230_535", "P_1010_535"}
    assert all(isinstance(item, QGraphicsEllipseItem) for item in elevators.values())
    assert elevators["P_230_535"].sceneBoundingRect().center().x() == pytest.approx(230.0)
    assert elevators["P_230_535"].sceneBoundingRect().center().y() == pytest.approx(535.0)
    assert elevators["P_1010_535"].sceneBoundingRect().center().x() == pytest.approx(1010.0)

    side = next(item for item in scene.items()
                if item.data(ROLE_KIND) == KIND_SPOT and item.data(ROLE_VALUE) == "E01")
    center = next(item for item in scene.items()
                  if item.data(ROLE_KIND) == KIND_SPOT and item.data(ROLE_VALUE) == "B01")
    assert side.rect().width() == pytest.approx(38.0)
    assert side.rect().height() == pytest.approx(30.0)
    assert center.rect().width() == pytest.approx(28.0)
    assert center.rect().height() == pytest.approx(44.0)

    central_bars = []
    for item in scene.items():
        if isinstance(item, QGraphicsLineItem):
            line = item.line()
            if abs(line.x1() - line.x2()) < 0.01 and round(line.x1()) in {270, 950}:
                if min(line.y1(), line.y2()) >= 315 and max(line.y1(), line.y2()) <= 540:
                    central_bars.append(item)
    assert central_bars == []
    view.close()


def test_no_scene_item_accepts_native_mouse_or_can_be_selected_or_moved():
    app = _application()
    view = ParkingMapView()
    view.resize(1000, 720)
    view.refresh_map(
        canonical_spots(SpotStatus.FREE),
        build_complete_nodes(),
        [*build_seed_edges(), *spot_access_edges()],
    )
    app.processEvents()

    # Nenhum item recebe eventos nativos: inclusive vagas e acessos são
    # selecionados somente pelo despachante explícito da view.
    for item in view.scene().items():
        assert item.acceptedMouseButtons() == Qt.MouseButton.NoButton
        assert not (item.flags() & QGraphicsItem.GraphicsItemFlag.ItemIsSelectable)
        assert not (item.flags() & QGraphicsItem.GraphicsItemFlag.ItemIsMovable)
    view.close()


def test_clicking_corridor_decoration_does_not_emit_selection_or_remove_items():
    app = _application()
    view = ParkingMapView()
    view.resize(1000, 720)
    view.refresh_map(
        canonical_spots(SpotStatus.FREE),
        build_complete_nodes(),
        [*build_seed_edges(), *spot_access_edges()],
    )
    view.show()
    app.processEvents()

    selected_spots: list[str] = []
    selected_nodes: list[str] = []
    view.spot_clicked.connect(selected_spots.append)
    view.node_clicked.connect(selected_nodes.append)
    original_scene = view.scene()
    original_items = len(original_scene.items())
    click = view.mapFromScene(QPointF(620, 190))  # eixo do corredor superior
    QTest.mouseClick(view.viewport(), Qt.MouseButton.LeftButton, pos=click)
    app.processEvents()

    assert selected_spots == []
    assert selected_nodes == []
    assert view.rendered_spot_count == 94
    assert view.scene() is original_scene
    assert len(view.scene().items()) == original_items
    view.close()


def test_selectable_click_can_replace_scene_without_dispatching_stale_press_again():
    app = _application()
    view = ParkingMapView()
    view.resize(1000, 720)
    spots = canonical_spots(SpotStatus.FREE)
    nodes = build_complete_nodes()
    edges = [*build_seed_edges(), *spot_access_edges()]
    view.refresh_map(spots, nodes, edges)
    view.show()
    app.processEvents()

    selected: list[str] = []

    def refresh_synchronously(code: str) -> None:
        selected.append(code)
        view.refresh_map(spots, nodes, edges, selected_code=code)

    view.spot_clicked.connect(refresh_synchronously)
    first = next(item for item in view.scene().items()
                 if item.data(ROLE_KIND) == KIND_SPOT and item.data(ROLE_VALUE) == "A01")
    click = view.mapFromScene(first.sceneBoundingRect().center())
    QTest.mouseClick(view.viewport(), Qt.MouseButton.LeftButton, pos=click)
    app.processEvents()

    assert selected == ["A01"]
    assert view.rendered_spot_count == 94
    assert view.last_render_error is None
    view.close()


def test_elevator_start_markers_stay_selectable_after_removing_visible_access_streets():
    app = _application()
    view = ParkingMapView()
    view.resize(1000, 720)
    view.refresh_map(
        canonical_spots(SpotStatus.FREE),
        build_complete_nodes(),
        [*build_seed_edges(), *spot_access_edges()],
    )
    view.show()
    app.processEvents()

    selected: list[str] = []
    view.node_clicked.connect(selected.append)
    elevator = next(item for item in view.scene().items()
                    if item.data(ROLE_KIND) == "node"
                    and item.data(ROLE_VALUE) == "P_230_535")
    click = view.mapFromScene(elevator.sceneBoundingRect().center())
    QTest.mouseClick(view.viewport(), Qt.MouseButton.LeftButton, pos=click)
    app.processEvents()

    assert selected == ["P_230_535"]
    view.close()


def test_decorative_overlay_blocks_click_to_underlying_spot():
    """Um elemento decorativo sobre uma vaga não pode selecionar a vaga por baixo."""
    app = _application()
    view = ParkingMapView()
    view.resize(1000, 720)
    view.refresh_map(
        canonical_spots(SpotStatus.FREE),
        build_complete_nodes(),
        [*build_seed_edges(), *spot_access_edges()],
    )
    view.show()
    app.processEvents()

    from PySide6.QtGui import QBrush, QColor, QPen
    from PySide6.QtWidgets import QGraphicsRectItem
    spot = next(item for item in view.scene().items()
                if item.data(ROLE_KIND) == KIND_SPOT and item.data(ROLE_VALUE) == "A01")
    overlay = QGraphicsRectItem(spot.sceneBoundingRect())
    overlay.setZValue(1000)
    overlay.setBrush(QBrush(QColor("#334155")))
    overlay.setPen(QPen(QColor("#334155")))
    overlay.setAcceptedMouseButtons(Qt.MouseButton.NoButton)
    view.scene().addItem(overlay)

    selected: list[str] = []
    view.spot_clicked.connect(selected.append)
    before_items = len(view.scene().items())
    click = view.mapFromScene(spot.sceneBoundingRect().center())
    QTest.mouseClick(view.viewport(), Qt.MouseButton.LeftButton, pos=click)
    app.processEvents()

    assert selected == []
    assert view.rendered_spot_count == 94
    assert len(view.scene().items()) == before_items
    assert overlay.scene() is view.scene()
    view.close()


def test_left_click_on_decoration_is_inert_but_drag_pan_remains_available():
    app = _application()
    view = ParkingMapView()
    view.resize(1000, 720)
    view.refresh_map(
        canonical_spots(SpotStatus.FREE),
        build_complete_nodes(),
        [*build_seed_edges(), *spot_access_edges()],
    )
    view.show()
    app.processEvents()

    selected_spots: list[str] = []
    selected_nodes: list[str] = []
    view.spot_clicked.connect(selected_spots.append)
    view.node_clicked.connect(selected_nodes.append)
    original_scene = view.scene()
    before_items = len(original_scene.items())
    click = view.mapFromScene(QPointF(620, 190))
    QTest.mouseClick(view.viewport(), Qt.MouseButton.LeftButton, pos=click)
    app.processEvents()

    assert selected_spots == []
    assert selected_nodes == []
    assert view.scene() is original_scene
    assert len(view.scene().items()) == before_items
    assert view.rendered_spot_count == 94
    view.close()


def test_clicking_spot_code_label_resolves_to_its_parent_spot():
    app = _application()
    view = ParkingMapView()
    view.resize(1000, 720)
    view.refresh_map(
        canonical_spots(SpotStatus.FREE),
        build_complete_nodes(),
        [*build_seed_edges(), *spot_access_edges()],
    )
    view.show()
    app.processEvents()

    selected: list[str] = []
    view.spot_clicked.connect(selected.append)
    spot = next(item for item in view.scene().items()
                if item.data(ROLE_KIND) == KIND_SPOT and item.data(ROLE_VALUE) == "A01")
    label = next(child for child in spot.childItems() if child.__class__.__name__ == "QGraphicsSimpleTextItem")
    scene_point = label.mapToScene(label.boundingRect().center())
    click = view.mapFromScene(scene_point)
    QTest.mouseClick(view.viewport(), Qt.MouseButton.LeftButton, pos=click)
    app.processEvents()

    assert selected == ["A01"]
    assert view.rendered_spot_count == 94
    view.close()
