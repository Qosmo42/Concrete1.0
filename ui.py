# -*- coding: utf-8 -*-
"""Окно переводчика в стиле Windows 11 (PySide6)."""
import ctypes
import json
import sys
import threading
import traceback

from PySide6.QtCore import QObject, QPointF, QRectF, QSize, Qt, QUrl, Signal
from PySide6.QtGui import QColor, QDesktopServices, QGuiApplication, QPainter, QPen
from PySide6.QtWidgets import (
    QAbstractButton, QApplication, QButtonGroup, QComboBox, QFileDialog, QFrame,
    QHBoxLayout, QLabel, QLineEdit, QListWidget, QMainWindow, QMessageBox,
    QPlainTextEdit, QProgressBar, QPushButton, QScrollArea, QStackedWidget,
    QVBoxLayout, QWidget)

import renpy_translator as rt

PAGES = ["Перевод", "Сервисы и ключи", "Персонажи и слова", "Настройки"]
BACKDROPS = {"Акрил (прозрачный)": 3, "Mica (как в Параметрах)": 2, "Без эффекта": 1}
KEY_LINKS = {
    "gemini": "https://aistudio.google.com/apikey",
    "groq": "https://console.groq.com/keys",
    "openrouter": "https://openrouter.ai/keys",
    "mistral": "https://console.mistral.ai",
}


def stylesheet(dark, accent):
    text, muted = ("#f3f3f3", "#a8a8a8") if dark else ("#1b1b1b", "#616161")
    solid = "#202020" if dark else "#f3f3f3"
    card = "rgba(255,255,255,14)" if dark else "rgba(255,255,255,175)"
    line = "rgba(255,255,255,24)" if dark else "rgba(0,0,0,22)"
    field = "rgba(0,0,0,55)" if dark else "rgba(255,255,255,215)"
    hover = "rgba(255,255,255,30)" if dark else "rgba(0,0,0,16)"
    popup = "#2c2c2c" if dark else "#fbfbfb"
    on_accent = "#000000" if QColor(accent).lightness() > 140 else "#ffffff"
    return f"""
    * {{ font-family: "Segoe UI Variable Text", "Segoe UI"; font-size: 14px; color: {text}; }}
    QDialog, QMessageBox {{ background: {solid}; }}
    #root, #page, QScrollArea, QStackedWidget {{ background: transparent; border: none; }}
    QLabel#title {{ font-family: "Segoe UI Variable Display", "Segoe UI";
                    font-size: 28px; font-weight: 600; }}
    QLabel#heading {{ font-weight: 600; }}
    QLabel#muted {{ color: {muted}; font-size: 13px; }}
    #card {{ background: {card}; border: 1px solid {line}; border-radius: 8px; }}
    QListWidget {{ background: transparent; border: none; outline: none; }}
    QListWidget::item {{ padding: 9px 12px; border-radius: 6px; margin: 2px 0; }}
    QListWidget::item:hover {{ background: {hover}; }}
    QListWidget::item:selected {{ background: {hover}; color: {text};
                                  border-left: 3px solid {accent}; }}
    QLineEdit, QComboBox, QPlainTextEdit {{ background: {field}; border: 1px solid {line};
        border-radius: 6px; padding: 6px 10px; selection-background-color: {accent};
        selection-color: {on_accent}; }}
    QLineEdit:focus, QPlainTextEdit:focus {{ border-bottom: 2px solid {accent}; }}
    QComboBox {{ padding-right: 28px; }}
    QComboBox::drop-down {{ border: none; background: transparent; width: 26px; }}
    QComboBox::down-arrow {{ image: none; }}
    QComboBox QAbstractItemView {{ background: {popup}; border: 1px solid {line};
        outline: none; selection-background-color: {hover}; selection-color: {text}; }}
    QPushButton {{ background: {card}; border: 1px solid {line}; border-radius: 6px;
                   padding: 6px 16px; }}
    QPushButton:hover {{ background: {hover}; }}
    QPushButton:disabled {{ color: {muted}; }}
    QPushButton#primary {{ background: {accent}; color: {on_accent}; border: none;
                           font-weight: 600; padding: 9px 28px; }}
    QPushButton#primary:disabled {{ background: {line}; color: {muted}; }}
    QPushButton#segment:checked {{ background: {accent}; color: {on_accent}; }}
    QProgressBar {{ background: {line}; border: none; border-radius: 3px; max-height: 6px; }}
    QProgressBar::chunk {{ background: {accent}; border-radius: 3px; }}
    QScrollBar:vertical {{ background: transparent; width: 10px; margin: 2px; }}
    QScrollBar::handle:vertical {{ background: {line}; border-radius: 3px; min-height: 30px; }}
    QScrollBar::add-line, QScrollBar::sub-line, QScrollBar::add-page,
    QScrollBar::sub-page {{ height: 0; background: none; }}
    """


