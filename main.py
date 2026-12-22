
import copy
import json
import logging
import os
import shutil
import sys
import tempfile
from pathlib import Path

from PySide6.QtCore import (
    Qt,
    QTimer,
    QVariantAnimation,
    QEasingCurve,
    QRect,
)
from PySide6.QtGui import QFont, QColor, QFontDatabase, QFontMetrics
from PySide6.QtWidgets import (
    QApplication,
    QWidget,
    QLabel,
    QVBoxLayout,
    QHBoxLayout,
    QDialog,
    QTextEdit,
    QFontComboBox,
    QSpinBox,
    QPushButton,
    QColorDialog,
    QFormLayout,
    QListWidget,
    QCheckBox,
    QTabWidget,
    QFrame,
    QGraphicsDropShadowEffect,
    QMessageBox,
    QSlider,
)


# ==================================================
# 1. SETTINGS STORAGE
# ==================================================

if getattr(sys, "frozen", False):
    SETTINGS_FILE = Path(sys.executable).with_name("settings.json")
    RESOURCE_DIRECTORY = Path(getattr(sys, "_MEIPASS", Path(sys.executable).parent))
else:
    SETTINGS_FILE = Path(__file__).with_name("settings.json")
    RESOURCE_DIRECTORY = Path(__file__).resolve().parent

SETTINGS_RECOVERY_FILE = None
SETTINGS_LOAD_WARNING = None

DEFAULT_SETTINGS = {
    "quotes": [
        "Practice like you've never won.\n"
        "Play like you've never been defeated."
    ],
    "current_quote_index": 0,
    "auto_rotate": False,
    "rotation_interval": 30,

    "font_family": "Arial",
    "font_size": 18,
    "color": "#ffffff",
    "background_color": "#202020",
    "background_opacity": 70,
    "position_x": 100,
    "position_y": 100,
}


def load_settings():
    global SETTINGS_RECOVERY_FILE, SETTINGS_LOAD_WARNING

    SETTINGS_RECOVERY_FILE = None
    SETTINGS_LOAD_WARNING = None

    try:
        with SETTINGS_FILE.open("r", encoding="utf-8") as file:
            saved_settings = json.load(file)

        if not isinstance(saved_settings, dict):
            raise ValueError("Invalid settings format")

        settings = copy.deepcopy(DEFAULT_SETTINGS)
        settings.update(saved_settings)

        # Migrate the old single-quote setting
        if "quotes" not in saved_settings:
            old_quote = saved_settings.get("quote")

            if isinstance(old_quote, str) and old_quote.strip():
                settings["quotes"] = [old_quote]

        if (
            not isinstance(settings["quotes"], list)
            or not settings["quotes"]
            or any(
                not isinstance(quote, str) or not quote.strip()
                for quote in settings["quotes"]
            )
        ):
            raise ValueError("Invalid quotes")

        settings["current_quote_index"] = int(
            settings["current_quote_index"]
        )

        settings["current_quote_index"] %= len(settings["quotes"])

        if not isinstance(settings["auto_rotate"], bool):
            raise ValueError("Invalid automatic rotation setting")

        settings["rotation_interval"] = int(
            settings["rotation_interval"]
        )

        if not 5 <= settings["rotation_interval"] <= 3600:
            raise ValueError("Invalid rotation interval")

        settings["font_size"] = int(settings["font_size"])

        if not 10 <= settings["font_size"] <= 60:
            raise ValueError("Invalid font size")

        if (
            not isinstance(settings["font_family"], str)
            or not settings["font_family"].strip()
        ):
            raise ValueError("Invalid font family")

        if (
            not isinstance(settings["color"], str)
            or not QColor(settings["color"]).isValid()
        ):
            raise ValueError("Invalid text colour")

        if (
            not isinstance(settings["background_color"], str)
            or not QColor(settings["background_color"]).isValid()
        ):
            raise ValueError("Invalid background colour")

        settings["background_opacity"] = int(
            settings["background_opacity"]
        )

        if not 0 <= settings["background_opacity"] <= 100:
            raise ValueError("Invalid opacity")

        settings["position_x"] = int(settings["position_x"])
        settings["position_y"] = int(settings["position_y"])

        return settings

    except FileNotFoundError:
        return copy.deepcopy(DEFAULT_SETTINGS)
    except (
        OSError,
        json.JSONDecodeError,
        ValueError,
        TypeError,
        OverflowError,
    ) as error:
        SETTINGS_RECOVERY_FILE = SETTINGS_FILE
        SETTINGS_LOAD_WARNING = str(error)
        logging.warning(
            "Could not load %s; using defaults without overwriting it: %s",
            SETTINGS_FILE,
            error,
        )
        return copy.deepcopy(DEFAULT_SETTINGS)


