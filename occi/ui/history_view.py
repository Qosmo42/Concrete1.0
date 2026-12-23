"""Session history browser for viewing, deleting, and exporting encrypted calls."""

from __future__ import annotations

from datetime import datetime
from pathlib import Path

from PySide6.QtCore import Qt
from PySide6.QtWidgets import (
    QDialog,
    QFileDialog,
    QHBoxLayout,
    QLabel,
    QListWidget,
    QListWidgetItem,
    QMessageBox,
    QPushButton,
    QTextEdit,
    QVBoxLayout,
    QWidget,
)

from occi.storage.db import OcciDatabase, SessionRecord


def format_session_summary(session: SessionRecord) -> str:
    """Format a compact one-line session label with local date, duration, and pack."""
    started = datetime.fromtimestamp(session.started_at).strftime("%Y-%m-%d %H:%M")
    if session.ended_at is not None and session.ended_at >= session.started_at:
        secs = int(round(session.ended_at - session.started_at))
        mins, rem = divmod(secs, 60)
        duration = f"{mins}m {rem:02d}s"
    else:
        duration = "active"
    return (
        f"{started}  |  {duration}  |  {session.pack_id} ({session.session_language})"
    )


def format_session_export_text(
    session: SessionRecord,
    db: OcciDatabase,
) -> str:
    """Decrypt a stored session's utterances and suggestions into plain export text."""
    utterances = db.load_session_utterances(session.id)
    suggestions = db.load_session_suggestions(session.id)

    lines = [
        "OCCI Session Export",
        f"Session ID: {session.id}",
        f"Summary: {format_session_summary(session)}",
        "",
        "--- TRANSCRIPT ---",
    ]
    if not utterances:
        lines.append("(No utterances recorded)")
    for utt in utterances:
        speaker = "YOU" if utt.speaker == "you" else "OTHER"
        lines.append(f"[{utt.start_time:6.1f}s] {speaker}: {utt.normalized_text}")

    lines.extend(["", "--- SUGGESTIONS ---"])
    if not suggestions:
        lines.append("(No suggestions shown)")
    for sug in suggestions:
        reply = sug.payload.get("suggested_reply", "")
        reason = sug.payload.get("reason", "")
        intent = sug.payload.get("intent", "")
        lines.append(f"[{sug.action.upper()}] ({intent}) {reply}")
        if reason:
            lines.append(f"  Reason: {reason}")
    return "\n".join(lines) + "\n"


class HistoryViewDialog(QDialog):
    """Modal dialog listing past encrypted sessions with view, delete, and TXT export."""

    def __init__(
        self,
        db: OcciDatabase,
        parent: QWidget | None = None,
    ) -> None:
        super().__init__(parent)
        self._db = db
        self._sessions: list[SessionRecord] = []
        self.setWindowTitle("OCCI — Session History")
        self.resize(820, 520)
        self._build_ui()
        self.reload_sessions()

    def _build_ui(self) -> None:
        root = QHBoxLayout(self)

        left = QVBoxLayout()
        left.addWidget(QLabel("Past Sessions:", self))
        self._session_list = QListWidget(self)
        self._session_list.currentRowChanged.connect(self._on_selection_changed)
        left.addWidget(self._session_list, stretch=1)

        btn_row = QHBoxLayout()
        self._export_btn = QPushButton("Export .txt", self)
        self._export_btn.clicked.connect(self._on_export)
        self._delete_btn = QPushButton("Delete Session", self)
        self._delete_btn.clicked.connect(self._on_delete)
        btn_row.addWidget(self._export_btn)
        btn_row.addWidget(self._delete_btn)
        left.addLayout(btn_row)

        right = QVBoxLayout()
        right.addWidget(QLabel("Decrypted Transcript & Suggestions:", self))
        self._detail_view = QTextEdit(self)
        self._detail_view.setReadOnly(True)
        right.addWidget(self._detail_view, stretch=1)

        close_btn = QPushButton("Close", self)
        close_btn.clicked.connect(self.accept)
        right.addWidget(close_btn, alignment=Qt.AlignmentFlag.AlignRight)

        root.addLayout(left, stretch=2)
        root.addLayout(right, stretch=3)

    def reload_sessions(self) -> None:
        """Load session list from SQLite."""
        self._sessions = self._db.list_sessions()
        self._session_list.clear()
        for sess in self._sessions:
            item = QListWidgetItem(format_session_summary(sess))
            item.setData(Qt.ItemDataRole.UserRole, sess.id)
            self._session_list.addItem(item)
        if self._sessions:
            self._session_list.setCurrentRow(0)
        else:
            self._detail_view.setPlainText("No saved sessions.")
            self._export_btn.setEnabled(False)
            self._delete_btn.setEnabled(False)

    def _selected_session(self) -> SessionRecord | None:
        row = self._session_list.currentRow()
        if 0 <= row < len(self._sessions):
            return self._sessions[row]
        return None

    def _on_selection_changed(self, row: int) -> None:
        if not (0 <= row < len(self._sessions)):
            self._export_btn.setEnabled(False)
            self._delete_btn.setEnabled(False)
            return
        sess = self._sessions[row]
        self._export_btn.setEnabled(True)
        self._delete_btn.setEnabled(True)
        self._detail_view.setPlainText(format_session_export_text(sess, self._db))

    def _on_delete(self) -> None:
        sess = self._selected_session()
        if sess is None:
            return
        confirm = QMessageBox.question(
            self,
            "Delete Session",
            f"Permanently delete this session?\n{format_session_summary(sess)}",
        )
        if confirm == QMessageBox.StandardButton.Yes:
            self._db.delete_session(sess.id)
            self.reload_sessions()

    def _on_export(self) -> None:
        sess = self._selected_session()
        if sess is None:
            return
        default_name = f"occi-session-{sess.id[:8]}.txt"
        target_path, _ = QFileDialog.getSaveFileName(
            self,
            "Export Session Transcript",
            default_name,
            "Text Files (*.txt);;All Files (*)",
        )
        if not target_path:
            return
        content = format_session_export_text(sess, self._db)
        Path(target_path).write_text(content, encoding="utf-8")
        QMessageBox.information(
            self,
            "Export Complete",
            f"Saved transcript to {target_path}",
        )
