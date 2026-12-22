from __future__ import annotations

import re
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from typing import List, Optional

from PySide6.QtCore import QObject, Qt, QTimer, Signal
from PySide6.QtGui import QKeyEvent, QKeySequence, QPixmap, QShortcut
from PySide6.QtWidgets import (
    QApplication,
    QFrame,
    QGridLayout,
    QHBoxLayout,
    QLabel,
    QLineEdit,
    QMainWindow,
    QProgressBar,
    QPushButton,
    QScrollArea,
    QSizePolicy,
    QStackedWidget,
    QTextBrowser,
    QVBoxLayout,
    QWidget,
)

from ..extractor import YouTubeExtractor
from ..mac_titlebar import apply_dark_titlebar
from ..models import (
    AudioLanguageMode,
    LibraryViewMode,
    MusicSubGenre,
    TopicCategory,
    YouTubeStreamInfo,
    YouTubeVideoDetail,
    YouTubeVideoItem,
)
from ..storage import LibraryStore, SettingsStore, clear_disk_cache
from ..theme import build_stylesheet
from .player_widget import NativeVideoPlayer
from .settings_dialog import SettingsDialog
from .widgets import ChannelAvatar, RelatedVideoRow, ThumbnailLoader, VideoCard


class _WorkerSignals(QObject):
    feed_loaded = Signal(int, list, bool)  # token, items, append
    stream_loaded = Signal(int, object, int)    # token, YouTubeStreamInfo | None, start_pos_ms
    detail_loaded = Signal(int, object)    # token, YouTubeVideoDetail | None
    more_related_loaded = Signal(int, list)
    osd_message = Signal(str)


TRENDING_DIVERSE_QUERIES = [
    "오늘 최신 인기 영상",
    "최신 예능 하이라이트",
    "실시간 화제 뉴스",
    "최신 IT 테크 리뷰",
    "인기 음악 플레이리스트",
    "최신 과학 다큐멘터리",
    "한국 브이로그 추천",
    "최신 게임 리뷰",
    "경제 재테크 최신",
    "여행 맛집 추천 영상",
]

FEED_SUFFIXES = ["최신", "추천", "화제", "인기", "모음", "핵심", "하이라이트", "리뷰", "이슈"]


def _repolish(widget: QWidget) -> None:
    widget.style().unpolish(widget)
    widget.style().polish(widget)


