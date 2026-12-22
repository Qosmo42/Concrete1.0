from __future__ import annotations

from typing import Optional

from PySide6.QtCore import Qt, Signal
from PySide6.QtWidgets import (
    QDialog,
    QFrame,
    QGridLayout,
    QHBoxLayout,
    QLabel,
    QLineEdit,
    QPushButton,
    QScrollArea,
    QStackedWidget,
    QVBoxLayout,
    QWidget,
)

from ..mac_titlebar import apply_dark_titlebar
from ..models import (
    AccentPalette,
    AudioLanguageMode,
    BlockTubeSettings,
    FontSizeScale,
    TopicCategory,
    VideoQualityCap,
)


def _refresh_style(widget: QWidget) -> None:
    widget.style().unpolish(widget)
    widget.style().polish(widget)


class SettingsDialog(QDialog):
    """Android SettingsSheet.kt의 4개 탭(재생 / 주제 / 조작 / 기타) 2D 플랫 설정 패널."""

    settings_changed = Signal()
    topic_selected_now = Signal(object)
    quick_search_requested = Signal(str)
    sleep_timer_requested = Signal(object)  # int minutes or None
    open_favorites_requested = Signal()
    open_history_requested = Signal()
    clear_history_requested = Signal()
    clear_cache_requested = Signal()
    update_extractor_requested = Signal()

    def __init__(
        self,
        settings: BlockTubeSettings,
        active_topic: TopicCategory,
        sleep_timer_sec: Optional[int],
        parent: Optional[QWidget] = None,
    ):
        super().__init__(parent)
        self.settings = settings
        self.active_topic = active_topic
        self.sleep_timer_sec = sleep_timer_sec
        self.setWindowTitle("BLOCKTUBE // 설정")
        self.setMinimumSize(620, 540)
        self.resize(660, 580)
        self._tab_buttons: list[QPushButton] = []
        self._build_ui()

    def showEvent(self, event) -> None:
        super().showEvent(event)
        apply_dark_titlebar(self, "#121212")

    def _build_ui(self) -> None:
        root = QVBoxLayout(self)
        root.setContentsMargins(14, 14, 14, 14)
        root.setSpacing(10)

        # 1. 상단 헤더
        header = QHBoxLayout()
        dot = QLabel("●")
        dot.setProperty("role", "accent")
        header.addWidget(dot)

        title = QLabel("BLOCKTUBE // 설정")
        title.setProperty("role", "title")
        header.addWidget(title)

        ad_badge = QLabel("네이티브 무광고 모드")
        ad_badge.setObjectName("AdBlockBadge")
        header.addWidget(ad_badge)
        header.addStretch()

        close_btn = QPushButton("닫기 [Esc]")
        close_btn.clicked.connect(self.accept)
        header.addWidget(close_btn)
        root.addLayout(header)

        # 2. 4개 탭 세그먼트 바
        tab_bar = QFrame()
        tab_bar.setObjectName("FlatSubPanel")
        tab_layout = QHBoxLayout(tab_bar)
        tab_layout.setContentsMargins(4, 4, 4, 4)
        tab_layout.setSpacing(4)

        tabs = [("▶ 재생", 0), ("🧭 주제", 1), ("⌨ 조작", 2), ("⚙ 기타", 3)]
        for label, idx in tabs:
            btn = QPushButton(label)
            btn.setProperty("pill", True)
            btn.setProperty("active", idx == 0)
            btn.clicked.connect(lambda checked=False, i=idx: self._select_tab(i))
            tab_layout.addWidget(btn, 1)
            self._tab_buttons.append(btn)
        root.addWidget(tab_bar)

        # 3. 탭 콘텐츠 스택
        self.stack = QStackedWidget()
        self.stack.addWidget(self._wrap_scroll(self._build_playback_tab()))
        self.stack.addWidget(self._wrap_scroll(self._build_topics_tab()))
        self.stack.addWidget(self._wrap_scroll(self._build_controls_tab()))
        self.stack.addWidget(self._wrap_scroll(self._build_tools_tab()))
        root.addWidget(self.stack, 1)

    def _wrap_scroll(self, widget: QWidget) -> QScrollArea:
        scroll = QScrollArea()
        scroll.setWidgetResizable(True)
        scroll.setWidget(widget)
        return scroll

    def _select_tab(self, index: int) -> None:
        self.stack.setCurrentIndex(index)
        for i, btn in enumerate(self._tab_buttons):
            btn.setProperty("active", i == index)
            _refresh_style(btn)

    # --- 공통 UI 빌더 ---

    def _make_toggle_row(self, title: str, subtitle: str, checked: bool, on_toggle) -> QFrame:
        panel = QFrame()
        panel.setObjectName("FlatSubPanel")
        row = QHBoxLayout(panel)
        row.setContentsMargins(12, 10, 12, 10)

        text_col = QVBoxLayout()
        text_col.setSpacing(2)
        t = QLabel(title)
        t.setProperty("role", "cardTitle")
        s = QLabel(subtitle)
        s.setProperty("role", "secondary")
        s.setWordWrap(True)
        text_col.addWidget(t)
        text_col.addWidget(s)
        row.addLayout(text_col, 1)

        btn = QPushButton("ON" if checked else "OFF")
        btn.setProperty("pill", True)
        btn.setProperty("active", checked)
        btn.setFixedWidth(64)

        def handle() -> None:
            new_val = not bool(btn.property("active"))
            btn.setProperty("active", new_val)
            btn.setText("ON" if new_val else "OFF")
            _refresh_style(btn)
            on_toggle(new_val)
            self.settings_changed.emit()

        btn.clicked.connect(handle)
        row.addWidget(btn)
        return panel

    def _make_selector_row(self, title: str, subtitle: str, options: list[tuple[str, object]], current_val, on_select) -> QFrame:
        panel = QFrame()
        panel.setObjectName("FlatSubPanel")
        col = QVBoxLayout(panel)
        col.setContentsMargins(12, 10, 12, 10)
        col.setSpacing(6)

        t = QLabel(title)
        t.setProperty("role", "cardTitle")
        s = QLabel(subtitle)
        s.setProperty("role", "secondary")
        col.addWidget(t)
        col.addWidget(s)

        chip_row = QHBoxLayout()
        chip_row.setSpacing(6)
        buttons: list[tuple[QPushButton, object]] = []

        def make_handler(val):
            def handler():
                for b, v in buttons:
                    b.setProperty("active", v == val)
                    _refresh_style(b)
                on_select(val)
                self.settings_changed.emit()
            return handler

        for label, val in options:
            btn = QPushButton(label)
            btn.setProperty("chip", True)
            btn.setProperty("active", val == current_val)
            btn.clicked.connect(make_handler(val))
            chip_row.addWidget(btn)
            buttons.append((btn, val))
        chip_row.addStretch()
        col.addLayout(chip_row)
        return panel

    # --- 탭 1: 재생 ---

    def _build_playback_tab(self) -> QWidget:
        w = QWidget()
        layout = QVBoxLayout(w)
        layout.setContentsMargins(2, 2, 6, 2)
        layout.setSpacing(8)

        layout.addWidget(
            self._make_toggle_row(
                "🎧 오디오 전용 모드 (데이터 절약)",
                "동영상 없이 소리만 스트리밍 (데이터 ~90% 절약 · 최저 발열)",
                self.settings.audio_only_mode,
                lambda v: setattr(self.settings, "audio_only_mode", v),
            )
        )
        layout.addWidget(
            self._make_toggle_row(
                "미니 플레이어 / 백그라운드 재생 유지",
                "영상 시청 중 메인 피드로 돌아가도 하단 미니 플레이어로 계속 재생",
                self.settings.background_play_enabled,
                lambda v: setattr(self.settings, "background_play_enabled", v),
            )
        )
        layout.addWidget(
            self._make_toggle_row(
                "화면 꽉 채우기 (Cover)",
                "레터박스를 줄여 플레이어 화면 전체에 영상 표시",
                self.settings.fill_aspect_ratio,
                lambda v: setattr(self.settings, "fill_aspect_ratio", v),
            )
        )
        layout.addWidget(
            self._make_selector_row(
                "선호 최대 화질",
                "네트워크와 발열에 맞춰 최대 해상도를 제한합니다",
                [(c.label, c.name) for c in VideoQualityCap],
                self.settings.max_quality,
                lambda v: setattr(self.settings, "max_quality", v),
            )
        )
        layout.addWidget(
            self._make_selector_row(
                "기본 음성 언어",
                "기본은 해당 영상 국가의 원어 재생 (더빙 트랙 선택 가능)",
                [(m.label, m.name) for m in AudioLanguageMode],
                self.settings.audio_language_mode,
                lambda v: setattr(self.settings, "audio_language_mode", v),
            )
        )
        layout.addWidget(
            self._make_selector_row(
                "글자 크기 (폰트 배율)",
                "목록과 영상 정보 글자 크기 설정",
                [(f.label, f.name) for f in FontSizeScale],
                self.settings.font_size_scale,
                lambda v: setattr(self.settings, "font_size_scale", v),
            )
        )
        layout.addWidget(
            self._make_selector_row(
                "기본 재생 속도",
                "영상 시청 시 기본 적용할 배속 선택",
                [(f"{r}x", r) for r in (1.0, 1.25, 1.5, 2.0)],
                self.settings.default_playback_rate,
                lambda v: setattr(self.settings, "default_playback_rate", v),
            )
        )
        layout.addStretch()
        return w

    # --- 탭 2: 주제 ---

    def _build_topics_tab(self) -> QWidget:
        w = QWidget()
        layout = QVBoxLayout(w)
        layout.setContentsMargins(2, 2, 6, 2)
        layout.setSpacing(8)

        layout.addWidget(
            self._make_toggle_row(
                "상단 주제 피드 바 표시",
                "인기 · 음악 · 정치 · 경제 · 과학 채널을 한 번에 전환",
                self.settings.show_topic_bar,
                lambda v: setattr(self.settings, "show_topic_bar", v),
            )
        )
        layout.addWidget(
            self._make_selector_row(
                "앱 시작 시 기본 주제",
                "앱을 켤 때 자동으로 불러올 첫 화면 피드",
                [(t.label, t.name) for t in (TopicCategory.TRENDING, TopicCategory.MUSIC, TopicCategory.POLITICS, TopicCategory.ECONOMY, TopicCategory.SCIENCE)],
                self.settings.default_topic,
                lambda v: setattr(self.settings, "default_topic", v),
            )
        )

        sec_label = QLabel("주제 채널 바로가기")
        sec_label.setProperty("role", "accent")
        layout.addWidget(sec_label)

        grid = QGridLayout()
        grid.setSpacing(8)
        for idx, topic in enumerate(TopicCategory):
            card = QFrame()
            card.setObjectName("Card")
            c_layout = QVBoxLayout(card)
            c_layout.setContentsMargins(10, 8, 10, 8)
            c_layout.setSpacing(3)

            top = QHBoxLayout()
            name_lbl = QLabel(topic.label)
            name_lbl.setProperty("role", "accent" if topic == self.active_topic else "cardTitle")
            code_lbl = QLabel(topic.short_code)
            code_lbl.setProperty("role", "muted")
            top.addWidget(name_lbl)
            top.addStretch()
            top.addWidget(code_lbl)
            c_layout.addLayout(top)

            desc_lbl = QLabel(topic.description)
            desc_lbl.setProperty("role", "secondary")
            desc_lbl.setWordWrap(True)
            c_layout.addWidget(desc_lbl)

            go_btn = QPushButton("이동")
            go_btn.setProperty("chip", True)
            go_btn.setProperty("active", topic == self.active_topic)
            go_btn.clicked.connect(lambda checked=False, t=topic: self._go_topic(t))
            c_layout.addWidget(go_btn, 0, Qt.AlignmentFlag.AlignRight)

            grid.addWidget(card, idx // 2, idx % 2)
        layout.addLayout(grid)
        layout.addStretch()
        return w

    def _go_topic(self, topic: TopicCategory) -> None:
        self.topic_selected_now.emit(topic)
        self.accept()

    # --- 탭 3: 조작 ---

    def _build_controls_tab(self) -> QWidget:
        w = QWidget()
        layout = QVBoxLayout(w)
        layout.setContentsMargins(2, 2, 6, 2)
        layout.setSpacing(8)

        layout.addWidget(
            self._make_selector_row(
                "포인트 컬러 테마",
                "포커스 링 및 강조 UI 색상 (즉시 반영)",
                [(p.display_name, p.name) for p in AccentPalette],
                self.settings.accent_palette,
                lambda v: setattr(self.settings, "accent_palette", v),
            )
        )

        # macOS 키보드 단축키 매핑 카드
        kb_card = QFrame()
        kb_card.setObjectName("FlatSubPanel")
        kb_layout = QVBoxLayout(kb_card)
        kb_layout.setContentsMargins(12, 10, 12, 10)
        kb_layout.setSpacing(6)

        hdr = QLabel("MACOS 키보드 단축키 매핑")
        hdr.setProperty("role", "accent")
        kb_layout.addWidget(hdr)

        shortcuts = [
            ("Space", "재생 / 일시정지"),
            ("← / →", "10초 뒤로 / 앞으로 탐색"),
            ("↑ / ↓", "볼륨 5% 올리기 / 내리기"),
            ("F", "전체화면 전환 / 복귀"),
            ("M", "음소거 토글"),
            ("R", "1곡/영상 반복 토글"),
            ("A", "오디오 전용 모드 토글"),
            ("Cmd + K", "상단 검색창 열기 및 포커스"),
            ("Cmd + R", "현재 피드 새로고침"),
            ("Esc", "전체화면 해제 / 뒤로가기 / 닫기"),
        ]
        for keycap, desc in shortcuts:
            row = QHBoxLayout()
            k_lbl = QLabel(keycap)
            k_lbl.setFixedWidth(96)
            k_lbl.setAlignment(Qt.AlignmentFlag.AlignCenter)
            k_lbl.setStyleSheet(
                "background-color: #262626; border: 1px solid #333333; border-radius: 3px; padding: 3px 6px; font-weight: 600;"
            )
            d_lbl = QLabel(desc)
            d_lbl.setProperty("role", "secondary")
            row.addWidget(k_lbl)
            row.addWidget(d_lbl, 1)
            kb_layout.addLayout(row)

        layout.addWidget(kb_card)
        layout.addStretch()
        return w

    # --- 탭 4: 기타 ---

    def _build_tools_tab(self) -> QWidget:
        w = QWidget()
        layout = QVBoxLayout(w)
        layout.setContentsMargins(2, 2, 6, 2)
        layout.setSpacing(8)

        # 1. 빠른 유튜브 검색
        search_panel = QFrame()
        search_panel.setObjectName("FlatSubPanel")
        sp_col = QVBoxLayout(search_panel)
        sp_col.setContentsMargins(12, 10, 12, 10)
        sp_col.setSpacing(6)

        sp_title = QLabel("🔍 빠른 유튜브 검색")
        sp_title.setProperty("role", "cardTitle")
        sp_col.addWidget(sp_title)

        sp_row = QHBoxLayout()
        self.quick_search_input = QLineEdit()
        self.quick_search_input.setPlaceholderText("검색어 입력 (예: 우주 다큐, 로파이 재즈)")
        self.quick_search_input.returnPressed.connect(self._submit_quick_search)
        sp_row.addWidget(self.quick_search_input, 1)

        sp_btn = QPushButton("검색")
        sp_btn.setProperty("accent", True)
        sp_btn.clicked.connect(self._submit_quick_search)
        sp_row.addWidget(sp_btn)
        sp_col.addLayout(sp_row)
        layout.addWidget(search_panel)

        # 2. 취침 타이머
        timer_panel = QFrame()
        timer_panel.setObjectName("FlatSubPanel")
        tp_col = QVBoxLayout(timer_panel)
        tp_col.setContentsMargins(12, 10, 12, 10)
        tp_col.setSpacing(6)

        tp_title = QLabel("🌙 취침 타이머")
        tp_title.setProperty("role", "cardTitle")
        tp_col.addWidget(tp_title)

        if self.sleep_timer_sec and self.sleep_timer_sec > 0:
            m, s = divmod(self.sleep_timer_sec, 60)
            status_txt = f"남은 시간 {m:02d}:{s:02d} · 종료 시 자동 일시정지"
        else:
            status_txt = "지정한 시간 뒤 재생을 자동으로 일시정지합니다"
        tp_sub = QLabel(status_txt)
        tp_sub.setProperty("role", "secondary")
        tp_col.addWidget(tp_sub)

        tp_row = QHBoxLayout()
        for label, mins in [("해제", None), ("15분", 15), ("30분", 30), ("60분", 60)]:
            btn = QPushButton(label)
            btn.setProperty("chip", True)
            btn.setProperty("active", mins is None and not self.sleep_timer_sec)
            btn.clicked.connect(lambda checked=False, m=mins: self._set_sleep(m))
            tp_row.addWidget(btn)
        tp_row.addStretch()
        tp_col.addLayout(tp_row)
        layout.addWidget(timer_panel)

        # 3. 내 보관함
        lib_panel = QFrame()
        lib_panel.setObjectName("FlatSubPanel")
        lp_row = QHBoxLayout(lib_panel)
        lp_row.setContentsMargins(12, 10, 12, 10)
        lp_title = QLabel("⭐ 내 보관함")
        lp_title.setProperty("role", "cardTitle")
        lp_row.addWidget(lp_title)
        lp_row.addStretch()

        fav_btn = QPushButton("⭐ 즐겨찾기")
        fav_btn.setProperty("chip", True)
        fav_btn.clicked.connect(lambda: (self.open_favorites_requested.emit(), self.accept()))
        lp_row.addWidget(fav_btn)

        hist_btn = QPushButton("🕒 기록")
        hist_btn.setProperty("chip", True)
        hist_btn.clicked.connect(lambda: (self.open_history_requested.emit(), self.accept()))
        lp_row.addWidget(hist_btn)

        clr_btn = QPushButton("기록 비우기")
        clr_btn.setProperty("chip", True)
        clr_btn.clicked.connect(self.clear_history_requested.emit)
        lp_row.addWidget(clr_btn)
        layout.addWidget(lib_panel)

        # 4. 캐시 정리
        cache_panel = QFrame()
        cache_panel.setObjectName("FlatSubPanel")
        cp_row = QHBoxLayout(cache_panel)
        cp_row.setContentsMargins(12, 10, 12, 10)
        cp_col = QVBoxLayout()
        cp_t = QLabel("🧹 썸네일 캐시 정리")
        cp_t.setProperty("role", "cardTitle")
        cp_s = QLabel("디스크/메모리 임시 썸네일 정리")
        cp_s.setProperty("role", "secondary")
        cp_col.addWidget(cp_t)
        cp_col.addWidget(cp_s)
        cp_row.addLayout(cp_col, 1)

        cp_btn = QPushButton("캐시 비우기")
        cp_btn.setProperty("chip", True)
        cp_btn.clicked.connect(self.clear_cache_requested.emit)
        cp_row.addWidget(cp_btn)
        layout.addWidget(cache_panel)

        # 5. 유튜브 추출기(yt-dlp) 최신 업데이트
        upd_panel = QFrame()
        upd_panel.setObjectName("FlatSubPanel")
        up_row = QHBoxLayout(upd_panel)
        up_row.setContentsMargins(12, 10, 12, 10)
        up_col = QVBoxLayout()
        up_t = QLabel("🔄 유튜브 추출기(yt-dlp) 업데이트")
        up_t.setProperty("role", "cardTitle")
        up_s = QLabel("재생이 안 될 때 최신 유튜브 추출기로 즉시 업데이트합니다")
        up_s.setProperty("role", "secondary")
        up_col.addWidget(up_t)
        up_col.addWidget(up_s)
        up_row.addLayout(up_col, 1)

        up_btn = QPushButton("업데이트 확인")
        up_btn.setProperty("accent", True)
        up_btn.clicked.connect(lambda: (self.update_extractor_requested.emit(), self.accept()))
        up_row.addWidget(up_btn)
        layout.addWidget(upd_panel)

        # 6. 버전 푸터
        footer = QFrame()
        footer.setObjectName("FlatSubPanel")
        f_row = QHBoxLayout(footer)
        f_row.setContentsMargins(12, 8, 12, 8)
        f_left = QLabel("BlockTube v1.0 · macOS Native Edition")
        f_left.setProperty("role", "muted")
        f_right = QLabel("네이티브 무광고 스트리밍 활성")
        f_right.setObjectName("AdBlockBadge")
        f_row.addWidget(f_left)
        f_row.addStretch()
        f_row.addWidget(f_right)
        layout.addWidget(footer)

        layout.addStretch()
        return w

    def _submit_quick_search(self) -> None:
        q = self.quick_search_input.text().strip()
        if q:
            self.quick_search_requested.emit(q)
            self.accept()

    def _set_sleep(self, minutes: Optional[int]) -> None:
        self.sleep_timer_requested.emit(minutes)
        self.accept()
