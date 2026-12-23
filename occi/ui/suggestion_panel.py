"""Copilot suggestion panel with Copy, Dismiss, Pin, Suggest Now, and safety warnings."""

from __future__ import annotations

from PySide6.QtCore import Signal
from PySide6.QtWidgets import (
    QApplication,
    QFrame,
    QHBoxLayout,
    QLabel,
    QPushButton,
    QTextEdit,
    QVBoxLayout,
    QWidget,
)

from occi.events import Suggestion
from occi.intelligence.output_schema import UNVERIFIED_NUMBER_WARNING
from occi.intelligence.recommender import StageTimings

CHECKING_REPLY_PLACEHOLDER = "AI is checking a reply…"


class SuggestionPanel(QFrame):
    """Displays the latest copilot reply suggestion, reasoning, badges, and actions."""

    copy_clicked = Signal(str)  # suggestion_id
    dismiss_clicked = Signal(object)  # Suggestion
    pin_toggled = Signal(str, bool)  # suggestion_id, pinned
    suggest_now_clicked = Signal()

    def __init__(self, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        self.setFrameShape(QFrame.Shape.StyledPanel)
        self._current_suggestion: Suggestion | None = None
        self._pinned = False
        self._copied_current = False
        self._alternative_suggestion: Suggestion | None = None
        self._stream_raw = ""
        self._stream_active = False
        self._stream_json_finished = False
        self._build_ui()

    @property
    def is_pinned(self) -> bool:
        """Return True when the operator pinned the active suggestion."""
        return self._pinned

    @property
    def is_copied(self) -> bool:
        """Return True when the operator copied the active suggestion."""
        return self._copied_current

    @property
    def current_suggestion(self) -> Suggestion | None:
        """Return the currently displayed ``Suggestion``, or None."""
        return self._current_suggestion

    def _build_ui(self) -> None:
        root = QVBoxLayout(self)
        root.setSpacing(8)

        # Header row: title, AI model state, badges.
        header = QHBoxLayout()
        title = QLabel("Suggested Next Reply", self)
        title_font = title.font()
        title_font.setBold(True)
        title.setFont(title_font)

        self._ai_status_label = QLabel("AI Model: Loading...", self)
        self._refined_badge = QLabel("", self)
        self._refined_badge.setStyleSheet(
            "background-color: #1e3a5f; color: #bae6fd; padding: 2px 8px; "
            "border-radius: 4px; font-weight: bold;"
        )
        self._refined_badge.setVisible(False)
        self._strategy_badge = QLabel("", self)
        self._confidence_badge = QLabel("", self)
        self._cards_badge = QLabel("", self)
        self._warning_badge = QLabel(f"⚠ {UNVERIFIED_NUMBER_WARNING}", self)
        self._warning_badge.setStyleSheet(
            "background-color: #7f1d1d; color: #fecaca; padding: 2px 8px; "
            "border-radius: 4px; font-weight: bold;"
        )
        self._warning_badge.setVisible(False)

        header.addWidget(title)
        header.addSpacing(8)
        header.addWidget(self._ai_status_label)
        header.addStretch(1)
        header.addWidget(self._refined_badge)
        header.addWidget(self._warning_badge)
        header.addWidget(self._cards_badge)
        header.addWidget(self._strategy_badge)
        header.addWidget(self._confidence_badge)
        root.addLayout(header)

        # Large readable suggested reply box.
        self._reply_box = QTextEdit(self)
        self._reply_box.setReadOnly(True)
        self._reply_box.setMaximumHeight(115)
        self._reply_box.setStyleSheet("font-size: 15px; font-weight: 500;")
        self._reply_box.setPlaceholderText(
            "Waiting for a question, objection, or 'Suggest now'..."
        )
        root.addWidget(self._reply_box)

        # Secondary alternative row shown if user pinned/copied card before AI refinement.
        self._alternative_label = QLabel("", self)
        self._alternative_label.setWordWrap(True)
        self._alternative_label.setStyleSheet(
            "background-color: #0f172a; color: #bae6fd; padding: 4px 8px; "
            "border-left: 3px solid #38bdf8; border-radius: 3px;"
        )
        self._alternative_label.setVisible(False)
        root.addWidget(self._alternative_label)

        # Reason + needs_info row.
        self._reason_label = QLabel("", self)
        self._reason_label.setWordWrap(True)
        self._reason_label.setStyleSheet("color: #94a3b8;")
        root.addWidget(self._reason_label)

        # Action buttons row.
        actions = QHBoxLayout()
        self._copy_btn = QPushButton("Copy", self)
        self._copy_btn.clicked.connect(self._on_copy)
        self._dismiss_btn = QPushButton("Dismiss", self)
        self._dismiss_btn.clicked.connect(self._on_dismiss)
        self._pin_btn = QPushButton("Pin", self)
        self._pin_btn.setCheckable(True)
        self._pin_btn.toggled.connect(self._on_pin_toggled)
        self._suggest_btn = QPushButton("Suggest now", self)
        self._suggest_btn.clicked.connect(self.suggest_now_clicked.emit)

        actions.addWidget(self._copy_btn)
        actions.addWidget(self._dismiss_btn)
        actions.addWidget(self._pin_btn)
        actions.addStretch(1)
        actions.addWidget(self._suggest_btn)
        root.addLayout(actions)

        self._set_action_buttons_enabled(False)

    def set_ai_status(self, message: str, tooltip: str = "") -> None:
        """Update the AI model readiness status text."""
        self._ai_status_label.setText(message)
        self._ai_status_label.setToolTip(tooltip)

    def _has_active_instant_card(self) -> bool:
        """Return True when a Stage-1 card suggestion is already displayed."""
        return (
            self._current_suggestion is not None
            and self._current_suggestion.should_suggest
            and self._current_suggestion.stage == "card"
        )

    def begin_streaming(self) -> None:
        """Show a neutral checking placeholder without exposing unchecked AI tokens."""
        if self._pinned or self._copied_current or self._has_active_instant_card():
            if self._has_active_instant_card():
                self._refined_badge.setText("Refining…")
                self._refined_badge.setVisible(True)
            return
        self._stream_raw = ""
        self._stream_active = True
        self._stream_json_finished = False
        self._reply_box.setPlainText(CHECKING_REPLY_PLACEHOLDER)

    def append_stream_token(self, token: str) -> None:
        """Buffer tokens privately while keeping only the checked placeholder on screen (D3)."""
        if self._pinned or self._copied_current or self._has_active_instant_card():
            if self._has_active_instant_card():
                self._refined_badge.setText("Refining…")
                self._refined_badge.setVisible(True)
            return
        if not self._stream_active:
            self.begin_streaming()
        if token:
            self._stream_raw += token
        if self._reply_box.toPlainText() != CHECKING_REPLY_PLACEHOLDER:
            self._reply_box.setPlainText(CHECKING_REPLY_PLACEHOLDER)

    def restore_after_timeout(
        self, reason_note: str = "LLM timed out — kept current card."
    ) -> bool:
        """Keep any on-screen card intact when an in-flight generation exceeds timeout."""
        self._stream_raw = ""
        self._stream_active = False
        self._stream_json_finished = False
        if self._refined_badge.text() == "Refining…":
            self._refined_badge.setVisible(False)
        if (
            self._current_suggestion is None
            or not self._current_suggestion.should_suggest
        ):
            return False
        self._reply_box.setPlainText(self._current_suggestion.suggested_reply)
        self._reason_label.setText(
            f"Reason: {self._current_suggestion.reason} ({reason_note})"
        )
        self._set_action_buttons_enabled(True)
        return True

    def _update_stage_and_badges(
        self,
        suggestion: Suggestion,
        timings: StageTimings | None,
    ) -> None:
        if suggestion.stage == "ai":
            self._refined_badge.setText("✨ refined")
            self._refined_badge.setVisible(True)
        elif (
            suggestion.stage == "card"
            and timings is not None
            and not timings.used_cards_only
        ):
            self._refined_badge.setText("⚡ card")
            self._refined_badge.setVisible(True)
        else:
            self._refined_badge.setVisible(False)

        timing_suffix = f" ({timings.total_ms:.0f} ms)" if timings else ""
        needs_note = (
            f" | Check: {suggestion.needs_info}" if suggestion.needs_info else ""
        )
        self._reason_label.setText(
            f"Reason: {suggestion.reason}{needs_note}{timing_suffix}"
        )
        self._strategy_badge.setText(f"[{suggestion.strategy}]")
        self._confidence_badge.setText(suggestion.confidence.upper())
        self._style_confidence_badge(suggestion.confidence)

        card_ids = suggestion.card_ids_used
        self._cards_badge.setText(f"Cards: {len(card_ids)}")
        self._cards_badge.setToolTip(
            "Used knowledge cards:\n" + ("\n".join(card_ids) if card_ids else "None")
        )

    def _update_warning_badge(self, suggestion: Suggestion) -> None:
        if suggestion.has_unverified_numbers:
            nums = ", ".join(suggestion.unverified_numbers)
            label_text = (
                f"⚠ {UNVERIFIED_NUMBER_WARNING} · Check before quoting"
                if suggestion.needs_check_before_quoting
                else f"⚠ {UNVERIFIED_NUMBER_WARNING}"
            )
            self._warning_badge.setStyleSheet(
                "background-color: #7f1d1d; color: #fecaca; padding: 2px 8px; "
                "border-radius: 4px; font-weight: bold;"
            )
            self._warning_badge.setText(label_text)
            self._warning_badge.setToolTip(f"Unverified figure(s): {nums}")
            self._warning_badge.setVisible(True)
            return

        if suggestion.needs_check_before_quoting:
            self._warning_badge.setStyleSheet(
                "background-color: #78350f; color: #fde68a; padding: 2px 8px; "
                "border-radius: 4px; font-weight: bold;"
            )
            self._warning_badge.setText("⚠ Check before quoting")
            self._warning_badge.setToolTip(
                "Draft knowledge card — verify exact terms before quoting."
            )
            self._warning_badge.setVisible(True)
            return

        self._warning_badge.setVisible(False)

    def show_suggestion(
        self,
        suggestion: Suggestion,
        timings: StageTimings | None = None,
        force_replace: bool = False,
    ) -> bool:
        """Render a card or AI-refined suggestion, replacing card in place when same turn arrives."""
        same_turn_ai = (
            self._current_suggestion is not None
            and self._current_suggestion.utterance_id == suggestion.utterance_id
            and suggestion.stage == "ai"
        )
        locked = self._pinned or (same_turn_ai and self._copied_current)
        if locked and not force_replace:
            if suggestion.stage == "ai" and suggestion.should_suggest:
                self._alternative_suggestion = suggestion
                self._alternative_label.setText(
                    f"Alternative (✨ refined): {suggestion.suggested_reply}"
                )
                self._alternative_label.setVisible(True)
                if self._refined_badge.text() == "Refining…":
                    self._refined_badge.setVisible(False)
            return False

        self._stream_raw = ""
        self._stream_active = False
        self._stream_json_finished = False
        if not same_turn_ai:
            self._copied_current = False
        self._alternative_suggestion = None
        self._alternative_label.setText("")
        self._alternative_label.setVisible(False)

        self._current_suggestion = suggestion
        if not suggestion.should_suggest:
            self._reply_box.setPlainText("")
            self._reply_box.setPlaceholderText(f"No reply needed ({suggestion.reason})")
            self._reason_label.setText("")
            self._refined_badge.setVisible(False)
            self._strategy_badge.setText("")
            self._confidence_badge.setText("")
            self._cards_badge.setText("")
            self._warning_badge.setVisible(False)
            self._set_action_buttons_enabled(False)
            return True

        self._reply_box.setPlainText(suggestion.suggested_reply)
        self._update_stage_and_badges(suggestion, timings)
        self._update_warning_badge(suggestion)
        self._set_action_buttons_enabled(True)
        return True

    def dismiss_current(self) -> Suggestion | None:
        """Clear the active suggestion and return it so callers can mark cards dismissed."""
        sug = self._current_suggestion
        self._current_suggestion = None
        self._copied_current = False
        self._alternative_suggestion = None
        self._alternative_label.setText("")
        self._alternative_label.setVisible(False)
        self._refined_badge.setVisible(False)
        self._stream_raw = ""
        self._stream_active = False
        self._stream_json_finished = False
        self._pinned = False
        self._pin_btn.blockSignals(True)
        self._pin_btn.setChecked(False)
        self._pin_btn.blockSignals(False)
        self._pin_btn.setText("Pin")
        self._reply_box.clear()
        self._reason_label.setText("")
        self._strategy_badge.setText("")
        self._confidence_badge.setText("")
        self._cards_badge.setText("")
        self._warning_badge.setVisible(False)
        self._set_action_buttons_enabled(False)
        return sug

    def copy_current_to_clipboard(self) -> str | None:
        """Copy the current suggested reply to the clipboard and emit ``copy_clicked``."""
        if (
            self._current_suggestion is None
            or not self._current_suggestion.suggested_reply
        ):
            return None
        self._copied_current = True
        clipboard = QApplication.clipboard()
        if clipboard is not None:
            clipboard.setText(self._current_suggestion.suggested_reply)
        self.copy_clicked.emit(self._current_suggestion.id)
        return self._current_suggestion.id

    def _on_copy(self) -> None:
        self.copy_current_to_clipboard()

    def _on_dismiss(self) -> None:
        sug = self.dismiss_current()
        if sug is not None:
            self.dismiss_clicked.emit(sug)

    def _on_pin_toggled(self, checked: bool) -> None:
        self._pinned = checked
        self._pin_btn.setText("Pinned" if checked else "Pin")
        if self._current_suggestion is not None:
            self.pin_toggled.emit(self._current_suggestion.id, checked)

    def _set_action_buttons_enabled(self, enabled: bool) -> None:
        self._copy_btn.setEnabled(enabled)
        self._dismiss_btn.setEnabled(enabled)
        self._pin_btn.setEnabled(enabled)

    def _style_confidence_badge(self, confidence: str) -> None:
        colors = {
            "high": ("#14532d", "#bbf7d0"),
            "medium": ("#78350f", "#fde68a"),
            "low": ("#334155", "#e2e8f0"),
        }
        bg, fg = colors.get(confidence, ("#334155", "#e2e8f0"))
        self._confidence_badge.setStyleSheet(
            f"background-color: {bg}; color: {fg}; padding: 2px 8px; "
            "border-radius: 4px; font-weight: bold;"
        )