def save_settings(settings):
    global SETTINGS_RECOVERY_FILE

    temporary_path = None
    try:
        if (
            SETTINGS_RECOVERY_FILE == SETTINGS_FILE
            and SETTINGS_FILE.exists()
        ):
            backup_path = SETTINGS_FILE.with_name(
                f"{SETTINGS_FILE.name}.corrupt"
            )
            suffix = 1
            while backup_path.exists():
                backup_path = SETTINGS_FILE.with_name(
                    f"{SETTINGS_FILE.name}.corrupt.{suffix}"
                )
                suffix += 1

            try:
                shutil.copy2(SETTINGS_FILE, backup_path)
            except OSError:
                logging.exception(
                    "Could not preserve invalid settings at %s",
                    SETTINGS_FILE,
                )
                return False

        SETTINGS_FILE.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.NamedTemporaryFile(
            "w",
            encoding="utf-8",
            dir=SETTINGS_FILE.parent,
            prefix=f".{SETTINGS_FILE.name}.",
            suffix=".tmp",
            delete=False,
        ) as file:
            temporary_path = Path(file.name)
            json.dump(settings, file, indent=4, ensure_ascii=False)
            file.flush()
            os.fsync(file.fileno())

        os.replace(temporary_path, SETTINGS_FILE)
        if SETTINGS_RECOVERY_FILE == SETTINGS_FILE:
            SETTINGS_RECOVERY_FILE = None
        return True
    except (OSError, TypeError, ValueError):
        logging.exception("Could not save settings to %s", SETTINGS_FILE)
        return False
    finally:
        if temporary_path is not None:
            try:
                temporary_path.unlink(missing_ok=True)
            except OSError:
                logging.warning(
                    "Could not remove temporary settings file %s",
                    temporary_path,
                    exc_info=True,
                )


# ==================================================
# 2. SETTINGS PANEL
# ==================================================

