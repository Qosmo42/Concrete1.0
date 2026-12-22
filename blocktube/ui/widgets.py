from __future__ import annotations

import hashlib
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Dict, Optional

import requests
from PySide6.QtCore import QObject, QSize, Qt, Signal
from PySide6.QtGui import QCursor, QMouseEvent, QPainter, QPainterPath, QPixmap
from PySide6.QtWidgets import (
    QFrame,
    QHBoxLayout,
    QLabel,
    QSizePolicy,
    QSlider,
    QStyle,
    QVBoxLayout,
    QWidget,
)

from ..extractor import estimate_upload_date
from ..models import YouTubeVideoItem
from ..storage import CACHE_DIR
from ..theme import SURFACE_DARK


class _ImageSignals(QObject):
    loaded = Signal(str, bytes)


class ThumbnailLoader(QObject):
    """메모리 + 디스크 캐시 기반 비동기 썸네일 로더."""

    _instance: Optional["ThumbnailLoader"] = None

    def __init__(self) -> None:
        super().__init__()
        self._mem_cache: Dict[str, QPixmap] = {}
        self._pending: set[str] = set()
        self._callbacks: Dict[str, list] = {}
        self._executor = ThreadPoolExecutor(max_workers=6)
        self._signals = _ImageSignals()
        self._signals.loaded.connect(self._on_bytes_loaded)
        CACHE_DIR.mkdir(parents=True, exist_ok=True)

    @classmethod
    def instance(cls) -> "ThumbnailLoader":
        if cls._instance is None:
            cls._instance = cls()
        return cls._instance

    def clear_memory_cache(self) -> None:
        self._mem_cache.clear()

    def _disk_path(self, url: str) -> Path:
        digest = hashlib.sha1(url.encode("utf-8")).hexdigest()
        return CACHE_DIR / f"{digest}.jpg"

    def load(self, url: str, callback) -> None:
        if not url:
            return
        if url in self._mem_cache:
            callback(self._mem_cache[url])
            return

        self._callbacks.setdefault(url, []).append(callback)
        if url in self._pending:
            return
        self._pending.add(url)
        self._executor.submit(self._fetch, url)

    def _fetch(self, url: str) -> None:
        data: bytes = b""
        disk_path = self._disk_path(url)
        try:
            if disk_path.exists():
                data = disk_path.read_bytes()
            else:
                resp = requests.get(url, timeout=8.0)
                if resp.status_code == 200:
                    data = resp.content
                    try:
                        disk_path.write_bytes(data)
                    except Exception:
                        pass
        except Exception:
            data = b""
        self._signals.loaded.emit(url, data)

    def _on_bytes_loaded(self, url: str, data: bytes) -> None:
        self._pending.discard(url)
        callbacks = self._callbacks.pop(url, [])
        if not data:
            return
        pix = QPixmap()
        if pix.loadFromData(data):
            if len(self._mem_cache) > 300:
                self._mem_cache.clear()
            self._mem_cache[url] = pix
            for cb in callbacks:
                try:
                    cb(pix)
                except RuntimeError:
                    pass


class ClickableSlider(QSlider):
    """트랙의 어느 지점이든 클릭하면 즉시 해당 위치로 이동하는 슬라이더."""

    clicked_value = Signal(int)

    def mousePressEvent(self, event: QMouseEvent) -> None:
        if event.button() == Qt.MouseButton.LeftButton:
            val = QStyle.sliderValueFromPosition(
                self.minimum(),
                self.maximum(),
                int(event.position().x()),
                self.width(),
            )
            self.setValue(val)
            self.clicked_value.emit(val)
            event.accept()
            return
        super().mousePressEvent(event)


