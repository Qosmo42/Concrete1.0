from __future__ import annotations
import logging
import sys
from pathlib import Path
from PySide6.QtCore import Qt
from PySide6.QtGui import QIcon, QPixmap
from PySide6.QtWidgets import (
    QMainWindow, QWidget, QHBoxLayout, QVBoxLayout, QGridLayout, QStackedWidget,
    QLabel, QPushButton, QFrame, QComboBox, QLineEdit, QCheckBox, QListWidget,
    QListWidgetItem, QMessageBox, QTableWidget, QTableWidgetItem, QHeaderView,
    QSplitter, QProgressBar, QInputDialog
)
from parkflow.application.services import ParkingService
from parkflow.domain.models import SpotStatus
from parkflow.domain.map_definition import map_units_to_meters
from parkflow.presentation.map_view import ParkingMapView

LOG = logging.getLogger("parkflow.ui")


def asset_path(name: str) -> Path:
    base = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parents[3]))
    return base / "assets" / name


QSS = """
QWidget { background: #0b1220; color: #edf4ff; font-family: 'Segoe UI'; font-size: 10pt; }
QMainWindow { background: #0b1220; }
QLabel { background: transparent; }
QFrame#sidebar { background: #101a2b; border-right: 1px solid #263449; }
QFrame#card { background: #111e31; border: 1px solid #26364d; border-radius: 14px; }
QFrame#featureCard { background: #11253b; border: 1px solid #284966; border-radius: 16px; }
QFrame#statCard { background: #111e31; border: 1px solid #293a51; border-radius: 12px; }
QLabel#pageTitle { font-size: 21pt; font-weight: 700; color: #f4f8ff; }
QLabel#muted { color: #9aabc2; }
QLabel#metric { font-size: 22pt; font-weight: 700; color: #f3f8ff; }
QLabel#smallTitle { font-size: 11pt; font-weight: 700; color: #dceaff; }
QPushButton { background: #1a2b42; color: #eaf3ff; border: 1px solid #33465f; border-radius: 9px; padding: 10px 13px; font-weight: 600; }
QPushButton:hover { background: #233b57; border-color: #39bfd2; }
QPushButton:pressed { background: #14506a; }
QPushButton:disabled { background: #182333; color: #63738a; border-color: #29364a; }
QPushButton#primary { background: #167ea0; border: 1px solid #24c5d6; color: white; }
QPushButton#primary:hover { background: #1996b6; }
QPushButton#nav { text-align: left; padding: 13px 15px; background: transparent; border: 1px solid transparent; color: #aebdd1; }
QPushButton#nav:hover { background: #192941; color: #ffffff; }
QPushButton#nav[active="true"] { background: #153d59; border: 1px solid #237da0; color: #e9fbff; }
QPushButton#danger { background: #512932; border-color: #8e4653; color: #ffdee2; }
/* O seletor mais específico garante que o botão vermelho fique realmente apagado
   quando não existe estacionamento ativo. */
QPushButton#danger:disabled { background: #182333; color: #63738a; border-color: #29364a; }
QComboBox, QLineEdit { background: #0d1828; border: 1px solid #33455d; border-radius: 8px; padding: 9px 10px; color: #eef5ff; min-height: 20px; }
QComboBox:focus, QLineEdit:focus { border: 1px solid #25c5d9; }
QComboBox QAbstractItemView { background: #132239; selection-background-color: #176e8c; color: #f5f9ff; }
QCheckBox { spacing: 8px; color: #cedbed; }
QCheckBox::indicator { width: 17px; height: 17px; }
QListWidget, QTableWidget { background: #0d1828; alternate-background-color: #111f33; border: 1px solid #293b52; border-radius: 10px; gridline-color: #26364a; selection-background-color: #145675; selection-color: white; }
QHeaderView::section { background: #17253a; color: #cfe0f5; padding: 8px; border: none; border-bottom: 1px solid #35465c; font-weight: 700; }
QTableWidget::item { padding: 4px; }
QProgressBar { border: 1px solid #32475e; border-radius: 6px; background: #0d1828; text-align: center; color: #edf6ff; min-height: 13px; }
QProgressBar::chunk { background: #20bdcf; border-radius: 5px; }
QToolTip { background: #15253a; color: white; border: 1px solid #3c5874; padding: 5px; }
"""