def apply_backdrop(window, kind, dark):
    """Mica/акрил и тёмный заголовок. False, если Windows этого не умеет."""
    if sys.platform != "win32" or sys.getwindowsversion().build < 22621:
        return False
    try:
        dwm = ctypes.windll.dwmapi
        hwnd = ctypes.c_void_p(int(window.winId()))

        def attribute(number, value):
            v = ctypes.c_int(value)
            return dwm.DwmSetWindowAttribute(hwnd, number, ctypes.byref(v), ctypes.sizeof(v))

        attribute(20, int(dark))                      # тёмный заголовок
        margins = (ctypes.c_int * 4)(*([-1 if kind > 1 else 0] * 4))
        dwm.DwmExtendFrameIntoClientArea(hwnd, margins)
        return attribute(38, kind) == 0 and kind > 1  # вид фона
    except (AttributeError, OSError):
        return False


class Switch(QAbstractButton):
    """Переключатель, как в Параметрах Windows."""

    def __init__(self, checked=False):
        super().__init__()
        self.setCheckable(True)
        self.setChecked(checked)
        self.setCursor(Qt.PointingHandCursor)

    def sizeHint(self):
        return QSize(40, 20)

    def paintEvent(self, _):
        p = QPainter(self)
        p.setRenderHint(QPainter.Antialiasing)
        palette = QApplication.instance().property("colors")
        on = self.isChecked()
        p.setPen(Qt.NoPen if on else QColor(palette["muted"]))
        p.setBrush(QColor(palette["accent"]) if on else Qt.NoBrush)
        p.drawRoundedRect(QRectF(0.5, 0.5, 39, 19), 9.5, 9.5)
        p.setPen(Qt.NoPen)
        p.setBrush(QColor(palette["knob"] if on else palette["muted"]))
        p.drawEllipse(QRectF(24 if on else 4, 4, 12, 12))


class Combo(QComboBox):
    """Список с тонкой стрелкой, как в Windows 11."""

    def paintEvent(self, event):
        super().paintEvent(event)
        p = QPainter(self)
        p.setRenderHint(QPainter.Antialiasing)
        p.setPen(QPen(QColor(QApplication.instance().property("colors")["muted"]), 1.4))
        x, y = self.width() - 16, self.height() / 2
        p.drawPolyline([QPointF(x - 4, y - 2), QPointF(x, y + 2), QPointF(x + 4, y - 2)])


class Card(QFrame):
    def __init__(self):
        super().__init__()
        self.setObjectName("card")
        self.box = QVBoxLayout(self)
        self.box.setContentsMargins(16, 14, 16, 14)
        self.box.setSpacing(10)

    def row(self, title, *widgets, hint=""):
        """Подпись слева, элементы справа."""
        line = QHBoxLayout()
        texts = QVBoxLayout()
        texts.setSpacing(2)
        texts.addWidget(label(title))
        if hint:
            texts.addWidget(label(hint, "muted"))
        line.addLayout(texts, 1)
        for w in widgets:
            line.addWidget(w)
        self.box.addLayout(line)


