from __future__ import annotations

from typing import Optional

from PySide6.QtCore import Qt, QTimer, QUrl, Signal
from PySide6.QtGui import QMouseEvent, QPixmap
from PySide6.QtMultimedia import QAudioOutput, QMediaPlayer
from PySide6.QtMultimediaWidgets import QVideoWidget
from PySide6.QtWidgets import (
    QFrame,
    QHBoxLayout,
    QLabel,
    QPushButton,
    QSizePolicy,
    QStackedLayout,
    QVBoxLayout,
    QWidget,
)

from ..extractor import format_duration_sec
from ..models import YouTubeStreamInfo, YouTubeVideoItem
from .widgets import ClickableSlider, ThumbnailLoader


class _DoubleClickVideoWidget(QVideoWidget):
    """유튜브 앱 스타일 좌(-10초) / 중(전체화면) / 우(+10초) 더블클릭 제스처 지원."""

    double_clicked_center = Signal()
    double_clicked_left = Signal()
    double_clicked_right = Signal()
    single_clicked = Signal()

    def mouseDoubleClickEvent(self, event: QMouseEvent) -> None:
        if event.button() == Qt.MouseButton.LeftButton:
            w = max(1.0, float(self.width()))
            x = float(event.position().x())
            if x < w * 0.33:
                self.double_clicked_left.emit()
            elif x > w * 0.67:
                self.double_clicked_right.emit()
            else:
                self.double_clicked_center.emit()
            event.accept()
            return
        super().mouseDoubleClickEvent(event)

    def mousePressEvent(self, event: QMouseEvent) -> None:
        if event.button() == Qt.MouseButton.LeftButton:
            self.single_clicked.emit()
        super().mousePressEvent(event)