class SettingsPanel(QDialog):

    def __init__(self, quote_widget):
        super().__init__()

        self.quote_widget = quote_widget
        spin_up_arrow = (
            RESOURCE_DIRECTORY / "assets" / "spin-up.svg"
        ).as_posix()
        spin_down_arrow = (
            RESOURCE_DIRECTORY / "assets" / "spin-down.svg"
        ).as_posix()

        self.setWindowTitle("QuoteFloat Settings")
        self.setMinimumSize(440, 520)
        self.resize(480, 600)

        self.setAttribute(
            Qt.WidgetAttribute.WA_DeleteOnClose,
            False
        )

        self.setStyleSheet(
            """
            QDialog {
                background: #171b25;
                color: #eef1f7;
            }
            QLabel {
                color: #c5ccda;
            }
            QListWidget, QTextEdit, QFontComboBox {
                background: #222938;
                color: #f3f5fa;
                border: 1px solid #394255;
                border-radius: 8px;
                padding: 7px;
                selection-background-color: #506b9b;
            }
            QSpinBox {
                background: #222938;
                color: #f3f5fa;
                border: 1px solid #394255;
                border-radius: 8px;
                padding: 5px 30px 5px 8px;
                min-width: 120px;
            }
            QSpinBox:focus {
                border-color: #6f8fc9;
            }
            QSpinBox::up-button, QSpinBox::down-button {
                subcontrol-origin: border;
                subcontrol-position: right;
                width: 26px;
                background: #303b50;
                border-left: 1px solid #414d63;
            }
            QSpinBox::up-button {
                subcontrol-position: top right;
                border-top-right-radius: 7px;
                border-bottom: 1px solid #414d63;
            }
            QSpinBox::down-button {
                subcontrol-position: bottom right;
                border-bottom-right-radius: 7px;
            }
            QSpinBox::up-arrow {
                image: url("__SPIN_UP_ARROW__");
                width: 10px;
                height: 10px;
            }
            QSpinBox::down-arrow {
                image: url("__SPIN_DOWN_ARROW__");
                width: 10px;
                height: 10px;
            }
            QSpinBox::up-button:hover, QSpinBox::down-button:hover {
                background: #506b9b;
            }
            QSpinBox::up-button:pressed, QSpinBox::down-button:pressed {
                background: #465777;
            }
            QSlider::groove:horizontal {
                height: 6px;
                background: #394255;
                border-radius: 3px;
            }
            QSlider::sub-page:horizontal {
                background: #6f8fc9;
                border-radius: 3px;
            }
            QSlider::handle:horizontal {
                width: 16px;
                margin: -6px 0;
                border-radius: 8px;
                background: #d5deef;
                border: 2px solid #6f8fc9;
            }
            QSlider::handle:horizontal:hover {
                background: #ffffff;
                border-color: #87a7e0;
            }
            QPushButton {
                background: #2b3548;
                color: #f3f5fa;
                border: 1px solid #414d63;
                border-radius: 8px;
                padding: 8px 12px;
            }
            QPushButton:hover {
                background: #39465d;
            }
            QPushButton:pressed {
                background: #465777;
            }
            QTabWidget::pane {
                border: 1px solid #30394a;
                border-radius: 9px;
                top: -1px;
            }
            QTabBar::tab {
                background: #222938;
                color: #c5ccda;
                padding: 9px 16px;
                margin-right: 4px;
                border-top-left-radius: 7px;
                border-top-right-radius: 7px;
            }
            QTabBar::tab:selected {
                background: #303b50;
                color: #ffffff;
            }
            """
            .replace("__SPIN_UP_ARROW__", spin_up_arrow)
            .replace("__SPIN_DOWN_ARROW__", spin_down_arrow)
        )

        layout = QVBoxLayout(self)
        layout.setContentsMargins(16, 16, 16, 16)
        layout.setSpacing(12)
        tabs = QTabWidget()
        layout.addWidget(tabs)

        # Multiple quotes
        self.quote_list = QListWidget()
        self.quote_list.setMinimumHeight(120)
        self.quote_input = QTextEdit()
        self.quote_input.setMinimumHeight(120)
        self.quote_input.setPlaceholderText("Enter your quote here...")

        self.refresh_quote_list(
            self.quote_widget.settings["current_quote_index"]
        )

        self.quote_list.currentRowChanged.connect(
            self.select_quote
        )

        quote_buttons = QHBoxLayout()

        self.add_button = QPushButton("Add")
        self.update_button = QPushButton("Update")
        self.delete_button = QPushButton("Delete")

        quote_buttons.addWidget(self.add_button)
        quote_buttons.addWidget(self.update_button)
        quote_buttons.addWidget(self.delete_button)

        self.add_button.clicked.connect(self.add_quote)
        self.update_button.clicked.connect(self.update_quote)
        self.delete_button.clicked.connect(self.delete_quote)

        quotes_tab = QWidget()
        quotes_layout = QVBoxLayout(quotes_tab)
        quotes_layout.setContentsMargins(14, 14, 14, 14)
        quotes_layout.setSpacing(10)
        quotes_layout.addWidget(QLabel("Your saved quotes"))
        quotes_layout.addWidget(self.quote_list, 1)
        quotes_layout.addWidget(QLabel("Quote text"))
        quotes_layout.addWidget(self.quote_input, 1)
        quotes_layout.addLayout(quote_buttons)

        navigation = QHBoxLayout()

        self.previous_button = QPushButton("‹  Previous")
        self.next_button = QPushButton("Next  ›")

        navigation.addWidget(self.previous_button)
        navigation.addWidget(self.next_button)
        quotes_layout.addLayout(navigation)

        tabs.addTab(quotes_tab, "Quotes")

        self.previous_button.clicked.connect(
            self.quote_widget.previous_quote
        )

        self.next_button.clicked.connect(
            self.quote_widget.next_quote
        )

        # Font selector
        self.font_selector = QFontComboBox()
        self.font_selector.setFontFilters(
            QFontComboBox.FontFilter.ScalableFonts
        )
        self.font_selector.blockSignals(True)
        self.font_selector.setCurrentFont(
            QFont(self.quote_widget.settings["font_family"])
        )
        self.font_selector.blockSignals(False)

        # Font size
        self.font_size = QSpinBox()
        self.font_size.setMinimumWidth(120)
        self.font_size.setRange(10, 60)
        self.font_size.setValue(
            self.quote_widget.settings["font_size"]
        )

        # Text colour
        self.color_button = QPushButton("Choose Text Colour")
        self.color_button.clicked.connect(
            self.choose_text_color
        )

        # Background colour
        self.background_button = QPushButton(
            "Choose Background Colour"
        )
        self.background_button.clicked.connect(
            self.choose_background_color
        )

        # Background opacity
        self.background_opacity = QSlider(Qt.Orientation.Horizontal)
        self.background_opacity.setRange(0, 100)
        self.background_opacity.setPageStep(10)
        self.background_opacity.setTracking(True)
        self.background_opacity.setValue(
            self.quote_widget.settings["background_opacity"]
        )
        self.background_opacity_label = QLabel(
            f"{self.background_opacity.value()}%"
        )
        self.background_opacity_label.setAlignment(
            Qt.AlignmentFlag.AlignRight
            | Qt.AlignmentFlag.AlignVCenter
        )
        self.background_opacity_label.setFixedWidth(42)
        opacity_control = QWidget()
        opacity_layout = QHBoxLayout(opacity_control)
        opacity_layout.setContentsMargins(0, 0, 0, 0)
        opacity_layout.setSpacing(10)
        opacity_layout.addWidget(self.background_opacity, 1)
        opacity_layout.addWidget(self.background_opacity_label)

        # Automatic quote rotation
        self.auto_rotate = QCheckBox("Enable automatic quote rotation")
        self.auto_rotate.setChecked(
            self.quote_widget.settings["auto_rotate"]
        )

        self.rotation_interval = QSpinBox()
        self.rotation_interval.setMinimumWidth(120)
        self.rotation_interval.setRange(5, 3600)
        self.rotation_interval.setValue(
            self.quote_widget.settings["rotation_interval"]
        )
        self.rotation_interval.setSuffix(" seconds")

        appearance_tab = QWidget()
        appearance_layout = QVBoxLayout(appearance_tab)
        appearance_layout.setContentsMargins(14, 14, 14, 14)
        appearance_layout.setSpacing(14)
        appearance_form = QFormLayout()
        appearance_form.setVerticalSpacing(12)
        appearance_form.addRow("Font family", self.font_selector)
        appearance_form.addRow("Font size", self.font_size)
        appearance_form.addRow("Text colour", self.color_button)
        appearance_form.addRow("Card colour", self.background_button)
        appearance_form.addRow("Card opacity", opacity_control)
        appearance_layout.addLayout(appearance_form)
        appearance_layout.addSpacing(8)
        appearance_layout.addWidget(self.auto_rotate)
        rotation_form = QFormLayout()
        rotation_form.addRow("Rotate every", self.rotation_interval)
        appearance_layout.addLayout(rotation_form)
        appearance_layout.addStretch(1)
        tabs.addTab(appearance_tab, "Appearance")

        # Connect settings
        self.font_selector.activated.connect(self.update_selected_font)

        self.font_size.valueChanged.connect(
            self.update_font_size
        )

        self.background_opacity.valueChanged.connect(
            self.update_background_opacity
        )

        self.auto_rotate.toggled.connect(
            self.update_auto_rotate
        )

        self.rotation_interval.valueChanged.connect(
            self.update_rotation_interval
        )

    # --------------------------------------------------
    # Quote list management
    # --------------------------------------------------

    def refresh_quote_list(self, selected_index=0):
        self.quote_list.blockSignals(True)

        self.quote_list.clear()
        self.quote_list.addItems(
            self.quote_widget.settings["quotes"]
        )

        self.quote_list.setCurrentRow(selected_index)

        self.quote_list.blockSignals(False)

        if 0 <= selected_index < len(
            self.quote_widget.settings["quotes"]
        ):
            self.quote_input.setPlainText(
                self.quote_widget.settings["quotes"][selected_index]
            )

    def select_quote(self, index):
        quotes = self.quote_widget.settings["quotes"]

        if 0 <= index < len(quotes):
            self.quote_input.setPlainText(quotes[index])
            self.quote_widget.set_current_quote(index)

    def add_quote(self):
        quote = self.quote_input.toPlainText().strip()

        if not quote:
            QMessageBox.warning(
                self,
                "Quote required",
                "Enter some quote text before adding it.",
            )
            self.quote_input.setFocus()
            return

        self.quote_widget.settings["quotes"].append(quote)

        new_index = len(self.quote_widget.settings["quotes"]) - 1

        self.quote_widget.set_current_quote(new_index)
        self.refresh_quote_list(new_index)

    def update_quote(self):
        index = self.quote_list.currentRow()
        quote = self.quote_input.toPlainText().strip()

        if index < 0:
            return

        if not quote:
            QMessageBox.warning(
                self,
                "Quote required",
                "A saved quote cannot be empty.",
            )
            self.quote_input.setFocus()
            return

        self.quote_widget.settings["quotes"][index] = quote

        self.quote_widget.set_current_quote(index)
        self.refresh_quote_list(index)

    def delete_quote(self):
        quotes = self.quote_widget.settings["quotes"]

        if len(quotes) <= 1:
            QMessageBox.information(
                self,
                "Keep one quote",
                "QuoteFloat needs at least one saved quote.",
            )
            return

        index = self.quote_list.currentRow()

        if index < 0:
            return

        quotes.pop(index)

        new_index = min(index, len(quotes) - 1)

        self.quote_widget.set_current_quote(new_index)
        self.refresh_quote_list(new_index)

    # --------------------------------------------------
    # Appearance settings
    # --------------------------------------------------

    def update_font(self, font):
        self.quote_widget.update_setting(
            "font_family",
            font.family()
        )

    def update_selected_font(self, *_):
        self.update_font(self.font_selector.currentFont())

    def update_font_size(self, size):
        self.quote_widget.update_setting(
            "font_size",
            size
        )

    def choose_text_color(self):
        color = QColorDialog.getColor(
            QColor(self.quote_widget.settings["color"]),
            self,
            "Choose Text Colour"
        )

        if color.isValid():
            self.quote_widget.update_setting(
                "color",
                color.name()
            )

    def choose_background_color(self):
        color = QColorDialog.getColor(
            QColor(self.quote_widget.settings["background_color"]),
            self,
            "Choose Background Colour"
        )

        if color.isValid():
            self.quote_widget.update_setting(
                "background_color",
                color.name()
            )

    def update_background_opacity(self, opacity):
        self.background_opacity_label.setText(f"{opacity}%")
        self.quote_widget.update_setting(
            "background_opacity",
            opacity
        )

    # --------------------------------------------------
    # Automatic rotation settings
    # --------------------------------------------------

    def update_auto_rotate(self, enabled):
        self.quote_widget.update_setting(
            "auto_rotate",
            enabled
        )

        self.quote_widget.update_rotation_timer()

    def update_rotation_interval(self, seconds):
        self.quote_widget.update_setting(
            "rotation_interval",
            seconds
        )

        self.quote_widget.update_rotation_timer()


