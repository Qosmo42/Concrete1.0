"""ZMAX Pets - Main PySide6 GUI Application."""
from __future__ import annotations

import os
import subprocess
import sys
from pathlib import Path

from PySide6.QtCore import QSize, Qt, QTimer
from PySide6.QtGui import QAction, QBrush, QColor, QIcon, QLinearGradient, QPainter, QPixmap
from PySide6.QtWidgets import (
    QApplication,
    QButtonGroup,
    QCheckBox,
    QComboBox,
    QFileDialog,
    QFrame,
    QGridLayout,
    QHBoxLayout,
    QInputDialog,
    QLabel,
    QLineEdit,
    QMainWindow,
    QMenu,
    QMessageBox,
    QPlainTextEdit,
    QPushButton,
    QScrollArea,
    QSizePolicy,
    QSlider,
    QStackedWidget,
    QSystemTrayIcon,
    QVBoxLayout,
    QWidget,
)

from . import __app_name__, __version__
from .characters import (
    CharacterInfo,
    get_preview_frames,
    import_custom_character,
    scan_characters,
)
from .config import (
    ConfigManager,
    get_app_root,
    is_windows_autostart_enabled,
    set_windows_autostart,
)
from .engine import ShimejiEngine
from .i18n import Translator
from .theme import COLORS, QSS


