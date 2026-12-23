"""Live speaker-labelled transcript widget with partial/final styling and pause scroll."""

from __future__ import annotations

import html

from PySide6.QtCore import QTimer
from PySide6.QtWidgets import (
    QCheckBox,
    QHBoxLayout,
    QLabel,
    QPushButton,
    QTextEdit,
    QVBoxLayout,
    QWidget,
)

from occi.asr.confidence import LOW_WORD_CONF_THRESHOLD
from occi.conversation.transcript import TranscriptManager
from occi.events import Speaker, Utterance


class TranscriptPanel(QWidget):
    """Displays live ``You`` / ``Other`` utterances with grey partials and auto-scroll."""

    def __init__(
        self,
        transcript_manager: TranscriptManager,
        parent: QWidget | None = None,
    ) -> None:
        super().__init__(parent)
        self._transcript = transcript_manager
        self._last_rendered_revision = -1

        self._build_ui()

        self._refresh_timer = QTimer(self)
        self._refresh_timer.setInterval(100)  # Max 10 UI updates/sec
        self._refresh_timer.timeout.connect(self.refresh_if_changed)
        self._refresh_timer.start()

    def _build_ui(self) -> None:
        root = QVBoxLayout(self)
        root.setContentsMargins(0, 0, 0, 0)
        root.setSpacing(6)

        header_row = QHBoxLayout()
        title = QLabel("Live Transcript", self)
        font = title.font()
        font.setBold(True)
        title.setFont(font)

        self._pause_scroll = QCheckBox("Pause scroll", self)
        self._clear_btn = QPushButton("Clear", self)
        self._clear_btn.clicked.connect(self._transcript.clear)

        header_row.addWidget(title)
        header_row.addStretch(1)
        header_row.addWidget(self._pause_scroll)
        header_row.addWidget(self._clear_btn)
        root.addLayout(header_row)

        self._editor = QTextEdit(self)
        self._editor.setReadOnly(True)
        self._editor.setPlaceholderText(
            "Start listening to see live 'You' and 'Other' transcripts..."
        )
        root.addWidget(self._editor, stretch=1)

    def refresh_if_changed(self) -> None:
        """Re-render transcript HTML only when new utterances or partials arrive."""
        rev, finals, partials = self._transcript.snapshot()
        if rev == self._last_rendered_revision:
            return
        self._last_rendered_revision = rev

        scrollbar = self._editor.verticalScrollBar()
        prev_scroll = scrollbar.value()

        blocks: list[str] = []
        for utt in finals:
            blocks.append(self._format_utterance_html(utt, is_partial=False))

        for speaker in ("other", "you"):
            part = partials.get(speaker)
            if part is not None and part.normalized_text:
                blocks.append(self._format_utterance_html(part, is_partial=True))

        self._editor.setHtml(
            "<div style='font-family: Segoe UI, sans-serif; font-size: 13px; line-height: 1.45;'>"
            + "".join(blocks)
            + "</div>"
        )

        if self._pause_scroll.isChecked():
            scrollbar.setValue(prev_scroll)
        else:
            scrollbar.setValue(scrollbar.maximum())

    @staticmethod
    def _format_words_html(utt: Utterance) -> str:
        if not utt.words:
            return html.escape(utt.normalized_text or utt.text)
        # Keep post-processed normalized text if words align poorly, while greying low-conf tokens.
        parts: list[str] = []
        for word, _st, _en, conf in utt.words:
            escaped = html.escape(word)
            if conf < LOW_WORD_CONF_THRESHOLD:
                parts.append(f"<span style='color: #888888;'>{escaped}</span>")
            else:
                parts.append(escaped)
        return " ".join(parts)

    @staticmethod
    def _format_utterance_html(utt: Utterance, is_partial: bool) -> str:
        label = "You" if utt.speaker == "you" else "Other"
        label_color = "#2e7d32" if utt.speaker == "you" else "#1565c0"
        body_text = html.escape(utt.normalized_text or utt.text)
        if is_partial:
            return (
                f"<p style='margin: 2px 0; color: #78909c;'>"
                f"<b style='color: {label_color};'>{label}:</b> "
                f"<i>{body_text} ...</i></p>"
            )
        rendered = TranscriptPanel._format_words_html(utt)
        pass2_tick = (
            " <span style='color: #4caf50;' title='Re-decoded pass 2'>&#10003;</span>"
            if utt.asr_pass == 2
            else ""
        )
        return (
            f"<p style='margin: 3px 0;'>"
            f"<b style='color: {label_color};'>{label}:</b> "
            f"{rendered}{pass2_tick}</p>"
        )

    def get_plain_text(self) -> str:
        """Return currently rendered plain text (helpful for tests)."""
        return self._editor.toPlainText()

    def has_partial(self, speaker: Speaker) -> bool:
        """Return True if an active partial exists for ``speaker``."""
        _, _, partials = self._transcript.snapshot()
        return partials.get(speaker) is not None