class BlockTubeMainWindow(QMainWindow):
    """Android BlockTube MainScreen + MainViewModel의 macOS 데스크탑 구현."""

    def __init__(self) -> None:
        super().__init__()
        self.setWindowTitle("BlockTube for macOS")
        self.resize(1240, 800)
        self.setMinimumSize(880, 600)

        self.settings_store = SettingsStore()
        self.library_store = LibraryStore()
        self.settings = self.settings_store.settings

        self._executor = ThreadPoolExecutor(max_workers=4)
        self._signals = _WorkerSignals()
        self._signals.feed_loaded.connect(self._on_feed_loaded)
        self._signals.stream_loaded.connect(self._on_stream_loaded)
        self._signals.detail_loaded.connect(self._on_detail_loaded)
        self._signals.more_related_loaded.connect(self._on_more_related_loaded)
        self._signals.osd_message.connect(self.show_osd)
        self._applied_quality: str = self.settings.max_quality
        self._applied_audio_lang: str = self.settings.audio_language_mode

        # 상태
        self.active_topic: TopicCategory = self.settings.default_topic_enum
        self.active_music_genre: MusicSubGenre = MusicSubGenre.ALL
        self.library_mode: LibraryViewMode = LibraryViewMode.NONE
        self.search_query: Optional[str] = None
        self.feed_videos: List[YouTubeVideoItem] = []
        self.selected_video: Optional[YouTubeVideoItem] = None
        self.current_stream: Optional[YouTubeStreamInfo] = None
        self.current_detail: Optional[YouTubeVideoDetail] = None
        self.is_player_minimized: bool = False
        self.is_fullscreen_mode: bool = False
        self.playback_rate: float = self.settings.default_playback_rate
        self.repeat_one: bool = False

        self._feed_token: int = 0
        self._video_token: int = 0
        self._feed_more_step: int = 0
        self._trending_refresh_idx: int = 0
        self._topic_refresh_idx: dict[str, int] = {}
        self._related_more_step: int = 0
        self._is_loading_more_feed: bool = False
        self._is_loading_more_related: bool = False
        self._sleep_remaining_sec: Optional[int] = None
        self._desc_expanded: bool = False
        self._rendered_cards: List[VideoCard] = []
        self._current_grid_cols: int = 0
        self._current_card_w: int = 0
        self._mac_titlebar_applied: bool = False

        # 타이머
        self._osd_timer = QTimer(self)
        self._osd_timer.setSingleShot(True)
        self._osd_timer.timeout.connect(self._hide_osd)

        self._resize_timer = QTimer(self)
        self._resize_timer.setSingleShot(True)
        self._resize_timer.setInterval(120)
        self._resize_timer.timeout.connect(self._relayout_existing_cards)

        self._sleep_timer = QTimer(self)
        self._sleep_timer.setInterval(1000)
        self._sleep_timer.timeout.connect(self._on_sleep_tick)

        self._topic_buttons: dict[TopicCategory, QPushButton] = {}
        self._music_buttons: dict[MusicSubGenre, QPushButton] = {}

        self._build_ui()
        self._apply_theme()
        self._setup_shortcuts()

        # 초기 피드 로드
        self.load_topic_feed(self.active_topic)

    # =========================================================================
    # UI 구성
    # =========================================================================

    def _build_ui(self) -> None:
        central = QWidget(self)
        self.setCentralWidget(central)
        self.root_layout = QVBoxLayout(central)
        self.root_layout.setContentsMargins(0, 0, 0, 0)
        self.root_layout.setSpacing(0)

        # 1. 상단 주제 피드 바
        self.top_bar = QFrame()
        self.top_bar.setObjectName("TopBar")
        top_layout = QHBoxLayout(self.top_bar)
        top_layout.setContentsMargins(12, 8, 12, 8)
        top_layout.setSpacing(6)

        brand_dot = QLabel("●")
        brand_dot.setProperty("role", "accent")
        top_layout.addWidget(brand_dot)

        brand_lbl = QLabel("BLOCKTUBE")
        brand_lbl.setProperty("role", "title")
        top_layout.addWidget(brand_lbl)
        top_layout.addSpacing(8)

        for topic in TopicCategory:
            btn = QPushButton(topic.label)
            btn.setProperty("pill", True)
            btn.clicked.connect(lambda checked=False, t=topic: self.load_topic_feed(t))
            top_layout.addWidget(btn)
            self._topic_buttons[topic] = btn

        top_layout.addSpacing(6)

        self.fav_tab_btn = QPushButton("⭐ 즐겨찾기")
        self.fav_tab_btn.setProperty("pill", True)
        self.fav_tab_btn.clicked.connect(lambda: self.open_library_mode(LibraryViewMode.FAVORITES))
        top_layout.addWidget(self.fav_tab_btn)

        self.hist_tab_btn = QPushButton("🕒 기록")
        self.hist_tab_btn.setProperty("pill", True)
        self.hist_tab_btn.clicked.connect(lambda: self.open_library_mode(LibraryViewMode.HISTORY))
        top_layout.addWidget(self.hist_tab_btn)

        top_layout.addStretch()

        self.sleep_badge = QLabel("")
        self.sleep_badge.setProperty("role", "accent")
        self.sleep_badge.setVisible(False)
        top_layout.addWidget(self.sleep_badge)

        self.search_toggle_btn = QPushButton("🔍 검색")
        self.search_toggle_btn.setProperty("chip", True)
        self.search_toggle_btn.setToolTip("검색창 열기 (Cmd+K)")
        self.search_toggle_btn.clicked.connect(self.toggle_search_bar)
        top_layout.addWidget(self.search_toggle_btn)

        self.refresh_btn = QPushButton("↻")
        self.refresh_btn.setProperty("chip", True)
        self.refresh_btn.setToolTip("새로고침 (Cmd+R)")
        self.refresh_btn.clicked.connect(self.refresh_current_feed)
        top_layout.addWidget(self.refresh_btn)

        self.settings_btn = QPushButton("⚙ 설정")
        self.settings_btn.setProperty("chip", True)
        self.settings_btn.clicked.connect(self.open_settings_dialog)
        top_layout.addWidget(self.settings_btn)

        self.root_layout.addWidget(self.top_bar)

        # 2. YouTube 스타일 상시 검색 바 (검색어 또는 유튜브 링크 붙여넣기 즉시 재생)
        self.search_bar = QFrame()
        self.search_bar.setObjectName("SubBar")
        self.search_bar.setVisible(True)
        sb_layout = QHBoxLayout(self.search_bar)
        sb_layout.setContentsMargins(12, 6, 12, 6)
        sb_layout.setSpacing(8)

        self.search_input = QLineEdit()
        self.search_input.setPlaceholderText("🔍 검색 또는 유튜브 링크 붙여넣기... (단축키: / 또는 Cmd+K)")
        self.search_input.returnPressed.connect(self._on_inline_search_submit)
        sb_layout.addWidget(self.search_input, 1)

        search_go = QPushButton("검색")
        search_go.setProperty("accent", True)
        search_go.clicked.connect(self._on_inline_search_submit)
        sb_layout.addWidget(search_go)

        search_clear = QPushButton("✕")
        search_clear.setToolTip("검색어 지우기")
        search_clear.clicked.connect(lambda: (self.search_input.clear(), self.search_input.setFocus()))
        sb_layout.addWidget(search_clear)
        self.root_layout.addWidget(self.search_bar)

        # 3. 음악 세부 장르 바 (음악 탭에서만 표시)
        self.music_bar = QFrame()
        self.music_bar.setObjectName("SubBar")
        self.music_bar.setVisible(False)
        mb_layout = QHBoxLayout(self.music_bar)
        mb_layout.setContentsMargins(12, 6, 12, 6)
        mb_layout.setSpacing(6)
        for genre in MusicSubGenre:
            btn = QPushButton(genre.label)
            btn.setProperty("chip", True)
            btn.clicked.connect(lambda checked=False, g=genre: self.select_music_genre(g))
            mb_layout.addWidget(btn)
            self._music_buttons[genre] = btn
        mb_layout.addStretch()
        self.root_layout.addWidget(self.music_bar)

        # 4. 검색 결과 / 보관함 상태 배너
        self.context_bar = QFrame()
        self.context_bar.setObjectName("SubBar")
        self.context_bar.setVisible(False)
        cb_layout = QHBoxLayout(self.context_bar)
        cb_layout.setContentsMargins(12, 5, 12, 5)
        self.context_label = QLabel("")
        self.context_label.setProperty("role", "accent")
        cb_layout.addWidget(self.context_label)
        cb_layout.addStretch()
        self.context_action_btn = QPushButton("인기로 돌아가기")
        self.context_action_btn.setProperty("chip", True)
        self.context_action_btn.clicked.connect(lambda: self.load_topic_feed(TopicCategory.TRENDING))
        cb_layout.addWidget(self.context_action_btn)
        self.root_layout.addWidget(self.context_bar)

        # 5. 메인 콘텐츠 스택 (Page 0: 피드 그리드, Page 1: 영상 시청 화면)
        self.main_stack = QStackedWidget()
        self.main_stack.addWidget(self._build_feed_page())
        self.main_stack.addWidget(self._build_watch_page())
        self.root_layout.addWidget(self.main_stack, 1)

        # 6. 미니 플레이어 바 (상단 2px 실시간 진행률 바 포함 — 유튜브 앱 스타일)
        self.mini_bar = QFrame()
        self.mini_bar.setObjectName("MiniPlayerBar")
        self.mini_bar.setVisible(False)
        mini_outer = QVBoxLayout(self.mini_bar)
        mini_outer.setContentsMargins(0, 0, 0, 0)
        mini_outer.setSpacing(0)

        self.mini_progress = QProgressBar()
        self.mini_progress.setRange(0, 1000)
        self.mini_progress.setValue(0)
        self.mini_progress.setTextVisible(False)
        self.mini_progress.setFixedHeight(3)
        self.mini_progress.setStyleSheet(
            "QProgressBar { background: #333333; border: none; } "
            "QProgressBar::chunk { background: #FF5A1F; }"
        )
        mini_outer.addWidget(self.mini_progress)

        mini_layout = QHBoxLayout()
        mini_layout.setContentsMargins(12, 6, 12, 6)
        mini_layout.setSpacing(10)
        mini_outer.addLayout(mini_layout)

        self.mini_thumb = QLabel()
        self.mini_thumb.setFixedSize(72, 40)
        self.mini_thumb.setStyleSheet("background-color: #000000; border-radius: 3px;")
        mini_layout.addWidget(self.mini_thumb)

        mini_info = QVBoxLayout()
        mini_info.setSpacing(1)
        self.mini_title = QLabel("")
        self.mini_title.setProperty("role", "cardTitle")
        self.mini_channel = QLabel("")
        self.mini_channel.setProperty("role", "secondary")
        mini_info.addWidget(self.mini_title)
        mini_info.addWidget(self.mini_channel)
        mini_layout.addLayout(mini_info, 1)

        self.mini_play_btn = QPushButton("⏸")
        self.mini_play_btn.setFixedWidth(40)
        self.mini_play_btn.clicked.connect(self.player.toggle_play_pause)
        mini_layout.addWidget(self.mini_play_btn)

        mini_restore = QPushButton("▲ 열기")
        mini_restore.setProperty("accent", True)
        mini_restore.clicked.connect(self.restore_video)
        mini_layout.addWidget(mini_restore)

        mini_close = QPushButton("✕")
        mini_close.setFixedWidth(34)
        mini_close.clicked.connect(self.close_video)
        mini_layout.addWidget(mini_close)

        self.root_layout.addWidget(self.mini_bar)

        # 7. 상단 중앙 OSD 토스트 배지 (플로팅)
        self.osd_label = QLabel("", self)
        self.osd_label.setObjectName("OsdBadge")
        self.osd_label.setVisible(False)
        self.osd_label.setAttribute(Qt.WidgetAttribute.WA_TransparentForMouseEvents)

    def _build_feed_page(self) -> QWidget:
        page = QWidget()
        layout = QVBoxLayout(page)
        layout.setContentsMargins(0, 0, 0, 0)
        layout.setSpacing(0)

        self.feed_scroll = QScrollArea()
        self.feed_scroll.setWidgetResizable(True)
        self.feed_scroll.verticalScrollBar().valueChanged.connect(self._on_feed_scrolled)

        self.feed_container = QWidget()
        self.feed_vbox = QVBoxLayout(self.feed_container)
        self.feed_vbox.setContentsMargins(14, 12, 14, 20)
        self.feed_vbox.setSpacing(12)

        self.feed_status_label = QLabel("영상 불러오는 중...")
        self.feed_status_label.setProperty("role", "secondary")
        self.feed_status_label.setAlignment(Qt.AlignmentFlag.AlignCenter)
        self.feed_status_label.setVisible(False)
        self.feed_vbox.addWidget(self.feed_status_label)

        self.feed_grid_widget = QWidget()
        self.feed_grid = QGridLayout(self.feed_grid_widget)
        self.feed_grid.setContentsMargins(0, 0, 0, 0)
        self.feed_grid.setHorizontalSpacing(12)
        self.feed_grid.setVerticalSpacing(14)
        self.feed_vbox.addWidget(self.feed_grid_widget)

        self.load_more_btn = QPushButton("영상 더 불러오기")
        self.load_more_btn.setVisible(False)
        self.load_more_btn.clicked.connect(self.load_more_feed)
        self.feed_vbox.addWidget(self.load_more_btn, 0, Qt.AlignmentFlag.AlignCenter)
        self.feed_vbox.addStretch()

        self.feed_scroll.setWidget(self.feed_container)
        layout.addWidget(self.feed_scroll)
        return page

    def _build_watch_page(self) -> QWidget:
        page = QWidget()
        self.watch_root = QHBoxLayout(page)
        self.watch_root.setContentsMargins(12, 10, 12, 10)
        self.watch_root.setSpacing(12)

        # 좌측: 플레이어 + 영상 상세 정보
        self.watch_left = QWidget()
        left_col = QVBoxLayout(self.watch_left)
        left_col.setContentsMargins(0, 0, 0, 0)
        left_col.setSpacing(10)

        self.player = NativeVideoPlayer(self)
        self.player.set_volume(self.settings.volume)
        self.player.set_fill_aspect(self.settings.fill_aspect_ratio)
        self.player.playback_ended.connect(self._on_playback_ended)
        self.player.playback_state_changed.connect(self._on_player_state_changed)
        self.player.fullscreen_requested.connect(self.toggle_fullscreen)
        self.player.minimize_requested.connect(self.minimize_video)
        self.player.audio_only_toggled.connect(self.toggle_audio_only)
        self.player.aspect_ratio_toggled.connect(self.toggle_aspect_ratio)
        self.player.repeat_one_toggled.connect(self.toggle_repeat_one)
        self.player.speed_cycle_requested.connect(self.cycle_playback_rate)
        self.player.audio_track_cycle_requested.connect(self.cycle_audio_track)
        self.player.volume_changed.connect(self._on_volume_changed)
        self.player.retry_requested.connect(self._retry_current_video)
        self.player.seek_osd_requested.connect(self.show_osd)
        self.player.progress_changed.connect(self._on_player_progress)
        self.player.auto_recover_requested.connect(self._auto_recover_current_video)
        left_col.addWidget(self.player, 1)

        # 영상 정보 패널
        self.info_panel = QFrame()
        self.info_panel.setObjectName("FlatPanel")
        info_layout = QVBoxLayout(self.info_panel)
        info_layout.setContentsMargins(14, 10, 14, 10)
        info_layout.setSpacing(6)

        title_row = QHBoxLayout()
        self.watch_title_label = QLabel("")
        self.watch_title_label.setProperty("role", "videoTitle")
        self.watch_title_label.setWordWrap(True)
        title_row.addWidget(self.watch_title_label, 1)

        self.fav_video_btn = QPushButton("☆ 즐겨찾기")
        self.fav_video_btn.setProperty("chip", True)
        self.fav_video_btn.clicked.connect(self._toggle_current_favorite)
        title_row.addWidget(self.fav_video_btn)

        self.share_video_btn = QPushButton("🔗 공유")
        self.share_video_btn.setProperty("chip", True)
        self.share_video_btn.setToolTip("유튜브 링크 복사")
        self.share_video_btn.clicked.connect(self._copy_current_video_link)
        title_row.addWidget(self.share_video_btn)

        self.back_feed_btn = QPushButton("← 피드로")
        self.back_feed_btn.setProperty("chip", True)
        self.back_feed_btn.clicked.connect(self.minimize_video)
        title_row.addWidget(self.back_feed_btn)
        info_layout.addLayout(title_row)

        meta_row = QHBoxLayout()
        meta_row.setSpacing(8)
        self.watch_channel_avatar = ChannelAvatar("", size=28, parent=self)
        meta_row.addWidget(self.watch_channel_avatar)

        self.watch_channel_label = QLabel("")
        self.watch_channel_label.setProperty("role", "accent")
        meta_row.addWidget(self.watch_channel_label)

        self.watch_meta_label = QLabel("")
        self.watch_meta_label.setProperty("role", "secondary")
        meta_row.addWidget(self.watch_meta_label)
        meta_row.addStretch()

        self.desc_toggle_btn = QPushButton("설명 펼치기 ▼")
        self.desc_toggle_btn.setProperty("chip", True)
        self.desc_toggle_btn.clicked.connect(self._toggle_description)
        meta_row.addWidget(self.desc_toggle_btn)
        info_layout.addLayout(meta_row)

        self.watch_desc_view = QTextBrowser()
        self.watch_desc_view.setOpenExternalLinks(True)
        self.watch_desc_view.setMaximumHeight(140)
        self.watch_desc_view.setVisible(False)
        info_layout.addWidget(self.watch_desc_view)

        left_col.addWidget(self.info_panel)
        self.watch_root.addWidget(self.watch_left, 3)

        # 우측: 관련 영상 사이드바
        self.watch_right = QFrame()
        self.watch_right.setObjectName("FlatPanel")
        self.watch_right.setFixedWidth(340)
        right_col = QVBoxLayout(self.watch_right)
        right_col.setContentsMargins(8, 8, 8, 8)
        right_col.setSpacing(6)

        rel_hdr = QLabel("다음 / 관련 영상")
        rel_hdr.setProperty("role", "title")
        right_col.addWidget(rel_hdr)

        self.related_scroll = QScrollArea()
        self.related_scroll.setWidgetResizable(True)
        self.related_scroll.verticalScrollBar().valueChanged.connect(self._on_related_scrolled)
        self.related_container = QWidget()
        self.related_vbox = QVBoxLayout(self.related_container)
        self.related_vbox.setContentsMargins(0, 0, 4, 0)
        self.related_vbox.setSpacing(6)
        self.related_vbox.addStretch()
        self.related_scroll.setWidget(self.related_container)
        right_col.addWidget(self.related_scroll, 1)

        self.more_related_btn = QPushButton("관련 영상 더 보기")
        self.more_related_btn.setVisible(False)
        self.more_related_btn.clicked.connect(self.load_more_related)
        right_col.addWidget(self.more_related_btn)

        self.watch_root.addWidget(self.watch_right, 0)
        return page

    # =========================================================================
    # 테마 및 단축키
    # =========================================================================

    def _apply_theme(self) -> None:
        qss = build_stylesheet(self.settings.accent_enum, self.settings.font_scale_enum)
        app = QApplication.instance()
        if app is not None:
            app.setStyleSheet(qss)
        self.top_bar.setVisible(self.settings.show_topic_bar and not self.is_fullscreen_mode)
        self.player.set_fill_aspect(self.settings.fill_aspect_ratio)
        primary = self.settings.accent_enum.primary
        self.mini_progress.setStyleSheet(
            f"QProgressBar {{ background: #333333; border: none; }} "
            f"QProgressBar::chunk {{ background: {primary}; }}"
        )

    def _setup_shortcuts(self) -> None:
        QShortcut(QKeySequence("Ctrl+K"), self, self.toggle_search_bar)
        QShortcut(QKeySequence("Ctrl+R"), self, self.refresh_current_feed)
        QShortcut(QKeySequence("Esc"), self, self._on_escape_pressed)

    def keyPressEvent(self, event: QKeyEvent) -> None:
        # 검색 입력창에 포커스가 있을 때는 일반 타이핑 허용
        if isinstance(self.focusWidget(), QLineEdit):
            super().keyPressEvent(event)
            return

        key = event.key()
        is_watching = self.main_stack.currentIndex() == 1

        if key == Qt.Key.Key_Slash:
            self.search_bar.setVisible(True)
            self.search_input.setFocus()
            self.search_input.selectAll()
            event.accept()
            return
        if key == Qt.Key.Key_Space and (is_watching or self.selected_video is not None):
            self.player.toggle_play_pause()
            self.show_osd("▶ 재생" if self.player.is_playing() else "⏸ 일시정지")
            event.accept()
            return
        if is_watching and key == Qt.Key.Key_Left:
            self.player.seek_by(-10_000)
            self.show_osd("⏪ -10초")
            event.accept()
            return
        if is_watching and key == Qt.Key.Key_Right:
            self.player.seek_by(10_000)
            self.show_osd("⏩ +10초")
            event.accept()
            return
        if is_watching and key == Qt.Key.Key_Up:
            vol = self.player.adjust_volume(5)
            self.show_osd(f"🔊 볼륨 {vol}%")
            event.accept()
            return
        if is_watching and key == Qt.Key.Key_Down:
            vol = self.player.adjust_volume(-5)
            self.show_osd(f"🔉 볼륨 {vol}%")
            event.accept()
            return
        if is_watching and key == Qt.Key.Key_F:
            self.toggle_fullscreen()
            event.accept()
            return
        if (is_watching or self.selected_video is not None) and key == Qt.Key.Key_M:
            muted = self.player.toggle_mute()
            self.show_osd("🔇 음소거" if muted else "🔊 음소거 해제")
            event.accept()
            return
        if is_watching and key == Qt.Key.Key_R:
            self.toggle_repeat_one()
            event.accept()
            return
        if is_watching and key == Qt.Key.Key_A:
            self.toggle_audio_only()
            event.accept()
            return

        super().keyPressEvent(event)

    def _on_escape_pressed(self) -> None:
        if self.search_bar.isVisible():
            self.search_bar.setVisible(False)
            return
        if self.is_fullscreen_mode:
            self.toggle_fullscreen()
            return
        if self.main_stack.currentIndex() == 1:
            self.minimize_video()

    def showEvent(self, event) -> None:
        super().showEvent(event)
        if not self._mac_titlebar_applied:
            self._mac_titlebar_applied = True
            apply_dark_titlebar(self, "#1E1E1E")

    def resizeEvent(self, event) -> None:
        super().resizeEvent(event)
        self._position_osd()
        if self.main_stack.currentIndex() == 0 and self._rendered_cards:
            self._resize_timer.start()

    # =========================================================================
    # OSD 토스트
    # =========================================================================

    def show_osd(self, message: str) -> None:
        self.osd_label.setText(message)
        self.osd_label.adjustSize()
        self._position_osd()
        self.osd_label.setVisible(True)
        self.osd_label.raise_()
        self._osd_timer.start(1500)

    def _position_osd(self) -> None:
        if not self.osd_label.isVisible():
            return
        x = (self.width() - self.osd_label.width()) // 2
        y = 58 if self.top_bar.isVisible() else 18
        self.osd_label.move(max(12, x), y)

    def _hide_osd(self) -> None:
        self.osd_label.setVisible(False)

    # =========================================================================
    # 피드 / 검색 / 보관함
    # =========================================================================

    def _update_top_bar_highlights(self) -> None:
        for topic, btn in self._topic_buttons.items():
            active = (
                self.library_mode == LibraryViewMode.NONE
                and not self.search_query
                and self.active_topic == topic
            )
            btn.setProperty("active", active)
            _repolish(btn)

        self.fav_tab_btn.setProperty("active", self.library_mode == LibraryViewMode.FAVORITES)
        _repolish(self.fav_tab_btn)
        self.hist_tab_btn.setProperty("active", self.library_mode == LibraryViewMode.HISTORY)
        _repolish(self.hist_tab_btn)

        show_music = (
            self.library_mode == LibraryViewMode.NONE
            and not self.search_query
            and self.active_topic == TopicCategory.MUSIC
            and self.main_stack.currentIndex() == 0
        )
        self.music_bar.setVisible(show_music)
        for genre, btn in self._music_buttons.items():
            btn.setProperty("active", self.active_music_genre == genre)
            _repolish(btn)

    def _active_display_list(self) -> List[YouTubeVideoItem]:
        if self.library_mode == LibraryViewMode.FAVORITES:
            return self.library_store.favorites
        if self.library_mode == LibraryViewMode.HISTORY:
            return self.library_store.history
        return self.feed_videos

    def load_topic_feed(self, topic: TopicCategory) -> None:
        self.active_topic = topic
        self.library_mode = LibraryViewMode.NONE
        self.search_query = None
        self._feed_more_step = 0
        self.context_bar.setVisible(False)

        if self.main_stack.currentIndex() == 1:
            self.minimize_video()
        self._update_top_bar_highlights()

        self._feed_token += 1
        token = self._feed_token
        self.feed_videos = []
        self._show_feed_loading(f"{topic.label} 영상 불러오는 중...")
        self.show_osd(f"{topic.short_code} · {topic.label} 피드")

        def task():
            if topic == TopicCategory.MUSIC:
                items = YouTubeExtractor.fetch_search_videos(self.active_music_genre.query_keyword)
            else:
                items = YouTubeExtractor.fetch_topic_videos(topic)
            self._signals.feed_loaded.emit(token, items, False)

        self._executor.submit(task)

    def select_music_genre(self, genre: MusicSubGenre) -> None:
        self.active_topic = TopicCategory.MUSIC
        self.active_music_genre = genre
        self.library_mode = LibraryViewMode.NONE
        self.search_query = None
        self._feed_more_step = 0
        self._update_top_bar_highlights()

        self._feed_token += 1
        token = self._feed_token
        self.feed_videos = []
        self._show_feed_loading(f"🎵 {genre.label} 불러오는 중...")
        self.show_osd(f"🎵 음악 · {genre.label}")

        def task():
            items = YouTubeExtractor.fetch_search_videos(genre.query_keyword)
            self._signals.feed_loaded.emit(token, items, False)

        self._executor.submit(task)

    @staticmethod
    def _extract_video_id(raw: str) -> Optional[str]:
        s = raw.strip()
        if re.fullmatch(r"[A-Za-z0-9_-]{11}", s):
            return s
        m = re.search(r"(?:youtu\.be/|[?&]v=|/(?:shorts|embed|live)/)([A-Za-z0-9_-]{11})", s)
        return m.group(1) if m else None

    def search_videos(self, query: str) -> None:
        q = query.strip()
        if not q:
            return
        # 유튜브 URL 또는 영상 ID 직접 붙여넣기 시 즉시 재생 (YouTube 동일)
        direct_id = self._extract_video_id(q)
        if direct_id:
            self.open_video(YouTubeVideoItem(video_id=direct_id, title=f"YouTube 영상 ({direct_id})"))
            return

        self.library_mode = LibraryViewMode.NONE
        self.search_query = q
        self._feed_more_step = 0

        if self.main_stack.currentIndex() == 1:
            self.minimize_video()
        self._update_top_bar_highlights()

        self.context_label.setText(f'검색 결과: "{q}"')
        self.context_bar.setVisible(True)

        self._feed_token += 1
        token = self._feed_token
        self.feed_videos = []
        self._show_feed_loading(f'"{q}" 검색 중...')
        self.show_osd(f"🔍 검색: {q}")

        def task():
            items = YouTubeExtractor.fetch_search_videos(q)
            self._signals.feed_loaded.emit(token, items, False)

        self._executor.submit(task)

    def refresh_current_feed(self) -> None:
        if self.library_mode != LibraryViewMode.NONE:
            self.open_library_mode(self.library_mode)
            return

        prev_ids = {v.video_id for v in self.feed_videos}
        self._feed_token += 1
        token = self._feed_token
        self._feed_more_step = 0
        self.show_osd("🔄 새로운 영상으로 업데이트 중...")

        if self.search_query:
            q_base = self.search_query
            key = f"SEARCH:{q_base}"
            step = (self._topic_refresh_idx.get(key, 0) + 1) % (len(FEED_SUFFIXES) + 1)
            self._topic_refresh_idx[key] = step
            q = q_base if step == 0 else f"{q_base} {FEED_SUFFIXES[step - 1]}"

            def task():
                items = YouTubeExtractor.fetch_search_videos(q)
                fresh = [v for v in items if v.video_id not in prev_ids]
                rest = [v for v in items if v.video_id in prev_ids]
                self._signals.feed_loaded.emit(token, fresh + rest if fresh else items, False)

            self._executor.submit(task)
            return

        if self.active_topic == TopicCategory.TRENDING:
            self._trending_refresh_idx = (self._trending_refresh_idx + 1) % (len(TRENDING_DIVERSE_QUERIES) + 1)
            idx = self._trending_refresh_idx

            def task():
                if idx == 0:
                    items = YouTubeExtractor.fetch_trending_videos()
                else:
                    items = YouTubeExtractor.fetch_search_videos(TRENDING_DIVERSE_QUERIES[idx - 1])
                fresh = [v for v in items if v.video_id not in prev_ids]
                rest = [v for v in items if v.video_id in prev_ids]
                self._signals.feed_loaded.emit(token, fresh + rest if fresh else items, False)

            self._executor.submit(task)
            return

        is_music = self.active_topic == TopicCategory.MUSIC
        key = f"MUSIC:{self.active_music_genre.name}" if is_music else self.active_topic.name
        suffixes = (["신곡", "추천 플레이리스트", "명곡 모음", "라이브", "인기 차트", "드라이브", "감성", "최신곡"] if is_music else FEED_SUFFIXES)
        base = self.active_music_genre.query_keyword if is_music else self.active_topic.query_keyword
        step = (self._topic_refresh_idx.get(key, 0) + 1) % len(suffixes)
        self._topic_refresh_idx[key] = step
        q = f"{base} {suffixes[step]}"
        sort_param = None if is_music else self.active_topic.sort_filter_param

        def task():
            items = YouTubeExtractor.fetch_search_videos(q, sort_param)
            fresh = [v for v in items if v.video_id not in prev_ids]
            rest = [v for v in items if v.video_id in prev_ids]
            self._signals.feed_loaded.emit(token, fresh + rest if fresh else items, False)

        self._executor.submit(task)

    def load_more_feed(self) -> None:
        if self._is_loading_more_feed or self.library_mode != LibraryViewMode.NONE:
            return
        self._is_loading_more_feed = True
        self.load_more_btn.setText("추천 영상 더 불러오는 중...")
        self.load_more_btn.setEnabled(False)

        token = self._feed_token
        is_trending = self.active_topic == TopicCategory.TRENDING and not self.search_query
        base_query = self.search_query or (
            self.active_music_genre.query_keyword
            if self.active_topic == TopicCategory.MUSIC
            else self.active_topic.query_keyword
        )
        existing_ids = {v.video_id for v in self.feed_videos}

        def task():
            collected: List[YouTubeVideoItem] = []
            # 새 영상이 최소 1개 이상 확보될 때까지 최대 3회 자동 폴백 재시도 (Android MainViewModel 동일)
            for _ in range(3):
                self._feed_more_step += 1
                step = self._feed_more_step
                if is_trending:
                    q = TRENDING_DIVERSE_QUERIES[(step - 1) % len(TRENDING_DIVERSE_QUERIES)]
                else:
                    suffix = FEED_SUFFIXES[(step - 1) % len(FEED_SUFFIXES)]
                    q = f"{base_query} {suffix}"
                items = YouTubeExtractor.fetch_search_videos(q, max_count=20)
                unique = [v for v in items if v.video_id not in existing_ids]
                if unique:
                    collected = unique
                    break
            self._signals.feed_loaded.emit(token, collected, True)

        self._executor.submit(task)

    def open_library_mode(self, mode: LibraryViewMode) -> None:
        self.library_mode = mode
        self.search_query = None
        if self.main_stack.currentIndex() == 1:
            self.minimize_video()
        self._update_top_bar_highlights()

        if mode == LibraryViewMode.FAVORITES:
            self.context_label.setText(f"⭐ 즐겨찾기 ({len(self.library_store.favorites)}개)")
            self.context_bar.setVisible(True)
            self.show_osd("⭐ 즐겨찾기")
        elif mode == LibraryViewMode.HISTORY:
            self.context_label.setText(f"🕒 최근 시청 기록 ({len(self.library_store.history)}개)")
            self.context_bar.setVisible(True)
            self.show_osd("🕒 최근 시청 기록")
        else:
            self.context_bar.setVisible(False)

        items = self._active_display_list()
        self.load_more_btn.setVisible(False)
        if not items:
            empty_msg = (
                "저장한 즐겨찾기가 없습니다.\n영상 시청 화면에서 ☆ 즐겨찾기 버튼을 눌러 추가해 보세요!"
                if mode == LibraryViewMode.FAVORITES
                else "최근 시청 기록이 없습니다."
            )
            self._show_feed_loading(empty_msg)
        else:
            self.feed_status_label.setVisible(False)
            self._render_feed_grid(items)

    def toggle_search_bar(self) -> None:
        vis = not self.search_bar.isVisible()
        self.search_bar.setVisible(vis)
        if vis:
            self.search_input.setFocus()
            self.search_input.selectAll()

    def _on_inline_search_submit(self) -> None:
        q = self.search_input.text().strip()
        if q:
            self.search_videos(q)

    def _show_feed_loading(self, message: str) -> None:
        self.feed_grid_widget.setUpdatesEnabled(False)
        try:
            self._clear_grid(self.feed_grid)
            self._rendered_cards.clear()
        finally:
            self.feed_grid_widget.setUpdatesEnabled(True)
        self.feed_status_label.setText(message)
        self.feed_status_label.setVisible(True)
        self.load_more_btn.setVisible(False)

    def _on_feed_loaded(self, token: int, items: List[YouTubeVideoItem], append: bool) -> None:
        if token != self._feed_token:
            return
        self._is_loading_more_feed = False
        self.load_more_btn.setText("영상 더 불러오기")
        self.load_more_btn.setEnabled(True)

        if append:
            existing = {v.video_id for v in self.feed_videos}
            new_items = [v for v in items if v.video_id not in existing]
            if new_items:
                self.feed_videos.extend(new_items)
                self._append_feed_cards(new_items)
            return

        self.feed_videos = items
        if not self.feed_videos:
            self._show_feed_loading("영상을 불러오지 못했습니다. 새로고침(↻)을 눌러주세요.")
            return

        self.feed_status_label.setVisible(False)
        self.load_more_btn.setVisible(False)
        self._render_feed_grid(self.feed_videos)
        # 초기 영상이 화면을 다 채우지 못해 스크롤바가 짧으면 자동으로 1회 추가 로드
        QTimer.singleShot(250, self._maybe_autofill_feed)

    def _maybe_autofill_feed(self) -> None:
        if self.library_mode != LibraryViewMode.NONE or self._is_loading_more_feed:
            return
        sb = self.feed_scroll.verticalScrollBar()
        if self.feed_videos and sb.maximum() <= 160:
            self.load_more_feed()

    def _compute_grid_metrics(self) -> tuple[int, int]:
        avail_w = max(640, self.feed_scroll.viewport().width() - 36)
        cols = max(2, min(4, avail_w // 275))
        card_w = max(230, (avail_w - (cols - 1) * 12) // cols)
        return cols, card_w

    def _render_feed_grid(self, items: List[YouTubeVideoItem]) -> None:
        self.feed_grid_widget.setUpdatesEnabled(False)
        try:
            self._clear_grid(self.feed_grid)
            self._rendered_cards.clear()
            cols, card_w = self._compute_grid_metrics()
            self._current_grid_cols = cols
            self._current_card_w = card_w

            for idx, video in enumerate(items):
                card = VideoCard(video, card_width=card_w)
                card.clicked.connect(self.open_video)
                self._rendered_cards.append(card)
                self.feed_grid.addWidget(card, idx // cols, idx % cols, Qt.AlignmentFlag.AlignTop)
        finally:
            self.feed_grid_widget.setUpdatesEnabled(True)

    def _append_feed_cards(self, new_items: List[YouTubeVideoItem]) -> None:
        """기존 카드를 지우지 않고 새 카드만 뒤에 추가해 깜빡임을 방지합니다."""
        if not new_items:
            return
        if not self._rendered_cards:
            self._render_feed_grid(self.feed_videos)
            return

        cols = self._current_grid_cols or self._compute_grid_metrics()[0]
        card_w = self._current_card_w or self._compute_grid_metrics()[1]
        start_idx = len(self._rendered_cards)

        self.feed_grid_widget.setUpdatesEnabled(False)
        try:
            for offset, video in enumerate(new_items):
                idx = start_idx + offset
                card = VideoCard(video, card_width=card_w)
                card.clicked.connect(self.open_video)
                self._rendered_cards.append(card)
                self.feed_grid.addWidget(card, idx // cols, idx % cols, Qt.AlignmentFlag.AlignTop)
        finally:
            self.feed_grid_widget.setUpdatesEnabled(True)

    def _relayout_existing_cards(self) -> None:
        """창 크기 변경 시 기존 카드를 삭제하지 않고 너비와 그리드 위치만 부드럽게 재배치합니다."""
        if not self._rendered_cards:
            return
        cols, card_w = self._compute_grid_metrics()
        if cols == self._current_grid_cols and abs(card_w - self._current_card_w) < 6:
            return

        self._current_grid_cols = cols
        self._current_card_w = card_w
        self.feed_grid_widget.setUpdatesEnabled(False)
        try:
            while self.feed_grid.count():
                self.feed_grid.takeAt(0)
            for idx, card in enumerate(self._rendered_cards):
                card.set_card_width(card_w)
                self.feed_grid.addWidget(card, idx // cols, idx % cols, Qt.AlignmentFlag.AlignTop)
        finally:
            self.feed_grid_widget.setUpdatesEnabled(True)

    def _on_feed_scrolled(self, value: int) -> None:
        sb = self.feed_scroll.verticalScrollBar()
        if sb.maximum() > 0 and value >= sb.maximum() - 450:
            if self.library_mode == LibraryViewMode.NONE and self.feed_videos:
                self.load_more_feed()

    def _on_related_scrolled(self, value: int) -> None:
        sb = self.related_scroll.verticalScrollBar()
        if sb.maximum() > 0 and value >= sb.maximum() - 280:
            if self.selected_video is not None and not self._is_loading_more_related:
                self.load_more_related()

    @staticmethod
    def _clear_grid(grid: QGridLayout) -> None:
        while grid.count():
            item = grid.takeAt(0)
            w = item.widget()
            if w is not None:
                w.deleteLater()

    # =========================================================================
    # 영상 시청 / 미니 플레이어 / 전체화면
    # =========================================================================

    def open_video(self, video: YouTubeVideoItem) -> None:
        if self.selected_video and self.selected_video.video_id == video.video_id and self.is_player_minimized:
            self.restore_video()
            return

        self.selected_video = video
        self.is_player_minimized = False
        self.current_stream = None
        self.current_detail = None
        self._related_more_step = 0
        self._desc_expanded = False
        self.watch_desc_view.setVisible(False)
        self.desc_toggle_btn.setText("설명 펼치기 ▼")

        self.library_store.add_to_history(video)

        self.mini_bar.setVisible(False)
        self.music_bar.setVisible(False)
        self.main_stack.setCurrentIndex(1)

        self.watch_title_label.setText(video.title)
        self.watch_channel_label.setText(video.channel_name)
        if video.channel_avatar_url:
            ThumbnailLoader.instance().load(video.channel_avatar_url, self.watch_channel_avatar.set_avatar)
        meta_parts = [p for p in (video.view_count_text, video.published_time_text, video.upload_date_text) if p]
        self.watch_meta_label.setText(" · ".join(dict.fromkeys(meta_parts)))
        self._update_favorite_button()

        self.mini_progress.setValue(0)
        self.mini_title.setText(video.title)
        self.mini_channel.setText(video.channel_name)
        ThumbnailLoader.instance().load(video.thumbnail_url, self._set_mini_thumb)

        self._clear_related_list()
        self.player.set_loading(video)

        self._video_token += 1
        token = self._video_token
        max_h = self.settings.max_quality_enum.height_px
        audio_mode = self.settings.audio_language_enum
        audio_only = self.settings.audio_only_mode

        def fetch_stream():
            stream = YouTubeExtractor.fetch_playable_stream(
                video.video_id,
                max_height_px=max_h,
                audio_language_mode=audio_mode,
                audio_only=audio_only,
            )
            self._signals.stream_loaded.emit(token, stream, 0)

        def fetch_detail():
            detail = YouTubeExtractor.fetch_video_detail(video.video_id)
            self._signals.detail_loaded.emit(token, detail)

        self._executor.submit(fetch_stream)
        self._executor.submit(fetch_detail)

    def _reload_stream_preserving_position(self) -> None:
        """화질·음성 언어 변경 또는 스트림 자동 복구 시 현재 재생 위치를 유지한 채 재연결합니다."""
        if not self.selected_video:
            return
        pos_ms = max(0, self.player.current_position_ms())
        self._video_token += 1
        token = self._video_token
        vid = self.selected_video.video_id
        max_h = self.settings.max_quality_enum.height_px
        audio_mode = self.settings.audio_language_enum
        audio_only = self.settings.audio_only_mode

        def task():
            stream = YouTubeExtractor.fetch_playable_stream(
                vid,
                max_height_px=max_h,
                audio_language_mode=audio_mode,
                audio_only=audio_only,
            )
            self._signals.stream_loaded.emit(token, stream, pos_ms)

        self._executor.submit(task)

    def _on_stream_loaded(self, token: int, stream: Optional[YouTubeStreamInfo], start_pos_ms: int = 0) -> None:
        if token != self._video_token:
            return
        if stream is None:
            self.player.set_error("스트림을 불러오지 못했습니다. 다시 재생을 눌러주세요.")
            return
        self.current_stream = stream
        self.player.load_stream(
            stream,
            audio_only=self.settings.audio_only_mode,
            playback_rate=self.playback_rate,
            start_pos_ms=start_pos_ms,
        )

    def _on_player_progress(self, ratio: float) -> None:
        self.mini_progress.setValue(int(max(0.0, min(1.0, ratio)) * 1000))

    def _auto_recover_current_video(self) -> None:
        if (
            self.current_stream is not None
            and not self.settings.audio_only_mode
            and not self.current_stream.is_muxed
            and (self.current_stream.fallback_muxed_url or self.current_stream.hls_url)
        ):
            pos_ms = max(0, self.player.current_position_ms())
            fallback_url = self.current_stream.fallback_muxed_url or self.current_stream.hls_url
            fallback_stream = YouTubeStreamInfo(
                video_id=self.current_stream.video_id,
                video_url=fallback_url,
                audio_url=self.current_stream.audio_url,
                hls_url=self.current_stream.hls_url,
                is_muxed=True,
                quality_label="안정화 · MP4",
                available_audio_tracks=self.current_stream.available_audio_tracks,
                selected_audio_track_label=self.current_stream.selected_audio_track_label,
                duration_sec=self.current_stream.duration_sec,
            )
            self.current_stream = fallback_stream
            self.show_osd("↻ 안정화 스트림으로 자동 복구 중...")
            self.player.load_stream(
                fallback_stream,
                audio_only=False,
                playback_rate=self.playback_rate,
                start_pos_ms=pos_ms,
            )
            return
        self.show_osd("↻ 스트림 자동 복구 중...")
        self._reload_stream_preserving_position()

    def _on_detail_loaded(self, token: int, detail: Optional[YouTubeVideoDetail]) -> None:
        if token != self._video_token or detail is None:
            return
        self.current_detail = detail
        if detail.title:
            self.watch_title_label.setText(detail.title)
            self.mini_title.setText(detail.title)
        if detail.channel_name:
            self.watch_channel_label.setText(detail.channel_name)
            self.mini_channel.setText(detail.channel_name)

        meta_parts = [p for p in (detail.view_count_text, detail.published_time_text, detail.elapsed_time_text) if p]
        self.watch_meta_label.setText(" · ".join(meta_parts))
        self.watch_desc_view.setPlainText(detail.description or "설명이 없습니다.")
        self._render_related_list(detail.related_videos)

    def _clear_related_list(self) -> None:
        while self.related_vbox.count() > 1:
            item = self.related_vbox.takeAt(0)
            w = item.widget()
            if w is not None:
                w.deleteLater()

    def _render_related_list(self, videos: List[YouTubeVideoItem]) -> None:
        self._clear_related_list()
        for v in videos:
            row = RelatedVideoRow(v)
            row.clicked.connect(self.open_video)
            self.related_vbox.insertWidget(self.related_vbox.count() - 1, row)

    def load_more_related(self) -> None:
        if not self.selected_video or self._is_loading_more_related:
            return
        self._is_loading_more_related = True
        self._related_more_step += 1
        step = self._related_more_step
        token = self._video_token
        seed = self.selected_video.title[:28]
        suffix = FEED_SUFFIXES[(step - 1) % len(FEED_SUFFIXES)]
        self.more_related_btn.setText("불러오는 중...")
        self.more_related_btn.setEnabled(False)

        def task():
            items = YouTubeExtractor.fetch_search_videos(f"{seed} {suffix}", max_count=12)
            self._signals.more_related_loaded.emit(token, items)

        self._executor.submit(task)

    def _on_more_related_loaded(self, token: int, items: List[YouTubeVideoItem]) -> None:
        self._is_loading_more_related = False
        self.more_related_btn.setText("관련 영상 더 보기")
        self.more_related_btn.setEnabled(True)
        if token != self._video_token or not self.current_detail:
            return
        existing = {self.selected_video.video_id if self.selected_video else ""} | {
            v.video_id for v in self.current_detail.related_videos
        }
        added = [v for v in items if v.video_id not in existing]
        if added:
            self.current_detail.related_videos.extend(added)
            self.related_container.setUpdatesEnabled(False)
            try:
                for v in added:
                    row = RelatedVideoRow(v)
                    row.clicked.connect(self.open_video)
                    self.related_vbox.insertWidget(self.related_vbox.count() - 1, row)
            finally:
                self.related_container.setUpdatesEnabled(True)

    def minimize_video(self) -> None:
        if self.selected_video is None:
            self.main_stack.setCurrentIndex(0)
            return
        if self.is_fullscreen_mode:
            self.toggle_fullscreen()
        self.is_player_minimized = True
        self.main_stack.setCurrentIndex(0)
        self._update_top_bar_highlights()
        if self.settings.background_play_enabled:
            self.mini_bar.setVisible(True)
        else:
            self.close_video()

    def restore_video(self) -> None:
        if self.selected_video is None:
            return
        self.is_player_minimized = False
        self.mini_bar.setVisible(False)
        self.music_bar.setVisible(False)
        self.main_stack.setCurrentIndex(1)

    def close_video(self) -> None:
        self.player.stop()
        self.selected_video = None
        self.current_stream = None
        self.current_detail = None
        self.is_player_minimized = False
        self.mini_bar.setVisible(False)
        if self.is_fullscreen_mode:
            self.toggle_fullscreen()
        self.main_stack.setCurrentIndex(0)
        self._update_top_bar_highlights()

    def toggle_fullscreen(self) -> None:
        if self.main_stack.currentIndex() != 1:
            return
        self.is_fullscreen_mode = not self.is_fullscreen_mode
        self.player.set_fullscreen_ui(self.is_fullscreen_mode)

        if self.is_fullscreen_mode:
            self.top_bar.setVisible(False)
            self.search_bar.setVisible(False)
            self.music_bar.setVisible(False)
            self.context_bar.setVisible(False)
            self.info_panel.setVisible(False)
            self.watch_right.setVisible(False)
            self.watch_root.setContentsMargins(0, 0, 0, 0)
            self.showFullScreen()
            self.show_osd("⛶ 전체화면 (Esc / F로 복귀)")
        else:
            self.showNormal()
            self.top_bar.setVisible(self.settings.show_topic_bar)
            self.info_panel.setVisible(True)
            self.watch_right.setVisible(True)
            self.watch_root.setContentsMargins(12, 10, 12, 10)
            self.show_osd("⤢ 일반 화면")

    def _set_mini_thumb(self, pix: QPixmap) -> None:
        scaled = pix.scaled(
            self.mini_thumb.size(),
            Qt.AspectRatioMode.KeepAspectRatioByExpanding,
            Qt.TransformationMode.SmoothTransformation,
        )
        self.mini_thumb.setPixmap(scaled)

    # =========================================================================
    # 플레이어 컨트롤 액션
    # =========================================================================

    def _on_player_state_changed(self, is_playing: bool) -> None:
        self.mini_play_btn.setText("⏸" if is_playing else "▶")

    def _on_playback_ended(self) -> None:
        if self.selected_video is None or self.current_stream is None:
            return
        # 음악 채널이면 현재 피드의 다음 곡, 일반이면 관련 영상 첫 번째 자동 연속 재생
        next_video: Optional[YouTubeVideoItem] = None
        if self.active_topic == TopicCategory.MUSIC and self.feed_videos:
            for idx, v in enumerate(self.feed_videos):
                if v.video_id == self.selected_video.video_id and idx + 1 < len(self.feed_videos):
                    next_video = self.feed_videos[idx + 1]
                    break
        if next_video is None and self.current_detail and self.current_detail.related_videos:
            for v in self.current_detail.related_videos:
                if v.video_id != self.selected_video.video_id:
                    next_video = v
                    break

        if next_video is not None:
            self.show_osd(f"⏭ 다음 영상: {next_video.title[:24]}")
            self.open_video(next_video)

    def _retry_current_video(self) -> None:
        if self.selected_video:
            vid = self.selected_video
            self.selected_video = None
            self.open_video(vid)

    def toggle_audio_only(self) -> None:
        self.settings.audio_only_mode = not self.settings.audio_only_mode
        self.settings_store.save()
        self.show_osd("🎧 오디오 전용 (데이터 절약)" if self.settings.audio_only_mode else "🎬 영상 + 오디오 모드")
        if self.current_stream:
            pos = self.player.current_position_ms()
            self.player.load_stream(
                self.current_stream,
                audio_only=self.settings.audio_only_mode,
                playback_rate=self.playback_rate,
                start_pos_ms=pos,
            )

    def toggle_aspect_ratio(self) -> None:
        self.settings.fill_aspect_ratio = not self.settings.fill_aspect_ratio
        self.settings_store.save()
        self.player.set_fill_aspect(self.settings.fill_aspect_ratio)
        self.show_osd("화면: 꽉 채우기" if self.settings.fill_aspect_ratio else "화면: 원본 비율")

    def toggle_repeat_one(self) -> None:
        self.repeat_one = not self.repeat_one
        self.player.set_repeat_one(self.repeat_one)
        self.show_osd("🔁 1곡/영상 반복 ON" if self.repeat_one else "반복 재생 OFF")

    def cycle_playback_rate(self) -> None:
        rates = [1.0, 1.25, 1.5, 2.0]
        idx = rates.index(self.playback_rate) if self.playback_rate in rates else 0
        self.playback_rate = rates[(idx + 1) % len(rates)]
        self.player.set_playback_rate(self.playback_rate)
        self.show_osd(f"재생 속도 {self.playback_rate}x")

    def cycle_audio_track(self) -> None:
        if self.current_stream and len(self.current_stream.available_audio_tracks) > 1:
            tracks = self.current_stream.available_audio_tracks
            cur_idx = next(
                (i for i, t in enumerate(tracks) if t.url == self.current_stream.audio_url),
                0,
            )
            nxt = tracks[(cur_idx + 1) % len(tracks)]
            self.current_stream.audio_url = nxt.url
            self.current_stream.selected_audio_track_label = nxt.label
            pos = self.player.current_position_ms()
            self.player.load_stream(
                self.current_stream,
                audio_only=self.settings.audio_only_mode,
                playback_rate=self.playback_rate,
                start_pos_ms=pos,
            )
            self.show_osd(f"음성: {nxt.label}")
        else:
            modes = list(AudioLanguageMode)
            cur = self.settings.audio_language_enum
            nxt_mode = modes[(modes.index(cur) + 1) % len(modes)]
            self.settings.audio_language_mode = nxt_mode.name
            self.settings_store.save()
            self.show_osd(f"기본 음성 언어: {nxt_mode.label}")

    def _on_volume_changed(self, value: int) -> None:
        self.settings.volume = value
        self.settings_store.save()

    def _copy_current_video_link(self) -> None:
        if not self.selected_video:
            return
        url = self.selected_video.watch_url
        QApplication.clipboard().setText(url)
        self.show_osd("🔗 유튜브 링크 복사 완료")

    def _toggle_current_favorite(self) -> None:
        if not self.selected_video:
            return
        added = self.library_store.toggle_favorite(self.selected_video)
        self._update_favorite_button()
        self.show_osd("⭐ 즐겨찾기 추가" if added else "즐겨찾기 해제")

    def _update_favorite_button(self) -> None:
        if not self.selected_video:
            return
        is_fav = self.library_store.is_favorite(self.selected_video.video_id)
        self.fav_video_btn.setText("⭐ 즐겨찾기됨" if is_fav else "☆ 즐겨찾기")
        self.fav_video_btn.setProperty("active", is_fav)
        _repolish(self.fav_video_btn)

    def _toggle_description(self) -> None:
        self._desc_expanded = not self._desc_expanded
        self.watch_desc_view.setVisible(self._desc_expanded)
        self.desc_toggle_btn.setText("설명 접기 ▲" if self._desc_expanded else "설명 펼치기 ▼")

    # =========================================================================
    # 설정 / 취침 타이머 / 캐시
    # =========================================================================

    def open_settings_dialog(self) -> None:
        dlg = SettingsDialog(
            settings=self.settings,
            active_topic=self.active_topic,
            sleep_timer_sec=self._sleep_remaining_sec,
            parent=self,
        )
        dlg.settings_changed.connect(self._on_settings_updated)
        dlg.topic_selected_now.connect(self.load_topic_feed)
        dlg.quick_search_requested.connect(self.search_videos)
        dlg.sleep_timer_requested.connect(self.set_sleep_timer)
        dlg.open_favorites_requested.connect(lambda: self.open_library_mode(LibraryViewMode.FAVORITES))
        dlg.open_history_requested.connect(lambda: self.open_library_mode(LibraryViewMode.HISTORY))
        dlg.clear_history_requested.connect(self._clear_history)
        dlg.clear_cache_requested.connect(self._clear_cache)
        dlg.update_extractor_requested.connect(self._update_extractor)
        dlg.exec()

    def _on_settings_updated(self) -> None:
        self.settings_store.save()
        self.playback_rate = self.settings.default_playback_rate
        self.player.set_playback_rate(self.playback_rate)
        self._apply_theme()

        quality_changed = self.settings.max_quality != self._applied_quality
        lang_changed = self.settings.audio_language_mode != self._applied_audio_lang
        self._applied_quality = self.settings.max_quality
        self._applied_audio_lang = self.settings.audio_language_mode
        if (quality_changed or lang_changed) and self.selected_video is not None:
            self.show_osd("↻ 변경된 화질/음성 설정 적용 중...")
            self._reload_stream_preserving_position()

    def _update_extractor(self) -> None:
        """yt-dlp 추출기를 최신 버전으로 업데이트합니다."""
        if getattr(sys, "frozen", False):
            self.show_osd("독립 앱 모드: 최신 버전은 build_app.sh로 재빌드해 주세요")
            return
        self.show_osd("🔄 yt-dlp 최신 버전 확인 및 업데이트 중...")

        def task():
            try:
                res = subprocess.run(
                    [sys.executable, "-m", "pip", "install", "--upgrade", "yt-dlp"],
                    capture_output=True,
                    text=True,
                    timeout=90,
                )
                if res.returncode == 0:
                    self._signals.osd_message.emit("✅ yt-dlp 최신 업데이트 완료! (재시작 권장)")
                else:
                    self._signals.osd_message.emit("⚠️ 업데이트 실패 — 네트워크를 확인해 주세요")
            except Exception:
                self._signals.osd_message.emit("⚠️ 업데이트 중 오류가 발생했습니다")

        self._executor.submit(task)

    def set_sleep_timer(self, minutes: Optional[int]) -> None:
        self._sleep_timer.stop()
        if not minutes or minutes <= 0:
            self._sleep_remaining_sec = None
            self.sleep_badge.setVisible(False)
            self.show_osd("🌙 취침 타이머 해제")
            return
        self._sleep_remaining_sec = minutes * 60
        self._update_sleep_badge()
        self._sleep_timer.start()
        self.show_osd(f"🌙 취침 타이머 {minutes}분 설정")

    def _on_sleep_tick(self) -> None:
        if self._sleep_remaining_sec is None:
            self._sleep_timer.stop()
            return
        self._sleep_remaining_sec -= 1
        if self._sleep_remaining_sec <= 0:
            self._sleep_timer.stop()
            self._sleep_remaining_sec = None
            self.sleep_badge.setVisible(False)
            self.player.pause()
            self.show_osd("🌙 취침 타이머 종료 · 일시정지")
        else:
            self._update_sleep_badge()

    def _update_sleep_badge(self) -> None:
        if self._sleep_remaining_sec and self._sleep_remaining_sec > 0:
            m, s = divmod(self._sleep_remaining_sec, 60)
            self.sleep_badge.setText(f"🌙 {m:02d}:{s:02d}")
            self.sleep_badge.setVisible(True)

    def _clear_history(self) -> None:
        self.library_store.clear_history()
        self.show_osd("🕒 시청 기록 삭제 완료")
        if self.library_mode == LibraryViewMode.HISTORY:
            self.open_library_mode(LibraryViewMode.HISTORY)

    def _clear_cache(self) -> None:
        ThumbnailLoader.instance().clear_memory_cache()
        removed = clear_disk_cache()
        self.show_osd(f"🧹 캐시 정리 완료 ({removed}개 파일)")

    def closeEvent(self, event) -> None:
        self.player.stop()
        self._executor.shutdown(wait=False)
        super().closeEvent(event)