class NativeVideoPlayer(QWidget):
    """
    macOS AVFoundation 기반 네이티브 광고 없는 플레이어.
    - 통합 스트림(HLS/MP4) 및 분리 DASH(H.264 + AAC) 듀얼 플레이어 정밀 동기화 지원
    - 오디오 전용 모드(데이터 절약 + 앨범아트 표시)
    - 배속, 1곡 반복, 화면 채움, 음소거/볼륨, 전체화면, 최소화
    """

    playback_ended = Signal()
    playback_state_changed = Signal(bool)
    fullscreen_requested = Signal()
    minimize_requested = Signal()
    close_requested = Signal()
    audio_only_toggled = Signal()
    aspect_ratio_toggled = Signal()
    repeat_one_toggled = Signal()
    speed_cycle_requested = Signal()
    audio_track_cycle_requested = Signal()
    volume_changed = Signal(int)
    retry_requested = Signal()
    seek_osd_requested = Signal(str)
    progress_changed = Signal(float)
    auto_recover_requested = Signal()

    def __init__(self, parent: Optional[QWidget] = None):
        super().__init__(parent)
        self._stream: Optional[YouTubeStreamInfo] = None
        self._video_item: Optional[YouTubeVideoItem] = None
        self._dual_mode: bool = False
        self._audio_only: bool = False
        self._repeat_one: bool = False
        self._fill_aspect: bool = False
        self._is_seeking: bool = False
        self._playback_rate: float = 1.0
        self._duration_ms: int = 0
        self._is_fullscreen: bool = False
        self._auto_recovered_once: bool = False
        self._is_muted: bool = False
        self._ignore_status_signals: bool = False
        self._has_started_playing: bool = False
        self._pending_seek_ms: int = 0

        # 메인 플레이어 (비디오 또는 통합 스트림)
        self.video_player = QMediaPlayer(self)
        self.video_audio_output = QAudioOutput(self)
        self.video_player.setAudioOutput(self.video_audio_output)

        # 보조 오디오 플레이어 (분리 DASH 또는 오디오 전용 모드용)
        self.audio_player = QMediaPlayer(self)
        self.sep_audio_output = QAudioOutput(self)
        self.audio_player.setAudioOutput(self.sep_audio_output)

        self._build_ui()
        self._connect_signals()

        # 듀얼 모드 싱크 보정 타이머 (500ms)
        self._sync_timer = QTimer(self)
        self._sync_timer.setInterval(500)
        self._sync_timer.timeout.connect(self._sync_dual_audio)

    def _build_ui(self) -> None:
        root = QVBoxLayout(self)
        root.setContentsMargins(0, 0, 0, 0)
        root.setSpacing(0)

        # 1. 비디오 / 오디오 전용 / 로딩 / 에러 스택 영역
        self.stage = QFrame(self)
        self.stage.setStyleSheet("background-color: #000000;")
        self.stage.setMinimumHeight(340)
        self.stage.setSizePolicy(QSizePolicy.Policy.Expanding, QSizePolicy.Policy.Expanding)

        self.stage_stack = QStackedLayout(self.stage)
        self.stage_stack.setStackingMode(QStackedLayout.StackingMode.StackOne)

        # Page 0: 비디오 위젯
        self.video_widget = _DoubleClickVideoWidget(self.stage)
        self.video_widget.setStyleSheet("background-color: #000000;")
        self.video_player.setVideoOutput(self.video_widget)
        self.stage_stack.addWidget(self.video_widget)

        # Page 1: 오디오 전용 앨범아트 뷰
        self.audio_only_view = QFrame(self.stage)
        self.audio_only_view.setStyleSheet("background-color: #121212;")
        ao_layout = QVBoxLayout(self.audio_only_view)
        ao_layout.setAlignment(Qt.AlignmentFlag.AlignCenter)
        ao_layout.setSpacing(10)

        self.album_art_label = QLabel()
        self.album_art_label.setFixedSize(320, 180)
        self.album_art_label.setAlignment(Qt.AlignmentFlag.AlignCenter)
        self.album_art_label.setStyleSheet("background-color: #1E1E1E; border: 1px solid #333333; border-radius: 6px;")
        ao_layout.addWidget(self.album_art_label, 0, Qt.AlignmentFlag.AlignCenter)

        self.audio_only_badge = QLabel("🎧 오디오 전용 모드 (데이터 절약 · 저발열)")
        self.audio_only_badge.setProperty("role", "accent")
        ao_layout.addWidget(self.audio_only_badge, 0, Qt.AlignmentFlag.AlignCenter)
        self.stage_stack.addWidget(self.audio_only_view)

        # Page 2: 로딩 / 에러 상태 뷰
        self.status_view = QFrame(self.stage)
        self.status_view.setStyleSheet("background-color: #0D0D0D;")
        st_layout = QVBoxLayout(self.status_view)
        st_layout.setAlignment(Qt.AlignmentFlag.AlignCenter)
        st_layout.setSpacing(10)

        self.status_label = QLabel("광고 없는 스트림 불러오는 중...")
        self.status_label.setProperty("role", "title")
        st_layout.addWidget(self.status_label, 0, Qt.AlignmentFlag.AlignCenter)

        self.retry_btn = QPushButton("↻ 다시 재생")
        self.retry_btn.setProperty("accent", True)
        self.retry_btn.setVisible(False)
        self.retry_btn.clicked.connect(self.retry_requested.emit)
        st_layout.addWidget(self.retry_btn, 0, Qt.AlignmentFlag.AlignCenter)
        self.stage_stack.addWidget(self.status_view)

        root.addWidget(self.stage, 1)

        # 2. 커스텀 2D 플랫 컨트롤 바
        self.controls = QFrame(self)
        self.controls.setObjectName("FlatPanel")
        self.controls.setStyleSheet(
            "QFrame#FlatPanel { background-color: #1A1A1A; border: none; border-top: 1px solid #333333; border-radius: 0px; }"
        )
        ctrl_root = QVBoxLayout(self.controls)
        ctrl_root.setContentsMargins(12, 8, 12, 8)
        ctrl_root.setSpacing(6)

        # 시크바 줄
        seek_row = QHBoxLayout()
        seek_row.setSpacing(8)

        self.time_cur_label = QLabel("0:00")
        self.time_cur_label.setProperty("role", "muted")
        self.time_cur_label.setFixedWidth(48)
        seek_row.addWidget(self.time_cur_label)

        self.seek_slider = ClickableSlider(Qt.Orientation.Horizontal)
        self.seek_slider.setRange(0, 1000)
        self.seek_slider.sliderPressed.connect(self._on_seek_pressed)
        self.seek_slider.sliderReleased.connect(self._on_seek_released)
        self.seek_slider.clicked_value.connect(self._on_seek_clicked)
        seek_row.addWidget(self.seek_slider, 1)

        self.time_tot_label = QLabel("0:00")
        self.time_tot_label.setProperty("role", "muted")
        self.time_tot_label.setFixedWidth(48)
        self.time_tot_label.setAlignment(Qt.AlignmentFlag.AlignRight | Qt.AlignmentFlag.AlignVCenter)
        seek_row.addWidget(self.time_tot_label)

        ctrl_root.addLayout(seek_row)

        # 버튼 줄
        btn_row = QHBoxLayout()
        btn_row.setSpacing(6)

        self.back10_btn = QPushButton("-10s")
        self.back10_btn.setToolTip("10초 뒤로 (←)")
        self.back10_btn.clicked.connect(lambda: self.seek_by(-10_000))
        btn_row.addWidget(self.back10_btn)

        self.play_btn = QPushButton("▶ 재생")
        self.play_btn.setProperty("accent", True)
        self.play_btn.setFixedWidth(74)
        self.play_btn.setToolTip("재생 / 일시정지 (Space)")
        self.play_btn.clicked.connect(self.toggle_play_pause)
        btn_row.addWidget(self.play_btn)

        self.fwd10_btn = QPushButton("+10s")
        self.fwd10_btn.setToolTip("10초 앞으로 (→)")
        self.fwd10_btn.clicked.connect(lambda: self.seek_by(10_000))
        btn_row.addWidget(self.fwd10_btn)

        # 볼륨
        self.mute_btn = QPushButton("🔊")
        self.mute_btn.setFixedWidth(34)
        self.mute_btn.setToolTip("음소거 (M)")
        self.mute_btn.clicked.connect(self.toggle_mute)
        btn_row.addWidget(self.mute_btn)

        self.volume_slider = ClickableSlider(Qt.Orientation.Horizontal)
        self.volume_slider.setRange(0, 100)
        self.volume_slider.setValue(80)
        self.volume_slider.setFixedWidth(80)
        self.volume_slider.valueChanged.connect(self._on_volume_slider)
        btn_row.addWidget(self.volume_slider)

        btn_row.addStretch()

        self.quality_badge = QLabel("720p")
        self.quality_badge.setProperty("role", "muted")
        btn_row.addWidget(self.quality_badge)

        self.audio_track_btn = QPushButton("원어")
        self.audio_track_btn.setProperty("chip", True)
        self.audio_track_btn.setToolTip("음성 트랙 전환")
        self.audio_track_btn.clicked.connect(self.audio_track_cycle_requested.emit)
        btn_row.addWidget(self.audio_track_btn)

        self.speed_btn = QPushButton("1.0x")
        self.speed_btn.setProperty("chip", True)
        self.speed_btn.setToolTip("재생 속도 순환")
        self.speed_btn.clicked.connect(self.speed_cycle_requested.emit)
        btn_row.addWidget(self.speed_btn)

        self.repeat_btn = QPushButton("🔁")
        self.repeat_btn.setProperty("chip", True)
        self.repeat_btn.setToolTip("1곡/영상 반복 (R)")
        self.repeat_btn.clicked.connect(self.repeat_one_toggled.emit)
        btn_row.addWidget(self.repeat_btn)

        self.audio_only_btn = QPushButton("🎧")
        self.audio_only_btn.setProperty("chip", True)
        self.audio_only_btn.setToolTip("오디오 전용 모드 (A)")
        self.audio_only_btn.clicked.connect(self.audio_only_toggled.emit)
        btn_row.addWidget(self.audio_only_btn)

        self.aspect_btn = QPushButton("비율")
        self.aspect_btn.setProperty("chip", True)
        self.aspect_btn.setToolTip("화면 채움 / 원본 비율 토글")
        self.aspect_btn.clicked.connect(self.aspect_ratio_toggled.emit)
        btn_row.addWidget(self.aspect_btn)

        self.minimize_btn = QPushButton("▼ 미니")
        self.minimize_btn.setProperty("chip", True)
        self.minimize_btn.setToolTip("미니 플레이어로 축소")
        self.minimize_btn.clicked.connect(self.minimize_requested.emit)
        btn_row.addWidget(self.minimize_btn)

        self.fullscreen_btn = QPushButton("⛶ 전체")
        self.fullscreen_btn.setProperty("chip", True)
        self.fullscreen_btn.setToolTip("전체화면 (F)")
        self.fullscreen_btn.clicked.connect(self.fullscreen_requested.emit)
        btn_row.addWidget(self.fullscreen_btn)

        ctrl_root.addLayout(btn_row)
        root.addWidget(self.controls)

    def _connect_signals(self) -> None:
        self.video_widget.double_clicked_center.connect(self.fullscreen_requested.emit)
        self.video_widget.double_clicked_left.connect(self._on_double_tap_left)
        self.video_widget.double_clicked_right.connect(self._on_double_tap_right)
        self.video_player.positionChanged.connect(self._on_position_changed)
        self.video_player.durationChanged.connect(self._on_duration_changed)
        self.video_player.playbackStateChanged.connect(self._on_playback_state_changed)
        self.video_player.mediaStatusChanged.connect(self._on_media_status_changed)
        self.video_player.errorOccurred.connect(self._on_error)

        self.audio_player.positionChanged.connect(self._on_audio_position_changed)
        self.audio_player.durationChanged.connect(self._on_audio_duration_changed)
        self.audio_player.playbackStateChanged.connect(self._on_audio_playback_state_changed)
        self.audio_player.mediaStatusChanged.connect(self._on_audio_media_status_changed)
        self.audio_player.errorOccurred.connect(self._on_audio_error)

    def _active_player(self) -> QMediaPlayer:
        return self.audio_player if self._audio_only else self.video_player

    def set_loading(self, video: YouTubeVideoItem) -> None:
        self._video_item = video
        self._stream = None
        self._auto_recovered_once = False
        self.stop()
        self.status_label.setText(f"'{video.title[:36]}' 불러오는 중...")
        self.retry_btn.setVisible(False)
        self.stage_stack.setCurrentWidget(self.status_view)
        ThumbnailLoader.instance().load(video.thumbnail_url, self._set_album_art)

    def set_error(self, message: str) -> None:
        self.stop()
        self.status_label.setText(message)
        self.retry_btn.setVisible(True)
        self.stage_stack.setCurrentWidget(self.status_view)

    def _set_album_art(self, pixmap: QPixmap) -> None:
        scaled = pixmap.scaled(
            self.album_art_label.size(),
            Qt.AspectRatioMode.KeepAspectRatioByExpanding,
            Qt.TransformationMode.SmoothTransformation,
        )
        self.album_art_label.setPixmap(scaled)

    def load_stream(
        self,
        stream: YouTubeStreamInfo,
        audio_only: bool,
        playback_rate: float = 1.0,
        start_pos_ms: int = 0,
    ) -> None:
        self._stream = stream
        self._audio_only = audio_only
        self._playback_rate = playback_rate
        self.stop()
        self._duration_ms = max(0, int(stream.duration_sec or 0) * 1000)
        self._has_started_playing = False
        self._pending_seek_ms = max(0, int(start_pos_ms or 0))
        if self._duration_ms > 0:
            self.time_tot_label.setText(format_duration_sec(self._duration_ms // 1000) or "0:00")

        self.quality_badge.setText(stream.quality_label)
        self.audio_track_btn.setText(stream.selected_audio_track_label)
        self.speed_btn.setText(f"{playback_rate:.2g}x")
        self._update_chip_style(self.audio_only_btn, audio_only)

        vol = self.volume_slider.value() / 100.0
        muted = self._is_muted or (vol <= 0.0)
        self.mute_btn.setText("🔇" if muted else "🔊")

        self._ignore_status_signals = True
        try:
            if audio_only and (stream.audio_url or stream.video_url):
                self._dual_mode = False
                self.stage_stack.setCurrentWidget(self.audio_only_view)
                self.video_audio_output.setMuted(True)
                self.sep_audio_output.setVolume(vol)
                self.sep_audio_output.setMuted(muted)
                src = stream.audio_url or stream.video_url
                self.audio_player.setSource(QUrl(src))
                self.audio_player.setPlaybackRate(playback_rate)
                if start_pos_ms > 0:
                    self.audio_player.setPosition(start_pos_ms)
                self.audio_player.play()
            elif not stream.is_muxed and stream.video_url and stream.audio_url:
                # 고화질 분리 DASH: 비디오(무음) + 오디오 동시 재생
                self._dual_mode = True
                self.stage_stack.setCurrentWidget(self.video_widget)
                self.video_audio_output.setVolume(0.0)
                self.video_audio_output.setMuted(True)
                self.sep_audio_output.setVolume(vol)
                self.sep_audio_output.setMuted(muted)

                self.video_player.setSource(QUrl(stream.video_url))
                self.audio_player.setSource(QUrl(stream.audio_url))
                self.video_player.setPlaybackRate(playback_rate)
                self.audio_player.setPlaybackRate(playback_rate)
                if start_pos_ms > 0:
                    self.video_player.setPosition(start_pos_ms)
                    self.audio_player.setPosition(start_pos_ms)
                self.video_player.play()
                self.audio_player.play()
                self._sync_timer.start()
            elif stream.video_url:
                # 통합 MP4 / HLS 단일 스트림
                self._dual_mode = False
                self.stage_stack.setCurrentWidget(self.video_widget)
                self.sep_audio_output.setMuted(True)
                self.video_audio_output.setVolume(vol)
                self.video_audio_output.setMuted(muted)
                self.video_player.setSource(QUrl(stream.video_url))
                self.video_player.setPlaybackRate(playback_rate)
                if start_pos_ms > 0:
                    self.video_player.setPosition(start_pos_ms)
                self.video_player.play()
            else:
                self.set_error("재생 가능한 스트림 URL을 찾지 못했습니다.")
        finally:
            self._ignore_status_signals = False

    def stop(self) -> None:
        self._ignore_status_signals = True
        try:
            self._sync_timer.stop()
            self.video_player.stop()
            self.audio_player.stop()
            self.video_player.setSource(QUrl())
            self.audio_player.setSource(QUrl())
            self._duration_ms = 0
            self._has_started_playing = False
            self._pending_seek_ms = 0
            self.seek_slider.setValue(0)
            self.time_cur_label.setText("0:00")
            self.time_tot_label.setText("0:00")
            self.play_btn.setText("▶ 재생")
        finally:
            self._ignore_status_signals = False

    def is_playing(self) -> bool:
        return self._active_player().playbackState() == QMediaPlayer.PlaybackState.PlayingState

    def current_position_ms(self) -> int:
        return self._active_player().position()

    def toggle_play_pause(self) -> None:
        if self.is_playing():
            self.pause()
        else:
            self.play()

    def play(self) -> None:
        if self._audio_only:
            self.audio_player.play()
        else:
            self.video_player.play()
            if self._dual_mode:
                self.audio_player.play()

    def pause(self) -> None:
        self.video_player.pause()
        self.audio_player.pause()

    def seek_to(self, pos_ms: int) -> None:
        target = max(0, min(pos_ms, self._duration_ms)) if self._duration_ms > 0 else max(0, pos_ms)
        if self._audio_only:
            self.audio_player.setPosition(target)
        else:
            self.video_player.setPosition(target)
            if self._dual_mode:
                self.audio_player.setPosition(target)

    def seek_by(self, delta_ms: int) -> None:
        self.seek_to(self.current_position_ms() + delta_ms)

    def set_playback_rate(self, rate: float) -> None:
        self._playback_rate = rate
        self.speed_btn.setText(f"{rate:.2g}x")
        self.video_player.setPlaybackRate(rate)
        self.audio_player.setPlaybackRate(rate)

    def set_repeat_one(self, enabled: bool) -> None:
        self._repeat_one = enabled
        self._update_chip_style(self.repeat_btn, enabled)

    def set_fill_aspect(self, fill: bool) -> None:
        self._fill_aspect = fill
        mode = (
            Qt.AspectRatioMode.KeepAspectRatioByExpanding
            if fill
            else Qt.AspectRatioMode.KeepAspectRatio
        )
        self.video_widget.setAspectRatioMode(mode)
        self._update_chip_style(self.aspect_btn, fill)
        self.aspect_btn.setText("꽉채움" if fill else "원본비")

    def set_fullscreen_ui(self, is_fullscreen: bool) -> None:
        self._is_fullscreen = is_fullscreen
        self.fullscreen_btn.setText("⤢ 복귀" if is_fullscreen else "⛶ 전체")
        self.minimize_btn.setVisible(not is_fullscreen)

    def set_volume(self, value: int) -> None:
        clamped = max(0, min(100, value))
        self.volume_slider.blockSignals(True)
        self.volume_slider.setValue(clamped)
        self.volume_slider.blockSignals(False)
        self._apply_volume(clamped)

    def adjust_volume(self, delta: int) -> int:
        new_val = max(0, min(100, self.volume_slider.value() + delta))
        self.set_volume(new_val)
        self.volume_changed.emit(new_val)
        return new_val

    def toggle_mute(self) -> bool:
        self._is_muted = not self._is_muted
        if self._dual_mode or self._audio_only:
            self.sep_audio_output.setMuted(self._is_muted)
        else:
            self.video_audio_output.setMuted(self._is_muted)
        self.mute_btn.setText("🔇" if self._is_muted else "🔊")
        return self._is_muted

    def _on_volume_slider(self, value: int) -> None:
        if value > 0 and self._is_muted:
            self._is_muted = False
        self._apply_volume(value)
        self.volume_changed.emit(value)

    def _apply_volume(self, value: int) -> None:
        vol = value / 100.0
        muted = self._is_muted or (value == 0)
        if self._dual_mode or self._audio_only:
            self.sep_audio_output.setVolume(vol)
            self.sep_audio_output.setMuted(muted)
        else:
            self.video_audio_output.setVolume(vol)
            self.video_audio_output.setMuted(muted)
        self.mute_btn.setText("🔇" if muted else "🔊")

    def _sync_dual_audio(self) -> None:
        if not self._dual_mode or self._audio_only:
            return
        if self.video_player.playbackState() != QMediaPlayer.PlaybackState.PlayingState:
            return
        v_pos = self.video_player.position()
        a_pos = self.audio_player.position()
        if abs(v_pos - a_pos) > 200:
            self.audio_player.setPosition(v_pos)

    def _on_seek_pressed(self) -> None:
        self._is_seeking = True

    def _on_seek_released(self) -> None:
        self._is_seeking = False
        if self._duration_ms > 0:
            target = int((self.seek_slider.value() / 1000.0) * self._duration_ms)
            self.seek_to(target)

    def _on_seek_clicked(self, val: int) -> None:
        if self._duration_ms > 0:
            target = int((val / 1000.0) * self._duration_ms)
            self.seek_to(target)

    def _on_position_changed(self, pos: int) -> None:
        if not self._audio_only:
            if pos > 0:
                self._has_started_playing = True
            self._update_time_ui(pos)

    def _on_audio_position_changed(self, pos: int) -> None:
        if self._audio_only:
            if pos > 0:
                self._has_started_playing = True
            self._update_time_ui(pos)

    def _update_time_ui(self, pos_ms: int) -> None:
        self.time_cur_label.setText(format_duration_sec(pos_ms // 1000) or "0:00")
        if not self._is_seeking and self._duration_ms > 0:
            ratio = max(0.0, min(1.0, pos_ms / self._duration_ms))
            self.progress_changed.emit(ratio)
            frac = int(ratio * 1000)
            self.seek_slider.blockSignals(True)
            self.seek_slider.setValue(frac)
            self.seek_slider.blockSignals(False)

    def _on_duration_changed(self, dur: int) -> None:
        if not self._audio_only and dur > 0:
            self._duration_ms = dur
            self.time_tot_label.setText(format_duration_sec(dur // 1000) or "0:00")

    def _on_audio_duration_changed(self, dur: int) -> None:
        if self._audio_only and dur > 0:
            self._duration_ms = dur
            self.time_tot_label.setText(format_duration_sec(dur // 1000) or "0:00")

    def _on_playback_state_changed(self, state: QMediaPlayer.PlaybackState) -> None:
        if self._audio_only or self._ignore_status_signals:
            return
        playing = state == QMediaPlayer.PlaybackState.PlayingState
        self.play_btn.setText("⏸ 정지" if playing else "▶ 재생")
        self.playback_state_changed.emit(playing)

    def _on_audio_playback_state_changed(self, state: QMediaPlayer.PlaybackState) -> None:
        if not self._audio_only or self._ignore_status_signals:
            return
        playing = state == QMediaPlayer.PlaybackState.PlayingState
        self.play_btn.setText("⏸ 정지" if playing else "▶ 재생")
        self.playback_state_changed.emit(playing)

    def _apply_pending_seek(self) -> None:
        if self._pending_seek_ms > 0:
            target = self._pending_seek_ms
            self._pending_seek_ms = 0
            self.seek_to(target)

    def _on_media_status_changed(self, status: QMediaPlayer.MediaStatus) -> None:
        if self._audio_only or self._ignore_status_signals:
            return
        if status in (QMediaPlayer.MediaStatus.LoadedMedia, QMediaPlayer.MediaStatus.BufferedMedia):
            self._apply_pending_seek()
        elif status == QMediaPlayer.MediaStatus.EndOfMedia:
            self._handle_ended()

    def _on_audio_media_status_changed(self, status: QMediaPlayer.MediaStatus) -> None:
        if not self._audio_only or self._ignore_status_signals:
            return
        if status in (QMediaPlayer.MediaStatus.LoadedMedia, QMediaPlayer.MediaStatus.BufferedMedia):
            self._apply_pending_seek()
        elif status == QMediaPlayer.MediaStatus.EndOfMedia:
            self._handle_ended()

    def _handle_ended(self) -> None:
        active = self._active_player()
        pos = active.position()
        expected_dur = active.duration() or self._duration_ms or (
            (self._stream.duration_sec * 1000) if self._stream and self._stream.duration_sec > 0 else 0
        )
        # 실제 영상 끝까지 재생된 경우에만 종료로 처리 (스트림 초기 끊김/조기 EOF로 다른 영상 전환 방지)
        reached_end = (
            self._has_started_playing
            and expected_dur > 0
            and pos >= max(expected_dur - 4000, int(expected_dur * 0.95))
        )
        if not reached_end:
            if not self._auto_recovered_once and self._video_item is not None:
                self._auto_recovered_once = True
                self.auto_recover_requested.emit()
                return
            self.set_error("스트림 연결이 끊어졌습니다. 다시 재생을 눌러주세요.")
            return

        if self._repeat_one:
            self.seek_to(0)
            self.play()
        else:
            self.playback_ended.emit()

    def _on_double_tap_left(self) -> None:
        self.seek_by(-10_000)
        self.seek_osd_requested.emit("⏪ -10초")

    def _on_double_tap_right(self) -> None:
        self.seek_by(10_000)
        self.seek_osd_requested.emit("⏩ +10초")

    def _on_error(self, error, error_string: str) -> None:
        if self._ignore_status_signals or self._audio_only:
            return
        if error != QMediaPlayer.Error.NoError:
            if not self._auto_recovered_once and self._video_item is not None:
                self._auto_recovered_once = True
                self.auto_recover_requested.emit()
                return
            self.set_error(f"재생 오류가 발생했습니다: {error_string or '스트림 연결 실패'}")

    def _on_audio_error(self, error, error_string: str) -> None:
        if self._ignore_status_signals or (not self._audio_only and not self._dual_mode):
            return
        if error != QMediaPlayer.Error.NoError:
            if not self._auto_recovered_once and self._video_item is not None:
                self._auto_recovered_once = True
                self.auto_recover_requested.emit()
                return
            if self._audio_only:
                self.set_error(f"오디오 재생 오류가 발생했습니다: {error_string or '스트림 연결 실패'}")

    @staticmethod
    def _update_chip_style(btn: QPushButton, active: bool) -> None:
        btn.setProperty("active", active)
        btn.style().unpolish(btn)
        btn.style().polish(btn)
