"""Compact always-on-top, semi-transparent, draggable suggestion overlay."""

from __future__ import annotations

from PySide6.QtCore import QPoint, Qt, Signal
from PySide6.QtGui import QMouseEvent
from PySide6.QtWidgets import (
    QHBoxLayout,
    QLabel,
    QPushButton,
    QVBoxLayout,
    QWidget,
)

from occi.events import Suggestion
from occi.intelligence.output_schema import UNVERIFIED_NUMBER_WARNING


class CompactOverlay(QWidget):
    """Floating mini-panel displaying only the current suggestion and LISTENING badge."""

    copy_requested = Signal()
    dismiss_requested = Signal()
    suggest_requested = Signal()
    hide_requested = Signal()

    def __init__(self, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        self.setWindowTitle("OCCI Overlay")
        self.setWindowFlags(
            Qt.WindowType.FramelessWindowHint
            | Qt.WindowType.WindowStaysOnTopHint
            | Qt.WindowType.Tool
        )
        self.setWindowOpacity(0.92)
        self.setFixedWidth(440)
        self._drag_offset: QPoint | None = None
        self._build_ui()

    def _build_ui(self) -> None:
        root = QVBoxLayout(self)
        root.setContentsMargins(12, 10, 12, 10)
        root.setSpacing(6)

        top = QHBoxLayout()
        self._badge = QLabel("○ IDLE", self)
        self._badge.setAlignment(Qt.AlignmentFlag.AlignCenter)
        self._apply_badge(False)

        self._warn_label = QLabel("⚠ Unverified figure", self)
        self._warn_label.setStyleSheet("color: #fca5a5; font-weight: bold;")
        self._warn_label.setToolTip(UNVERIFIED_NUMBER_WARNING)
        self._warn_label.setVisible(False)

        self._refined_badge = QLabel("", self)
        self._refined_badge.setStyleSheet(
            "background-color: #1e3a5f; color: #bae6fd; font-weight: bold; "
            "padding: 2px 7px; border-radius: 4px;"
        )
        self._refined_badge.setVisible(False)

        self._hide_btn = QPushButton("×", self)
        self._hide_btn.setFixedWidth(26)
        self._hide_btn.setToolTip("Hide overlay")
        self._hide_btn.clicked.connect(self.hide_requested.emit)

        top.addWidget(self._badge)
        top.addWidget(self._refined_badge)
        top.addWidget(self._warn_label)
        top.addStretch(1)
        top.addWidget(self._hide_btn)
        root.addLayout(top)

        self._reply_label = QLabel("Waiting for next suggestion...", self)
        self._reply_label.setWordWrap(True)
        self._reply_label.setStyleSheet(
            "font-size: 14px; font-weight: 500; padding: 4px 0;"
        )
        root.addWidget(self._reply_label)

        self._alternative_label = QLabel("", self)
        self._alternative_label.setWordWrap(True)
        self._alternative_label.setStyleSheet(
            "font-size: 12px; color: #bae6fd; padding: 2px 4px;"
        )
        self._alternative_label.setVisible(False)
        root.addWidget(self._alternative_label)

        actions = QHBoxLayout()
        self._copy_btn = QPushButton("Copy", self)
        self._copy_btn.clicked.connect(self.copy_requested.emit)
        self._dismiss_btn = QPushButton("Dismiss", self)
        self._dismiss_btn.clicked.connect(self.dismiss_requested.emit)
        self._suggest_btn = QPushButton("Suggest now", self)
        self._suggest_btn.clicked.connect(self.suggest_requested.emit)

        actions.addWidget(self._copy_btn)
        actions.addWidget(self._dismiss_btn)
        actions.addStretch(1)
        actions.addWidget(self._suggest_btn)
        root.addLayout(actions)

    def set_listening_state(self, active: bool) -> None:
        """Update the overlay's red LISTENING indicator."""
        self._apply_badge(active)

    def _apply_badge(self, active: bool) -> None:
        if active:
            self._badge.setText("● LISTENING")
            self._badge.setStyleSheet(
                "background-color: #b71c1c; color: #ffffff; font-weight: bold; "
                "padding: 3px 10px; border-radius: 4px;"
            )
        else:
            self._badge.setText("○ IDLE")
            self._badge.setStyleSheet(
                "background-color: #37474f; color: #cfd8dc; font-weight: bold; "
                "padding: 3px 10px; border-radius: 4px;"
            )

    def set_suggestion(
        self,
        suggestion: Suggestion | None,
        alternative_reply: str | None = None,
    ) -> None:
        """Display the latest card or AI suggestion, plus any alternative line."""
        if suggestion is None or not suggestion.should_suggest:
            self._reply_label.setText("Waiting for next suggestion...")
            self._warn_label.setVisible(False)
            self._refined_badge.setVisible(False)
            self._alternative_label.setText("")
            self._alternative_label.setVisible(False)
            return

        self._reply_label.setText(suggestion.suggested_reply)
        self._warn_label.setVisible(suggestion.has_unverified_numbers)
        if suggestion.stage == "ai":
            self._refined_badge.setText("✨ refined")
            self._refined_badge.setVisible(True)
        else:
            self._refined_badge.setText("⚡ card")
            self._refined_badge.setVisible(True)

        if alternative_reply and alternative_reply.strip():
            self._alternative_label.setText(
                f"Alternative (✨ refined): {alternative_reply.strip()}"
            )
            self._alternative_label.setVisible(True)
        else:
            self._alternative_label.setText("")
            self._alternative_label.setVisible(False)

    def mousePressEvent(self, event: QMouseEvent) -> None:
        """Allow dragging the frameless overlay window by clicking anywhere inside it."""
        if event.button() == Qt.MouseButton.LeftButton:
            self._drag_offset = (
                event.globalPosition().toPoint() - self.frameGeometry().topLeft()
            )
            event.accept()
        super().mousePressEvent(event)

    def mouseMoveEvent(self, event: QMouseEvent) -> None:
        """Move the overlay window as the user drags it."""
        if self._drag_offset is not None and (
            event.buttons() & Qt.MouseButton.LeftButton
        ):
            self.move(event.globalPosition().toPoint() - self._drag_offset)
            event.accept()
        super().mouseMoveEvent(event)

    def mouseReleaseEvent(self, event: QMouseEvent) -> None:
        """End dragging."""
        self._drag_offset = None
        super().mouseReleaseEvent(event)