def label(text, kind=""):
    result = QLabel(text)
    result.setWordWrap(True)
    if kind:
        result.setObjectName(kind)
    return result


def button(text, action, name=""):
    result = QPushButton(text)
    result.setCursor(Qt.PointingHandCursor)
    result.clicked.connect(lambda _=False: action())
    if name:
        result.setObjectName(name)
    return result


def combo(items, current, width=300, editable=False):
    result = Combo()
    result.setEditable(editable)
    result.addItems(items)
    result.setFixedWidth(width)
    if editable:
        result.setEditText(current)
    elif current in items:
        result.setCurrentText(current)
    return result


def text_box(value, height, placeholder):
    result = QPlainTextEdit(value)
    result.setFixedHeight(height)
    result.setPlaceholderText(placeholder)
    return result


class Signals(QObject):
    """Из рабочих потоков в окно."""
    log = Signal(str)
    progress = Signal(int, int)
    finished = Signal(str)
    people = Signal(str)
    models = Signal(str, list)
    checked = Signal(str, bool, str)


class Window(QMainWindow):
    def __init__(self):
        super().__init__()
        self.data = rt.data_dir()
        cfg = rt.load_json("config_v2.json")
        self.cache = rt.load_json("cache_v2.json")
        self.key_store = rt.load_json("keys.json")
        old_keys = self.data / "api_keys.txt"
        if "gemini" not in self.key_store and old_keys.exists():
            self.key_store["gemini"] = old_keys.read_text(encoding="utf-8")
        # неподходящую модель из прошлых настроек забываем
        self.models = {n: m for n, m in cfg.get("models", {}).items()
                       if n == "ollama" or rt.suitable(m)}
        self.characters = dict(cfg.get("characters", {}))     # по папкам игр
        titles = {info["title"]: name for name, info in rt.SERVICES.items()}
        self.service = titles.get(cfg.get("service"), "google")

        self.thread = None
        self.stop = threading.Event()
        self.closing = False
        self.signals = Signals()
        self.fill = QColor("#f3f3f3")
        self.model_boxes = {}
        self.status_labels = {}

        self.setWindowTitle("Ren'Py Translator")
        self.resize(1040, 720)
        self.setMinimumSize(900, 600)
        self.setAttribute(Qt.WA_TranslucentBackground)

        root = QWidget()
        root.setObjectName("root")
        self.setCentralWidget(root)
        main = QHBoxLayout(root)
        main.setContentsMargins(12, 8, 16, 14)
        main.setSpacing(16)

        self.nav = QListWidget()
        self.nav.addItems(PAGES)
        self.nav.setFixedWidth(210)
        main.addWidget(self.nav)

        right = QVBoxLayout()
        right.setSpacing(12)
        main.addLayout(right, 1)
        self.stack = QStackedWidget()
        right.addWidget(self.stack, 1)

        self.build_translate_page(cfg)
        self.build_services_page()
        self.build_people_page(cfg)
        self.build_settings_page(cfg)
        self.build_bottom_bar(right)

        self.nav.currentRowChanged.connect(self.stack.setCurrentIndex)
        self.nav.setCurrentRow(0)
        s = self.signals
        s.log.connect(self.log_box.appendPlainText)
        s.progress.connect(self.show_progress)
        s.finished.connect(self.finish)
        s.people.connect(self.people.setPlainText)
        s.models.connect(self.show_models)
        s.checked.connect(self.show_check)
        self.service_changed()
        self.apply_theme()
        QGuiApplication.styleHints().colorSchemeChanged.connect(lambda _: self.apply_theme())

    # ------------------------------------------------------------ страницы

    def add_page(self, title):
        page = QWidget()
        page.setObjectName("page")
        box = QVBoxLayout(page)
        box.setContentsMargins(0, 0, 10, 0)
        box.setSpacing(10)
        box.addWidget(label(title, "title"))
        area = QScrollArea()
        area.setWidgetResizable(True)
        area.setWidget(page)
        area.viewport().setAutoFillBackground(False)
        page.setAutoFillBackground(False)
        self.stack.addWidget(area)
        return box

    def build_translate_page(self, cfg):
        box = self.add_page("Перевод")
        card = Card()
        self.folder = QLineEdit(cfg.get("folder", ""))
        self.folder.setPlaceholderText("Папка, где лежит .exe игры")
        self.folder.setMinimumWidth(380)
        self.people_folder = self.folder.text()
        card.row("Игра", self.folder, button("Обзор...", self.pick_folder))
        self.language = combo(list(rt.LANGUAGES), cfg.get("language", "Русский"))
        card.row("Язык перевода", self.language)
        box.addWidget(card)

        card = Card()
        self.service_box = Combo()
        for name, info in rt.SERVICES.items():
            self.service_box.addItem(info["title"], name)
        self.service_box.setCurrentIndex(self.service_box.findData(self.service))
        self.service_box.setFixedWidth(340)
        card.row("Чем переводить", self.service_box)
        self.note = label("", "muted")
        card.box.addWidget(self.note)
        self.model = combo([], "", 340, editable=True)
        self.model_refresh = button("Обновить", lambda: self.refresh_models(self.service))
        card.row("Модель", self.model, self.model_refresh)
        self.boost = Switch(cfg.get("boost", True))
        card.row("Подключать все сервисы с ключами", self.boost,
                 hint="Они переводят одновременно: чем больше ключей, тем быстрее")
        box.addWidget(card)
        self.service_box.currentIndexChanged.connect(lambda _: self.service_changed())
        self.model.editTextChanged.connect(lambda t: self.set_model(self.service, t))

        box.addWidget(label("Журнал", "heading"))
        self.log_box = QPlainTextEdit()
        self.log_box.setReadOnly(True)
        self.log_box.setMinimumHeight(130)
        self.log_box.setMaximumBlockCount(2000)
        box.addWidget(self.log_box, 1)

    def build_services_page(self):
        box = self.add_page("Сервисы и ключи")
        box.addWidget(label("Вставь бесплатные ключи тех сервисов, которыми хочешь "
                            "пользоваться. Несколько ключей - по одному в строке. "
                            "Текст игры уходит на серверы этих сервисов.", "muted"))
        for name, link in KEY_LINKS.items():
            card = Card()
            title = rt.SERVICES[name]["title"].split(" (")[0].split(",")[0]
            get = button("Получить ключ", lambda url=link: QDesktopServices.openUrl(QUrl(url)))
            card.row(title, get)
            keys = text_box(self.key_store.get(name, ""), 58, "API-ключ")
            keys.textChanged.connect(
                lambda n=name, w=keys: self.key_store.__setitem__(n, w.toPlainText().strip()))
            card.box.addWidget(keys)
            model = combo([], self.models.get(name, ""), 340, editable=True)
            model.lineEdit().setPlaceholderText("подберётся сама")
            model.editTextChanged.connect(lambda t, n=name: self.set_model(n, t))
            self.model_boxes[name] = model
            card.row("Модель", model,
                     button("Обновить", lambda n=name: self.refresh_models(n)),
                     button("Проверить", lambda n=name: self.check(n)))
            status = label("", "muted")
            status.hide()
            self.status_labels[name] = status
            card.box.addWidget(status)
            box.addWidget(card)
        box.addStretch(1)

    def build_people_page(self, cfg):
        box = self.add_page("Персонажи и слова")
        card = Card()
        hero = QHBoxLayout()
        hero.setSpacing(4)
        self.hero = QButtonGroup(self)
        for code, title in (("м", "Мужской"), ("ж", "Женский"), ("", "Не знаю")):
            b = QPushButton(title)
            b.setObjectName("segment")
            b.setCheckable(True)
            b.setProperty("code", code)
            b.setChecked(cfg.get("hero", "") == code)
            self.hero.addButton(b)
            hero.addWidget(b)
        holder = QWidget()
        holder.setLayout(hero)
        card.row("Пол главного героя", holder,
                 hint="Чтобы не было «я решила» у парня")
        box.addWidget(card)

        card = Card()
        card.box.addWidget(label("Персонажи этой игры", "heading"))
        card.box.addWidget(label("Имя = м или ж, имя по-русски (необязательно). "
                                 "Программа дописывает найденных сама.", "muted"))
        self.people = text_box(self.characters.get(self.people_folder, ""), 150,
                               "Eileen = ж, Эйлин")
        card.box.addWidget(self.people)
        box.addWidget(card)
        self.folder.textChanged.connect(self.switch_game)

        card = Card()
        card.box.addWidget(label("Глоссарий", "heading"))
        card.box.addWidget(label("Слова, которые всегда переводятся одинаково", "muted"))
        self.glossary = text_box(cfg.get("glossary", ""), 110, "Literature Club = Литературный клуб")
        card.box.addWidget(self.glossary)
        box.addWidget(card)
        box.addStretch(1)

    def build_settings_page(self, cfg):
        box = self.add_page("Настройки")
        card = Card()
        self.autolang = Switch(cfg.get("autolang", True))
        card.row("Сразу включать перевод в игре", self.autolang)
        self.shrink = Switch(cfg.get("shrink", True))
        card.row("Уменьшать шрифт у длинных реплик", self.shrink,
                 hint="Только у тех, что не влезают в окно диалога")
        self.redo = Switch(False)
        card.row("Перевести всё заново", self.redo,
                 hint="Заменит прежний перевод. Действует до закрытия программы")
        box.addWidget(card)

        card = Card()
        self.font_path = QLineEdit(cfg.get("font", ""))
        self.font_path.setPlaceholderText("встроенный DejaVuSans")
        self.font_path.setMinimumWidth(300)
        card.row("Свой шрифт", self.font_path, button("Файл...", self.pick_font))
        self.sdk = QLineEdit(cfg.get("sdk", ""))
        self.sdk.setPlaceholderText("не нужен, если движок есть в игре")
        self.sdk.setMinimumWidth(300)
        card.row("Ren'Py SDK", self.sdk, button("Обзор...", self.pick_sdk))
        self.timeout = QLineEdit(str(cfg.get("timeout", 180)))
        self.timeout.setFixedWidth(80)
        card.row("Таймаут запроса, секунд", self.timeout)
        box.addWidget(card)

        card = Card()
        self.backdrop = combo(list(BACKDROPS), cfg.get("backdrop", next(iter(BACKDROPS))), 260)
        self.backdrop.currentTextChanged.connect(lambda _: self.apply_theme())
        card.row("Фон окна", self.backdrop, hint="Тема светлая или тёмная берётся из Windows")
        box.addWidget(card)
        box.addStretch(1)

    def build_bottom_bar(self, layout):
        self.bar = QProgressBar()
        self.bar.setTextVisible(False)
        self.bar.setValue(0)
        layout.addWidget(self.bar)
        line = QHBoxLayout()
        self.status = label("Выбери папку с игрой", "muted")
        line.addWidget(self.status, 1)
        self.cancel_button = button("Отмена", self.cancel)
        self.cancel_button.setEnabled(False)
        self.start_button = button("Перевести", self.start, "primary")
        line.addWidget(self.cancel_button)
        line.addWidget(self.start_button)
        layout.addLayout(line)

    # ------------------------------------------------------------ действия

    def apply_theme(self):
        app = QApplication.instance()
        dark = QGuiApplication.styleHints().colorScheme() == Qt.ColorScheme.Dark
        accent = app.palette().highlight().color()
        accent = (accent.lighter(150) if dark else accent).name()
        app.setProperty("colors", {
            "accent": accent, "muted": "#a8a8a8" if dark else "#616161",
            "knob": "#000000" if QColor(accent).lightness() > 140 else "#ffffff"})
        kind = BACKDROPS[self.backdrop.currentText()]
        glass = apply_backdrop(self, kind, dark)
        # фон окна рисуем сами: с эффектом - прозрачный, без него - сплошной
        self.fill = None if glass else QColor("#202020" if dark else "#f3f3f3")
        app.setStyleSheet(stylesheet(dark, accent))
        self.update()

    def paintEvent(self, event):
        if self.fill is not None:
            QPainter(self).fillRect(self.rect(), self.fill)

    def service_changed(self):
        self.service = self.service_box.currentData()
        info = rt.SERVICES[self.service]
        self.note.setText(info["note"] + (" Ключ вставляется на странице «Сервисы и ключи»."
                                          if info["key"] else ""))
        self.model.blockSignals(True)
        self.model.clear()
        self.model.setEditText(self.models.get(self.service, ""))
        self.model.blockSignals(False)
        self.model.setEnabled(info["model"])
        self.model_refresh.setEnabled(info["model"])
        if self.service == "ollama":
            self.refresh_models("ollama")

    def set_model(self, service, text):
        if not rt.SERVICES[service]["model"]:
            return
        self.models[service] = text.strip()
        others = [self.model_boxes.get(service)]
        if service == self.service:
            others.append(self.model)
        for box in others:                 # одна модель в двух местах окна
            if box is not None and box.currentText() != text:
                box.blockSignals(True)
                box.setEditText(text)
                box.blockSignals(False)

    def keys_of(self, service):
        return self.key_store.get(service, "").split()

    def refresh_models(self, service):
        keys = self.keys_of(service)

        def work():
            try:
                self.signals.models.emit(service, rt.list_models(service, keys))
            except Exception as e:
                self.signals.log.emit("Список моделей не получен: %s" % e)
                self.signals.checked.emit(service, False, "Список не получен: %s" % e)
        threading.Thread(target=work, daemon=True).start()

    def show_models(self, service, names):
        current = self.models.get(service, "") or rt.preferred(service, names)
        boxes = [self.model_boxes.get(service)]
        if service == self.service:
            boxes.append(self.model)
        for box in boxes:
            if box is not None:
                box.blockSignals(True)
                box.clear()
                box.addItems(names)
                box.setEditText(current)
                box.blockSignals(False)
        self.models[service] = current

    def check(self, service):
        keys, language = self.keys_of(service), self.language.currentText()
        model = self.models.get(service, "")
        self.show_check(service, True, "Проверяю...")

        def work():
            chosen = model
            try:
                if not chosen:
                    chosen = rt.pick_model(service, keys)
            except Exception as e:
                self.signals.checked.emit(service, False, str(e))
                return
            ok, text = rt.check_service(service, keys, chosen, language, self.signals.log.emit)
            self.signals.checked.emit(service, ok, text)
        threading.Thread(target=work, daemon=True).start()

    def show_check(self, service, ok, text):
        status = self.status_labels.get(service)
        if status:
            status.setText(("✓ " if ok else "⚠ ") + text)
            status.show()

    def pick_folder(self):
        path = QFileDialog.getExistingDirectory(self, "Папка с игрой", self.folder.text())
        if path:
            self.folder.setText(path)

    def pick_sdk(self):
        path = QFileDialog.getExistingDirectory(self, "Папка Ren'Py SDK")
        if path:
            self.sdk.setText(path)

    def pick_font(self):
        path = QFileDialog.getOpenFileName(self, "Шрифт", "", "Шрифты (*.ttf *.otf *.ttc)")[0]
        if path:
            self.font_path.setText(path)

    def switch_game(self, folder):
        self.characters[self.people_folder] = self.people.toPlainText().strip()
        self.people_folder = folder
        self.people.setPlainText(self.characters.get(folder, ""))

    def settings(self):
        timeout = self.timeout.text().strip()
        hero = self.hero.checkedButton()
        self.characters[self.people_folder] = self.people.toPlainText().strip()
        return {
            "folder": self.folder.text().strip(), "language": self.language.currentText(),
            "service": self.service, "boost": self.boost.isChecked(),
            "autolang": self.autolang.isChecked(), "shrink": self.shrink.isChecked(),
            "redo": self.redo.isChecked(), "font": self.font_path.text().strip(),
            "sdk": self.sdk.text().strip(), "backdrop": self.backdrop.currentText(),
            "timeout": max(10, int(timeout)) if timeout.isdigit() else 180,
            "glossary": self.glossary.toPlainText().strip(),
            "people": self.people.toPlainText().strip(),
            "hero": hero.property("code") if hero else "",
        }

    def save(self):
        s = self.settings()
        del s["redo"]
        s["service"] = rt.SERVICES[self.service]["title"]
        s["models"], s["characters"] = self.models, self.characters
        rt.atomic_write(self.data / "config_v2.json",
                        json.dumps(s, ensure_ascii=False, indent=2))
        rt.atomic_write(self.data / "keys.json", json.dumps(self.key_store))

    def start(self):
        if self.thread and self.thread.is_alive():
            return
        s = self.settings()
        if not s["folder"]:
            self.status.setText("Сначала выбери папку с игрой")
            return
        try:
            self.save()
        except OSError as e:
            self.status.setText("Настройки не сохранились: %s" % e)
        self.stop.clear()
        self.log_box.clear()
        self.bar.setValue(0)
        self.start_button.setEnabled(False)
        self.cancel_button.setEnabled(True)
        self.status.setText("Готовлю перевод...")
        self.nav.setCurrentRow(0)
        keys, models = dict(self.key_store), dict(self.models)
        self.thread = threading.Thread(target=self.work, args=(s, keys, models), daemon=True)
        self.thread.start()

    def work(self, s, keys, models):
        signals = self.signals
        try:
            message = rt.run_job(s, keys, models, self.cache, signals.log.emit,
                                 signals.progress.emit, self.stop.is_set, signals.people.emit)
        except rt.Cancelled:
            message = "Отменено. Переведённое сохранено."
        except rt.Fatal as e:
            message = "⚠ %s" % e
        except Exception as e:
            signals.log.emit(traceback.format_exc())
            message = "⚠ Ошибка: %s" % e
        signals.finished.emit(message)

    def cancel(self):
        self.stop.set()
        self.status.setText("Останавливаю...")

    def show_progress(self, done, total):
        self.bar.setMaximum(max(1, total))
        self.bar.setValue(done)
        self.status.setText("Переведено %d из %d" % (done, total))

    def finish(self, message):
        self.start_button.setEnabled(True)
        self.cancel_button.setEnabled(False)
        self.status.setText(message)
        self.log_box.appendPlainText(message)
        if self.closing:
            self.close()
        else:
            QMessageBox.information(self, "Ren'Py Translator", message)

    def closeEvent(self, event):
        if self.thread and self.thread.is_alive() and not self.closing:
            answer = QMessageBox.question(self, "Выход", "Идёт перевод. Остановить и выйти?")
            if answer == QMessageBox.Yes:
                self.closing = True           # закроемся, когда всё сохранится
                self.cancel()
            event.ignore()
            return
        try:
            self.save()
        except OSError:
            pass
        event.accept()


def run():
    def crash(kind, value, tb):          # под pythonw консоли нет - пишем в файл
        with open(rt.data_dir() / "error.log", "a", encoding="utf-8") as f:
            traceback.print_exception(kind, value, tb, file=f)

    sys.excepthook = crash
    app = QApplication(sys.argv)
    app.setStyle("Fusion")
    window = Window()
    if "--selftest" in sys.argv:  # проверка сборки: окно создалось - всё на месте
        return 0
    window.show()
    window.apply_theme()          # эффект фона применяется к уже показанному окну
    return app.exec()
