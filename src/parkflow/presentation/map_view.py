"""Renderização vetorial e interação da planta do ParkFlow.

Cada vaga é um QGraphicsRectItem real, com metadados próprios. A cena é
construída localmente e só substitui a cena visível quando os 94 boxes, os
acessos, a legenda e a geometria-base foram criados com sucesso.
"""
from __future__ import annotations
import logging
from math import hypot

from PySide6.QtCore import QEvent, Qt, QRectF, Signal
from PySide6.QtGui import QBrush, QColor, QFont, QPen, QPainter, QPainterPath
from PySide6.QtWidgets import (
    QGraphicsEllipseItem, QGraphicsItem, QGraphicsRectItem,
    QGraphicsScene, QGraphicsSimpleTextItem, QGraphicsView,
)

from parkflow.domain.map_definition import (
    CANVAS_WIDTH, CANVAS_HEIGHT, LANE_Y, SIDE_AISLE_X, SIDE_PATH_Y,
    VERTICAL_CONNECTORS, REFERENCE_NODES, REFERENCE_LABELS,
    build_nodes, build_seed_edges, spot_access_edges,
    complete_display_spots, spot_size, EXPECTED_SPOT_CODES,
)
from parkflow.domain.models import ParkingSpot, RouteEdge, RouteNode, RouteResult, SpotStatus
from parkflow.presentation.interaction_policy import (
    ROLE_KIND, ROLE_VALUE, KIND_SPOT, KIND_NODE, resolve_interactive_target,
)

LOG = logging.getLogger("parkflow.map")

STATUS_COLORS = {
    SpotStatus.FREE: QColor("#28b889"),
    SpotStatus.OCCUPIED: QColor("#ef6b73"),
    SpotStatus.BLOCKED: QColor("#8b96a8"),
}
STATUS_SYMBOLS = {
    SpotStatus.FREE: "L",
    SpotStatus.OCCUPIED: "O",
    SpotStatus.BLOCKED: "B",
}