class ThumbnailBox(QLabel):
    """16:9 비율의 썸네일 + 우측 하단 재생시간 배지."""

    def __init__(self, width: int, height: int, duration_text: str = "", parent: Optional[QWidget] = None):
        super().__init__(parent)
        self.setFixedSize(width, height)
        self.setAlignment(Qt.AlignmentFlag.AlignCenter)
        self.setStyleSheet(f"background-color: #0D0D0D; border-radius: 4px;")
        self._raw_pixmap: Optional[QPixmap] = None

        self.duration_badge = QLabel(duration_text, self)
        self.duration_badge.setProperty("role", "badge")
        self.duration_badge.setVisible(bool(duration_text))
        self._position_badge()

    def _position_badge(self) -> None:
        if not self.duration_badge.isVisible():
            return
        self.duration_badge.adjustSize()
        bx = self.width() - self.duration_badge.width() - 6
        by = self.height() - self.duration_badge.height() - 6
        self.duration_badge.move(max(4, bx), max(4, by))

    def set_thumbnail(self, pixmap: QPixmap) -> None:
        self._raw_pixmap = pixmap
        self._render_scaled()

    def resize_box(self, width: int, height: int) -> None:
        if self.width() == width and self.height() == height:
            return
        self.setFixedSize(width, height)
        self._render_scaled()
        self._position_badge()

    def _render_scaled(self) -> None:
        if self._raw_pixmap is None or self._raw_pixmap.isNull():
            return
        scaled = self._raw_pixmap.scaled(
            self.size(),
            Qt.AspectRatioMode.KeepAspectRatioByExpanding,
            Qt.TransformationMode.SmoothTransformation,
        )
        # 중앙 크롭
        x = max(0, (scaled.width() - self.width()) // 2)
        y = max(0, (scaled.height() - self.height()) // 2)
        cropped = scaled.copy(x, y, self.width(), self.height())
        self.setPixmap(cropped)
        self._position_badge()


class ChannelAvatar(QLabel):
    """유튜브 스타일 원형 채널 아바타 (이미지 없을 시 빨간 YouTube 심볼 폴백)."""

    def __init__(self, avatar_url: str = "", size: int = 28, parent: Optional[QWidget] = None):
        super().__init__(parent)
        self._size = size
        self.setFixedSize(size, size)
        self.setAlignment(Qt.AlignmentFlag.AlignCenter)
        self.setText("▶")
        self.setStyleSheet(
            f"background-color: #E62117; color: #FFFFFF; border-radius: {size // 2}px; "
            f"font-size: {max(9, size // 3)}px; font-weight: 700;"
        )
        if avatar_url:
            ThumbnailLoader.instance().load(avatar_url, self.set_avatar)

    def set_avatar(self, pixmap: QPixmap) -> None:
        if pixmap.isNull():
            return
        scaled = pixmap.scaled(
            self._size,
            self._size,
            Qt.AspectRatioMode.KeepAspectRatioByExpanding,
            Qt.TransformationMode.SmoothTransformation,
        )
        x = max(0, (scaled.width() - self._size) // 2)
        y = max(0, (scaled.height() - self._size) // 2)
        square = scaled.copy(x, y, self._size, self._size)

        rounded = QPixmap(self._size, self._size)
        rounded.fill(Qt.GlobalColor.transparent)
        painter = QPainter(rounded)
        painter.setRenderHint(QPainter.RenderHint.Antialiasing, True)
        path = QPainterPath()
        path.addEllipse(0, 0, self._size, self._size)
        painter.setClipPath(path)
        painter.drawPixmap(0, 0, square)
        painter.end()

        self.setText("")
        self.setStyleSheet("background-color: transparent;")
        self.setPixmap(rounded)


class VideoCard(QFrame):
    """유튜브 앱 스타일 2D 플랫 비디오 카드 (Android YouTubeGridCard 동일)."""

    clicked = Signal(object)

    def __init__(self, video: YouTubeVideoItem, card_width: int = 270, parent: Optional[QWidget] = None):
        super().__init__(parent)
        self.video = video
        self.setObjectName("Card")
        self.setCursor(QCursor(Qt.CursorShape.PointingHandCursor))
        self.setFixedWidth(card_width)

        thumb_w = card_width - 16
        thumb_h = int(thumb_w * 9 / 16)

        layout = QVBoxLayout(self)
        layout.setContentsMargins(8, 8, 8, 10)
        layout.setSpacing(7)

        self.thumb = ThumbnailBox(thumb_w, thumb_h, video.duration_text, self)
        layout.addWidget(self.thumb)

        # 하단: 원형 채널 아바타 + 제목 + 빨간 YouTube 심볼/채널명 + 조회수/날짜
        bottom_row = QHBoxLayout()
        bottom_row.setContentsMargins(0, 0, 0, 0)
        bottom_row.setSpacing(8)

        self.avatar = ChannelAvatar(video.channel_avatar_url, size=28, parent=self)
        bottom_row.addWidget(self.avatar, 0, Qt.AlignmentFlag.AlignTop)

        text_col = QVBoxLayout()
        text_col.setContentsMargins(0, 0, 0, 0)
        text_col.setSpacing(3)

        self.title_label = QLabel(video.title)
        self.title_label.setProperty("role", "cardTitle")
        self.title_label.setWordWrap(True)
        self.title_label.setMaximumHeight(42)
        self.title_label.setAlignment(Qt.AlignmentFlag.AlignTop | Qt.AlignmentFlag.AlignLeft)
        text_col.addWidget(self.title_label)

        ch_row = QHBoxLayout()
        ch_row.setContentsMargins(0, 0, 0, 0)
        ch_row.setSpacing(5)

        yt_badge = QLabel("▶")
        yt_badge.setFixedSize(15, 11)
        yt_badge.setAlignment(Qt.AlignmentFlag.AlignCenter)
        yt_badge.setStyleSheet(
            "background-color: #FF0000; color: #FFFFFF; border-radius: 3px; font-size: 7px; font-weight: 700;"
        )
        ch_row.addWidget(yt_badge)

        self.channel_label = QLabel(video.channel_name)
        self.channel_label.setProperty("role", "secondary")
        ch_row.addWidget(self.channel_label, 1)
        text_col.addLayout(ch_row)

        upload_date = video.upload_date_text or estimate_upload_date(video.published_time_text)
        meta_parts = [p for p in (video.view_count_text, video.published_time_text, upload_date) if p]
        meta_text = " · ".join(dict.fromkeys(meta_parts)) if meta_parts else "YouTube"
        self.meta_label = QLabel(meta_text)
        self.meta_label.setProperty("role", "secondary")
        self.meta_label.setWordWrap(True)
        text_col.addWidget(self.meta_label)

        bottom_row.addLayout(text_col, 1)
        layout.addLayout(bottom_row)

        ThumbnailLoader.instance().load(video.thumbnail_url, self.thumb.set_thumbnail)

    def set_card_width(self, card_width: int) -> None:
        if self.width() == card_width:
            return
        self.setFixedWidth(card_width)
        thumb_w = card_width - 16
        thumb_h = int(thumb_w * 9 / 16)
        self.thumb.resize_box(thumb_w, thumb_h)

    def mousePressEvent(self, event: QMouseEvent) -> None:
        if event.button() == Qt.MouseButton.LeftButton:
            self.clicked.emit(self.video)
            event.accept()
            return
        super().mousePressEvent(event)


class RelatedVideoRow(QFrame):
    """시청 화면 우측 관련 영상 리스트 아이템."""

    clicked = Signal(object)

    def __init__(self, video: YouTubeVideoItem, parent: Optional[QWidget] = None):
        super().__init__(parent)
        self.video = video
        self.setObjectName("Card")
        self.setCursor(QCursor(Qt.CursorShape.PointingHandCursor))
        self.setSizePolicy(QSizePolicy.Policy.Expanding, QSizePolicy.Policy.Fixed)

        layout = QHBoxLayout(self)
        layout.setContentsMargins(6, 6, 8, 6)
        layout.setSpacing(8)

        self.thumb = ThumbnailBox(128, 72, video.duration_text, self)
        layout.addWidget(self.thumb)

        info_col = QVBoxLayout()
        info_col.setContentsMargins(0, 0, 0, 0)
        info_col.setSpacing(3)

        title = QLabel(video.title)
        title.setProperty("role", "cardTitle")
        title.setWordWrap(True)
        title.setMaximumHeight(38)
        info_col.addWidget(title)

        channel = QLabel(video.channel_name)
        channel.setProperty("role", "secondary")
        info_col.addWidget(channel)

        upload_date = video.upload_date_text or estimate_upload_date(video.published_time_text)
        meta_parts = [p for p in (video.view_count_text, video.published_time_text, upload_date) if p]
        meta = QLabel(" · ".join(dict.fromkeys(meta_parts)))
        meta.setProperty("role", "muted")
        meta.setWordWrap(True)
        info_col.addWidget(meta)
        info_col.addStretch()

        layout.addLayout(info_col, 1)

        ThumbnailLoader.instance().load(video.thumbnail_url, self.thumb.set_thumbnail)

    def mousePressEvent(self, event: QMouseEvent) -> None:
        if event.button() == Qt.MouseButton.LeftButton:
            self.clicked.emit(self.video)
            event.accept()
            return
        super().mousePressEvent(event)