# ==================================================
# 3. MAIN QUOTE WIDGET
# ==================================================

class QuoteWidget(QWidget):

    def __init__(self):
        super().__init__()

        self.settings = load_settings()
        self.settings_load_warning = SETTINGS_LOAD_WARNING
        self._settings_save_error_notified = False

        # Normal window: other applications can cover it.
        self.setWindowFlags(
            Qt.WindowType.FramelessWindowHint
        )

        self.setAttribute(
            Qt.WidgetAttribute.WA_TranslucentBackground
        )

        self.setFocusPolicy(Qt.FocusPolicy.StrongFocus)

        self.label = QLabel()
        self.label.setAlignment(
            Qt.AlignmentFlag.AlignCenter
        )
        self.label.setWordWrap(True)
        self.label.setTextFormat(Qt.TextFormat.PlainText)

        self.card = QFrame()
        self.card.setObjectName("quoteCard")
        self.card.setStyleSheet(
            """
            QFrame#quoteCard {
                border-radius: 20px;
                border: 1px solid rgba(255, 255, 255, 38);
            }
            """
        )
        self.card_layout = QVBoxLayout(self.card)
        self.card_layout.setContentsMargins(24, 20, 24, 20)
        self.card_layout.addWidget(self.label)

        shadow = QGraphicsDropShadowEffect(self.card)
        shadow.setBlurRadius(30)
        shadow.setOffset(0, 7)
        shadow.setColor(QColor(0, 0, 0, 95))
        self.card.setGraphicsEffect(shadow)

        layout = QVBoxLayout()
        layout.setContentsMargins(22, 22, 22, 28)
        layout.addWidget(self.card)

        self.setLayout(layout)
        self.setMinimumSize(340, 120)

        self.quote_opacity = 1.0
        self.quote_animation = QVariantAnimation(self)
        self.quote_animation.setDuration(240)
        self.quote_animation.setEasingCurve(
            QEasingCurve.Type.OutCubic
        )
        self.quote_animation.valueChanged.connect(
            self.set_quote_opacity
        )

        self.settings_panel = SettingsPanel(self)

        # Automatic rotation timer
        self.rotation_timer = QTimer(self)
        self.rotation_timer.timeout.connect(self.next_quote)

        self._last_quote = None
        self.apply_settings()

        self.move(
            self.settings["position_x"],
            self.settings["position_y"]
        )

        self.update_rotation_timer()

    # --------------------------------------------------
    # Save settings
    # --------------------------------------------------

    def persist_settings(self):
        index = self.settings["current_quote_index"]

        self.settings["quote"] = self.settings["quotes"][index]

        if save_settings(self.settings):
            self._settings_save_error_notified = False
        elif not self._settings_save_error_notified:
            self._settings_save_error_notified = True
            QMessageBox.warning(
                self,
                "Settings could not be saved",
                "Your latest changes are only in memory. Check that the "
                "settings folder is writable and has available space.",
            )

    def update_setting(self, key, value):
        self.settings[key] = value

        self.apply_settings()
        self.persist_settings()

    # --------------------------------------------------
    # Quote navigation
    # --------------------------------------------------

    def set_current_quote(self, index):
        quotes = self.settings["quotes"]

        if not quotes:
            return

        index %= len(quotes)

        self.settings["current_quote_index"] = index

        self.apply_settings(animate=True)
        self.persist_settings()

    def next_quote(self):
        quotes = self.settings["quotes"]

        if len(quotes) <= 1:
            return

        current = self.settings["current_quote_index"]
        self.set_current_quote((current + 1) % len(quotes))

        self.settings_panel.refresh_quote_list(
            self.settings["current_quote_index"]
        )

    def previous_quote(self):
        quotes = self.settings["quotes"]

        if len(quotes) <= 1:
            return

        current = self.settings["current_quote_index"]
        self.set_current_quote((current - 1) % len(quotes))

        self.settings_panel.refresh_quote_list(
            self.settings["current_quote_index"]
        )

    # --------------------------------------------------
    # Automatic rotation
    # --------------------------------------------------

    def update_rotation_timer(self):
        if self.settings["auto_rotate"]:
            interval = self.settings["rotation_interval"] * 1000
            self.rotation_timer.start(interval)
        else:
            self.rotation_timer.stop()

    # --------------------------------------------------
    # Draw background
    # --------------------------------------------------

    # --------------------------------------------------
    # Apply settings
    # --------------------------------------------------

    def apply_settings(self, animate=False):
        index = self.settings["current_quote_index"]
        quote = self.settings["quotes"][index]
        quote_changed = quote != self._last_quote

        if quote_changed:
            if animate and self._last_quote is not None:
                self.quote_animation.stop()
                self.quote_opacity = 0.0
            else:
                self.quote_opacity = 1.0

            self.label.setText(quote)
            self._last_quote = quote

        available_fonts = QFontDatabase.families()

        font_family = self.settings["font_family"]

        if font_family not in available_fonts:
            font_family = "Arial"

        font = QFont(font_family)
        font.setPointSize(self.settings["font_size"])

        self.label.setFont(font)

        self.apply_quote_color()

        background = QColor(self.settings["background_color"])
        background.setAlpha(
            round(self.settings["background_opacity"] * 255 / 100)
        )
        self.card.setStyleSheet(
            f"""
            QFrame#quoteCard {{
                background-color: {background.name(QColor.NameFormat.HexArgb)};
                border-radius: 20px;
                border: 1px solid rgba(255, 255, 255, 38);
            }}
            """
        )
        self._resize_for_quote(font, quote)

        if animate and quote_changed and self._last_quote is not None:
            self.quote_animation.setStartValue(0)
            self.quote_animation.setEndValue(1)
            self.quote_animation.start()

        self.update()

    def set_quote_opacity(self, opacity):
        self.quote_opacity = float(opacity)
        self.apply_quote_color()

    def apply_quote_color(self):
        color = QColor(self.settings["color"])
        color.setAlphaF(color.alphaF() * self.quote_opacity)
        self.label.setStyleSheet(
            f"""
            color: {color.name(QColor.NameFormat.HexArgb)};
            background: transparent;
            """
        )

    def _resize_for_quote(self, font, quote):
        metrics = QFontMetrics(font)
        max_width = 600
        text_width = max(
            (metrics.horizontalAdvance(line) for line in quote.splitlines()),
            default=0,
        )
        width = min(max(380, text_width + 96), max_width)
        content_width = width - 48
        text_rect = metrics.boundingRect(
            QRect(0, 0, content_width, 2000),
            int(Qt.TextFlag.TextWordWrap | Qt.AlignmentFlag.AlignCenter),
            quote,
        )
        height = max(120, text_rect.height() + 40 + 48)
        self.resize(width + 44, height + 50)

    # --------------------------------------------------
    # Save widget position
    # --------------------------------------------------

    def moveEvent(self, event):
        position = self.pos()

        self.settings["position_x"] = position.x()
        self.settings["position_y"] = position.y()

        super().moveEvent(event)

    # --------------------------------------------------
    # Open settings
    # --------------------------------------------------

    def contextMenuEvent(self, event):
        self.settings_panel.show()
        self.settings_panel.raise_()
        self.settings_panel.activateWindow()

    # --------------------------------------------------
    # Drag widget
    # --------------------------------------------------

    def mousePressEvent(self, event):
        if event.button() == Qt.MouseButton.LeftButton:
            self.drag_position = (
                event.globalPosition().toPoint()
                - self.frameGeometry().topLeft()
            )
            self._drag_changed = False
            event.accept()
        else:
            super().mousePressEvent(event)

    def mouseMoveEvent(self, event):
        if (
            event.buttons() & Qt.MouseButton.LeftButton
            and hasattr(self, "drag_position")
        ):
            self.move(
                event.globalPosition().toPoint()
                - self.drag_position
            )
            self._drag_changed = True
            event.accept()
        else:
            super().mouseMoveEvent(event)

    def mouseReleaseEvent(self, event):
        if (
            event.button() == Qt.MouseButton.LeftButton
            and getattr(self, "_drag_changed", False)
        ):
            position = self.pos()
            self.settings["position_x"] = position.x()
            self.settings["position_y"] = position.y()
            self.persist_settings()
            self._drag_changed = False

        super().mouseReleaseEvent(event)

    # --------------------------------------------------
    # Exit with Escape
    # --------------------------------------------------

    def keyPressEvent(self, event):
        if event.key() == Qt.Key.Key_Escape:
            self.close()
        else:
            super().keyPressEvent(event)

    # --------------------------------------------------
    # Close application
    # --------------------------------------------------

    def closeEvent(self, event):
        self.settings_panel.close()
        event.accept()

        QApplication.instance().quit()


# ==================================================
# 4. APPLICATION ENTRY POINT
# ==================================================

if __name__ == "__main__":

    app = QApplication(sys.argv)

    app.setQuitOnLastWindowClosed(False)

    window = QuoteWidget()
    window.show()

    if window.settings_load_warning:
        QMessageBox.warning(
            window,
            "Settings could not be loaded",
            "QuoteFloat is using default settings. Your existing settings "
            "file has not been changed. A recovery copy will be created "
            "before any later save.",
        )

    sys.exit(app.exec())