class MainWindow(QMainWindow):
    def __init__(self, service: ParkingService):
        super().__init__()
        self.service = service
        self.setWindowTitle("ParkFlow · Navegação de estacionamento")
        self.setWindowIcon(QIcon(str(asset_path("app.ico"))))
        self.resize(1450, 920)
        self.setMinimumSize(1120, 720)
        self.setStyleSheet(QSS)
        self.selected_code: str | None = None
        self.map_views: list[tuple[ParkingMapView, str]] = []
        self.map_state: dict[str, dict] = {}
        self.active_page = 0
        self._refreshing_table = False
        self._storage_available = False
        self._build_shell()
        self._build_pages()
        # Desenha imediatamente a planta geométrica canônica. Depois o refresh
        # substitui os estados de contingência pelos estados reais do SQLite.
        # Assim, uma falha de migração nunca deixa o mapa sem as vagas visíveis.
        try:
            fallback_spots, fallback_nodes, fallback_edges = self.service.read_only_layout_snapshot()
            for view, context in self.map_views:
                view.refresh_map(fallback_spots, fallback_nodes, fallback_edges, None, None, 0)
        except Exception:
            LOG.exception("Falha ao desenhar a planta inicial independente do banco")
        self._refresh_all()
        self._show_page(0)

    def _build_shell(self) -> None:
        root = QWidget()
        layout = QHBoxLayout(root)
        layout.setContentsMargins(0, 0, 0, 0)
        layout.setSpacing(0)
        sidebar = QFrame()
        sidebar.setObjectName("sidebar")
        sidebar.setFixedWidth(218)
        side = QVBoxLayout(sidebar)
        side.setContentsMargins(14, 22, 14, 18)
        side.setSpacing(8)
        brand = QHBoxLayout()
        logo = QLabel()
        pix = QPixmap(str(asset_path("app.png")))
        logo.setPixmap(pix.scaled(42, 42, Qt.AspectRatioMode.KeepAspectRatio, Qt.TransformationMode.SmoothTransformation))
        brand.addWidget(logo)
        brand_text = QVBoxLayout()
        name = QLabel("ParkFlow")
        name.setStyleSheet("font-size: 18pt; font-weight: 800; color: #f4f8ff;")
        sub = QLabel("PARKING NAVIGATION")
        sub.setStyleSheet("font-size: 7pt; letter-spacing: 1px; color: #51cde0;")
        brand_text.addWidget(name); brand_text.addWidget(sub)
        brand.addLayout(brand_text)
        side.addLayout(brand)
        side.addSpacing(25)
        side_label = QLabel("MENU PRINCIPAL")
        side_label.setStyleSheet("color: #687f9a; font-size: 8pt; font-weight: 700; padding-left: 10px;")
        side.addWidget(side_label)
        self.nav_buttons: list[QPushButton] = []
        self.stack = QStackedWidget()
        # A planta continua acessível pelo painel inicial e dentro das páginas,
        # mas deixa de ocupar uma aba própria no menu lateral.
        nav_items = [("🏠  Visão geral", 0), ("🚗  Encontrar meu carro", 1),
                     ("🔐  Área do operador", 2)]
        self.nav_page_indices = []
        for text, idx in nav_items:
            self.nav_page_indices.append(idx)
            btn = QPushButton(text)
            btn.setObjectName("nav")
            btn.setProperty("active", "false")
            btn.setCursor(Qt.CursorShape.PointingHandCursor)
            btn.clicked.connect(lambda checked=False, page=idx: self._show_page(page))
            self.nav_buttons.append(btn)
            side.addWidget(btn)
        side.addStretch(1)
        version = QLabel("PARKFLOW  ·  V2.6  ·  94 VAGAS")
        version.setStyleSheet("color: #566b84; font-size: 8pt; padding: 10px 4px 0 4px;")
        side.addWidget(version)
        layout.addWidget(sidebar)
        layout.addWidget(self.stack, 1)
        self.setCentralWidget(root)

    def _build_pages(self) -> None:
        self.home_page = self._build_home()
        self.car_page = self._build_car_page()
        self.operator_page = self._build_operator_page()
        for page in (self.home_page, self.car_page, self.operator_page):
            self.stack.addWidget(page)

    def _page_base(self, title: str, description: str) -> tuple[QWidget, QVBoxLayout]:
        page = QWidget()
        layout = QVBoxLayout(page)
        layout.setContentsMargins(25, 22, 25, 22)
        layout.setSpacing(16)
        header = QVBoxLayout(); header.setSpacing(4)
        title_label = QLabel(title); title_label.setObjectName("pageTitle")
        desc = QLabel(description); desc.setObjectName("muted"); desc.setWordWrap(True)
        header.addWidget(title_label); header.addWidget(desc)
        layout.addLayout(header)
        return page, layout

    def _card(self, name: str = "card") -> tuple[QFrame, QVBoxLayout]:
        frame = QFrame(); frame.setObjectName(name)
        box = QVBoxLayout(frame); box.setContentsMargins(17, 16, 17, 16); box.setSpacing(11)
        return frame, box

    def _metric_card(self, title: str, key: str, accent: str) -> QFrame:
        frame, box = self._card("statCard")
        label = QLabel(title); label.setObjectName("muted")
        value = QLabel("—"); value.setObjectName("metric"); value.setStyleSheet(f"color: {accent};")
        self.metric_labels[key] = value
        box.addWidget(label); box.addWidget(value)
        return frame

    def _build_home(self) -> QWidget:
        page, layout = self._page_base("Encontre seu caminho.", "Registre onde estacionou e encontre o caminho de volta ao seu carro.")
        self.metric_labels: dict[str, QLabel] = {}
        cards = QGridLayout(); cards.setHorizontalSpacing(12); cards.setVerticalSpacing(12)
        for col, (title, key, color) in enumerate([("Vagas no estacionamento", "total", "#eaf3ff"),
                                                   ("Livres agora", "livre", "#45d8a9"),
                                                   ("Ocupadas", "ocupada", "#ff8790"),
                                                   ("Indisponíveis", "indisponiveis", "#e9b44c")]):
            cards.addWidget(self._metric_card(title, key, color), 0, col)
        layout.addLayout(cards)
        # Indicador de ocupação geral compartilhado visualmente com o operador.
        self.home_occupancy_card, home_occupancy_box = self._card("card")
        self.home_occupancy_label = QLabel("Ocupação geral: —")
        self.home_occupancy_label.setObjectName("smallTitle")
        self.home_occupancy_bar = QProgressBar()
        self.home_occupancy_bar.setRange(0, 100)
        self.home_occupancy_bar.setValue(0)
        home_occupancy_box.addWidget(self.home_occupancy_label)
        home_occupancy_box.addWidget(self.home_occupancy_bar)
        layout.addWidget(self.home_occupancy_card)

        features = QGridLayout()
        car_frame, car = self._card("featureCard")
        title = QLabel("Encontrar meu carro")
        title.setStyleSheet("font-size: 17pt; font-weight: 800;")
        desc = QLabel("Registre a vaga onde deixou o veículo e trace um caminho de pedestres até ele.")
        desc.setWordWrap(True); desc.setObjectName("muted")
        car.addWidget(title); car.addWidget(desc)
        btn = QPushButton("Registrar / encontrar meu carro  →")
        btn.setObjectName("primary"); btn.clicked.connect(lambda: self._show_page(1))
        car.addWidget(btn)
        features.addWidget(car_frame, 0, 0)
        layout.addLayout(features)
        # A planta continua acessível nas páginas do motorista e do operador;
        # a visão geral fica reservada a indicadores e ao fluxo principal.
        layout.addStretch(1)
        return page

    def _origin_combo(self) -> QComboBox:
        combo = QComboBox()
        # Origens: acessos ao shopping, saídas, elevadores e todas as vagas.
        # Pontos genéricos dos corredores não são opções para o motorista.
        for node_id, label in self.service.origin_options():
            combo.addItem(label, node_id)
        combo.setCurrentIndex(0)
        return combo

    def _register_map(self, view: ParkingMapView, context: str) -> ParkingMapView:
        self.map_views.append((view, context))
        self.map_state[context] = {"route": None, "progress": 0}
        view.spot_clicked.connect(lambda code, ctx=context: self._on_spot_clicked(code, ctx))
        view.node_clicked.connect(lambda node, ctx=context: self._on_node_clicked(node, ctx))
        return view

    def _build_car_page(self) -> QWidget:
        page, layout = self._page_base("🚗 Encontrar meu carro", "Escolha uma entrada/saída ou uma vaga como posição inicial e siga a rota de pedestres até seu carro.")
        top, box = self._card()
        row = QHBoxLayout()
        self.car_active_label = QLabel("Nenhum veículo registrado."); self.car_active_label.setObjectName("smallTitle")
        row.addWidget(self.car_active_label, 1)
        self.car_code_input = QLineEdit(); self.car_code_input.setPlaceholderText("Código da vaga")
        self.car_code_input.setMaximumWidth(125); row.addWidget(self.car_code_input)
        self.car_code_input.returnPressed.connect(self._select_car_code)
        select_code_btn = QPushButton("Selecionar código"); select_code_btn.clicked.connect(self._select_car_code); row.addWidget(select_code_btn)
        self.car_register_btn = QPushButton("Registrar vaga selecionada")
        self.car_register_btn.setEnabled(False)
        self.car_register_btn.clicked.connect(self._register_selected_car)
        row.addWidget(self.car_register_btn)
        self.car_end_btn = QPushButton("Encerrar estacionamento")
        self.car_end_btn.setObjectName("danger"); self.car_end_btn.setEnabled(False); self.car_end_btn.clicked.connect(self._end_parking)
        row.addWidget(self.car_end_btn)
        box.addLayout(row)
        layout.addWidget(top)
        splitter = QSplitter(Qt.Orientation.Horizontal)
        self.car_map = self._register_map(ParkingMapView(), "car")
        splitter.addWidget(self.car_map)
        controls, controls_box = self._card()
        controls.setMinimumWidth(270); controls.setMaximumWidth(360)
        controls_box.addWidget(QLabel("SUA POSIÇÃO INICIAL"))
        self.car_origin = self._origin_combo(); controls_box.addWidget(self.car_origin)
        route_btn = QPushButton("Traçar rota até meu carro"); route_btn.setObjectName("primary")
        route_btn.clicked.connect(self._find_car_route); controls_box.addWidget(route_btn)
        self.car_route_summary = QLabel("A rota calculada aparecerá aqui."); self.car_route_summary.setObjectName("muted"); self.car_route_summary.setWordWrap(True)
        controls_box.addWidget(self.car_route_summary)
        controls_box.addWidget(QLabel("INSTRUÇÕES DO PERCURSO"))
        self.car_instructions = QListWidget(); self.car_instructions.setMinimumHeight(190); controls_box.addWidget(self.car_instructions, 1)
        self.car_progress = QProgressBar(); self.car_progress.setRange(0, 100); self.car_progress.setValue(0); controls_box.addWidget(self.car_progress)
        buttons = QHBoxLayout()
        next_btn = QPushButton("Próxima etapa →"); next_btn.clicked.connect(lambda: self._advance_route("car")); buttons.addWidget(next_btn)
        reset_btn = QPushButton("Reiniciar"); reset_btn.clicked.connect(lambda: self._reset_route("car")); buttons.addWidget(reset_btn)
        controls_box.addLayout(buttons)
        splitter.addWidget(controls); splitter.setStretchFactor(0, 4); splitter.setStretchFactor(1, 1)
        layout.addWidget(splitter, 1)
        return page

    def _build_operator_page(self) -> QWidget:
        page, layout = self._page_base("🔐 Área do operador", "Consulte a ocupação, pesquise vagas e atualize seus estados.")
        self.operator_metric_labels: dict[str, QLabel] = {}
        row = QGridLayout(); row.setHorizontalSpacing(10)
        for idx, (label, key, color) in enumerate([("Total", "total", "#edf4ff"), ("Livres", "livre", "#45d8a9"),
                                                   ("Ocupadas", "ocupada", "#ff8790"), ("Bloqueadas", "bloqueada", "#a6b2c4")]):
            card, box = self._card("statCard")
            lab = QLabel(label); lab.setObjectName("muted")
            val = QLabel("—"); val.setObjectName("metric"); val.setStyleSheet(f"color:{color};")
            self.operator_metric_labels[key] = val
            box.addWidget(lab); box.addWidget(val); row.addWidget(card, 0, idx)
        layout.addLayout(row)
        occupancy, occupancy_box = self._card("card")
        self.overall_occupancy_label = QLabel("Ocupação geral: —"); self.overall_occupancy_label.setObjectName("smallTitle")
        self.overall_occupancy_bar = QProgressBar(); self.overall_occupancy_bar.setRange(0, 100); self.overall_occupancy_bar.setValue(0)
        occupancy_box.addWidget(self.overall_occupancy_label); occupancy_box.addWidget(self.overall_occupancy_bar)
        layout.addWidget(occupancy)
        split = QSplitter(Qt.Orientation.Horizontal)
        self.operator_map = self._register_map(ParkingMapView(), "operator")
        split.addWidget(self.operator_map)
        right, box = self._card(); right.setMinimumWidth(315); right.setMaximumWidth(420)
        box.addWidget(QLabel("PESQUISAR E FILTRAR"))
        filter_row = QHBoxLayout()
        self.operator_query = QLineEdit(); self.operator_query.setPlaceholderText("Código da vaga…"); filter_row.addWidget(self.operator_query, 1)
        self.operator_query.textChanged.connect(self._refresh_operator_table)
        box.addLayout(filter_row)
        self.operator_status_filter = QComboBox(); self.operator_status_filter.addItem("Todos os estados", None)
        for status in SpotStatus: self.operator_status_filter.addItem(status.value.title(), status.value)
        self.operator_status_filter.currentIndexChanged.connect(self._refresh_operator_table); box.addWidget(self.operator_status_filter)
        self.operator_table = QTableWidget(0, 2)
        self.operator_table.setHorizontalHeaderLabels(["Vaga", "Estado"])
        self.operator_table.setSelectionBehavior(QTableWidget.SelectionBehavior.SelectRows)
        self.operator_table.setSelectionMode(QTableWidget.SelectionMode.SingleSelection)
        self.operator_table.setEditTriggers(QTableWidget.EditTrigger.NoEditTriggers)
        self.operator_table.setAlternatingRowColors(True)
        self.operator_table.horizontalHeader().setSectionResizeMode(0, QHeaderView.ResizeMode.ResizeToContents)
        self.operator_table.horizontalHeader().setSectionResizeMode(1, QHeaderView.ResizeMode.Stretch)
        self.operator_table.itemSelectionChanged.connect(self._operator_table_select)
        box.addWidget(self.operator_table, 1)
        self.operator_selected_label = QLabel("Selecione uma vaga no mapa ou na tabela."); self.operator_selected_label.setObjectName("muted"); box.addWidget(self.operator_selected_label)
        self.operator_new_status = QComboBox()
        for status in SpotStatus: self.operator_new_status.addItem(status.value.title(), status.value)
        box.addWidget(self.operator_new_status)
        apply_btn = QPushButton("Aplicar estado à vaga selecionada"); apply_btn.setObjectName("primary"); apply_btn.clicked.connect(self._apply_spot_status); box.addWidget(apply_btn)
        split.addWidget(right); split.setStretchFactor(0, 4); split.setStretchFactor(1, 2)
        layout.addWidget(split, 1)
        return page

    def _show_page(self, idx: int) -> None:
        # A senha é solicitada novamente após cada erro. O usuário pode cancelar
        # quando quiser; somente a senha correta abre a área do operador.
        if idx == 2:
            while True:
                password, ok = QInputDialog.getText(
                    self, "Acesso do operador", "Digite a senha do operador:",
                    QLineEdit.EchoMode.Password
                )
                if not ok:
                    return
                if password == "admin":
                    break
                QMessageBox.warning(
                    self,
                    "Senha incorreta",
                    "A senha informada está incorreta. Tente novamente."
                )
        self.active_page = idx
        self.stack.setCurrentIndex(idx)
        for page_idx, btn in zip(self.nav_page_indices, self.nav_buttons):
            btn.setProperty("active", "true" if page_idx == idx else "false")
            btn.style().unpolish(btn); btn.style().polish(btn)
        self._refresh_all()

    def _refresh_all(self) -> None:
        """Atualiza primeiro a geometria e depois os estados persistidos.

        A planta é desenhada a partir do layout canônico antes de consultar o
        SQLite. Se a leitura falhar, a cena completa permanece visível em modo
        somente consulta (vagas bloqueadas), nunca como corredores sem boxes.
        """
        self._storage_available = False
        fallback_spots, fallback_nodes, fallback_edges = self.service.read_only_layout_snapshot()
        try:
            for view, context in self.map_views:
                state = self.map_state.get(context, {})
                view.refresh_map(fallback_spots, fallback_nodes, fallback_edges,
                                 self.selected_code, state.get("route"), state.get("progress", 0))
        except Exception as exc:
            LOG.exception("Falha ao construir a cena canônica de contingência")
            self._feedback(f"Não foi possível desenhar a planta: {type(exc).__name__}: {exc}", error=True)
            return

        try:
            self.service.repository.reconcile_layout()
            spots = self.service.spots()
            if len(spots) != 94:
                raise RuntimeError(f"O banco retornou {len(spots)} das 94 vagas esperadas.")
            nodes = self.service.nodes()
            edges = self.service.edges()
            for view, context in self.map_views:
                state = self.map_state.get(context, {})
                view.refresh_map(spots, nodes, edges, self.selected_code,
                                 state.get("route"), state.get("progress", 0))
                if view.rendered_spot_count != 94:
                    raise RuntimeError(
                        f"A cena {context} desenhou {view.rendered_spot_count} vagas; eram esperadas 94."
                    )
            self._storage_available = True

            counts = self.service.counts()
            occupied = counts.get("ocupada", 0)
            total_count = counts.get("total", 0)
            pct = round(occupied * 100 / max(total_count, 1))
            for label_name, bar_name in (
                ("overall_occupancy_label", "overall_occupancy_bar"),
                ("home_occupancy_label", "home_occupancy_bar"),
            ):
                label = getattr(self, label_name, None)
                bar = getattr(self, bar_name, None)
                if label is not None and bar is not None:
                    bar.setValue(pct)
                    label.setText(f"Ocupação geral: {occupied}/{total_count} vagas ({pct}%)")
            if hasattr(self, "metric_labels"):
                for key in ("total", "livre", "ocupada"):
                    if key in self.metric_labels:
                        self.metric_labels[key].setText(str(counts.get(key, 0)))
                if "indisponiveis" in self.metric_labels:
                    self.metric_labels["indisponiveis"].setText(str(counts.get("bloqueada", 0)))
            if hasattr(self, "operator_metric_labels"):
                for key, label in self.operator_metric_labels.items():
                    label.setText(str(counts.get(key, 0)))
            if hasattr(self, "car_active_label"):
                code = self.service.active_car()
                self.car_active_label.setText(
                    f"Veículo registrado na vaga {code} · destino de pedestres ativo"
                    if code else "Nenhum veículo registrado. Selecione uma vaga na planta para registrar."
                )
                self.car_register_btn.setEnabled(code is None and bool(self.selected_code))
                self.car_end_btn.setEnabled(code is not None)
            if hasattr(self, "operator_selected_label"):
                spot = self.service.spot(self.selected_code) if self.selected_code else None
                self.operator_selected_label.setText(
                    f"Selecionada: {spot.code} · {spot.status.value.title()}" if spot
                    else "Selecione uma vaga no mapa ou na tabela."
                )
            if hasattr(self, "operator_table"):
                self._refresh_operator_table()
        except Exception as exc:
            LOG.exception("Falha ao atualizar os dados persistidos; planta canônica mantida em consulta")
            self._storage_available = False
            if hasattr(self, "car_register_btn"):
                self.car_register_btn.setEnabled(False)
            if hasattr(self, "car_end_btn"):
                self.car_end_btn.setEnabled(False)
            if hasattr(self, "car_active_label"):
                self.car_active_label.setText("Dados do estacionamento indisponíveis; registro temporariamente desabilitado.")
            self._feedback(
                f"Não foi possível atualizar os dados do estacionamento ({type(exc).__name__}: {exc}). "
                "A planta permanece visível em modo de consulta; as vagas são exibidas como bloqueadas até o banco ser recuperado.",
                error=True,
            )

    def _refresh_operator_table(self, *args) -> None:
        if not hasattr(self, "operator_table"): return
        try:
            self._refreshing_table = True
            status = self.operator_status_filter.currentData() if hasattr(self, "operator_status_filter") else None
            query = self.operator_query.text().strip() if hasattr(self, "operator_query") else ""
            spots = self.service.operator_search(status, query)
            self.operator_table.blockSignals(True)
            self.operator_table.setRowCount(len(spots))
            for r, spot in enumerate(spots):
                self.operator_table.setItem(r, 0, QTableWidgetItem(spot.code))
                self.operator_table.setItem(r, 1, QTableWidgetItem(spot.status.value.title()))
            self.operator_table.blockSignals(False)
            if self.selected_code:
                for r in range(self.operator_table.rowCount()):
                    item = self.operator_table.item(r, 0)
                    if item and item.text() == self.selected_code:
                        self.operator_table.selectRow(r); break
            self._refreshing_table = False
        except Exception:
            self._refreshing_table = False
            LOG.exception("Falha ao consultar vagas no operador")

    def _operator_table_select(self) -> None:
        if self._refreshing_table:
            return
        rows = self.operator_table.selectionModel().selectedRows()
        if rows:
            item = self.operator_table.item(rows[0].row(), 0)
            if item: self._set_selected_spot(item.text(), from_table=True)

    def _on_spot_clicked(self, code: str, context: str) -> None:
        self._set_selected_spot(code)
        if context == "car":
            try:
                spot = self.service.spot(code)
                active_car = self.service.active_car()
            except Exception:
                LOG.exception("Não foi possível consultar a vaga clicada")
                self._feedback("Os dados do estacionamento não estão disponíveis; a planta está somente para consulta.", error=True)
                return
            if active_car:
                origin_id = f"S_{code}"
                origin_idx = self.car_origin.findData(origin_id)
                if origin_idx >= 0:
                    self.car_origin.setCurrentIndex(origin_idx)
                    self._feedback(f"Posição inicial selecionada: vaga {code}.")
            elif spot:
                self.car_register_btn.setText(f"Registrar {code} como meu carro")

    def _set_selected_spot(self, code: str, from_table: bool = False) -> None:
        self.selected_code = str(code or "").strip().upper() or None
        try:
            spot = self.service.spot(self.selected_code) if self.selected_code else None
        except Exception:
            LOG.exception("Não foi possível consultar o estado da vaga selecionada")
            spot = None
        self._refresh_all()
        if hasattr(self, "car_register_btn"):
            self.car_register_btn.setText(f"Registrar {code} como meu carro" if code else "Registrar vaga selecionada")
        if hasattr(self, "operator_table") and not from_table:
            for r in range(self.operator_table.rowCount()):
                item = self.operator_table.item(r, 0)
                if item and item.text() == code:
                    self.operator_table.selectRow(r); break

    def _on_node_clicked(self, node: str, context: str) -> None:
        combo = self.car_origin if context == "car" else None
        if combo is None: return
        idx = combo.findData(node)
        if idx >= 0:
            combo.setCurrentIndex(idx)
            label = combo.itemText(idx)
            self._feedback(f"Posição inicial selecionada: {label}.")
        else:
            self._feedback("Escolha uma entrada/saída ou uma vaga como posição inicial; pontos genéricos dos corredores não são opções.", error=True)

    def _find_car_route(self) -> None:
        try:
            origin = self.car_origin.currentData()
            route = self.service.find_car_route(origin)
            self.map_state["car"] = {"route": route, "progress": 0, "origin": origin, "target": self.service.active_car()}
            distance_m = map_units_to_meters(route.distance)
            self.car_route_summary.setText(
                f"Destino: vaga {self.service.active_car()}\n"
                f"Distância estimada: {distance_m:.0f} m"
            )
            self.car_instructions.clear()
            for item in route.instructions: self.car_instructions.addItem(item)
            if route.instructions:
                self.car_instructions.setCurrentRow(0)
            self.car_progress.setValue(100 if route.step_count == 0 else 0)
            self._refresh_all()
        except Exception as exc:
            LOG.exception("Falha ao calcular rota para o carro")
            self._feedback(str(exc), error=True)

    def _select_car_code(self) -> None:
        code = self.car_code_input.text().strip().upper()
        try:
            spot = self.service.spot(code)
        except Exception as exc:
            LOG.exception("Falha ao consultar código de vaga")
            self._feedback(f"Não foi possível consultar a vaga: {exc}", error=True)
            return
        if not spot:
            self._feedback(f"A vaga '{code or '(vazia)'}' não foi encontrada.", error=True)
            return
        self._set_selected_spot(spot.code)
        self._feedback(f"Vaga {spot.code} selecionada · estado: {spot.status.value}.")

    def _register_selected_car(self) -> None:
        if not self.selected_code:
            self._feedback("Selecione uma vaga na planta antes de registrar.", error=True); return
        try:
            if self.service.active_car():
                self._feedback("Já existe um veículo registrado. Encerre o estacionamento atual antes de registrar outro.", error=True)
                self._refresh_all()
                return
            spot = self.service.spot(self.selected_code)
        except Exception as exc:
            LOG.exception("Falha ao validar os dados antes do registro")
            self._feedback(f"Não foi possível validar a vaga: {exc}", error=True)
            self._refresh_all()
            return
        if spot is None:
            self._feedback(f"A vaga {self.selected_code} não foi encontrada.", error=True)
            return
        if spot.status is not SpotStatus.FREE:
            if spot.status is SpotStatus.OCCUPIED:
                message = f"Não é possível registrar a vaga {spot.code}: ela já está ocupada. Escolha uma vaga livre."
            else:
                message = f"Não é possível registrar a vaga {spot.code}: ela está bloqueada/indisponível. Escolha uma vaga livre."
            # Use um aviso visível, não apenas a barra de status, para a tentativa
            # inválida ficar clara. Nenhuma gravação ocorre nesse caminho.
            QMessageBox.warning(self, "Não foi possível registrar a vaga", message)
            return
        if QMessageBox.question(self, "Registrar veículo", f"Confirmar que seu veículo está estacionado na vaga {self.selected_code}?", QMessageBox.StandardButton.Yes | QMessageBox.StandardButton.No) != QMessageBox.StandardButton.Yes:
            return
        try:
            self.service.register_car(self.selected_code)
            self.map_state["car"] = {"route": None, "progress": 0}
            self.car_route_summary.setText("Veículo registrado. Agora selecione sua posição inicial e trace a rota.")
            self._feedback(f"Veículo registrado na vaga {self.selected_code}.")
            self._refresh_all()
        except Exception as exc:
            LOG.exception("Falha ao registrar veículo")
            self._feedback(str(exc), error=True)

    def _end_parking(self) -> None:
        try:
            code = self.service.active_car()
        except Exception as exc:
            LOG.exception("Falha ao consultar o estacionamento ativo")
            self._feedback(f"Não foi possível consultar o registro do veículo: {exc}", error=True)
            return
        if not code: self._feedback("Não há estacionamento ativo.", error=True); return
        answer = QMessageBox.question(self, "Encerrar estacionamento", f"Confirma que retirou o veículo da vaga {code}? A vaga será liberada.", QMessageBox.StandardButton.Yes | QMessageBox.StandardButton.No)
        if answer != QMessageBox.StandardButton.Yes: return
        try:
            released = self.service.end_parking()
            self.map_state["car"] = {"route": None, "progress": 0}
            self.car_instructions.clear(); self.car_route_summary.setText("Estacionamento encerrado. Você já pode registrar outro veículo.")
            self._feedback(f"Registro encerrado; vaga {released} liberada.")
            self._refresh_all()
        except Exception as exc:
            LOG.exception("Falha ao encerrar estacionamento")
            self._feedback(str(exc), error=True)

    def _advance_route(self, context: str) -> None:
        state = self.map_state.get(context, {})
        route = state.get("route")
        if not route:
            self._feedback("Calcule uma rota antes de avançar as etapas.", error=True); return
        # Uma etapa corresponde a uma instrução inteira, não a uma aresta
        # interna do grafo. O marcador usa o índice final associado a essa
        # instrução em RouteResult.instruction_targets.
        total_steps = route.step_count
        progress = min(state.get("progress", 0) + 1, total_steps)
        state["progress"] = progress
        percent = 100 if total_steps == 0 else int(progress * 100 / total_steps)
        if context == "car": self.car_progress.setValue(percent)
        self._refresh_all()
        listing = self.car_instructions
        listing.setCurrentRow(min(progress, max(listing.count() - 1, 0)))
        if total_steps == 0 or progress >= total_steps:
            self._feedback("Você chegou ao ponto de destino indicado na planta.")

    def _reset_route(self, context: str = "car") -> None:
        state = self.map_state.get("car", {})
        if state.get("route") and self.service.active_car():
            try:
                route = self.service.find_car_route(state.get("origin", self.car_origin.currentData()))
                state.update({"route": route, "progress": 0, "target": self.service.active_car()})
                self.car_instructions.clear()
                for item in route.instructions:
                    self.car_instructions.addItem(item)
                if route.instructions:
                    self.car_instructions.setCurrentRow(0)
                self.car_progress.setValue(100 if route.step_count == 0 else 0)
                self._refresh_all()
            except Exception as exc:
                state.update({"route": None, "progress": 0})
                self._feedback(str(exc), error=True)
        else:
            state.update({"route": None, "progress": 0})
            self._refresh_all()

    def _apply_spot_status(self) -> None:
        if not self.selected_code:
            self._feedback("Selecione uma vaga antes de alterar o estado.", error=True); return
        raw_status = self.operator_new_status.currentData()
        try:
            status = raw_status if isinstance(raw_status, SpotStatus) else SpotStatus(str(raw_status))
        except ValueError:
            self._feedback("Selecione um estado válido para a vaga.", error=True)
            return
        if QMessageBox.question(self, "Alterar estado", f"Alterar a vaga {self.selected_code} para '{status.value}'?", QMessageBox.StandardButton.Yes | QMessageBox.StandardButton.No) != QMessageBox.StandardButton.Yes:
            return
        try:
            self.service.change_spot_status(self.selected_code, status)
            self._recalculate_routes_after_change()
            notice = getattr(self, "pending_route_notice", None)
            self._feedback(notice or f"Estado da vaga {self.selected_code} atualizado para {status.value}.")
            self.pending_route_notice = None
            self._refresh_all()
        except Exception as exc:
            LOG.exception("Falha ao alterar estado da vaga")
            self._feedback(str(exc), error=True)

    def _recalculate_routes_after_change(self) -> None:
        car = self.map_state.get("car", {})
        if car.get("route") and self.service.active_car():
            try:
                route = self.service.find_car_route(car.get("origin", self.car_origin.currentData()))
                car.update({"route": route, "progress": 0, "target": self.service.active_car()})
                distance_m = map_units_to_meters(route.distance)
                self.car_route_summary.setText(
                    f"Rota atualizada · destino {self.service.active_car()} · "
                    f"distância estimada: {distance_m:.0f} m"
                )
                self.car_progress.setValue(100 if route.step_count == 0 else 0)
                self.car_instructions.clear()
                for item in route.instructions: self.car_instructions.addItem(item)
                if route.instructions:
                    self.car_instructions.setCurrentRow(0)
            except Exception as exc:
                car.update({"route": None, "progress": 0})
                self.car_route_summary.setText(f"A rota anterior não está disponível: {exc}. Selecione outro ponto de partida.")
    def _feedback(self, message: str, error: bool = False) -> None:
        # Mensagem não intrusiva na barra de status, preservando o fluxo de trabalho.
        self.statusBar().setStyleSheet(f"color: {'#ff9ca4' if error else '#6de2c2'}; padding: 5px;")
        self.statusBar().showMessage(message, 9000)

