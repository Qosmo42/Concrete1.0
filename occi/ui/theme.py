"""Native Qt dark and light themes for OCCI widgets (no web views)."""

from __future__ import annotations

from PySide6.QtWidgets import QWidget

DARK_STYLESHEET = """
QMainWindow, QDialog, QWidget {
    background-color: #16191f;
    color: #e6eaf0;
    font-family: "Segoe UI", sans-serif;
    font-size: 13px;
}
QGroupBox {
    border: 1px solid #2d3340;
    border-radius: 6px;
    margin-top: 8px;
    padding-top: 8px;
    font-weight: bold;
}
QGroupBox::title {
    subcontrol-origin: margin;
    left: 10px;
    padding: 0 4px;
}
QTextEdit, QListWidget, QComboBox, QLineEdit, QSpinBox, QDoubleSpinBox, QKeySequenceEdit {
    background-color: #1f242d;
    color: #eef2f7;
    border: 1px solid #323946;
    border-radius: 4px;
    padding: 4px 6px;
}
QPushButton {
    background-color: #2b3240;
    color: #f0f4f8;
    border: 1px solid #3d4659;
    border-radius: 4px;
    padding: 5px 12px;
}
QPushButton:hover {
    background-color: #364052;
}
QPushButton:disabled {
    background-color: #1c2028;
    color: #6b7280;
}
QProgressBar {
    background-color: #1f242d;
    border: 1px solid #323946;
    border-radius: 4px;
}
QProgressBar::chunk {
    background-color: #2e7d32;
    border-radius: 3px;
}
QMenuBar, QMenu {
    background-color: #1b1f27;
    color: #e6eaf0;
}
QMenu::item:selected {
    background-color: #2b3547;
}
QStatusBar {
    background-color: #12151a;
    color: #9aa5b4;
}
"""

LIGHT_STYLESHEET = """
QMainWindow, QDialog, QWidget {
    background-color: #f5f7fa;
    color: #1a202c;
    font-family: "Segoe UI", sans-serif;
    font-size: 13px;
}
QGroupBox {
    border: 1px solid #cbd5e1;
    border-radius: 6px;
    margin-top: 8px;
    padding-top: 8px;
    font-weight: bold;
}
QGroupBox::title {
    subcontrol-origin: margin;
    left: 10px;
    padding: 0 4px;
}
QTextEdit, QListWidget, QComboBox, QLineEdit, QSpinBox, QDoubleSpinBox, QKeySequenceEdit {
    background-color: #ffffff;
    color: #1a202c;
    border: 1px solid #cbd5e1;
    border-radius: 4px;
    padding: 4px 6px;
}
QPushButton {
    background-color: #e2e8f0;
    color: #1e293b;
    border: 1px solid #cbd5e1;
    border-radius: 4px;
    padding: 5px 12px;
}
QPushButton:hover {
    background-color: #cbd5e1;
}
QPushButton:disabled {
    background-color: #f1f5f9;
    color: #94a3b8;
}
QProgressBar {
    background-color: #e2e8f0;
    border: 1px solid #cbd5e1;
    border-radius: 4px;
}
QProgressBar::chunk {
    background-color: #2e7d32;
    border-radius: 3px;
}
QMenuBar, QMenu {
    background-color: #ffffff;
    color: #1a202c;
}
QMenu::item:selected {
    background-color: #e2e8f0;
}
QStatusBar {
    background-color: #e2e8f0;
    color: #475569;
}
"""


def get_stylesheet(theme: str) -> str:
    """Return the Qt stylesheet for ``'dark'`` or ``'light'`` theme."""
    return LIGHT_STYLESHEET if theme == "light" else DARK_STYLESHEET


def apply_theme(target: QWidget, theme: str) -> None:
    """Apply the selected theme stylesheet to ``target``."""
    target.setStyleSheet(get_stylesheet(theme))