class ParkingMapView(QGraphicsView):
    spot_clicked = Signal(str)
    node_clicked = Signal(str)

    def __init__(self, parent=None):
        super().__init__(parent)
        self.setObjectName("parkingMap")
        self.setRenderHints(
            QPainter.RenderHint.Antialiasing
            | QPainter.RenderHint.TextAntialiasing
            | QPainter.RenderHint.SmoothPixmapTransform
        )
        self.setViewportUpdateMode(QGraphicsView.ViewportUpdateMode.FullViewportUpdate)
        # A view não delega cliques à interação nativa do QGraphicsScene.
        # Seleção e pan são tratados explicitamente nos handlers abaixo.
        self.setDragMode(QGraphicsView.DragMode.NoDrag)
        self.setTransformationAnchor(QGraphicsView.ViewportAnchor.AnchorUnderMouse)
        self.setResizeAnchor(QGraphicsView.ViewportAnchor.AnchorViewCenter)
        self.setBackgroundBrush(QColor("#0b1220"))
        self.setMinimumSize(560, 430)
        self.setStyleSheet("QGraphicsView { border: 1px solid #263449; border-radius: 12px; }")
        self._scene = QGraphicsScene(self)
        self._scene.setSceneRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT)
        self.setScene(self._scene)
        self._spot_items: dict[str, QGraphicsRectItem] = {}
        self._spots: list[ParkingSpot] = []
        self._nodes: dict[str, RouteNode] = {}
        self._edges: list[RouteEdge] = []
        self._selected_code: str | None = None
        self._route: RouteResult | None = None
        self._progress = 0
        self._has_fitted = False
        self._user_changed_view = False
        self._fit_scale = 1.0
        self._min_zoom_ratio = 0.78
        self._max_zoom_ratio = 3.0
        self.last_render_error: str | None = None
        self._pan_button: Qt.MouseButton | None = None
        self._pan_press_pos = None
        self._pan_last_pos = None
        self._pan_active = False

    @property
    def rendered_spot_codes(self) -> tuple[str, ...]:
        return tuple(self._spot_items)

    @property
    def rendered_spot_count(self) -> int:
        return len(self._spot_items)

    def refresh_map(
        self,
        spots: list[ParkingSpot] | None = None,
        nodes: dict[str, RouteNode] | None = None,
        edges: list[RouteEdge] | None = None,
        selected_code: str | None = None,
        route: RouteResult | None = None,
        progress: int = 0,
    ) -> None:
        """Constrói e substitui a planta de forma atômica.

        A geometria vem sempre de spot_definitions. O SQLite fornece apenas os
        estados conhecidos; uma vaga ausente ou com estado inválido é mostrada
        bloqueada. Assim uma consulta incompleta nunca remove os boxes da cena.
        """
        display_spots = complete_display_spots(spots, SpotStatus.BLOCKED)
        canonical_nodes = build_nodes()
        if nodes:
            canonical_nodes.update(nodes)
        for spot in display_spots:
            canonical_nodes[f"S_{spot.code}"] = RouteNode(
                f"S_{spot.code}", spot.x, spot.y, f"Vaga {spot.code}"
            )
            canonical_nodes.setdefault(
                spot.access_node,
                RouteNode(spot.access_node, spot.x, spot.y),
            )
        display_edges = list(edges) if edges else [*build_seed_edges(), *spot_access_edges()]

        # A nova cena é construída fora da visualização. Qualquer exceção antes
        # do commit deixa a planta anterior intacta, nunca parcialmente vazia.
        new_scene = QGraphicsScene(self)
        new_scene.setItemIndexMethod(QGraphicsScene.ItemIndexMethod.NoIndex)
        new_scene.setSceneRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT)
        new_spot_items: dict[str, QGraphicsRectItem] = {}
        try:
            self._draw_floor(new_scene)
            self._draw_access_network(new_scene, canonical_nodes)
            self._draw_blocked_edges(new_scene, canonical_nodes, display_edges)
            self._draw_route(new_scene, canonical_nodes, route, progress)
            for spot in display_spots:
                if spot.code in new_spot_items:
                    raise RuntimeError(f"Código de vaga duplicado na cena: {spot.code}")
                new_spot_items[spot.code] = self._add_spot(new_scene, spot, spot.code == selected_code)
            self._draw_heading_and_legend(new_scene)
            self._configure_scene_interaction(new_scene)
            if set(new_spot_items) != set(EXPECTED_SPOT_CODES):
                missing = sorted(set(EXPECTED_SPOT_CODES) - set(new_spot_items))
                raise RuntimeError(f"A cena não contém as 94 vagas. Ausentes: {', '.join(missing)}")
        except Exception as exc:
            new_scene.deleteLater()
            self.last_render_error = f"{type(exc).__name__}: {exc}"
            LOG.exception("Falha ao construir a cena completa do estacionamento")
            raise

        old_scene = self._scene
        self._scene = new_scene
        self._spot_items = new_spot_items
        self._spots = display_spots
        self._nodes = canonical_nodes
        self._edges = display_edges
        self._selected_code = selected_code
        self._route = route
        self._progress = progress
        self.setScene(new_scene)
        if old_scene is not new_scene:
            old_scene.deleteLater()
        self.last_render_error = None
        if not self._has_fitted or not self._user_changed_view:
            self._fit_scene_to_view()
            self._has_fitted = True

    @staticmethod
    def _configure_scene_interaction(scene: QGraphicsScene) -> None:
        """Desativa a interação Qt nativa em TODOS os itens da cena.

        Vagas e referências também usam NoButton/NoSelectable: a única forma
        de selecioná-las é pelo despachante explícito da view. Com isso, itens
        decorativos não podem capturar eventos, iniciar seleção ou ser movidos.
        """
        for item in scene.items():
            item.setAcceptedMouseButtons(Qt.MouseButton.NoButton)
            item.setFlag(QGraphicsItem.GraphicsItemFlag.ItemIsSelectable, False)
            item.setFlag(QGraphicsItem.GraphicsItemFlag.ItemIsMovable, False)
            item.setFlag(QGraphicsItem.GraphicsItemFlag.ItemIsFocusable, False)

    def _draw_floor(self, scene: QGraphicsScene) -> None:
        scene.addRect(QRectF(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT),
                      QPen(Qt.PenStyle.NoPen), QBrush(QColor("#0b1220")))
        # Limite físico do estacionamento e áreas de acesso ao shopping.
        parking_outline = QPainterPath()
        parking_outline.addRoundedRect(QRectF(58, 88, 1124, 666), 22, 22)
        scene.addPath(parking_outline,
                      QPen(QColor("#43566d"), 2), QBrush(QColor("#101b2b")))
        scene.addRect(QRectF(96, 98, 1048, 18), QPen(Qt.PenStyle.NoPen), QBrush(QColor("#18283b")))
        scene.addRect(QRectF(96, 726, 1048, 18), QPen(Qt.PenStyle.NoPen), QBrush(QColor("#18283b")))
        self._text(scene, 475, 98, "ÁREA DE CIRCULAÇÃO DO SHOPPING", "#8da4bf", 8, True)
        self._text(scene, 475, 730, "ACESSO AO SHOPPING", "#8da4bf", 8, True)

        # Corredores horizontais largos; a linha tracejada indica o eixo de fluxo.
        for index, y in enumerate(LANE_Y, start=1):
            scene.addLine(80, y, 1160, y,
                          QPen(QColor("#26384e"), 36, Qt.PenStyle.SolidLine, Qt.PenCapStyle.RoundCap))
            scene.addLine(80, y, 1160, y,
                          QPen(QColor("#62758b"), 1.2, Qt.PenStyle.DashLine))
            corridor_label_x = 300 if index == 5 else 92
            self._text(scene, corridor_label_x, y - 22, f"CORREDOR {index}", "#a9bad0", 8, True)
            for x in (395, 650, 905):
                self._text(scene, x, y - 17, "↔", "#c4d1e0", 12, True)

        # Circulação periférica vertical e corredores laterais junto às fileiras E/F.
        for x in VERTICAL_CONNECTORS:
            scene.addLine(x, LANE_Y[0], x, LANE_Y[-1],
                          QPen(QColor("#26384e"), 23, Qt.PenStyle.SolidLine, Qt.PenCapStyle.RoundCap))
            scene.addLine(x, LANE_Y[0], x, LANE_Y[-1],
                          QPen(QColor("#62758b"), 1.2, Qt.PenStyle.DashLine))
        for x in SIDE_AISLE_X.values():
            scene.addLine(x, SIDE_PATH_Y[0], x, SIDE_PATH_Y[-1],
                          QPen(QColor("#26384e"), 18, Qt.PenStyle.SolidLine, Qt.PenCapStyle.RoundCap))
            scene.addLine(x, SIDE_PATH_Y[0], x, SIDE_PATH_Y[-1],
                          QPen(QColor("#62758b"), 1.0, Qt.PenStyle.DashLine))

        # Os trechos visuais que pareciam pequenas ruas de acesso aos
        # elevadores foram removidos. A conexão lógica para roteamento continua
        # no grafo de pedestres, sem desenhar uma rua adicional na planta.

        # Mantém os limites externos das ilhas; as duas barras internas que
        # atravessavam a área central foram removidas conforme a referência.
        for x in (170.0, 1070.0):
            scene.addLine(x, 125, x, 690,
                          QPen(QColor("#354960"), 3, Qt.PenStyle.SolidLine, Qt.PenCapStyle.SquareCap))

    def _draw_access_network(self, scene: QGraphicsScene, nodes: dict[str, RouteNode]) -> None:
        for key, node_id in REFERENCE_NODES.items():
            node = nodes.get(node_id)
            if node is None:
                raise RuntimeError(f"Ponto de acesso sem nó na rede: {key} ({node_id})")
            if key.startswith("ELEVADOR"):
                # Os elevadores agora ocupam os círculos azuis marcados pelo
                # usuário. O item é circular e continua clicável como origem.
                marker = QGraphicsEllipseItem(QRectF(-15, -15, 30, 30))
                marker.setPos(node.x, node.y)
                marker.setBrush(QBrush(QColor("#0759bd")))
                marker.setPen(QPen(QColor("#38c6f2"), 2.6))
                marker.setData(ROLE_KIND, KIND_NODE)
                marker.setData(ROLE_VALUE, node.node_id)
                marker.setToolTip(node.label)
                marker.setZValue(12)
                scene.addItem(marker)
                inner = QGraphicsEllipseItem(QRectF(-9, -9, 18, 18), marker)
                inner.setBrush(QBrush(QColor("#1688e8")))
                inner.setPen(QPen(QColor("#c9f1ff"), 1.0))
                inner.setAcceptedMouseButtons(Qt.MouseButton.NoButton)
                glyph = QGraphicsSimpleTextItem("↕", inner)
                glyph.setFont(QFont("Segoe UI", 10, QFont.Weight.Bold))
                glyph.setBrush(QBrush(QColor("#ffffff")))
                glyph.setPos(-glyph.boundingRect().width() / 2,
                             -glyph.boundingRect().height() / 2 - 1)
                glyph.setAcceptedMouseButtons(Qt.MouseButton.NoButton)
                label_x = node.x - 42
                self._text(scene, label_x, node.y + 19, node.label, "#b7d5ff", 8, True)
            else:
                marker = QGraphicsEllipseItem(QRectF(-8, -8, 16, 16))
                marker.setPos(node.x, node.y)
                marker.setBrush(QBrush(QColor("#168a72")))
                marker.setPen(QPen(QColor("#d3fff2"), 1.3))
                marker.setData(ROLE_KIND, KIND_NODE)
                marker.setData(ROLE_VALUE, node.node_id)
                marker.setToolTip(node.label)
                marker.setZValue(12)
                scene.addItem(marker)
                # Rótulos curtos ficam em áreas livres do desenho, sem cobrir
                # as baias laterais E/F nem as identificações dos corredores.
                map_labels = {
                    "ENTRADA_NORTE_OESTE": (98, 150, "ENTRADA N/O"),
                    "SAIDA_NORTE_LESTE": (1050, 150, "SAÍDA N/L"),
                    "ENTRADA_OESTE": (205, 402, "ENTRADA OESTE"),
                    "ACESSO_LESTE": (965, 402, "ACESSO LESTE"),
                    "SAIDA_SUL_OESTE": (98, 720, "SAÍDA S/O"),
                    "ENTRADA_SUL_LESTE": (1050, 720, "ENTRADA S/L"),
                }
                if key in map_labels:
                    label_x, label_y, label_text = map_labels[key]
                else:
                    label_x, label_y, label_text = node.x + 16, node.y - 29, node.label
                self._text(scene, label_x, label_y, label_text, "#b7d5ff", 8, True)

    def _draw_blocked_edges(self, scene: QGraphicsScene, nodes: dict[str, RouteNode],
                            edges: list[RouteEdge]) -> None:
        for edge in edges:
            if edge.blocked and edge.source in nodes and edge.target in nodes:
                first, second = nodes[edge.source], nodes[edge.target]
                scene.addLine(first.x, first.y, second.x, second.y,
                              QPen(QColor("#ef6b73"), 6, Qt.PenStyle.SolidLine, Qt.PenCapStyle.RoundCap))

    def _draw_route(self, scene: QGraphicsScene, nodes: dict[str, RouteNode],
                    route: RouteResult | None, progress: int) -> None:
        if not route or not route.nodes:
            return
        for first_id, second_id in zip(route.nodes, route.nodes[1:]):
            first, second = nodes.get(first_id), nodes.get(second_id)
            if first and second:
                scene.addLine(first.x, first.y, second.x, second.y,
                              QPen(QColor("#25d7ed"), 7, Qt.PenStyle.SolidLine, Qt.PenCapStyle.RoundCap))
        # O marcador acompanha as instruções agrupadas: um clique em
        # "Próxima etapa" percorre o segmento inteiro até seu nó de destino.
        current_index = route.marker_node_index(progress)
        current = nodes.get(route.nodes[current_index])
        if current:
            marker = QGraphicsEllipseItem(QRectF(-12, -12, 24, 24))
            marker.setPos(current.x, current.y)
            marker.setBrush(QBrush(QColor("#0e7490")))
            marker.setPen(QPen(QColor("#ecfeff"), 3))
            marker.setZValue(15)
            scene.addItem(marker)

    def _add_spot(self, scene: QGraphicsScene, spot: ParkingSpot,
                  selected: bool) -> QGraphicsRectItem:
        width, height = spot_size(spot.code)
        rect = QGraphicsRectItem(QRectF(0, 0, width, height))
        rect.setPos(spot.x - width / 2, spot.y - height / 2)
        color = STATUS_COLORS.get(spot.status, STATUS_COLORS[SpotStatus.BLOCKED])
        border = QColor("#f4fdff") if selected else color.lighter(145)
        rect.setPen(QPen(border, 2.4 if selected else 1.2))
        rect.setBrush(QBrush(color.darker(155)))
        rect.setFlag(QGraphicsItem.GraphicsItemFlag.ItemIsSelectable, True)
        rect.setAcceptedMouseButtons(Qt.MouseButton.LeftButton)
        rect.setData(ROLE_KIND, KIND_SPOT)
        rect.setData(ROLE_VALUE, spot.code)
        rect.setToolTip(f"Vaga {spot.code}\nEstado: {spot.status.value.title()}")
        rect.setZValue(30)
        scene.addItem(rect)

        # Rótulos e selo são filhos do retângulo para que a área inteira do box
        # selecione a mesma vaga. São itens simples do Qt, sem pintura customizada.
        code = QGraphicsSimpleTextItem(spot.code, rect)
        code.setFont(QFont("Segoe UI", 6, QFont.Weight.Bold))
        code.setBrush(QBrush(QColor("#f8fbff")))
        code.setPos((width - code.boundingRect().width()) / 2, 3)
        code.setAcceptedMouseButtons(Qt.MouseButton.NoButton)

        badge = QGraphicsRectItem(QRectF(width / 2 - 6, height - 12, 12, 8), rect)
        badge.setPen(QPen(QColor("#07111d"), 0.6))
        badge.setBrush(QBrush(color))
        badge.setAcceptedMouseButtons(Qt.MouseButton.NoButton)
        letter = QGraphicsSimpleTextItem(STATUS_SYMBOLS[spot.status], badge)
        letter.setFont(QFont("Segoe UI", 5, QFont.Weight.Bold))
        letter.setBrush(QBrush(QColor("#07111d")))
        letter.setPos((12 - letter.boundingRect().width()) / 2,
                      (8 - letter.boundingRect().height()) / 2 - 0.5)
        letter.setAcceptedMouseButtons(Qt.MouseButton.NoButton)
        return rect

    def _draw_heading_and_legend(self, scene: QGraphicsScene) -> None:
        self._text(scene, 48, 28, "PLANTA DO ESTACIONAMENTO", "#f1f6ff", 14, True)
        self._text(scene, 48, 51,
                   "Vagas individuais, circulação de pedestres e acessos ao shopping.",
                   "#92a4ba", 9)
        self._text(scene, 68, 804, "ESTADO:", "#c9d8ea", 8, True)
        self._text(scene, 125, 804, "L · Livre", "#45d8a9", 8, True)
        self._text(scene, 204, 804, "O · Ocupada", "#ff8790", 8, True)
        self._text(scene, 315, 804, "B · Bloqueada", "#a6b2c4", 8, True)

    @staticmethod
    def _text(scene: QGraphicsScene, x: float, y: float, text: str,
              color: str, size: int = 8, bold: bool = False) -> QGraphicsSimpleTextItem:
        item = QGraphicsSimpleTextItem(text)
        item.setFont(QFont("Segoe UI", size,
                           QFont.Weight.Bold if bold else QFont.Weight.Normal))
        item.setBrush(QBrush(QColor(color)))
        item.setPos(x, y)
        item.setZValue(5)
        item.setAcceptedMouseButtons(Qt.MouseButton.NoButton)
        scene.addItem(item)
        return item

    def _interactive_target_at(self, viewport_pos):
        """Resolve somente o item visual superior sob o cursor.

        Não percorre os itens que estão atrás do topo: um elemento decorativo
        sobre uma vaga bloqueia o clique subjacente em vez de selecionar a vaga.
        Filhos visuais de vagas/elevadores resolvem apenas pela própria cadeia.
        """
        hits = self.items(viewport_pos)
        if not hits:
            return None
        return resolve_interactive_target(hits[0])

    def _begin_pan(self, button: Qt.MouseButton, position) -> None:
        self._pan_button = button
        self._pan_press_pos = position
        self._pan_last_pos = position
        self._pan_active = False

    def viewportEvent(self, event) -> bool:
        """Intercepta eventos do viewport antes do despacho interno do Qt.

        A QGraphicsView normalmente encaminha press/release para a cena e para
        o item sob o cursor. Mesmo com NoButton/NoSelectable, esse caminho nativo
        pode iniciar um mouse-grabber temporário. A view do ParkFlow não usa
        esse mecanismo: todos os eventos de mouse são consumidos aqui e tratados
        pelos métodos explícitos, de modo que apenas vagas/acessos validados
        recebem seleção e a decoração nunca pode ser removida/interagir.
        """
        event_type = event.type()
        if event_type == QEvent.Type.MouseButtonPress:
            self._handle_mouse_press(event)
            return True
        if event_type == QEvent.Type.MouseMove:
            self._handle_mouse_move(event)
            return True
        if event_type == QEvent.Type.MouseButtonRelease:
            self._handle_mouse_release(event)
            return True
        if event_type == QEvent.Type.MouseButtonDblClick:
            self._handle_mouse_double_click(event)
            return True
        return super().viewportEvent(event)

    def _handle_mouse_press(self, event) -> None:
        button = event.button()
        position = event.position().toPoint()

        if button == Qt.MouseButton.LeftButton:
            target = self._interactive_target_at(position)
            # Consome o evento antes de emitir: os slots podem substituir a cena
            # imediatamente. O evento não chega à cena antiga ou à nova.
            event.accept()
            if target is not None:
                kind, value = target
                self._pan_button = None
                self._pan_press_pos = None
                self._pan_last_pos = None
                self._pan_active = False
                if kind == KIND_SPOT:
                    self.spot_clicked.emit(value)
                else:
                    self.node_clicked.emit(value)
                return

            # Clique simples sobre adorno/fundo é inerte. Um arraste deliberado
            # a partir dessas áreas ainda permite mover a visualização.
            self._begin_pan(button, position)
            return

        if button == Qt.MouseButton.MiddleButton:
            event.accept()
            self._begin_pan(button, position)
            return

        event.accept()

    def _handle_mouse_move(self, event) -> None:
        if self._pan_button is not None and (event.buttons() & self._pan_button):
            position = event.position().toPoint()
            if self._pan_press_pos is not None and not self._pan_active:
                delta_from_start = position - self._pan_press_pos
                if delta_from_start.manhattanLength() >= 8:
                    self._pan_active = True
                    self.setCursor(Qt.CursorShape.ClosedHandCursor)
            if self._pan_active and self._pan_last_pos is not None:
                delta = position - self._pan_last_pos
                self.horizontalScrollBar().setValue(
                    self.horizontalScrollBar().value() - delta.x()
                )
                self.verticalScrollBar().setValue(
                    self.verticalScrollBar().value() - delta.y()
                )
                self._pan_last_pos = position
        event.accept()

    def _handle_mouse_release(self, event) -> None:
        if self._pan_button == event.button():
            self._pan_button = None
            self._pan_press_pos = None
            self._pan_last_pos = None
            self._pan_active = False
            self.unsetCursor()
        event.accept()

    def _handle_mouse_double_click(self, event) -> None:
        self._pan_button = None
        self._pan_press_pos = None
        self._pan_last_pos = None
        self._pan_active = False
        self.unsetCursor()
        event.accept()

    # Fallbacks para eventos enviados diretamente à view (fora do viewport).
    # O fluxo normal passa por viewportEvent, que intercepta antes da cena.
    def mousePressEvent(self, event) -> None:
        self._handle_mouse_press(event)

    def mouseMoveEvent(self, event) -> None:
        self._handle_mouse_move(event)

    def mouseReleaseEvent(self, event) -> None:
        self._handle_mouse_release(event)

    def mouseDoubleClickEvent(self, event) -> None:
        self._handle_mouse_double_click(event)

    def resizeEvent(self, event) -> None:
        super().resizeEvent(event)
        if not self._user_changed_view:
            self._fit_scene_to_view()
            self._has_fitted = True

    def _fit_scene_to_view(self) -> None:
        if self._scene is None or self.viewport().width() <= 0 or self.viewport().height() <= 0:
            return
        self.resetTransform()
        self.fitInView(self._scene.sceneRect(), Qt.AspectRatioMode.KeepAspectRatio)
        self._fit_scale = max(abs(self.transform().m11()), 0.01)

    def wheelEvent(self, event) -> None:
        delta = event.angleDelta().y()
        if delta == 0:
            event.ignore()
            return
        current = abs(self.transform().m11())
        base = max(self._fit_scale, 0.01)
        minimum, maximum = base * self._min_zoom_ratio, base * self._max_zoom_ratio
        factor = 1.15 if delta > 0 else 1 / 1.15
        target = min(maximum, max(minimum, current * factor))
        if abs(target - current) > 1e-6:
            self._user_changed_view = True
            ratio = target / max(current, 1e-6)
            self.scale(ratio, ratio)
        event.accept()

    def reset_zoom(self) -> None:
        self._user_changed_view = False
        self._fit_scene_to_view()
        self._has_fitted = True