class HeroBannerWidget(QFrame):
    """Tasteful hero card with anime banner art and subtle dark gradient scrim."""

    def __init__(self, parent=None):
        super().__init__(parent)
        self.setObjectName("HeroCard")
        self.setMinimumHeight(210)
        self.setMaximumHeight(245)
        self._pixmap: QPixmap | None = None
        self._rtl = True

    def set_banner(self, path: Path, rtl: bool) -> None:
        self._rtl = rtl
        if path.exists():
            self._pixmap = QPixmap(str(path))
        else:
            self._pixmap = None
        self.update()

    def paintEvent(self, event):
        super().paintEvent(event)
        if not self._pixmap or self._pixmap.isNull():
            return
        painter = QPainter(self)
        painter.setRenderHint(QPainter.RenderHint.Antialiasing)
        painter.setRenderHint(QPainter.RenderHint.SmoothPixmapTransform)

        rect = self.rect().adjusted(1, 1, -1, -1)
        scaled = self._pixmap.scaled(
            rect.size(),
            Qt.AspectRatioMode.KeepAspectRatioByExpanding,
            Qt.TransformationMode.SmoothTransformation,
        )
        sx = max(0, (scaled.width() - rect.width()) // 2)
        sy = max(0, (scaled.height() - rect.height()) // 3)

        # Clip to rounded card
        from PySide6.QtGui import QPainterPath
        clip = QPainterPath()
        clip.addRoundedRect(float(rect.x()), float(rect.y()), float(rect.width()), float(rect.height()), 15.0, 15.0)
        painter.setClipPath(clip)
        painter.drawPixmap(rect.topLeft(), scaled, scaled.rect().adjusted(sx, sy, -(scaled.width() - rect.width() - sx), -(scaled.height() - rect.height() - sy)))

        # Soft dark gradient scrim on the text side so text stays crisp & never cluttered
        grad = QLinearGradient(
            float(rect.right() if self._rtl else rect.left()), 0.0,
            float(rect.left() if self._rtl else rect.right()), 0.0,
        )
        grad.setColorAt(0.0, QColor(6, 9, 16, 232))
        grad.setColorAt(0.45, QColor(6, 9, 16, 175))
        grad.setColorAt(0.75, QColor(6, 9, 16, 60))
        grad.setColorAt(1.0, QColor(6, 9, 16, 15))
        painter.fillRect(rect, QBrush(grad))
        painter.end()


class AnimatedPreviewWidget(QFrame):
    """Plays animated character frames using real shime*.png sprites."""

    def __init__(self, tr: Translator, on_toggle_callback, parent=None):
        super().__init__(parent)
        self.tr = tr
        self.on_toggle = on_toggle_callback
        self.setObjectName("Card")
        self.setFixedWidth(260)

        self._char: CharacterInfo | None = None
        self._frames: list[QPixmap] = []
        self._frame_idx = 0
        self._playing = True
        self._is_active = False

        self._timer = QTimer(self)
        self._timer.setInterval(240)
        self._timer.timeout.connect(self._advance_frame)

        layout = QVBoxLayout(self)
        layout.setContentsMargins(16, 16, 16, 16)
        layout.setSpacing(10)

        self.lbl_title = QLabel()
        self.lbl_title.setObjectName("SectionTitle")
        layout.addWidget(self.lbl_title)

        self.stage = QFrame()
        self.stage.setStyleSheet(
            "background-color: #070B14; border: 1px solid #19263F; border-radius: 12px;"
        )
        self.stage.setFixedHeight(190)
        stage_layout = QVBoxLayout(self.stage)
        stage_layout.setContentsMargins(8, 8, 8, 8)

        self.lbl_sprite = QLabel()
        self.lbl_sprite.setAlignment(Qt.AlignmentFlag.AlignCenter)
        self.lbl_sprite.setWordWrap(True)
        self.lbl_sprite.setStyleSheet("border: none; background: transparent; color: #7C92B2;")
        stage_layout.addWidget(self.lbl_sprite)
        layout.addWidget(self.stage)

        self.lbl_name = QLabel("-")
        self.lbl_name.setStyleSheet("font-size: 15px; font-weight: 700; color: #EAF2FF;")
        self.lbl_name.setWordWrap(True)
        layout.addWidget(self.lbl_name)

        self.lbl_meta = QLabel("")
        self.lbl_meta.setObjectName("MutedLabel")
        self.lbl_meta.setWordWrap(True)
        layout.addWidget(self.lbl_meta)

        self.btn_play = QPushButton()
        self.btn_play.setObjectName("SecondaryBtn")
        self.btn_play.clicked.connect(self._toggle_play)
        layout.addWidget(self.btn_play)

        self.btn_toggle_char = QPushButton()
        self.btn_toggle_char.setObjectName("PrimaryBtn")
        self.btn_toggle_char.clicked.connect(self._handle_toggle_char)
        layout.addWidget(self.btn_toggle_char)

        layout.addStretch(1)
        self.retranslate()

    def retranslate(self) -> None:
        self.lbl_title.setText(self.tr.t("preview_title"))
        self.btn_play.setText(
            self.tr.t("preview_pause") if self._playing else self.tr.t("preview_play")
        )
        if self._char is None:
            self.lbl_sprite.setText(self.tr.t("preview_none"))
            self.btn_play.setEnabled(False)
            self.btn_toggle_char.setEnabled(False)
            self.btn_toggle_char.setText(self.tr.t("btn_enable"))
        else:
            self._update_meta()
            self.btn_play.setEnabled(len(self._frames) > 1)
            self.btn_toggle_char.setEnabled(True)
            self.btn_toggle_char.setText(
                self.tr.t("btn_disable") if self._is_active else self.tr.t("btn_enable")
            )

    def _update_meta(self) -> None:
        if not self._char:
            return
        cat_label = self.tr.t(f"cat_{self._char.category}")
        self.lbl_meta.setText(
            f"{self.tr.t('preview_category')}: {cat_label}\n"
            f"{self.tr.t('preview_frames')}: {self._char.frame_count}"
        )

    def show_character(self, char: CharacterInfo, is_active: bool) -> None:
        self._char = char
        self._is_active = is_active
        self.lbl_name.setText(char.display_name)
        self._frames = []
        for path in get_preview_frames(char.folder):
            pm = QPixmap(str(path))
            if not pm.isNull():
                self._frames.append(
                    pm.scaled(148, 148, Qt.AspectRatioMode.KeepAspectRatio, Qt.TransformationMode.SmoothTransformation)
                )
        self._frame_idx = 0
        if self._frames:
            self.lbl_sprite.setPixmap(self._frames[0])
            self.lbl_sprite.setText("")
        else:
            self.lbl_sprite.setPixmap(QPixmap())
            self.lbl_sprite.setText(char.display_name)
        self._playing = len(self._frames) > 1
        if self._playing:
            self._timer.start()
        else:
            self._timer.stop()
        self.retranslate()

    def set_active_state(self, char_id: str, is_active: bool) -> None:
        if self._char and self._char.id == char_id:
            self._is_active = is_active
            self.retranslate()

    def _advance_frame(self) -> None:
        if not self._frames:
            return
        self._frame_idx = (self._frame_idx + 1) % len(self._frames)
        self.lbl_sprite.setPixmap(self._frames[self._frame_idx])

    def _toggle_play(self) -> None:
        self._playing = not self._playing
        if self._playing and len(self._frames) > 1:
            self._timer.start()
        else:
            self._timer.stop()
        self.retranslate()

    def _handle_toggle_char(self) -> None:
        if self._char:
            self.on_toggle(self._char.id)


class ZMaxPetsWindow(QMainWindow):
    def __init__(self):
        super().__init__()
        self.app_root = get_app_root()
        self.assets_dir = self.app_root / "assets"
        self.config = ConfigManager(self.app_root)
        self.tr = Translator(self.config.data.get("language", "ar"))
        self.engine = ShimejiEngine(self.app_root)

        self.characters: list[CharacterInfo] = []
        self.filtered_chars: list[CharacterInfo] = []
        self.char_cards: dict[str, tuple[QFrame, QPushButton]] = {}
        self.current_category = "all"
        self.current_search = ""
        self._max_cards_rendered = 60
        self._force_quit = False
        self._pixmap_cache: dict[str, QPixmap] = {}
        self._loading_ui = False

        # App Icon
        ico_path = self.assets_dir / "zmax_pets.ico"
        logo_path = self.assets_dir / "zmax_logo.png"
        self.app_icon = QIcon(str(ico_path)) if ico_path.exists() else QIcon(str(logo_path))
        self.setWindowIcon(self.app_icon)

        self.setMinimumSize(940, 620)
        self.resize(1180, 760)

        self._build_ui()
        self._build_tray()
        self._reload_characters()
        self._apply_language(initial=True)

        # Periodic status sync timer (detects exited Java processes)
        self._status_timer = QTimer(self)
        self._status_timer.setInterval(2000)
        self._status_timer.timeout.connect(self._refresh_status_views)
        self._status_timer.start()

        # Saved badge auto-hide timer
        self._saved_timer = QTimer(self)
        self._saved_timer.setSingleShot(True)
        self._saved_timer.setInterval(1800)
        self._saved_timer.timeout.connect(lambda: self.lbl_saved_badge.setVisible(False))

        # Optional auto-launch enabled pets on startup
        if self.config.data.get("auto_launch_pets", False):
            QTimer.singleShot(400, self.start_enabled_characters)

    # ------------------------------------------------------------------ UI Build
    def _build_ui(self) -> None:
        self.root = QWidget()
        self.root.setObjectName("RootWidget")
        self.setCentralWidget(self.root)

        self.main_layout = QHBoxLayout(self.root)
        self.main_layout.setContentsMargins(0, 0, 0, 0)
        self.main_layout.setSpacing(0)

        # Sidebar
        self.sidebar = QWidget()
        self.sidebar.setObjectName("Sidebar")
        self.sidebar.setFixedWidth(258)
        sb_layout = QVBoxLayout(self.sidebar)
        sb_layout.setContentsMargins(16, 20, 16, 18)
        sb_layout.setSpacing(10)

        # Brand header
        brand_row = QHBoxLayout()
        brand_row.setSpacing(10)
        self.lbl_logo = QLabel()
        logo_png = self.assets_dir / "zmax_logo.png"
        if logo_png.exists():
            self.lbl_logo.setPixmap(
                QPixmap(str(logo_png)).scaled(42, 42, Qt.AspectRatioMode.KeepAspectRatio, Qt.TransformationMode.SmoothTransformation)
            )
        self.lbl_logo.setFixedSize(44, 44)
        brand_row.addWidget(self.lbl_logo)

        brand_text = QVBoxLayout()
        brand_text.setSpacing(1)
        self.lbl_brand_title = QLabel("ZMAX Pets")
        self.lbl_brand_title.setObjectName("BrandTitle")
        self.lbl_brand_sub = QLabel()
        self.lbl_brand_sub.setObjectName("BrandSub")
        brand_text.addWidget(self.lbl_brand_title)
        brand_text.addWidget(self.lbl_brand_sub)
        brand_row.addLayout(brand_text, 1)
        sb_layout.addLayout(brand_row)

        sb_layout.addSpacing(12)

        # Navigation buttons
        self.nav_group = QButtonGroup(self)
        self.nav_group.setExclusive(True)
        self.nav_buttons: list[QPushButton] = []

        nav_keys = [
            ("dashboard", "🏠", 0),
            ("library", "🎭", 1),
            ("controls", "🎛", 2),
            ("settings", "⚙", 3),
            ("about", "ℹ", 4),
        ]
        for key, icon, idx in nav_keys:
            btn = QPushButton()
            btn.setObjectName("NavBtn")
            btn.setCheckable(True)
            btn.setCursor(Qt.CursorShape.PointingHandCursor)
            btn.setProperty("nav_key", key)
            btn.setProperty("nav_icon", icon)
            btn.clicked.connect(lambda checked, i=idx: self._switch_page(i))
            self.nav_group.addButton(btn, idx)
            self.nav_buttons.append(btn)
            sb_layout.addWidget(btn)

        self.nav_buttons[0].setChecked(True)
        sb_layout.addStretch(1)

        # Bottom controls in sidebar: status dot + language toggle
        self.lbl_sb_status = QLabel()
        self.lbl_sb_status.setObjectName("MutedLabel")
        self.lbl_sb_status.setContentsMargins(6, 4, 6, 4)
        sb_layout.addWidget(self.lbl_sb_status)

        bottom_row = QHBoxLayout()
        bottom_row.setSpacing(8)
        self.btn_lang = QPushButton()
        self.btn_lang.setObjectName("LangBtn")
        self.btn_lang.setCursor(Qt.CursorShape.PointingHandCursor)
        self.btn_lang.clicked.connect(self._toggle_language)
        bottom_row.addWidget(self.btn_lang)

        self.btn_sb_tray = QPushButton("🗕")
        self.btn_sb_tray.setObjectName("SecondaryBtn")
        self.btn_sb_tray.setFixedWidth(44)
        self.btn_sb_tray.setCursor(Qt.CursorShape.PointingHandCursor)
        self.btn_sb_tray.clicked.connect(self._minimize_to_tray)
        bottom_row.addWidget(self.btn_sb_tray)
        sb_layout.addLayout(bottom_row)

        self.main_layout.addWidget(self.sidebar)

        # Stacked content area
        self.pages = QStackedWidget()
        self.pages.addWidget(self._build_dashboard_page())
        self.pages.addWidget(self._build_library_page())
        self.pages.addWidget(self._build_controls_page())
        self.pages.addWidget(self._build_settings_page())
        self.pages.addWidget(self._build_about_page())
        self.main_layout.addWidget(self.pages, 1)

    def _make_scroll_page(self) -> tuple[QScrollArea, QVBoxLayout]:
        scroll = QScrollArea()
        scroll.setWidgetResizable(True)
        scroll.setFrameShape(QFrame.Shape.NoFrame)
        container = QWidget()
        container.setObjectName("ScrollContent")
        container.setStyleSheet("QWidget#ScrollContent { background: transparent; }")
        layout = QVBoxLayout(container)
        layout.setContentsMargins(28, 24, 28, 24)
        layout.setSpacing(18)
        scroll.setWidget(container)
        return scroll, layout

    # ------------------------------------------------------------------ Dashboard Page
    def _build_dashboard_page(self) -> QWidget:
        scroll, layout = self._make_scroll_page()

        # Hero Banner
        self.hero_card = HeroBannerWidget()
        hero_layout = QVBoxLayout(self.hero_card)
        hero_layout.setContentsMargins(28, 24, 28, 24)
        hero_layout.setSpacing(10)

        badge_row = QHBoxLayout()
        self.lbl_hero_badge = QLabel()
        self.lbl_hero_badge.setObjectName("HeroBadge")
        badge_row.addWidget(self.lbl_hero_badge)
        badge_row.addStretch(1)
        hero_layout.addLayout(badge_row)

        self.lbl_hero_title = QLabel()
        self.lbl_hero_title.setObjectName("HeroTitle")
        self.lbl_hero_title.setWordWrap(True)
        hero_layout.addWidget(self.lbl_hero_title)

        self.lbl_hero_sub = QLabel()
        self.lbl_hero_sub.setObjectName("HeroSubtitle")
        self.lbl_hero_sub.setWordWrap(True)
        self.lbl_hero_sub.setMaximumWidth(420)
        hero_layout.addWidget(self.lbl_hero_sub)

        hero_btns = QHBoxLayout()
        hero_btns.setSpacing(10)
        self.btn_hero_start = QPushButton()
        self.btn_hero_start.setObjectName("PrimaryBtn")
        self.btn_hero_start.setCursor(Qt.CursorShape.PointingHandCursor)
        self.btn_hero_start.clicked.connect(self.start_enabled_characters)

        self.btn_hero_stop = QPushButton()
        self.btn_hero_stop.setObjectName("DangerBtn")
        self.btn_hero_stop.setCursor(Qt.CursorShape.PointingHandCursor)
        self.btn_hero_stop.clicked.connect(self.stop_all_characters)

        self.btn_hero_lib = QPushButton()
        self.btn_hero_lib.setObjectName("SecondaryBtn")
        self.btn_hero_lib.setCursor(Qt.CursorShape.PointingHandCursor)
        self.btn_hero_lib.clicked.connect(lambda: self._switch_page(1))

        hero_btns.addWidget(self.btn_hero_start)
        hero_btns.addWidget(self.btn_hero_stop)
        hero_btns.addWidget(self.btn_hero_lib)
        hero_btns.addStretch(1)
        hero_layout.addSpacing(4)
        hero_layout.addLayout(hero_btns)
        hero_layout.addStretch(1)
        layout.addWidget(self.hero_card)

        # Stats Row
        stats_layout = QHBoxLayout()
        stats_layout.setSpacing(14)
        self.stat_widgets: dict[str, tuple[QLabel, QLabel]] = {}
        for key in ("active", "library", "anime", "cats"):
            card = QFrame()
            card.setObjectName("StatCard")
            cl = QVBoxLayout(card)
            cl.setContentsMargins(18, 16, 18, 16)
            cl.setSpacing(4)
            val = QLabel("0")
            val.setObjectName("StatValue")
            lbl = QLabel()
            lbl.setObjectName("StatLabel")
            cl.addWidget(val)
            cl.addWidget(lbl)
            stats_layout.addWidget(card, 1)
            self.stat_widgets[key] = (val, lbl)
        layout.addLayout(stats_layout)

        # Quick Access Card
        quick_card = QFrame()
        quick_card.setObjectName("Card")
        ql = QVBoxLayout(quick_card)
        ql.setContentsMargins(20, 18, 20, 18)
        ql.setSpacing(12)

        self.lbl_quick_title = QLabel()
        self.lbl_quick_title.setObjectName("SectionTitle")
        ql.addWidget(self.lbl_quick_title)

        self.quick_running_box = QHBoxLayout()
        self.quick_running_box.setSpacing(10)
        self.lbl_quick_empty = QLabel()
        self.lbl_quick_empty.setObjectName("MutedLabel")
        self.lbl_quick_empty.setWordWrap(True)
        ql.addWidget(self.lbl_quick_empty)
        ql.addLayout(self.quick_running_box)

        tip_frame = QFrame()
        tip_frame.setStyleSheet(
            "background-color: rgba(0, 200, 255, 0.08); border: 1px solid rgba(0, 200, 255, 0.25); border-radius: 10px;"
        )
        tl = QHBoxLayout(tip_frame)
        tl.setContentsMargins(14, 10, 14, 10)
        self.lbl_quick_tip = QLabel()
        self.lbl_quick_tip.setWordWrap(True)
        self.lbl_quick_tip.setStyleSheet("color: #B8D8F5; font-size: 12px; border: none; background: transparent;")
        tl.addWidget(self.lbl_quick_tip)
        ql.addWidget(tip_frame)

        layout.addWidget(quick_card)
        layout.addStretch(1)
        return scroll

    # ------------------------------------------------------------------ Library Page
    def _build_library_page(self) -> QWidget:
        page = QWidget()
        page.setObjectName("LibraryPage")
        page.setStyleSheet("QWidget#LibraryPage { background: transparent; }")
        outer = QVBoxLayout(page)
        outer.setContentsMargins(28, 22, 28, 18)
        outer.setSpacing(14)

        # Header row
        header = QHBoxLayout()
        htext = QVBoxLayout()
        htext.setSpacing(2)
        self.lbl_lib_title = QLabel()
        self.lbl_lib_title.setObjectName("PageTitle")
        self.lbl_lib_sub = QLabel()
        self.lbl_lib_sub.setObjectName("PageSubtitle")
        htext.addWidget(self.lbl_lib_title)
        htext.addWidget(self.lbl_lib_sub)
        header.addLayout(htext, 1)

        self.btn_import = QPushButton()
        self.btn_import.setObjectName("PrimaryBtn")
        self.btn_import.setCursor(Qt.CursorShape.PointingHandCursor)
        self.btn_import.clicked.connect(self._import_custom_dialog)
        header.addWidget(self.btn_import)
        outer.addLayout(header)

        # Search + Filter row
        filter_row = QHBoxLayout()
        filter_row.setSpacing(8)
        self.txt_search = QLineEdit()
        self.txt_search.setMinimumWidth(220)
        self.txt_search.textChanged.connect(self._on_search_changed)
        filter_row.addWidget(self.txt_search, 1)

        self.filter_group = QButtonGroup(self)
        self.filter_group.setExclusive(True)
        self.filter_buttons: dict[str, QPushButton] = {}
        for cat in ("all", "anime", "cats", "custom", "active"):
            btn = QPushButton()
            btn.setObjectName("FilterBtn")
            btn.setCheckable(True)
            btn.setCursor(Qt.CursorShape.PointingHandCursor)
            btn.clicked.connect(lambda checked, c=cat: self._on_category_changed(c))
            self.filter_group.addButton(btn)
            self.filter_buttons[cat] = btn
            filter_row.addWidget(btn)
        self.filter_buttons["all"].setChecked(True)

        self.btn_refresh_lib = QPushButton()
        self.btn_refresh_lib.setObjectName("SecondaryBtn")
        self.btn_refresh_lib.clicked.connect(self._reload_characters)
        filter_row.addWidget(self.btn_refresh_lib)
        outer.addLayout(filter_row)

        self.lbl_lib_count = QLabel()
        self.lbl_lib_count.setObjectName("MutedLabel")
        outer.addWidget(self.lbl_lib_count)

        # Main split: scrollable card grid + animated preview panel
        body = QHBoxLayout()
        body.setSpacing(16)

        self.lib_scroll = QScrollArea()
        self.lib_scroll.setWidgetResizable(True)
        self.lib_scroll.setFrameShape(QFrame.Shape.NoFrame)
        self.lib_grid_host = QWidget()
        self.lib_grid_host.setObjectName("LibGridHost")
        self.lib_grid_host.setStyleSheet("QWidget#LibGridHost { background: transparent; }")
        self.lib_grid_outer = QVBoxLayout(self.lib_grid_host)
        self.lib_grid_outer.setContentsMargins(0, 0, 6, 0)
        self.lib_grid_outer.setSpacing(12)

        self.lib_grid = QGridLayout()
        self.lib_grid.setSpacing(12)
        self.lib_grid_outer.addLayout(self.lib_grid)

        self.btn_load_more = QPushButton("Load more...")
        self.btn_load_more.setObjectName("SecondaryBtn")
        self.btn_load_more.clicked.connect(self._load_more_cards)
        self.btn_load_more.setVisible(False)
        self.lib_grid_outer.addWidget(self.btn_load_more, alignment=Qt.AlignmentFlag.AlignCenter)
        self.lib_grid_outer.addStretch(1)

        self.lib_scroll.setWidget(self.lib_grid_host)
        body.addWidget(self.lib_scroll, 1)

        self.preview_panel = AnimatedPreviewWidget(self.tr, self._toggle_character_enabled)
        body.addWidget(self.preview_panel)

        outer.addLayout(body, 1)
        return page

    # ------------------------------------------------------------------ Controls Page
    def _build_controls_page(self) -> QWidget:
        scroll, layout = self._make_scroll_page()

        # Header + auto-saved badge
        header = QHBoxLayout()
        htext = QVBoxLayout()
        htext.setSpacing(2)
        self.lbl_ctrl_title = QLabel()
        self.lbl_ctrl_title.setObjectName("PageTitle")
        self.lbl_ctrl_sub = QLabel()
        self.lbl_ctrl_sub.setObjectName("PageSubtitle")
        htext.addWidget(self.lbl_ctrl_title)
        htext.addWidget(self.lbl_ctrl_sub)
        header.addLayout(htext, 1)

        self.lbl_saved_badge = QLabel()
        self.lbl_saved_badge.setObjectName("SavedBadge")
        self.lbl_saved_badge.setVisible(False)
        header.addWidget(self.lbl_saved_badge)
        layout.addLayout(header)

        # Master buttons card
        master_card = QFrame()
        master_card.setObjectName("Card")
        ml = QVBoxLayout(master_card)
        ml.setContentsMargins(20, 18, 20, 18)
        ml.setSpacing(12)
        self.lbl_ctrl_master = QLabel()
        self.lbl_ctrl_master.setObjectName("SectionTitle")
        ml.addWidget(self.lbl_ctrl_master)

        mb_row = QHBoxLayout()
        mb_row.setSpacing(10)
        self.btn_ctrl_start = QPushButton()
        self.btn_ctrl_start.setObjectName("PrimaryBtn")
        self.btn_ctrl_start.clicked.connect(self.start_enabled_characters)

        self.btn_ctrl_stop = QPushButton()
        self.btn_ctrl_stop.setObjectName("DangerBtn")
        self.btn_ctrl_stop.clicked.connect(self.stop_all_characters)

        self.btn_ctrl_restart = QPushButton()
        self.btn_ctrl_restart.setObjectName("SecondaryBtn")
        self.btn_ctrl_restart.clicked.connect(self.restart_all_characters)

        mb_row.addWidget(self.btn_ctrl_start)
        mb_row.addWidget(self.btn_ctrl_stop)
        mb_row.addWidget(self.btn_ctrl_restart)
        mb_row.addStretch(1)
        ml.addLayout(mb_row)

        self.lbl_ctrl_apply_note = QLabel()
        self.lbl_ctrl_apply_note.setObjectName("MutedLabel")
        self.lbl_ctrl_apply_note.setWordWrap(True)
        ml.addWidget(self.lbl_ctrl_apply_note)
        layout.addWidget(master_card)

        # Sliders card
        sliders_card = QFrame()
        sliders_card.setObjectName("Card")
        sl = QVBoxLayout(sliders_card)
        sl.setContentsMargins(20, 18, 20, 18)
        sl.setSpacing(16)
        self.lbl_ctrl_sliders = QLabel()
        self.lbl_ctrl_sliders.setObjectName("SectionTitle")
        sl.addWidget(self.lbl_ctrl_sliders)

        # Count slider
        self.lbl_count_title = QLabel()
        self.lbl_count_val = QLabel("1")
        self.lbl_count_val.setStyleSheet(f"color: {COLORS['neon']}; font-weight: 700; font-size: 14px;")
        c_head = QHBoxLayout()
        c_head.addWidget(self.lbl_count_title)
        c_head.addStretch(1)
        c_head.addWidget(self.lbl_count_val)
        sl.addLayout(c_head)

        self.slider_count = QSlider(Qt.Orientation.Horizontal)
        self.slider_count.setLayoutDirection(Qt.LayoutDirection.LeftToRight)
        self.slider_count.setRange(1, 10)
        self.slider_count.setValue(self.config.data["count_per_character"])
        self.slider_count.valueChanged.connect(self._on_controls_changed)
        sl.addWidget(self.slider_count)
        self.lbl_count_desc = QLabel()
        self.lbl_count_desc.setObjectName("MutedLabel")
        sl.addWidget(self.lbl_count_desc)

        # Scale slider (50..200)
        self.lbl_size_title = QLabel()
        self.lbl_size_val = QLabel("100%")
        self.lbl_size_val.setStyleSheet(f"color: {COLORS['neon']}; font-weight: 700; font-size: 14px;")
        s_head = QHBoxLayout()
        s_head.addWidget(self.lbl_size_title)
        s_head.addStretch(1)
        s_head.addWidget(self.lbl_size_val)
        sl.addLayout(s_head)

        self.slider_size = QSlider(Qt.Orientation.Horizontal)
        self.slider_size.setLayoutDirection(Qt.LayoutDirection.LeftToRight)
        self.slider_size.setRange(50, 200)
        self.slider_size.setSingleStep(5)
        self.slider_size.setValue(int(round(self.config.data["scale"] * 100)))
        self.slider_size.valueChanged.connect(self._on_controls_changed)
        sl.addWidget(self.slider_size)
        self.lbl_size_desc = QLabel()
        self.lbl_size_desc.setObjectName("MutedLabel")
        sl.addWidget(self.lbl_size_desc)

        # Speed slider (50..200)
        self.lbl_speed_title = QLabel()
        self.lbl_speed_val = QLabel("100%")
        self.lbl_speed_val.setStyleSheet(f"color: {COLORS['neon']}; font-weight: 700; font-size: 14px;")
        sp_head = QHBoxLayout()
        sp_head.addWidget(self.lbl_speed_title)
        sp_head.addStretch(1)
        sp_head.addWidget(self.lbl_speed_val)
        sl.addLayout(sp_head)

        self.slider_speed = QSlider(Qt.Orientation.Horizontal)
        self.slider_speed.setLayoutDirection(Qt.LayoutDirection.LeftToRight)
        self.slider_speed.setRange(50, 200)
        self.slider_speed.setSingleStep(5)
        self.slider_speed.setValue(int(round(self.config.data["speed"] * 100)))
        self.slider_speed.valueChanged.connect(self._on_controls_changed)
        sl.addWidget(self.slider_speed)
        self.lbl_speed_desc = QLabel()
        self.lbl_speed_desc.setObjectName("MutedLabel")
        sl.addWidget(self.lbl_speed_desc)
        layout.addWidget(sliders_card)

        # Original Behavior Card
        beh_card = QFrame()
        beh_card.setObjectName("Card")
        bl = QVBoxLayout(beh_card)
        bl.setContentsMargins(20, 18, 20, 18)
        bl.setSpacing(10)
        self.lbl_ctrl_behavior = QLabel()
        self.lbl_ctrl_behavior.setObjectName("SectionTitle")
        bl.addWidget(self.lbl_ctrl_behavior)

        self.chk_self_clone = QCheckBox()
        self.chk_self_clone.setChecked(self.config.data.get("self_cloning", True))
        self.chk_self_clone.toggled.connect(self._on_controls_changed)
        bl.addWidget(self.chk_self_clone)

        self.lbl_self_clone_desc = QLabel()
        self.lbl_self_clone_desc.setObjectName("MutedLabel")
        self.lbl_self_clone_desc.setWordWrap(True)
        bl.addWidget(self.lbl_self_clone_desc)

        self.lbl_drag_hint = QLabel()
        self.lbl_drag_hint.setStyleSheet(f"color: {COLORS['neon']}; font-size: 12px;")
        self.lbl_drag_hint.setWordWrap(True)
        bl.addWidget(self.lbl_drag_hint)
        layout.addWidget(beh_card)

        # Original window.conf & titles.conf Card
        win_card = QFrame()
        win_card.setObjectName("Card")
        wl = QVBoxLayout(win_card)
        wl.setContentsMargins(20, 18, 20, 18)
        wl.setSpacing(12)

        win_hdr = QHBoxLayout()
        self.lbl_ctrl_windows = QLabel()
        self.lbl_ctrl_windows.setObjectName("SectionTitle")
        win_hdr.addWidget(self.lbl_ctrl_windows)
        win_hdr.addStretch(1)
        self.btn_reset_win = QPushButton()
        self.btn_reset_win.setObjectName("SecondaryBtn")
        self.btn_reset_win.clicked.connect(self._reset_window_conf)
        win_hdr.addWidget(self.btn_reset_win)
        wl.addLayout(win_hdr)

        vals = self.config.read_window_conf()
        grid = QGridLayout()
        grid.setSpacing(10)
        self.win_inputs: list[QLineEdit] = []
        for idx, (label_txt, val) in enumerate(zip(("X offset:", "Y offset:", "Width add:", "Height add:"), vals)):
            lbl = QLabel(label_txt)
            lbl.setObjectName("MutedLabel")
            inp = QLineEdit(val)
            inp.textChanged.connect(self._on_window_conf_changed)
            grid.addWidget(lbl, idx // 2, (idx % 2) * 2)
            grid.addWidget(inp, idx // 2, (idx % 2) * 2 + 1)
            self.win_inputs.append(inp)
        wl.addLayout(grid)

        self.lbl_ctrl_titles = QLabel()
        self.lbl_ctrl_titles.setObjectName("SectionTitle")
        wl.addWidget(self.lbl_ctrl_titles)
        self.lbl_ctrl_titles_hint = QLabel()
        self.lbl_ctrl_titles_hint.setObjectName("MutedLabel")
        wl.addWidget(self.lbl_ctrl_titles_hint)

        self.txt_titles = QPlainTextEdit()
        self.txt_titles.setMaximumHeight(95)
        self.txt_titles.setPlainText(self.config.read_titles_conf())
        self.txt_titles.textChanged.connect(self._on_titles_conf_changed)
        wl.addWidget(self.txt_titles)
        layout.addWidget(win_card)

        # Reminders & Dialogues Card (migrated from legacy Settings app)
        rem_data = self.config.read_reminders_conf()
        self._rem_extra_lines = list(rem_data.get("extra_lines", []))
        rem_card = QFrame()
        rem_card.setObjectName("Card")
        rl = QVBoxLayout(rem_card)
        rl.setContentsMargins(20, 18, 20, 18)
        rl.setSpacing(10)

        self.lbl_ctrl_reminders = QLabel()
        self.lbl_ctrl_reminders.setObjectName("SectionTitle")
        rl.addWidget(self.lbl_ctrl_reminders)

        self.chk_rem_enabled = QCheckBox()
        self.chk_rem_enabled.setChecked(rem_data.get("enabled", True))
        self.chk_rem_enabled.toggled.connect(self._on_reminders_changed)
        rl.addWidget(self.chk_rem_enabled)

        self.chk_rem_sound = QCheckBox()
        self.chk_rem_sound.setChecked(rem_data.get("soundEnabled", True))
        self.chk_rem_sound.toggled.connect(self._on_reminders_changed)
        rl.addWidget(self.chk_rem_sound)

        self.chk_rem_idle = QCheckBox()
        self.chk_rem_idle.setChecked(rem_data.get("randomIdleChatEnabled", True))
        self.chk_rem_idle.toggled.connect(self._on_reminders_changed)
        rl.addWidget(self.chk_rem_idle)

        rem_grid = QGridLayout()
        rem_grid.setSpacing(10)
        self.lbl_rem_water = QLabel()
        self.lbl_rem_water.setObjectName("MutedLabel")
        self.inp_rem_water = QLineEdit(str(rem_data.get("water_minutes", 60)))
        self.inp_rem_water.textChanged.connect(self._on_reminders_changed)

        self.lbl_rem_rest = QLabel()
        self.lbl_rem_rest.setObjectName("MutedLabel")
        self.inp_rem_rest = QLineEdit(str(rem_data.get("rest_minutes", 45)))
        self.inp_rem_rest.textChanged.connect(self._on_reminders_changed)

        rem_grid.addWidget(self.lbl_rem_water, 0, 0)
        rem_grid.addWidget(self.inp_rem_water, 0, 1)
        rem_grid.addWidget(self.lbl_rem_rest, 0, 2)
        rem_grid.addWidget(self.inp_rem_rest, 0, 3)
        rl.addLayout(rem_grid)

        self.lbl_rem_dialogues = QLabel()
        self.lbl_rem_dialogues.setObjectName("SectionTitle")
        rl.addWidget(self.lbl_rem_dialogues)
        self.lbl_rem_dialogues_hint = QLabel()
        self.lbl_rem_dialogues_hint.setObjectName("MutedLabel")
        rl.addWidget(self.lbl_rem_dialogues_hint)

        self.txt_dialogues = QPlainTextEdit()
        self.txt_dialogues.setMaximumHeight(95)
        self.txt_dialogues.setPlainText(self.config.read_dialogues_conf())
        self.txt_dialogues.textChanged.connect(self._on_dialogues_changed)
        rl.addWidget(self.txt_dialogues)
        layout.addWidget(rem_card)

        layout.addStretch(1)
        return scroll

    # ------------------------------------------------------------------ Settings Page
    def _build_settings_page(self) -> QWidget:
        scroll, layout = self._make_scroll_page()

        self.lbl_set_title = QLabel()
        self.lbl_set_title.setObjectName("PageTitle")
        self.lbl_set_sub = QLabel()
        self.lbl_set_sub.setObjectName("PageSubtitle")
        layout.addWidget(self.lbl_set_title)
        layout.addWidget(self.lbl_set_sub)

        # General Card
        gen_card = QFrame()
        gen_card.setObjectName("Card")
        gl = QVBoxLayout(gen_card)
        gl.setContentsMargins(20, 18, 20, 18)
        gl.setSpacing(12)

        self.lbl_set_general = QLabel()
        self.lbl_set_general.setObjectName("SectionTitle")
        gl.addWidget(self.lbl_set_general)

        lang_row = QHBoxLayout()
        self.lbl_set_lang = QLabel()
        self.combo_lang = QComboBox()
        self.combo_lang.addItem("العربية (RTL)", "ar")
        self.combo_lang.addItem("English (LTR)", "en")
        idx = 0 if self.tr.lang == "ar" else 1
        self.combo_lang.setCurrentIndex(idx)
        self.combo_lang.currentIndexChanged.connect(self._on_lang_combo_changed)
        lang_row.addWidget(self.lbl_set_lang)
        lang_row.addStretch(1)
        lang_row.addWidget(self.combo_lang)
        gl.addLayout(lang_row)

        self.chk_autostart = QCheckBox()
        self.chk_autostart.setChecked(is_windows_autostart_enabled())
        self.chk_autostart.toggled.connect(self._on_autostart_toggled)
        gl.addWidget(self.chk_autostart)
        self.lbl_autostart_desc = QLabel()
        self.lbl_autostart_desc.setObjectName("MutedLabel")
        gl.addWidget(self.lbl_autostart_desc)

        self.chk_minimize_tray = QCheckBox()
        self.chk_minimize_tray.setChecked(self.config.data.get("minimize_to_tray", True))
        self.chk_minimize_tray.toggled.connect(self._on_settings_toggled)
        gl.addWidget(self.chk_minimize_tray)
        self.lbl_minimize_tray_desc = QLabel()
        self.lbl_minimize_tray_desc.setObjectName("MutedLabel")
        gl.addWidget(self.lbl_minimize_tray_desc)

        self.chk_start_minimized = QCheckBox()
        self.chk_start_minimized.setChecked(self.config.data.get("start_minimized", False))
        self.chk_start_minimized.toggled.connect(self._on_settings_toggled)
        gl.addWidget(self.chk_start_minimized)

        self.chk_auto_launch = QCheckBox()
        self.chk_auto_launch.setChecked(self.config.data.get("auto_launch_pets", False))
        self.chk_auto_launch.toggled.connect(self._on_settings_toggled)
        gl.addWidget(self.chk_auto_launch)

        tray_btn_row = QHBoxLayout()
        self.btn_minimize_now = QPushButton()
        self.btn_minimize_now.setObjectName("SecondaryBtn")
        self.btn_minimize_now.clicked.connect(self._minimize_to_tray)
        tray_btn_row.addWidget(self.btn_minimize_now)
        tray_btn_row.addStretch(1)
        gl.addLayout(tray_btn_row)
        layout.addWidget(gen_card)

        # Java & Paths Card
        paths_card = QFrame()
        paths_card.setObjectName("Card")
        pl = QVBoxLayout(paths_card)
        pl.setContentsMargins(20, 18, 20, 18)
        pl.setSpacing(12)

        self.lbl_java_title = QLabel()
        self.lbl_java_title.setObjectName("SectionTitle")
        pl.addWidget(self.lbl_java_title)

        self.lbl_java_status = QLabel()
        self.lbl_java_status.setWordWrap(True)
        pl.addWidget(self.lbl_java_status)

        self.lbl_paths_title = QLabel()
        self.lbl_paths_title.setObjectName("SectionTitle")
        pl.addWidget(self.lbl_paths_title)

        prow = QHBoxLayout()
        self.btn_open_folder = QPushButton()
        self.btn_open_folder.setObjectName("SecondaryBtn")
        self.btn_open_folder.clicked.connect(lambda: self._open_dir(self.app_root))
        self.btn_open_chars = QPushButton()
        self.btn_open_chars.setObjectName("SecondaryBtn")
        self.btn_open_chars.clicked.connect(lambda: self._open_dir(self.app_root / "characters"))
        prow.addWidget(self.btn_open_folder)
        prow.addWidget(self.btn_open_chars)
        prow.addStretch(1)
        pl.addLayout(prow)
        layout.addWidget(paths_card)

        # Reset Defaults Card
        reset_card = QFrame()
        reset_card.setObjectName("Card")
        rl = QVBoxLayout(reset_card)
        rl.setContentsMargins(20, 18, 20, 18)
        rl.setSpacing(10)
        self.lbl_reset_title = QLabel()
        self.lbl_reset_title.setObjectName("SectionTitle")
        rl.addWidget(self.lbl_reset_title)
        self.lbl_reset_desc = QLabel()
        self.lbl_reset_desc.setObjectName("MutedLabel")
        self.lbl_reset_desc.setWordWrap(True)
        rl.addWidget(self.lbl_reset_desc)

        rrow = QHBoxLayout()
        self.btn_reset_defaults = QPushButton()
        self.btn_reset_defaults.setObjectName("DangerBtn")
        self.btn_reset_defaults.clicked.connect(self._reset_defaults)
        rrow.addWidget(self.btn_reset_defaults)
        rrow.addStretch(1)
        rl.addLayout(rrow)
        layout.addWidget(reset_card)

        layout.addStretch(1)
        return scroll

    # ------------------------------------------------------------------ About / License Page
    def _build_about_page(self) -> QWidget:
        scroll, layout = self._make_scroll_page()

        self.lbl_about_title = QLabel()
        self.lbl_about_title.setObjectName("PageTitle")
        layout.addWidget(self.lbl_about_title)

        card = QFrame()
        card.setObjectName("Card")
        cl = QVBoxLayout(card)
        cl.setContentsMargins(24, 22, 24, 22)
        cl.setSpacing(14)

        top = QHBoxLayout()
        top.setSpacing(16)
        lbl_big_logo = QLabel()
        logo_png = self.assets_dir / "zmax_logo.png"
        if logo_png.exists():
            lbl_big_logo.setPixmap(
                QPixmap(str(logo_png)).scaled(76, 76, Qt.AspectRatioMode.KeepAspectRatio, Qt.TransformationMode.SmoothTransformation)
            )
        top.addWidget(lbl_big_logo)

        meta = QVBoxLayout()
        lbl_name = QLabel(__app_name__)
        lbl_name.setStyleSheet(f"font-size: 24px; font-weight: 800; color: {COLORS['neon']};")
        self.lbl_about_ver = QLabel()
        self.lbl_about_ver.setObjectName("MutedLabel")
        self.lbl_about_dev = QLabel()
        self.lbl_about_dev.setObjectName("HeroBadge")
        self.lbl_about_dev.setMaximumWidth(230)
        self.lbl_about_desc = QLabel()
        self.lbl_about_desc.setWordWrap(True)
        meta.addWidget(lbl_name)
        meta.addWidget(self.lbl_about_ver)
        meta.addWidget(self.lbl_about_dev)
        meta.addSpacing(4)
        meta.addWidget(self.lbl_about_desc)
        top.addLayout(meta, 1)
        cl.addLayout(top)

        self.lbl_about_credits = QLabel()
        self.lbl_about_credits.setObjectName("SectionTitle")
        cl.addWidget(self.lbl_about_credits)

        self.lbl_about_notice = QLabel()
        self.lbl_about_notice.setStyleSheet(f"color: {COLORS['neon']}; font-size: 13px;")
        self.lbl_about_notice.setWordWrap(True)
        cl.addWidget(self.lbl_about_notice)

        license_path = self.app_root / "LICENSE"
        license_text = (
            license_path.read_text(encoding="utf-8", errors="replace")
            if license_path.exists()
            else "Copyright (c) 2009-2011 Yuki Yamada"
        )
        txt_lic = QPlainTextEdit()
        txt_lic.setReadOnly(True)
        txt_lic.setMinimumHeight(230)
        txt_lic.setPlainText(license_text)
        txt_lic.setLayoutDirection(Qt.LayoutDirection.LeftToRight)
        cl.addWidget(txt_lic)

        layout.addWidget(card)
        layout.addStretch(1)
        return scroll

    # ------------------------------------------------------------------ System Tray
    def _build_tray(self) -> None:
        self.tray = QSystemTrayIcon(self.app_icon, self)
        self.tray.setToolTip(__app_name__)
        self.tray_menu = QMenu()
        self.act_tray_show = QAction(self)
        self.act_tray_show.triggered.connect(self._restore_from_tray)
        self.act_tray_start = QAction(self)
        self.act_tray_start.triggered.connect(self.start_enabled_characters)
        self.act_tray_stop = QAction(self)
        self.act_tray_stop.triggered.connect(self.stop_all_characters)
        self.act_tray_quit = QAction(self)
        self.act_tray_quit.triggered.connect(self._quit_app)

        self.tray_menu.addAction(self.act_tray_show)
        self.tray_menu.addSeparator()
        self.tray_menu.addAction(self.act_tray_start)
        self.tray_menu.addAction(self.act_tray_stop)
        self.tray_menu.addSeparator()
        self.tray_menu.addAction(self.act_tray_quit)
        self.tray.setContextMenu(self.tray_menu)
        self.tray.activated.connect(self._on_tray_activated)
        if QSystemTrayIcon.isSystemTrayAvailable():
            self.tray.show()

    def _on_tray_activated(self, reason) -> None:
        if reason in (
            QSystemTrayIcon.ActivationReason.Trigger,
            QSystemTrayIcon.ActivationReason.DoubleClick,
        ):
            self._restore_from_tray()

    def _minimize_to_tray(self) -> None:
        if QSystemTrayIcon.isSystemTrayAvailable():
            self.hide()
            self.tray.showMessage(__app_name__, self.tr.t("tray_minimized_msg"), self.app_icon, 2000)
        else:
            self.showMinimized()

    def _restore_from_tray(self) -> None:
        self.showNormal()
        self.raise_()
        self.activateWindow()

    def _quit_app(self) -> None:
        self._force_quit = True
        self.engine.stop_all()
        self.tray.hide()
        QApplication.quit()

    def closeEvent(self, event) -> None:
        if not self._force_quit and self.config.data.get("minimize_to_tray", True) and QSystemTrayIcon.isSystemTrayAvailable():
            event.ignore()
            self._minimize_to_tray()
            return
        self.engine.stop_all()
        self.tray.hide()
        event.accept()

    # ------------------------------------------------------------------ Localization
    def _toggle_language(self) -> None:
        new_lang = "en" if self.tr.lang == "ar" else "ar"
        self.tr.set_lang(new_lang)
        self.config.data["language"] = new_lang
        self.config.save()
        self._apply_language()

    def _on_lang_combo_changed(self, index: int) -> None:
        if self._loading_ui:
            return
        new_lang = self.combo_lang.currentData()
        if new_lang and new_lang != self.tr.lang:
            self.tr.set_lang(new_lang)
            self.config.data["language"] = new_lang
            self.config.save()
            self._apply_language()

    def _apply_language(self, initial: bool = False) -> None:
        self._loading_ui = True
        direction = Qt.LayoutDirection.RightToLeft if self.tr.is_rtl else Qt.LayoutDirection.LeftToRight
        QApplication.instance().setLayoutDirection(direction)
        self.setLayoutDirection(direction)
        self.setWindowTitle(f"{self.tr.t('app_name')} — {self.tr.t('app_tagline')}")

        # Sidebar
        self.lbl_brand_sub.setText(self.tr.t("app_tagline"))
        text_align = "right" if self.tr.is_rtl else "left"
        for btn in self.nav_buttons:
            key = btn.property("nav_key")
            icon = btn.property("nav_icon")
            btn.setText(f"  {icon}   {self.tr.t('nav_' + key)}")
            btn.setStyleSheet(f"text-align: {text_align};")

        self.btn_lang.setText(self.tr.t("lang_toggle"))
        self.btn_lang.setToolTip(self.tr.t("lang_tooltip"))

        # Dashboard
        banner_name = "hero_banner_rtl.png" if self.tr.is_rtl else "hero_banner_ltr.png"
        self.hero_card.set_banner(self.assets_dir / banner_name, self.tr.is_rtl)
        self.lbl_hero_badge.setText(self.tr.t("hero_badge"))
        self.lbl_hero_title.setText(self.tr.t("hero_title"))
        self.lbl_hero_sub.setText(self.tr.t("hero_subtitle"))
        self.btn_hero_start.setText(f"▶  {self.tr.t('hero_btn_start_all')}")
        self.btn_hero_stop.setText(f"■  {self.tr.t('hero_btn_stop_all')}")
        self.btn_hero_lib.setText(self.tr.t("hero_btn_library"))
        self.stat_widgets["active"][1].setText(self.tr.t("stat_active"))
        self.stat_widgets["library"][1].setText(self.tr.t("stat_library"))
        self.stat_widgets["anime"][1].setText(self.tr.t("stat_anime"))
        self.stat_widgets["cats"][1].setText(self.tr.t("stat_cats"))
        self.lbl_quick_title.setText(self.tr.t("quick_section"))
        self.lbl_quick_tip.setText(self.tr.t("quick_tip_drag"))

        # Library
        self.lbl_lib_title.setText(self.tr.t("lib_title"))
        self.lbl_lib_sub.setText(self.tr.t("lib_subtitle"))
        self.txt_search.setPlaceholderText(self.tr.t("lib_search_placeholder"))
        self.btn_import.setText(f"+  {self.tr.t('btn_import_custom')}")
        self.btn_refresh_lib.setText(self.tr.t("btn_refresh"))
        for cat, btn in self.filter_buttons.items():
            btn.setText(self.tr.t(f"cat_{cat}"))
        self.preview_panel.retranslate()

        # Controls
        self.lbl_ctrl_title.setText(self.tr.t("ctrl_title"))
        self.lbl_ctrl_sub.setText(self.tr.t("ctrl_subtitle"))
        self.lbl_saved_badge.setText(self.tr.t("ctrl_saved_auto"))
        self.lbl_ctrl_master.setText(self.tr.t("ctrl_master"))
        self.btn_ctrl_start.setText(f"▶  {self.tr.t('ctrl_start_all')}")
        self.btn_ctrl_stop.setText(f"■  {self.tr.t('ctrl_stop_all')}")
        self.btn_ctrl_restart.setText(f"↻  {self.tr.t('ctrl_restart_all')}")
        self.lbl_ctrl_apply_note.setText(self.tr.t("ctrl_apply_note"))
        self.lbl_ctrl_sliders.setText(self.tr.t("ctrl_sliders"))
        self.lbl_count_title.setText(self.tr.t("ctrl_count"))
        self.lbl_count_desc.setText(self.tr.t("ctrl_count_desc"))
        self.lbl_size_title.setText(self.tr.t("ctrl_size"))
        self.lbl_size_desc.setText(self.tr.t("ctrl_size_desc"))
        self.lbl_speed_title.setText(self.tr.t("ctrl_speed"))
        self.lbl_speed_desc.setText(self.tr.t("ctrl_speed_desc"))
        self.lbl_ctrl_behavior.setText(self.tr.t("ctrl_behavior"))
        self.chk_self_clone.setText(self.tr.t("ctrl_self_clone"))
        self.lbl_self_clone_desc.setText(self.tr.t("ctrl_self_clone_desc"))
        self.lbl_drag_hint.setText(self.tr.t("ctrl_drag_hint"))
        self.lbl_ctrl_windows.setText(self.tr.t("ctrl_windows"))
        self.lbl_ctrl_titles.setText(self.tr.t("ctrl_titles"))
        self.lbl_ctrl_titles_hint.setText(self.tr.t("ctrl_titles_hint"))
        self.btn_reset_win.setText(self.tr.t("ctrl_reset_window"))
        self.lbl_ctrl_reminders.setText(self.tr.t("ctrl_reminders"))
        self.chk_rem_enabled.setText(self.tr.t("ctrl_rem_enabled"))
        self.chk_rem_sound.setText(self.tr.t("ctrl_rem_sound"))
        self.chk_rem_idle.setText(self.tr.t("ctrl_rem_idle_chat"))
        self.lbl_rem_water.setText(self.tr.t("ctrl_rem_water"))
        self.lbl_rem_rest.setText(self.tr.t("ctrl_rem_rest"))
        self.lbl_rem_dialogues.setText(self.tr.t("ctrl_rem_dialogues"))
        self.lbl_rem_dialogues_hint.setText(self.tr.t("ctrl_rem_dialogues_hint"))

        # Settings
        self.lbl_set_title.setText(self.tr.t("set_title"))
        self.lbl_set_sub.setText(self.tr.t("set_subtitle"))
        self.lbl_set_general.setText(self.tr.t("set_general"))
        self.lbl_set_lang.setText(self.tr.t("set_language"))
        self.combo_lang.setCurrentIndex(0 if self.tr.lang == "ar" else 1)
        self.chk_autostart.setText(self.tr.t("set_autostart"))
        self.lbl_autostart_desc.setText(self.tr.t("set_autostart_desc"))
        self.chk_minimize_tray.setText(self.tr.t("set_minimize_tray"))
        self.lbl_minimize_tray_desc.setText(self.tr.t("set_minimize_tray_desc"))
        self.chk_start_minimized.setText(self.tr.t("set_start_minimized"))
        self.chk_auto_launch.setText(self.tr.t("set_auto_launch_pets"))
        self.btn_minimize_now.setText(self.tr.t("set_minimize_now"))
        self.lbl_java_title.setText(self.tr.t("set_java_status"))
        self.lbl_paths_title.setText(self.tr.t("set_paths"))
        self.btn_open_folder.setText(self.tr.t("set_open_folder"))
        self.btn_open_chars.setText(self.tr.t("set_open_chars"))
        self.lbl_reset_title.setText(self.tr.t("set_reset_section"))
        self.lbl_reset_desc.setText(self.tr.t("set_reset_desc"))
        self.btn_reset_defaults.setText(self.tr.t("set_btn_reset"))

        java_exe = self.engine.refresh_java()
        if java_exe:
            self.lbl_java_status.setText(self.tr.t("set_java_ok", path=java_exe))
            self.lbl_java_status.setStyleSheet(f"color: {COLORS['success']}; font-size: 12px;")
        else:
            self.lbl_java_status.setText(self.tr.t("set_java_missing"))
            self.lbl_java_status.setStyleSheet(f"color: {COLORS['danger']}; font-size: 12px;")

        # About
        self.lbl_about_title.setText(self.tr.t("about_title"))
        self.lbl_about_ver.setText(self.tr.t("about_version", version=__version__))
        self.lbl_about_dev.setText(self.tr.t("about_developer"))
        self.lbl_about_desc.setText(self.tr.t("about_desc"))
        self.lbl_about_credits.setText(self.tr.t("about_credits"))
        self.lbl_about_notice.setText(self.tr.t("about_notice"))

        # Tray
        self.act_tray_show.setText(self.tr.t("tray_show"))
        self.act_tray_start.setText(self.tr.t("tray_start_all"))
        self.act_tray_stop.setText(self.tr.t("tray_stop_all"))
        self.act_tray_quit.setText(self.tr.t("tray_quit"))

        self._update_slider_labels()
        self._refresh_status_views()
        if not initial:
            self._render_library_grid()
        self._loading_ui = False

    def _switch_page(self, index: int) -> None:
        self.pages.setCurrentIndex(index)
        if 0 <= index < len(self.nav_buttons):
            self.nav_buttons[index].setChecked(True)

    # ------------------------------------------------------------------ Characters & Library
    def _reload_characters(self) -> None:
        self.characters = scan_characters(
            self.app_root,
            self.config.data.get("custom_characters", []),
        )
        self._update_stats()
        self._apply_filters()

    def _update_stats(self) -> None:
        total = len(self.characters)
        cats = sum(1 for c in self.characters if c.category == "cats")
        anime = sum(1 for c in self.characters if c.category == "anime")
        running = len(self.engine.running_characters())
        self.stat_widgets["active"][0].setText(str(running))
        self.stat_widgets["library"][0].setText(str(total))
        self.stat_widgets["anime"][0].setText(str(anime))
        self.stat_widgets["cats"][0].setText(str(cats))

    def _on_search_changed(self, text: str) -> None:
        self.current_search = text.strip().lower()
        self._max_cards_rendered = 60
        self._apply_filters()

    def _on_category_changed(self, cat: str) -> None:
        self.current_category = cat
        self._max_cards_rendered = 60
        self._apply_filters()

    def _apply_filters(self) -> None:
        enabled = set(self.config.data.get("enabled_characters", []))
        items: list[CharacterInfo] = []
        for c in self.characters:
            if self.current_category == "active" and c.id not in enabled:
                continue
            elif self.current_category in ("anime", "cats", "custom") and c.category != self.current_category:
                continue
            if self.current_search:
                if (
                    self.current_search not in c.display_name.lower()
                    and self.current_search not in c.id.lower()
                ):
                    continue
            items.append(c)
        self.filtered_chars = items
        self._render_library_grid()

    def _load_more_cards(self) -> None:
        self._max_cards_rendered += 60
        self._render_library_grid()

    def _get_thumb(self, path: Path) -> QPixmap:
        key = str(path)
        pm = self._pixmap_cache.get(key)
        if pm is None:
            raw = QPixmap(key)
            if not raw.isNull():
                pm = raw.scaled(
                    84, 84, Qt.AspectRatioMode.KeepAspectRatio, Qt.TransformationMode.SmoothTransformation
                )
            else:
                pm = QPixmap()
            self._pixmap_cache[key] = pm
        return pm

    def _clear_layout(self, layout) -> None:
        while layout.count():
            item = layout.takeAt(0)
            w = item.widget()
            if w is not None:
                w.deleteLater()

    def _render_library_grid(self) -> None:
        self._clear_layout(self.lib_grid)
        self.char_cards.clear()

        enabled = set(self.config.data.get("enabled_characters", []))
        shown_items = self.filtered_chars[: self._max_cards_rendered]
        cols = 4 if self.width() >= 1220 else (3 if self.width() >= 1020 else 2)

        for idx, char in enumerate(shown_items):
            is_enabled = char.id in enabled
            card = QFrame()
            card.setObjectName("CharCard")
            card.setProperty("active", "true" if is_enabled else "false")
            card.setCursor(Qt.CursorShape.PointingHandCursor)
            card.setMinimumHeight(186)

            cl = QVBoxLayout(card)
            cl.setContentsMargins(12, 12, 12, 12)
            cl.setSpacing(6)

            img_lbl = QLabel()
            img_lbl.setAlignment(Qt.AlignmentFlag.AlignCenter)
            img_lbl.setFixedHeight(88)
            img_lbl.setPixmap(self._get_thumb(char.icon_path))
            img_lbl.setStyleSheet("background: transparent; border: none;")
            cl.addWidget(img_lbl)

            name_lbl = QLabel(char.display_name)
            name_lbl.setAlignment(Qt.AlignmentFlag.AlignCenter)
            name_lbl.setWordWrap(True)
            name_lbl.setStyleSheet("font-size: 12px; font-weight: 700; border: none; background: transparent;")
            cl.addWidget(name_lbl)

            cat_lbl = QLabel(self.tr.t(f"cat_{char.category}"))
            cat_lbl.setAlignment(Qt.AlignmentFlag.AlignCenter)
            cat_lbl.setStyleSheet(f"font-size: 10px; color: {COLORS['text_secondary']}; border: none; background: transparent;")
            cl.addWidget(cat_lbl)

            btn_toggle = QPushButton(self.tr.t("btn_disable") if is_enabled else self.tr.t("btn_enable"))
            btn_toggle.setObjectName("CardToggleBtn")
            btn_toggle.setProperty("active", "true" if is_enabled else "false")
            btn_toggle.clicked.connect(lambda checked, cid=char.id: self._toggle_character_enabled(cid))
            cl.addWidget(btn_toggle)

            # Clicking card opens animated preview
            card.mousePressEvent = lambda event, ch=char: self._preview_character(ch)

            self.lib_grid.addWidget(card, idx // cols, idx % cols)
            self.char_cards[char.id] = (card, btn_toggle)

        self.lbl_lib_count.setText(
            self.tr.t("lib_count_shown", shown=len(shown_items), total=len(self.filtered_chars))
        )
        has_more = len(self.filtered_chars) > len(shown_items)
        self.btn_load_more.setVisible(has_more)
        if has_more:
            remaining = len(self.filtered_chars) - len(shown_items)
            self.btn_load_more.setText(f"+{remaining}")

        # Show first character in preview if none selected yet
        if self.preview_panel._char is None and self.characters:
            enabled_list = self.config.data.get("enabled_characters", [])
            first = next((c for c in self.characters if c.id in enabled_list), self.characters[0])
            self._preview_character(first)

    def _preview_character(self, char: CharacterInfo) -> None:
        is_enabled = char.id in set(self.config.data.get("enabled_characters", []))
        self.preview_panel.show_character(char, is_enabled)

    def _toggle_character_enabled(self, char_id: str) -> None:
        enabled: list[str] = list(self.config.data.get("enabled_characters", []))
        if char_id in enabled:
            enabled.remove(char_id)
            self.engine.stop_character(char_id)
            new_state = False
        else:
            enabled.append(char_id)
            new_state = True
            self.engine.sync_primary_to_img(char_id)
            ok, err = self.engine.start_character(
                char_id,
                count=self.config.data["count_per_character"],
                scale=self.config.data["scale"],
                speed=self.config.data["speed"],
            )
            if not ok and err == "JAVA_MISSING":
                QMessageBox.warning(self, self.tr.t("warning"), self.tr.t("java_missing_error"))

        self.config.data["enabled_characters"] = enabled
        self.config.save()

        # Update card style immediately without rebuilding full grid
        if char_id in self.char_cards:
            card, btn = self.char_cards[char_id]
            card.setProperty("active", "true" if new_state else "false")
            btn.setProperty("active", "true" if new_state else "false")
            btn.setText(self.tr.t("btn_disable") if new_state else self.tr.t("btn_enable"))
            card.style().unpolish(card)
            card.style().polish(card)
            btn.style().unpolish(btn)
            btn.style().polish(btn)

        self.preview_panel.set_active_state(char_id, new_state)
        self._refresh_status_views()

    def _import_custom_dialog(self) -> None:
        folder = QFileDialog.getExistingDirectory(self, self.tr.t("import_choice_folder"))
        if not folder:
            return
        src = Path(folder)
        if not (src / "shime1.png").exists() and not list(src.glob("*.png")):
            QMessageBox.warning(self, self.tr.t("warning"), self.tr.t("import_invalid_folder"))
            return
        name, ok = QInputDialog.getText(
            self, self.tr.t("import_title"), self.tr.t("import_name_prompt"), text=src.name
        )
        if not ok or not name.strip():
            return
        success, result = import_custom_character(self.app_root, src, name.strip())
        if success:
            custom_list = list(self.config.data.get("custom_characters", []))
            if result not in custom_list:
                custom_list.append(result)
            self.config.data["custom_characters"] = custom_list
            self.config.save()
            self._reload_characters()
            self.filter_buttons["custom"].setChecked(True)
            self._on_category_changed("custom")
            QMessageBox.information(
                self, self.tr.t("success"), self.tr.t("import_success", name=name.strip())
            )
        else:
            QMessageBox.warning(
                self, self.tr.t("error"), self.tr.t("import_error", error=result)
            )

    # ------------------------------------------------------------------ Engine Actions
    def start_enabled_characters(self) -> None:
        enabled = list(self.config.data.get("enabled_characters", []))
        if not enabled and self.characters:
            enabled = [self.characters[0].id]
            self.config.data["enabled_characters"] = enabled
            self.config.save()

        for cid in enabled:
            self.engine.sync_primary_to_img(cid)
            ok, err = self.engine.start_character(
                cid,
                count=self.config.data["count_per_character"],
                scale=self.config.data["scale"],
                speed=self.config.data["speed"],
            )
            if not ok and err == "JAVA_MISSING":
                QMessageBox.warning(self, self.tr.t("warning"), self.tr.t("java_missing_error"))
                break
        self._refresh_status_views()

    def stop_all_characters(self) -> None:
        self.engine.stop_all()
        self._refresh_status_views()

    def restart_all_characters(self) -> None:
        self.engine.stop_all()
        QTimer.singleShot(300, self.start_enabled_characters)

    def _refresh_status_views(self) -> None:
        running = self.engine.running_characters()
        self.stat_widgets["active"][0].setText(str(len(running)))

        status_text = (
            f"● {self.tr.t('status_running')}: {len(running)}"
            if running
            else f"○ {self.tr.t('status_stopped')}"
        )
        color = COLORS["success"] if running else COLORS["text_muted"]
        self.lbl_sb_status.setText(status_text)
        self.lbl_sb_status.setStyleSheet(f"color: {color}; font-size: 12px; font-weight: 600;")

        # Quick running chips on Dashboard
        self._clear_layout(self.quick_running_box)
        if not running:
            self.lbl_quick_empty.setVisible(True)
            self.lbl_quick_empty.setText(self.tr.t("quick_running_none"))
        else:
            self.lbl_quick_empty.setVisible(False)
            for cid in running[:6]:
                chip = QPushButton(f"● {cid.replace('_', ' ')}  ×")
                chip.setObjectName("FilterBtn")
                chip.setChecked(True)
                chip.clicked.connect(lambda checked, c=cid: self._stop_single_from_chip(c))
                self.quick_running_box.addWidget(chip)
            self.quick_running_box.addStretch(1)

    def _stop_single_from_chip(self, cid: str) -> None:
        self.engine.stop_character(cid)
        self._refresh_status_views()

    # ------------------------------------------------------------------ Controls & Settings Handlers
    def _update_slider_labels(self) -> None:
        self.lbl_count_val.setText(str(self.slider_count.value()))
        self.lbl_size_val.setText(f"{self.slider_size.value()}%")
        self.lbl_speed_val.setText(f"{self.slider_speed.value()}%")

    def _show_saved_badge(self) -> None:
        self.lbl_saved_badge.setVisible(True)
        self._saved_timer.start()

    def _on_controls_changed(self) -> None:
        self._update_slider_labels()
        if self._loading_ui:
            return
        self.config.data["count_per_character"] = int(self.slider_count.value())
        self.config.data["scale"] = round(self.slider_size.value() / 100.0, 2)
        self.config.data["speed"] = round(self.slider_speed.value() / 100.0, 2)
        self.config.data["self_cloning"] = bool(self.chk_self_clone.isChecked())
        self.config.save()
        self._show_saved_badge()

    def _on_window_conf_changed(self) -> None:
        if self._loading_ui:
            return
        self.config.write_window_conf([inp.text() for inp in self.win_inputs])
        self._show_saved_badge()

    def _reset_window_conf(self) -> None:
        self._loading_ui = True
        for inp in self.win_inputs:
            inp.setText("0")
        self._loading_ui = False
        self.config.write_window_conf(["0", "0", "0", "0"])
        self._show_saved_badge()

    def _on_titles_conf_changed(self) -> None:
        if self._loading_ui:
            return
        self.config.write_titles_conf(self.txt_titles.toPlainText())
        self._show_saved_badge()

    def _on_reminders_changed(self) -> None:
        if self._loading_ui:
            return
        def _safe_int(text: str, default: int) -> int:
            try:
                return max(1, int(text.strip()))
            except Exception:
                return default
        data = {
            "enabled": bool(self.chk_rem_enabled.isChecked()),
            "soundEnabled": bool(self.chk_rem_sound.isChecked()),
            "notifySendEnabled": True,
            "randomIdleChatEnabled": bool(self.chk_rem_idle.isChecked()),
            "randomChatIntervalMinutes": 15,
            "bubbleDurationSeconds": 7,
            "water_minutes": _safe_int(self.inp_rem_water.text(), 60),
            "rest_minutes": _safe_int(self.inp_rem_rest.text(), 45),
            "extra_lines": self._rem_extra_lines,
        }
        self.config.write_reminders_conf(data)
        self._show_saved_badge()

    def _on_dialogues_changed(self) -> None:
        if self._loading_ui:
            return
        self.config.write_dialogues_conf(self.txt_dialogues.toPlainText())
        self._show_saved_badge()

    def _on_autostart_toggled(self, checked: bool) -> None:
        if self._loading_ui:
            return
        ok, err = set_windows_autostart(checked, self.app_root)
        if not ok:
            QMessageBox.warning(self, self.tr.t("warning"), err)
        self.config.data["auto_start_windows"] = bool(checked and ok)
        self.config.save()

    def _on_settings_toggled(self) -> None:
        if self._loading_ui:
            return
        self.config.data["minimize_to_tray"] = bool(self.chk_minimize_tray.isChecked())
        self.config.data["start_minimized"] = bool(self.chk_start_minimized.isChecked())
        self.config.data["auto_launch_pets"] = bool(self.chk_auto_launch.isChecked())
        self.config.save()

    def _reset_defaults(self) -> None:
        reply = QMessageBox.question(
            self,
            self.tr.t("set_reset_section"),
            self.tr.t("set_reset_confirm"),
            QMessageBox.StandardButton.Yes | QMessageBox.StandardButton.No,
        )
        if reply != QMessageBox.StandardButton.Yes:
            return
        self.config.reset_defaults()
        self.tr.set_lang(self.config.data["language"])
        self._loading_ui = True
        self.slider_count.setValue(self.config.data["count_per_character"])
        self.slider_size.setValue(int(round(self.config.data["scale"] * 100)))
        self.slider_speed.setValue(int(round(self.config.data["speed"] * 100)))
        self.chk_self_clone.setChecked(self.config.data["self_cloning"])
        self.chk_autostart.setChecked(False)
        self.chk_minimize_tray.setChecked(self.config.data["minimize_to_tray"])
        self.chk_start_minimized.setChecked(self.config.data["start_minimized"])
        self.chk_auto_launch.setChecked(self.config.data["auto_launch_pets"])
        for inp in self.win_inputs:
            inp.setText("0")
        self._loading_ui = False
        self._apply_language()
        self._apply_filters()
        QMessageBox.information(self, self.tr.t("success"), self.tr.t("set_reset_done"))

    def _open_dir(self, path: Path) -> None:
        if path.exists():
            if os.name == "nt":
                os.startfile(str(path))
            else:
                subprocess.Popen(["xdg-open", str(path)])


def _create_splash_pixmap(app_root: Path) -> QPixmap:
    from PySide6.QtGui import QFont, QPen
    w, h = 440, 270
    pm = QPixmap(w, h)
    pm.fill(QColor(6, 9, 16))
    painter = QPainter(pm)
    painter.setRenderHint(QPainter.RenderHint.Antialiasing)
    painter.setRenderHint(QPainter.RenderHint.SmoothPixmapTransform)

    # Neon border
    painter.setPen(QPen(QColor(0, 200, 255, 190), 2))
    painter.drawRoundedRect(1, 1, w - 2, h - 2, 16, 16)

    logo_path = app_root / "assets" / "zmax_logo.png"
    if logo_path.exists():
        logo = QPixmap(str(logo_path)).scaled(
            96, 96, Qt.AspectRatioMode.KeepAspectRatio, Qt.TransformationMode.SmoothTransformation
        )
        painter.drawPixmap((w - logo.width()) // 2, 34, logo)

    painter.setPen(QColor(0, 200, 255))
    painter.setFont(QFont("Segoe UI", 22, QFont.Weight.Bold))
    painter.drawText(0, 144, w, 40, Qt.AlignmentFlag.AlignCenter, __app_name__)

    painter.setPen(QColor(190, 210, 240))
    painter.setFont(QFont("Segoe UI", 10))
    painter.drawText(0, 186, w, 24, Qt.AlignmentFlag.AlignCenter, "Interactive Desktop Companions")

    painter.setPen(QColor(0, 200, 255, 200))
    painter.setFont(QFont("Segoe UI", 9, QFont.Weight.DemiBold))
    painter.drawText(0, 222, w, 22, Qt.AlignmentFlag.AlignCenter, "Developed by Eyad Alaa")
    painter.end()
    return pm


def run_app() -> int:
    from PySide6.QtWidgets import QSplashScreen

    app = QApplication(sys.argv)
    app.setStyle("Fusion")
    app.setApplicationName(__app_name__)
    app.setStyleSheet(QSS)
    app.setQuitOnLastWindowClosed(False)

    splash = QSplashScreen(_create_splash_pixmap(get_app_root()), Qt.WindowType.WindowStaysOnTopHint)
    splash.show()
    app.processEvents()

    win = ZMaxPetsWindow()
    if win.config.data.get("start_minimized", False) and QSystemTrayIcon.isSystemTrayAvailable():
        splash.finish(win)
        win.hide()
    else:
        win.show()
        QTimer.singleShot(900, lambda: splash.finish(win))
    return app.exec()
