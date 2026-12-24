import sys
import os
import json
import time
import shutil
import logging
import re

from pathlib import Path
from datetime import datetime
from concurrent.futures import (
    ThreadPoolExecutor,
    as_completed,
)

import httpx
import psutil

from PySide6.QtCore import (
    Qt,
    QTimer,
    QThread,
    Signal,
)

from PySide6.QtGui import (
    QColor,
    QAction,
)

from PySide6.QtWidgets import (
    QApplication,
    QMainWindow,
    QWidget,
    QLabel,
    QPushButton,
    QVBoxLayout,
    QHBoxLayout,
    QFrame,
    QStackedWidget,
    QPlainTextEdit,
    QListWidget,
    QMessageBox,
    QSystemTrayIcon,
    QMenu,
    QStyle,
    QComboBox,
    QLineEdit,
    QCheckBox,
    QFileDialog,
    QTableWidget,
    QTableWidgetItem,
    QHeaderView,
    QAbstractItemView,
    QScrollArea,
)


# =========================================================
# APPLICATION
# =========================================================

APP_NAME = "FreeNet"
VERSION = "0.3.0"

DATA = Path(
    os.environ.get("LOCALAPPDATA", str(Path.home()))
) / "FreeNet"

LOGS = DATA / "Logs"
BACKUPS = DATA / "Backups"
REPORTS = DATA / "Reports"
SETTINGS_FILE = DATA / "settings.json"

for folder in (DATA, LOGS, BACKUPS, REPORTS):
    folder.mkdir(parents=True, exist_ok=True)


logging.basicConfig(
    filename=LOGS / datetime.now().strftime("%Y-%m-%d.log"),
    encoding="utf-8",
    level=logging.INFO,
    format="%(asctime)s | %(levelname)s | %(message)s",
)


DEFAULT_SETTINGS = {
    "zapret_path": r"C:\zapret-discord-youtube-2.0.0",
    "adapter": "Ethernet",
    "close_to_tray": True,
    "provider": "SkyNet",
    "tariff": 800,
}


def load_settings():

    settings = DEFAULT_SETTINGS.copy()

    try:
        if SETTINGS_FILE.exists():

            data = json.loads(
                SETTINGS_FILE.read_text(encoding="utf-8")
            )

            if isinstance(data, dict):

                for key, default in DEFAULT_SETTINGS.items():

                    if type(data.get(key)) is type(default):
                        settings[key] = data[key]

    except (OSError, ValueError) as error:

        logging.warning("Settings: %s", error)

    return settings


def save_settings(settings):

    temporary = SETTINGS_FILE.with_suffix(".tmp")

    temporary.write_text(
        json.dumps(
            settings,
            ensure_ascii=False,
            indent=4,
        ),
        encoding="utf-8",
    )

    temporary.replace(SETTINGS_FILE)


# =========================================================
# SERVICE CATALOG
# =========================================================

CATALOG = {

    "Игровые сервисы": {

        "EA": "https://www.ea.com/",
        "EA Help": "https://help.ea.com/",
        "EA Account": "https://myaccount.ea.com/",
        "Apex Legends": "https://www.ea.com/games/apex-legends",

        "Ubisoft": "https://www.ubisoft.com/",
        "Ubisoft Connect": "https://ubisoftconnect.com/",
        "Rainbow Six Siege": (
            "https://www.ubisoft.com/en-us/game/rainbow-six/siege"
        ),

        "Helldivers 2": (
            "https://www.playstation.com/en-us/games/helldivers-2/"
        ),

        "Arrowhead": "https://www.arrowheadgamestudios.com/",
        "Warframe": "https://www.warframe.com/",

        "Steam Store": "https://store.steampowered.com/",
        "Steam Community": "https://steamcommunity.com/",
        "Steam Support": "https://help.steampowered.com/",
        "Steam Workshop": "https://steamcommunity.com/workshop/",

        "Epic Games": "https://store.epicgames.com/",
        "Battle.net": "https://www.battle.net/",
        "Rockstar Games": "https://www.rockstargames.com/",
        "PlayStation": "https://www.playstation.com/",
        "Xbox": "https://www.xbox.com/",
        "GOG": "https://www.gog.com/",
        "Riot Games": "https://www.riotgames.com/",
    },

    "Искусственный интеллект": {

        "ChatGPT": "https://chatgpt.com/",
        "OpenAI": "https://openai.com/",
        "OpenAI Platform": "https://platform.openai.com/",

        "Gemini": "https://gemini.google.com/",
        "Google AI Studio": "https://aistudio.google.com/",
        "Google AI": "https://ai.google.dev/",
        "NotebookLM": "https://notebooklm.google.com/",

        "Claude": "https://claude.ai/",
        "Anthropic": "https://www.anthropic.com/",

        "Grok": "https://grok.com/",
        "Perplexity": "https://www.perplexity.ai/",
        "Microsoft Copilot": "https://copilot.microsoft.com/",
        "GitHub Copilot": "https://github.com/features/copilot",

        "DeepSeek": "https://chat.deepseek.com/",
        "Qwen": "https://chat.qwen.ai/",
        "Mistral": "https://chat.mistral.ai/",

        "Hugging Face": "https://huggingface.co/",
        "OpenRouter": "https://openrouter.ai/",
        "Cursor": "https://cursor.com/",
        "Character AI": "https://character.ai/",

        "Midjourney": "https://www.midjourney.com/",
        "Leonardo AI": "https://leonardo.ai/",
        "ElevenLabs": "https://elevenlabs.io/",
        "Suno": "https://suno.com/",
        "Runway": "https://runwayml.com/",
        "Blackbox AI": "https://www.blackbox.ai/",
        "Poe": "https://poe.com/",
    },

    "Мультимедиа": {

        "YouTube": "https://www.youtube.com/",
        "YouTube Music": "https://music.youtube.com/",
        "YouTube Images": "https://i.ytimg.com/",
        "Twitch": "https://www.twitch.tv/",
        "Spotify": "https://open.spotify.com/",
        "SoundCloud": "https://soundcloud.com/",
        "TikTok": "https://www.tiktok.com/",
        "Vimeo": "https://vimeo.com/",
    },

    "Мессенджеры": {

        "Telegram": "https://telegram.org/",
        "Telegram Web": "https://web.telegram.org/",
        "Telegram Links": "https://t.me/",
        "Discord": "https://discord.com/",
        "Discord Status": "https://discordstatus.com/",
        "Instagram": "https://www.instagram.com/",
        "WhatsApp": "https://web.whatsapp.com/",
        "Facebook": "https://www.facebook.com/",
        "X": "https://x.com/",
        "Reddit": "https://www.reddit.com/",
    },

    "Контрольные сайты": {

        "Google": "https://www.google.com/",
        "Yandex": "https://ya.ru/",
        "Microsoft": "https://www.microsoft.com/",
        "GitHub": "https://github.com/",
        "Wikipedia": "https://www.wikipedia.org/",
        "Ubuntu": "https://ubuntu.com/",
    },
}


PROCESS_GROUPS = {

    "Zapret": {
        "winws.exe",
        "winws2.exe",
    },

    "Cloudflare WARP": {
        "warp-svc.exe",
        "cloudflare warp.exe",
        "cloudflare_warp.exe",
    },

    "Steam": {
        "steam.exe",
    },

    "EA App": {
        "eadesktop.exe",
        "ealauncher.exe",
    },

    "EA Background": {
        "eabackgroundservice.exe",
    },

    "Apex Legends": {
        "r5apex.exe",
        "r5apex_dx12.exe",
    },

    "Ubisoft Connect": {
        "upc.exe",
        "ubisoftconnect.exe",
        "ubisoftgamelauncher.exe",
    },

    "Rainbow Six Siege": {
        "rainbowsix.exe",
        "rainbowsix_dx11.exe",
        "rainbowsix_dx12.exe",
    },

    "Helldivers 2": {
        "helldivers2.exe",
    },

    "Warframe": {
        "warframe.x64.exe",
    },

    "qBittorrent": {
        "qbittorrent.exe",
    },

    "Telegram": {
        "telegram.exe",
    },

    "Discord": {
        "discord.exe",
        "discordptb.exe",
        "discordcanary.exe",
    },
}


# =========================================================
# COLORS
# =========================================================

GREEN = "#59D9A5"
RED = "#FD7385"
YELLOW = "#F2BE67"
BLUE = "#929AFF"
MUTED = "#8993AB"


STYLE = """
QWidget {
    background-color: #0E1016;
    color: #E8EBF4;
    font-family: "Segoe UI";
    font-size: 14px;
}

QFrame#sidebar {
    background-color: #151821;
    border-right: 1px solid #282D3C;
}

QFrame#card {
    background-color: #191D28;
    border: 1px solid #292F40;
    border-radius: 15px;
}

QLabel {
    background: transparent;
    border: none;
}

QLabel#logo {
    color: #949DFF;
    font-size: 29px;
    font-weight: 700;
}

QLabel#title {
    font-size: 26px;
    font-weight: 600;
}

QLabel#subtitle {
    color: #8C96AD;
    font-size: 13px;
}

QLabel#value {
    font-size: 21px;
    font-weight: 600;
}

QPushButton {
    background-color: #222735;
    color: #DCE1F1;
    border: none;
    border-radius: 9px;
    padding: 11px;
    text-align: left;
}

QPushButton:hover {
    background-color: #30374B;
}

QPushButton:checked {
    background-color: #343A62;
    color: #C0C7FF;
}

QPushButton:pressed {
    background-color: #48516D;
}

QPushButton#primary {
    background-color: #6571E3;
    text-align: center;
    font-weight: 600;
    color: white;
}

QPushButton#primary:hover {
    background-color: #7984F0;
}

QPushButton:disabled {
    background-color: #282E3C;
    color: #717B92;
}

QPlainTextEdit,
QListWidget,
QTableWidget {
    background-color: #191D28;
    border: 1px solid #292F40;
    border-radius: 12px;
    padding: 8px;
    selection-background-color: #414B78;
}

QPlainTextEdit {
    font-family: Consolas;
    font-size: 14px;
}

QListWidget::item {
    padding: 9px;
    border-radius: 7px;
}

QListWidget::item:selected {
    background-color: #343A62;
}

QTableWidget::item {
    padding: 6px;
    border-bottom: 1px solid #252B39;
}

QHeaderView::section {
    background-color: #242937;
    color: #AAB4CE;
    border: none;
    padding: 10px;
    font-weight: 600;
}

QComboBox, QLineEdit {
    background-color: #222735;
    color: #E7EAF3;
    border: 1px solid #343B50;
    border-radius: 8px;
    padding: 10px;
}

QComboBox:hover, QLineEdit:focus {
    border: 1px solid #818CF8;
}

QComboBox QAbstractItemView {
    background-color: #191D28;
    selection-background-color: #343961;
}

QCheckBox {
    spacing: 10px;
    padding: 6px;
}

QMenu {
    background-color: #191D28;
    border: 1px solid #343B50;
    padding: 5px;
}

QMenu::item {
    padding: 8px 18px;
}

QMenu::item:selected {
    background-color: #343961;
}

QScrollArea {
    border: none;
    background: transparent;
}

QScrollBar:vertical {
    background-color: #191D28;
    width: 9px;
}

QScrollBar::handle:vertical {
    background-color: #41495E;
    border-radius: 4px;
    min-height: 25px;
}

QStatusBar {
    background-color: #151821;
    color: #8993AB;
}
"""


# =========================================================
# NETWORK CHECKS
# =========================================================

def check_site(name, url):

    started = time.perf_counter()

    try:

        with httpx.Client(
                timeout=httpx.Timeout(8.0, connect=5.0),
                follow_redirects=True,
                max_redirects=5,
        ) as client:

            with client.stream("GET", url) as response:
                code = response.status_code

        elapsed = int(
            (time.perf_counter() - started) * 1000
        )

        return {
            "name": name,
            "status": f"HTTP {code}",
            "code": code,
            "ms": elapsed,
        }

    except httpx.TimeoutException:
        status = "Тайм-аут"

    except httpx.ConnectError:
        status = "Ошибка соединения"

    except httpx.TooManyRedirects:
        status = "Перенаправления"

    except httpx.HTTPError:
        status = "Ошибка HTTP"

    except Exception as error:
        status = type(error).__name__

    return {
        "name": name,
        "status": status,
        "code": 0,
        "ms": None,
    }


class DiagnosticsWorker(QThread):

    result = Signal(object)
    failed = Signal(str)

    def __init__(self, sites, parent=None):

        super().__init__(parent)

        self.sites = dict(sites)

    def run(self):

        try:

            with ThreadPoolExecutor(
                    max_workers=5
            ) as executor:

                futures = {
                    executor.submit(
                        check_site,
                        name,
                        url,
                    ): name
                    for name, url in self.sites.items()
                }

                for future in as_completed(futures):

                    if self.isInterruptionRequested():

                        for task in futures:
                            task.cancel()

                        break

                    try:

                        result = future.result()

                    except Exception:

                        result = {
                            "name": futures[future],
                            "status": "Ошибка",
                            "code": 0,
                            "ms": None,
                        }

                    self.result.emit(result)

        except Exception as error:

            self.failed.emit(str(error))


# =========================================================
# WINDOWS INFORMATION
# =========================================================

def process_names():

    names = set()

    for process in psutil.process_iter(["name"]):

        try:

            name = process.info.get("name")

            if name:
                names.add(name.lower())

        except (
                psutil.NoSuchProcess,
                psutil.AccessDenied,
        ):
            continue

    return names


def service_status(name):

    try:

        service = psutil.win_service_get(name)

        status = service.status()

        translations = {
            "running": "Запущена",
            "stopped": "Остановлена",
            "paused": "Приостановлена",
            "start_pending": "Запускается",
            "stop_pending": "Останавливается",
        }

        return translations.get(status, status)

    except psutil.NoSuchProcess:
        return "Не обнаружена"

    except psutil.AccessDenied:
        return "Нет доступа"

    except (psutil.Error, OSError):
        return "Неизвестно"


def natural_sort(path):

    return [
        int(value) if value.isdigit() else value.lower()
        for value in re.split(r"(\d+)", path.name)
    ]


# =========================================================
# MAIN APPLICATION
# =========================================================

class FreeNet(QMainWindow):

    def __init__(self):

        super().__init__()

        self.settings = load_settings()

        self.zapret = Path(
            self.settings["zapret_path"]
        )

        self.worker = None
        self.allow_exit = False

        self.last_net = None
        self.last_time = time.monotonic()

        self.download_speed = 0.0
        self.upload_speed = 0.0

        self.process_cache = set()

        self.nav_buttons = []
        self.process_labels = {}

        self.page_names = []
        self.results = []

        self.setWindowTitle(
            f"{APP_NAME} Desktop — Gaming Edition {VERSION}"
        )

        self.resize(1180, 830)
        self.setMinimumSize(980, 720)

        self.setStyleSheet(STYLE)

        self.build_ui()
        self.setup_tray()

        self.network_timer = QTimer(self)
        self.network_timer.timeout.connect(
            self.update_network
        )
        self.network_timer.start(1000)

        self.process_timer = QTimer(self)
        self.process_timer.timeout.connect(
            self.update_processes
        )
        self.process_timer.start(3000)

        self.update_processes()
        self.update_network()

        self.load_profiles()
        self.refresh_backups()

        self.log(f"FreeNet {VERSION} запущен")

        self.log(
            f"Каталог Zapret: {self.zapret}"
        )

    # -----------------------------------------------------
    # INTERFACE
    # -----------------------------------------------------

    def build_ui(self):

        central = QWidget()
        self.setCentralWidget(central)

        root = QHBoxLayout(central)
        root.setContentsMargins(0, 0, 0, 0)
        root.setSpacing(0)

        sidebar = QFrame()
        sidebar.setObjectName("sidebar")
        sidebar.setFixedWidth(235)

        side = QVBoxLayout(sidebar)
        side.setContentsMargins(16, 22, 16, 18)
        side.setSpacing(7)

        logo = QLabel("FreeNet")
        logo.setObjectName("logo")

        side.addWidget(logo)

        edition = QLabel(
            f"GAMING EDITION  /  {VERSION}"
        )

        edition.setObjectName("subtitle")
        side.addWidget(edition)

        side.addSpacing(15)

        navigation_scroll = QScrollArea()
        navigation_scroll.setWidgetResizable(True)

        navigation_scroll.setHorizontalScrollBarPolicy(
            Qt.ScrollBarPolicy.ScrollBarAlwaysOff
        )

        nav_widget = QWidget()
        nav_widget.setStyleSheet(
            "QWidget {background-color: #151821;}"
            "QPushButton {background-color: #222735;}"
            "QPushButton:hover {background-color: #30374B;}"
            "QPushButton:checked {background-color: #343A62;}"
        )

        nav_layout = QVBoxLayout(nav_widget)
        nav_layout.setContentsMargins(0, 0, 0, 0)
        nav_layout.setSpacing(7)

        self.pages = QStackedWidget()

        navigation = [
            ("Главная", self.home_page),
            ("Игровые сервисы", self.games_page),
            ("ИИ-сервисы", self.ai_page),
            ("Мультимедиа", self.media_page),
            ("Мессенджеры", self.social_page),
            ("Торренты", self.torrent_page),
            ("Профили Zapret", self.profiles_page),
            ("Диагностика", self.diagnostics_page),
            ("Резервные копии", self.backups_page),
            ("Журнал", self.logs_page),
            ("Настройки", self.settings_page),
        ]

        self.catalog_widgets = {}

        for index, (name, factory) in enumerate(navigation):

            button = QPushButton(name)
            button.setCheckable(True)

            button.clicked.connect(
                lambda checked=False, i=index:
                self.switch_page(i)
            )

            self.nav_buttons.append(button)
            self.page_names.append(name)

            nav_layout.addWidget(button)

            self.pages.addWidget(factory())

        nav_layout.addStretch()

        navigation_scroll.setWidget(nav_widget)

        side.addWidget(navigation_scroll, 1)

        self.cpu_label = QLabel("CPU: —")
        self.cpu_label.setObjectName("subtitle")

        self.ram_label = QLabel("RAM: —")
        self.ram_label.setObjectName("subtitle")

        self.provider_label = QLabel(
            self.settings["provider"]
        )

        self.provider_label.setObjectName("subtitle")

        side.addWidget(self.cpu_label)
        side.addWidget(self.ram_label)
        side.addWidget(self.provider_label)

        root.addWidget(sidebar)
        root.addWidget(self.pages, 1)

        self.switch_page(0)

    def switch_page(self, index):

        self.pages.setCurrentIndex(index)

        for i, button in enumerate(self.nav_buttons):
            button.setChecked(i == index)

    def make_page(self, title):

        page = QWidget()

        layout = QVBoxLayout(page)
        layout.setContentsMargins(25, 24, 25, 24)
        layout.setSpacing(14)

        label = QLabel(title)
        label.setObjectName("title")

        layout.addWidget(label)

        return page, layout

    def make_card(self, title, value="—"):

        card = QFrame()
        card.setObjectName("card")

        layout = QVBoxLayout(card)
        layout.setContentsMargins(16, 15, 16, 15)

        description = QLabel(title)
        description.setObjectName("subtitle")

        label = QLabel(value)
        label.setObjectName("value")

        layout.addWidget(description)
        layout.addWidget(label)

        return card, label

    def note(self, text):

        label = QLabel(text)
        label.setObjectName("subtitle")
        label.setWordWrap(True)

        return label

    def primary_button(self, text, callback):

        button = QPushButton(text)
        button.setObjectName("primary")
        button.clicked.connect(callback)

        return button

    def set_value(self, label, text, color):

        label.setText(str(text))
        label.setStyleSheet(f"color: {color};")

    # -----------------------------------------------------
    # DASHBOARD
    # -----------------------------------------------------

    def home_page(self):

        page, layout = self.make_page("Главная")

        self.home_description = self.note(
            "Мониторинг состояния подключения и приложений"
        )

        layout.addWidget(self.home_description)

        row = QHBoxLayout()

        engine, self.engine_label = self.make_card(
            "ZAPRET"
        )

        service, self.service_label = self.make_card(
            "СЛУЖБА"
        )

        connection, self.adapter_label = self.make_card(
            "СОЕДИНЕНИЕ"
        )

        row.addWidget(engine)
        row.addWidget(service)
        row.addWidget(connection)

        layout.addLayout(row)

        speed_row = QHBoxLayout()

        down_card, self.download_label = self.make_card(
            "ЗАГРУЗКА"
        )

        up_card, self.upload_label = self.make_card(
            "ОТДАЧА"
        )

        speed_row.addWidget(down_card)
        speed_row.addWidget(up_card)

        layout.addLayout(speed_row)

        layout.addWidget(
            self.note("ПРОЦЕССЫ И ПРИЛОЖЕНИЯ")
        )

        self.process_table = QTableWidget()

        self.process_table.setColumnCount(2)

        self.process_table.setHorizontalHeaderLabels(
            ["Приложение", "Состояние процесса"]
        )

        self.process_table.setRowCount(
            len(PROCESS_GROUPS)
        )

        self.process_table.verticalHeader().hide()

        self.process_table.setShowGrid(False)

        self.process_table.setEditTriggers(
            QAbstractItemView.EditTrigger.NoEditTriggers
        )

        self.process_table.horizontalHeader().setSectionResizeMode(
            QHeaderView.ResizeMode.Stretch
        )

        for row_index, name in enumerate(PROCESS_GROUPS):

            self.process_table.setRowHeight(
                row_index,
                37,
            )

            self.process_table.setItem(
                row_index,
                0,
                QTableWidgetItem(name),
            )

            status = QTableWidgetItem("Проверка...")

            self.process_table.setItem(
                row_index,
                1,
                status,
            )

            self.process_labels[name] = status

        layout.addWidget(self.process_table, 1)

        layout.addWidget(
            self.note(
                "Наличие процесса не гарантирует подключение "
                "к серверу. WARP может работать в фоне без "
                "активного VPN-соединения."
            )
        )

        return page

    # -----------------------------------------------------
    # CATALOG
    # -----------------------------------------------------

    def games_page(self):

        return self.catalog_page(
            "Игровые сервисы",
            "Проверка игровых веб-сервисов и сайтов издателей. "
            "Настройки Steam и игровых клиентов не изменяются.",
        )

    def ai_page(self):

        return self.catalog_page(
            "Искусственный интеллект",
            "Проверка веб-доступности ИИ-сервисов. "
            "Региональные ограничения аккаунта не проверяются.",
        )

    def media_page(self):

        return self.catalog_page(
            "Мультимедиа",
            "Проверка сайтов видеохостингов и "
            "музыкальных платформ.",
        )

    def social_page(self):

        return self.catalog_page(
            "Мессенджеры",
            "Проверка веб-версий социальных сетей "
            "и мессенджеров.",
        )

    def catalog_page(self, category, description):

        page, layout = self.make_page(category)

        layout.addWidget(self.note(description))

        sites = CATALOG[category]

        header = QHBoxLayout()

        count = QLabel(
            f"Сервисов: {len(sites)}"
        )

        button = self.primary_button(
            "Проверить",
            lambda checked=False, c=category:
            self.start_catalog(c),
        )

        header.addWidget(count)
        header.addStretch()
        header.addWidget(button)

        layout.addLayout(header)

        table = QTableWidget()

        table.setColumnCount(3)
        table.setRowCount(len(sites))

        table.setHorizontalHeaderLabels([
            "Сервис",
            "Ответ HTTPS",
            "Время",
        ])

        table.verticalHeader().hide()

        table.setEditTriggers(
            QAbstractItemView.EditTrigger.NoEditTriggers
        )

        table.setSelectionBehavior(
            QAbstractItemView.SelectionBehavior.SelectRows
        )

        table.setShowGrid(False)

        table_header = table.horizontalHeader()

        table_header.setSectionResizeMode(
            0,
            QHeaderView.ResizeMode.Stretch,
        )

        table_header.setSectionResizeMode(
            1,
            QHeaderView.ResizeMode.Stretch,
        )

        table_header.setSectionResizeMode(
            2,
            QHeaderView.ResizeMode.ResizeToContents,
        )

        rows = {}

        for index, name in enumerate(sites):

            table.setRowHeight(index, 40)

            name_item = QTableWidgetItem(name)
            name_item.setToolTip(sites[name])

            status = QTableWidgetItem("Не проверено")
            status.setForeground(QColor(MUTED))

            latency = QTableWidgetItem("—")

            table.setItem(index, 0, name_item)
            table.setItem(index, 1, status)
            table.setItem(index, 2, latency)

            rows[name] = index

        layout.addWidget(table, 1)

        summary = self.note(
            "Нажми «Проверить» для запуска диагностики."
        )

        layout.addWidget(summary)

        layout.addWidget(
            self.note(
                "HTTP 403/429 может означать ограничение "
                "автоматических запросов. Время ответа HTTPS "
                "не является игровым пингом."
            )
        )

        self.catalog_widgets[category] = {
            "table": table,
            "rows": rows,
            "button": button,
            "summary": summary,
        }

        return page

    def start_catalog(self, category):

        if self.worker and self.worker.isRunning():

            QMessageBox.information(
                self,
                APP_NAME,
                "Дождись завершения текущей проверки.",
            )

            return

        self.current_category = category
        self.results = []

        widgets = self.catalog_widgets[category]

        for data in self.catalog_widgets.values():
            data["button"].setEnabled(False)

        widgets["button"].setText("Проверка...")

        for row in widgets["rows"].values():

            item = widgets["table"].item(row, 1)

            item.setText("Проверяется")
            item.setForeground(QColor(YELLOW))

            widgets["table"].item(row, 2).setText("—")

        widgets["summary"].setText(
            "Выполняется проверка..."
        )

        self.worker = DiagnosticsWorker(
            CATALOG[category],
            self,
        )

        self.worker.result.connect(
            self.catalog_result
        )

        self.worker.failed.connect(
            self.worker_error
        )

        self.worker.finished.connect(
            self.catalog_finished
        )

        self.worker.start()

        self.log(f"Начата проверка: {category}")

    def catalog_result(self, result):

        widgets = self.catalog_widgets[
            self.current_category
        ]

        name = result["name"]

        row = widgets["rows"].get(name)

        if row is None:
            return

        self.results.append(result)

        code = result["code"]

        if 200 <= code < 400:
            color = GREEN

        elif code >= 400:
            color = YELLOW

        else:
            color = RED

        status = widgets["table"].item(row, 1)

        status.setText(result["status"])
        status.setForeground(QColor(color))

        latency = (
            f"{result['ms']} мс"
            if result["ms"] is not None
            else "—"
        )

        widgets["table"].item(row, 2).setText(
            latency
        )

        successful = sum(
            1 for entry in self.results
            if 200 <= entry["code"] < 400
        )

        warnings = sum(
            1 for entry in self.results
            if entry["code"] >= 400
        )

        errors = sum(
            1 for entry in self.results
            if entry["code"] == 0
        )

        widgets["summary"].setText(
            f"Проверено: {len(self.results)} / "
            f"{len(widgets['rows'])}    •    "
            f"Успешно: {successful}    •    "
            f"HTTP-ошибки: {warnings}    •    "
            f"Нет ответа: {errors}"
        )

        self.log(
            f"{name}: {result['status']} / {latency}"
        )

    def worker_error(self, message):

        self.log(f"Ошибка диагностики: {message}")

        self.statusBar().showMessage(
            message,
            6000,
        )

    def catalog_finished(self):

        for data in self.catalog_widgets.values():

            data["button"].setEnabled(True)
            data["button"].setText("Проверить")

        report = {
            "timestamp": datetime.now().isoformat(),
            "category": self.current_category,
            "adapter": self.settings["adapter"],
            "zapret_process": bool(
                PROCESS_GROUPS["Zapret"]
                & self.process_cache
            ),
            "results": self.results,
        }

        name = datetime.now().strftime(
            "%Y-%m-%d_%H-%M-%S-%f"
        )

        try:

            file = REPORTS / f"{name}.json"

            file.write_text(
                json.dumps(
                    report,
                    ensure_ascii=False,
                    indent=4,
                ),
                encoding="utf-8",
            )

            self.log(
                f"Сохранён отчёт: {file.name}"
            )

        except OSError as error:

            self.log(
                f"Ошибка сохранения отчёта: {error}"
            )

        self.log(
            f"Завершена проверка: {self.current_category}"
        )

    # -----------------------------------------------------
    # TORRENTS
    # -----------------------------------------------------

    def torrent_page(self):

        page, layout = self.make_page("Торренты")

        layout.addWidget(
            self.note(
                "Мониторинг qBittorrent и общего трафика "
                "выбранного сетевого адаптера."
            )
        )

        row = QHBoxLayout()

        torrent_card, self.qbit_label = self.make_card(
            "QBITTORRENT"
        )

        maximum_card, self.max_speed_label = self.make_card(
            "ПРЕДЕЛ ТАРИФА"
        )

        row.addWidget(torrent_card)
        row.addWidget(maximum_card)

        layout.addLayout(row)

        row2 = QHBoxLayout()

        down, self.torrent_down = self.make_card(
            "ОБЩАЯ ЗАГРУЗКА"
        )

        up, self.torrent_up = self.make_card(
            "ОБЩАЯ ОТДАЧА"
        )

        row2.addWidget(down)
        row2.addWidget(up)

        layout.addLayout(row2)

        self.torrent_info = QPlainTextEdit()
        self.torrent_info.setReadOnly(True)

        layout.addWidget(self.torrent_info, 1)

        button = self.primary_button(
            "Обновить диагностику",
            self.refresh_torrent,
        )

        layout.addWidget(button)

        layout.addWidget(
            self.note(
                "FreeNet не изменяет настройки qBittorrent. "
                "Скорость отображается для всего адаптера, "
                "включая браузер и остальные приложения."
            )
        )

        self.refresh_torrent()

        return page

    def refresh_torrent(self):

        tariff = self.settings["tariff"]

        maximum = tariff * 1_000_000 / 8 / 1024 / 1024

        self.max_speed_label.setText(
            f"{maximum:.2f} МиБ/с"
        )

        lines = [
            "QBITTORRENT — ДИАГНОСТИКА",
            "",
            f"Тариф: {tariff} Мбит/с",
            f"Теоретический максимум: {maximum:.2f} МиБ/с",
            f"Адаптер: {self.settings['adapter']}",
            "",
        ]

        found = False

        for process in psutil.process_iter([
            "name",
            "pid",
            "memory_info",
        ]):

            try:

                name = (
                        process.info["name"] or ""
                ).lower()

                if name != "qbittorrent.exe":
                    continue

                found = True

                lines.append(
                    f"PID: {process.info['pid']}"
                )

                memory = process.info.get("memory_info")

                if memory:

                    lines.append(
                        f"RAM: {memory.rss / 1024 ** 2:.1f} МБ"
                    )

                try:

                    io = process.io_counters()

                    lines.append(
                        f"Прочитано процессом: "
                        f"{io.read_bytes / 1024 ** 3:.2f} ГиБ"
                    )

                    lines.append(
                        f"Записано процессом: "
                        f"{io.write_bytes / 1024 ** 3:.2f} ГиБ"
                    )

                    lines.append(
                        "Счётчики ввода-вывода не равны "
                        "сетевому трафику."
                    )

                except (psutil.Error, OSError):

                    lines.append(
                        "Статистика ввода-вывода недоступна."
                    )

            except psutil.Error:

                continue

        if not found:

            lines.append("qBittorrent не запущен.")

        lines.extend([
            "",
            "ЧТО ПРОВЕРИТЬ В QBITTORRENT:",
            "",
            "1. Альтернативное ограничение скорости.",
            "2. Глобальный лимит загрузки.",
            "3. Количество доступных сидов.",
            "4. Выбранный сетевой интерфейс.",
            "5. Состояние входящих соединений.",
            "6. Загрузку диска в диспетчере задач.",
            "7. Скорость на официальных раздачах Ubuntu.",
            "",
            "Свободное место на локальных дисках:",
            "",
        ])

        for partition in psutil.disk_partitions():

            try:

                if "cdrom" in partition.opts.lower():
                    continue

                usage = psutil.disk_usage(
                    partition.mountpoint
                )

                lines.append(
                    f"{partition.mountpoint} "
                    f"{usage.free / 1024 ** 3:.1f} ГиБ свободно "
                    f"из {usage.total / 1024 ** 3:.1f} ГиБ"
                )

            except (OSError, PermissionError):

                continue

        self.torrent_info.setPlainText(
            "\n".join(lines)
        )

    # -----------------------------------------------------
    # ZAPRET PROFILES
    # -----------------------------------------------------

    def profiles_page(self):

        page, layout = self.make_page(
            "Профили Zapret"
        )

        self.profile_info = self.note("")

        layout.addWidget(self.profile_info)

        self.profile_list = QListWidget()

        layout.addWidget(self.profile_list, 1)

        buttons = QHBoxLayout()

        refresh = QPushButton("Обновить список")

        refresh.clicked.connect(
            self.load_profiles
        )

        folder = QPushButton("Открыть каталог")

        folder.clicked.connect(
            lambda: self.open_folder(self.zapret)
        )

        manager = self.primary_button(
            "Штатный менеджер",
            self.open_manager,
        )

        buttons.addWidget(refresh)
        buttons.addWidget(folder)
        buttons.addWidget(manager)

        layout.addLayout(buttons)

        layout.addWidget(
            self.note(
                "Выбор элемента в списке не запускает профиль. "
                "Управление выполняется через штатный менеджер."
            )
        )

        return page

    def load_profiles(self):

        self.profile_list.clear()

        if not self.zapret.is_dir():

            self.profile_info.setText(
                "Каталог Zapret не найден. "
                "Укажи его в настройках."
            )

            return

        profiles = sorted(
            self.zapret.glob("general*.bat"),
            key=natural_sort,
        )

        for profile in profiles:

            self.profile_list.addItem(
                profile.name
            )

        self.profile_info.setText(
            f"Найдено профилей: {len(profiles)}"
        )

    def open_manager(self):

        manager = self.zapret / "service.bat"

        if not manager.is_file():

            self.show_error(
                "service.bat не найден."
            )

            return

        answer = QMessageBox.question(
            self,
            APP_NAME,
            "Открыть штатный менеджер Zapret?\n\n"
            f"{manager}\n\n"
            "Запускай только доверенную сборку. "
            "Менеджер запрашивает права администратора "
            "и может изменять системные настройки.",
            QMessageBox.StandardButton.Yes
            | QMessageBox.StandardButton.No,
            QMessageBox.StandardButton.No,
            )

        if answer != QMessageBox.StandardButton.Yes:
            return

        try:

            os.startfile(str(manager))

            self.log(
                "Открыт штатный менеджер Zapret"
            )

        except OSError as error:

            self.show_error(error)

    # -----------------------------------------------------
    # DIAGNOSTICS
    # -----------------------------------------------------

    def diagnostics_page(self):

        page, layout = self.make_page(
            "Диагностика"
        )

        self.diag_output = QPlainTextEdit()
        self.diag_output.setReadOnly(True)

        layout.addWidget(self.diag_output, 1)

        buttons = QHBoxLayout()

        check = self.primary_button(
            "Проверить компьютер",
            self.run_system_diagnostics,
        )

        open_reports = QPushButton(
            "Открыть отчёты"
        )

        open_reports.clicked.connect(
            lambda: self.open_folder(REPORTS)
        )

        buttons.addWidget(check)
        buttons.addWidget(open_reports)

        layout.addLayout(buttons)

        layout.addWidget(
            self.note(
                "Локальная диагностика не удаляет службы, "
                "не изменяет реестр и не переключает "
                "сетевые параметры."
            )
        )

        return page

    def run_system_diagnostics(self):

        lines = [
            f"FREENET DESKTOP {VERSION}",
            datetime.now().strftime(
                "%d.%m.%Y %H:%M:%S"
            ),
            "",
            "СИСТЕМА",
            "-" * 45,
            f"Windows: {sys.getwindowsversion().build}",
            f"Ядер CPU: {psutil.cpu_count(logical=False)}",
            f"Потоков CPU: {psutil.cpu_count(logical=True)}",
            f"RAM: {psutil.virtual_memory().total / 1024 ** 3:.1f} ГБ",
            "",
            "СЕТЕВЫЕ АДАПТЕРЫ",
            "-" * 45,
            ]

        try:

            network = psutil.net_if_stats()
            counters = psutil.net_io_counters(pernic=True)

            for name, stats in network.items():

                if not stats.isup:
                    continue

                lines.append(name)

                lines.append(
                    f"  Скорость соединения: {stats.speed} Мбит/с"
                )

                lines.append(
                    f"  MTU: {stats.mtu}"
                )

                counter = counters.get(name)

                if counter:

                    lines.extend([
                        f"  Ошибки RX: {counter.errin}",
                        f"  Ошибки TX: {counter.errout}",
                        f"  Отброшено RX: {counter.dropin}",
                        f"  Отброшено TX: {counter.dropout}",
                    ])

                lines.append("")

        except (psutil.Error, OSError) as error:

            lines.append(str(error))

        lines.extend([
            "СЛУЖБЫ WINDOWS",
            "-" * 45,
            ])

        for service in (
                "zapret",
                "WinDivert",
                "WinDivert14",
                "BFE",
                "Dnscache",
                "EABackgroundService",
                "Steam Client Service",
        ):

            lines.append(
                f"{service}: {service_status(service)}"
            )

        lines.extend([
            "",
            "ПРОЦЕССЫ",
            "-" * 45,
            ])

        current = process_names()

        for name, group in PROCESS_GROUPS.items():

            active = bool(
                current & group
            )

            lines.append(
                f"{name}: "
                f"{'запущен' if active else 'не обнаружен'}"
            )

        lines.extend([
            "",
            "КОМПОНЕНТЫ ZAPRET",
            "-" * 45,
            str(self.zapret),
            "",
            ])

        components = [
            "bin/winws2.exe",
            "bin/WinDivert.dll",
            "bin/WinDivert64.sys",
            "bin/cygwin1.dll",
            "lua/blobs.lua",
            "lua/zapret-lib.lua",
            "lua/zapret-antidpi.lua",
            "lua/wssize-compensate.lua",
            "lua/wssize-retry.lua",
            "lists/list-general.txt",
            "lists/list-general-user.txt",
            "lists/list-google.txt",
            "lists/ipset-all.txt",
            "service.bat",
            "general.bat",
        ]

        for component in components:

            exists = (
                    self.zapret / component
            ).is_file()

            flag = "OK" if exists else "НЕТ"

            lines.append(
                f"[{flag:3}] {component}"
            )

        lines.extend([
            "",
            "ФАЙЛЫ НАСТРОЕК",
            "-" * 45,
            ])

        for filename in (
                "game_filter.enabled",
                "youtube_ws.enabled",
                "check_updates.enabled",
        ):

            file = self.zapret / "utils" / filename

            if file.is_file():

                try:

                    content = file.read_text(
                        encoding="utf-8-sig",
                        errors="replace",
                    )[:500].strip()

                    lines.append(
                        f"{filename}: {content}"
                    )

                except OSError as error:

                    lines.append(
                        f"{filename}: {error}"
                    )

            else:

                lines.append(
                    f"{filename}: отсутствует"
                )

        ipset = self.zapret / "lists" / "ipset-all.txt"

        if ipset.is_file():

            try:

                lines.append(
                    f"IPSet: {ipset.stat().st_size:,} байт"
                )

            except OSError:

                pass

        lines.extend([
            "",
            "ПРИМЕЧАНИЕ",
            "-" * 45,
            "Наличие файла не подтверждает его подлинность.",
            "Статус процесса не подтверждает работу сервиса.",
            "Настройки Windows не изменялись.",
            ])

        report = "\n".join(lines)

        self.diag_output.setPlainText(report)

        filename = datetime.now().strftime(
            "system_%Y-%m-%d_%H-%M-%S.txt"
        )

        try:

            (REPORTS / filename).write_text(
                report,
                encoding="utf-8",
            )

            self.log(
                f"Создан системный отчёт: {filename}"
            )

        except OSError as error:

            self.log(
                f"Не удалось сохранить отчёт: {error}"
            )

    # -----------------------------------------------------
    # BACKUPS
    # -----------------------------------------------------

    def backups_page(self):

        page, layout = self.make_page(
            "Резервные копии"
        )

        layout.addWidget(
            self.note(
                "Сохранение BAT-файлов, списков "
                "и параметров конфигурации."
            )
        )

        self.backup_list = QListWidget()

        layout.addWidget(self.backup_list, 1)

        create = self.primary_button(
            "Создать резервную копию",
            self.create_backup,
        )

        open_button = QPushButton(
            "Открыть каталог резервных копий"
        )

        open_button.clicked.connect(
            lambda: self.open_folder(BACKUPS)
        )

        layout.addWidget(create)
        layout.addWidget(open_button)

        return page

    def refresh_backups(self):

        self.backup_list.clear()

        try:

            for directory in sorted(
                    BACKUPS.iterdir(),
                    reverse=True,
            ):

                if (
                        directory.is_dir()
                        and not directory.name.startswith(".")
                ):

                    self.backup_list.addItem(
                        directory.name
                    )

        except OSError as error:

            self.statusBar().showMessage(
                str(error),
                5000,
            )

    def create_backup(self):

        if not (self.zapret / "service.bat").is_file():

            self.show_error(
                "Не найден каталог сборки Zapret."
            )

            return

        name = datetime.now().strftime(
            "%Y-%m-%d_%H-%M-%S-%f"
        )

        temporary = BACKUPS / f".{name}"
        destination = BACKUPS / name

        try:

            temporary.mkdir()

            lists = self.zapret / "lists"

            if lists.is_dir():

                shutil.copytree(
                    lists,
                    temporary / "lists",
                    )

            utils = temporary / "utils"
            utils.mkdir()

            for file in self.zapret.glob("*.bat"):

                if file.is_file():
                    shutil.copy2(file, temporary)

            for file in (
                    self.zapret / "utils"
            ).glob("*.enabled"):

                if file.is_file():
                    shutil.copy2(file, utils)

            temporary.rename(destination)

            self.refresh_backups()

            self.log(
                f"Создана резервная копия: {name}"
            )

            QMessageBox.information(
                self,
                APP_NAME,
                f"Конфигурация сохранена:\n{destination}",
            )

        except (OSError, shutil.Error) as error:

            if temporary.exists():

                shutil.rmtree(
                    temporary,
                    ignore_errors=True,
                )

            self.show_error(error)

    # -----------------------------------------------------
    # LOGS
    # -----------------------------------------------------

    def logs_page(self):

        page, layout = self.make_page(
            "Журнал"
        )

        self.log_output = QPlainTextEdit()
        self.log_output.setReadOnly(True)
        self.log_output.setMaximumBlockCount(2000)

        layout.addWidget(self.log_output, 1)

        open_button = QPushButton(
            "Открыть каталог журналов"
        )

        open_button.clicked.connect(
            lambda: self.open_folder(LOGS)
        )

        layout.addWidget(open_button)

        return page

    def log(self, text):

        logging.info(text)

        timestamp = datetime.now().strftime(
            "%H:%M:%S"
        )

        self.log_output.appendPlainText(
            f"[{timestamp}] {text}"
        )

    # -----------------------------------------------------
    # SETTINGS
    # -----------------------------------------------------

    def settings_page(self):

        page, layout = self.make_page(
            "Настройки"
        )

        layout.addWidget(
            self.note("КАТАЛОГ ZAPRET")
        )

        path_row = QHBoxLayout()

        self.zapret_edit = QLineEdit(
            self.settings["zapret_path"]
        )

        choose = QPushButton("Обзор")

        choose.clicked.connect(
            self.select_zapret_path
        )

        path_row.addWidget(self.zapret_edit, 1)
        path_row.addWidget(choose)

        layout.addLayout(path_row)

        layout.addWidget(
            self.note("СЕТЕВОЙ АДАПТЕР")
        )

        self.adapter_combo = QComboBox()

        adapters = list(
            psutil.net_if_stats().keys()
        )

        self.adapter_combo.addItems(adapters)

        selected = self.settings["adapter"]

        if selected in adapters:

            self.adapter_combo.setCurrentText(
                selected
            )

        layout.addWidget(self.adapter_combo)

        layout.addWidget(
            self.note("ПРОВАЙДЕР")
        )

        self.provider_edit = QLineEdit(
            self.settings["provider"]
        )

        layout.addWidget(self.provider_edit)

        layout.addWidget(
            self.note("СКОРОСТЬ ТАРИФА, МБИТ/С")
        )

        self.tariff_edit = QLineEdit(
            str(self.settings["tariff"])
        )

        layout.addWidget(self.tariff_edit)

        self.tray_checkbox = QCheckBox(
            "Сворачивать приложение в трей при закрытии"
        )

        self.tray_checkbox.setChecked(
            self.settings["close_to_tray"]
        )

        layout.addWidget(self.tray_checkbox)

        save = self.primary_button(
            "Сохранить настройки",
            self.apply_settings,
        )

        layout.addWidget(save)

        open_data = QPushButton(
            "Открыть каталог данных FreeNet"
        )

        open_data.clicked.connect(
            lambda: self.open_folder(DATA)
        )

        layout.addWidget(open_data)

        layout.addWidget(
            self.note(
                f"FreeNet Desktop {VERSION}\n"
                f"Данные: {DATA}\n"
                "Внешняя телеметрия отсутствует."
            )
        )

        layout.addStretch()

        return page

    def select_zapret_path(self):

        directory = QFileDialog.getExistingDirectory(
            self,
            "Выбери папку Zapret",
            self.zapret_edit.text(),
        )

        if directory:

            self.zapret_edit.setText(
                directory
            )

    def apply_settings(self):

        try:

            tariff = int(
                self.tariff_edit.text().strip()
            )

            if not 1 <= tariff <= 100000:

                raise ValueError(
                    "Укажи корректную скорость тарифа."
                )

            path_text = self.zapret_edit.text().strip()

            if not path_text:

                raise ValueError(
                    "Укажи каталог Zapret."
                )

            path = Path(path_text)

            if not (path / "service.bat").is_file():

                raise ValueError(
                    "В выбранной папке отсутствует service.bat."
                )

            adapter = self.adapter_combo.currentText()

            if not adapter:

                raise ValueError(
                    "Выбери сетевой адаптер."
                )

            updated = {
                "zapret_path": str(path),
                "adapter": adapter,
                "close_to_tray": self.tray_checkbox.isChecked(),
                "provider": self.provider_edit.text().strip(),
                "tariff": tariff,
            }

            save_settings(updated)

            self.settings = updated
            self.zapret = path

            self.last_net = None
            self.last_time = time.monotonic()

            self.provider_label.setText(
                self.settings["provider"]
            )

            self.load_profiles()
            self.refresh_torrent()
            self.update_network()

            self.log("Настройки сохранены")

            QMessageBox.information(
                self,
                APP_NAME,
                "Настройки сохранены.",
            )

        except (ValueError, OSError) as error:

            self.show_error(error)

    # -----------------------------------------------------
    # REAL-TIME MONITORING
    # -----------------------------------------------------

    def update_network(self):

        try:

            adapter = self.settings["adapter"]

            now = time.monotonic()

            delta = now - self.last_time

            counters = psutil.net_io_counters(
                pernic=True
            )

            net = counters.get(adapter)

            self.download_speed = 0.0
            self.upload_speed = 0.0

            if (
                    net is not None
                    and self.last_net is not None
                    and delta > 0
            ):

                received = max(
                    0,
                    net.bytes_recv - self.last_net.bytes_recv,
                    )

                sent = max(
                    0,
                    net.bytes_sent - self.last_net.bytes_sent,
                    )

                self.download_speed = received / delta
                self.upload_speed = sent / delta

            self.last_net = net
            self.last_time = now

            stats = psutil.net_if_stats().get(
                adapter
            )

            if net is not None and stats and stats.isup:

                self.set_value(
                    self.adapter_label,
                    f"{stats.speed} Мбит/с"
                    if stats.speed > 0 else "Активен",
                    GREEN,
                )

                self.set_value(
                    self.download_label,
                    f"{self.download_speed * 8 / 1_000_000:.2f} Мбит/с",
                    GREEN,
                )

                self.set_value(
                    self.upload_label,
                    f"{self.upload_speed * 8 / 1_000_000:.2f} Мбит/с",
                    BLUE,
                )

                self.set_value(
                    self.torrent_down,
                    f"{self.download_speed / 1024 ** 2:.2f} МиБ/с",
                    GREEN,
                )

                self.set_value(
                    self.torrent_up,
                    f"{self.upload_speed / 1024 ** 2:.2f} МиБ/с",
                    BLUE,
                )

            else:

                self.set_value(
                    self.adapter_label,
                    "Нет связи",
                    RED,
                )

                for label in (
                        self.download_label,
                        self.upload_label,
                        self.torrent_down,
                        self.torrent_up,
                ):

                    self.set_value(
                        label,
                        "—",
                        MUTED,
                    )

            cpu = psutil.cpu_percent()

            ram = (
                    psutil.Process().memory_info().rss
                    / 1024 ** 2
            )

            self.cpu_label.setText(
                f"CPU системы: {cpu:.1f}%"
            )

            self.ram_label.setText(
                f"RAM FreeNet: {ram:.0f} МБ"
            )

            self.home_description.setText(
                f"{self.settings['provider']}   •   "
                f"{adapter}   •   "
                f"Тариф {self.settings['tariff']} Мбит/с"
            )

        except (psutil.Error, OSError) as error:

            self.statusBar().showMessage(
                str(error),
                3000,
            )

    def update_processes(self):

        try:

            self.process_cache = process_names()

            for name, group in PROCESS_GROUPS.items():

                active = bool(
                    group & self.process_cache
                )

                item = self.process_labels[name]

                item.setText(
                    "Запущен"
                    if active
                    else "Не обнаружен"
                )

                item.setForeground(
                    QColor(
                        GREEN if active else MUTED
                    )
                )

            engine = bool(
                PROCESS_GROUPS["Zapret"]
                & self.process_cache
            )

            self.set_value(
                self.engine_label,
                "Активен" if engine else "Остановлен",
                GREEN if engine else YELLOW,
            )

            state = service_status("zapret")

            self.set_value(
                self.service_label,
                state,
                GREEN if state == "Запущена" else MUTED,
            )

            qbit = bool(
                PROCESS_GROUPS["qBittorrent"]
                & self.process_cache
            )

            self.set_value(
                self.qbit_label,
                "Запущен" if qbit else "Не запущен",
                GREEN if qbit else MUTED,
            )

        except (psutil.Error, OSError) as error:

            self.statusBar().showMessage(
                str(error),
                3000,
            )

    # -----------------------------------------------------
    # TRAY
    # -----------------------------------------------------

    def setup_tray(self):

        self.tray = QSystemTrayIcon(self)

        icon = self.style().standardIcon(
            QStyle.StandardPixmap.SP_ComputerIcon
        )

        self.setWindowIcon(icon)

        self.tray.setIcon(icon)

        self.tray.setToolTip(
            f"FreeNet Desktop {VERSION}"
        )

        self.tray_menu = QMenu(self)

        show_action = QAction(
            "Открыть FreeNet",
            self,
        )

        show_action.triggered.connect(
            self.restore_window
        )

        games_action = QAction(
            "Игровые сервисы",
            self,
        )

        games_action.triggered.connect(
            lambda: self.open_page_from_tray(1)
        )

        torrents_action = QAction(
            "Торренты",
            self,
        )

        torrents_action.triggered.connect(
            lambda: self.open_page_from_tray(5)
        )

        exit_action = QAction(
            "Выход",
            self,
        )

        exit_action.triggered.connect(
            self.exit_app
        )

        self.tray_menu.addAction(show_action)
        self.tray_menu.addSeparator()
        self.tray_menu.addAction(games_action)
        self.tray_menu.addAction(torrents_action)
        self.tray_menu.addSeparator()
        self.tray_menu.addAction(exit_action)

        self.tray.setContextMenu(
            self.tray_menu
        )

        self.tray.activated.connect(
            self.tray_activated
        )

        if QSystemTrayIcon.isSystemTrayAvailable():

            self.tray.show()

    def tray_activated(self, reason):

        if reason == (
                QSystemTrayIcon.ActivationReason.DoubleClick
        ):

            self.restore_window()

    def restore_window(self):

        self.showNormal()
        self.raise_()
        self.activateWindow()

    def open_page_from_tray(self, index):

        self.restore_window()
        self.switch_page(index)

    def exit_app(self):

        if self.worker and self.worker.isRunning():

            self.restore_window()

            QMessageBox.information(
                self,
                APP_NAME,
                "Дождись завершения сетевой проверки.",
            )

            return

        self.allow_exit = True

        self.network_timer.stop()
        self.process_timer.stop()

        self.tray.hide()

        self.log("FreeNet закрыт")

        QApplication.quit()

    def closeEvent(self, event):

        if (
                not self.allow_exit
                and self.settings["close_to_tray"]
                and self.tray.isVisible()
                and QSystemTrayIcon.isSystemTrayAvailable()
        ):

            event.ignore()
            self.hide()

            return

        if self.worker and self.worker.isRunning():

            event.ignore()

            QMessageBox.information(
                self,
                APP_NAME,
                "Дождись завершения сетевой проверки.",
            )

            return

        self.tray.hide()

        event.accept()

    # -----------------------------------------------------
    # UTILS
    # -----------------------------------------------------

    def open_folder(self, path):

        try:

            if not path.is_dir():

                raise FileNotFoundError(
                    f"Каталог не найден: {path}"
                )

            os.startfile(str(path))

        except OSError as error:

            self.show_error(error)

    def show_error(self, error):

        self.log(f"Ошибка: {error}")

        QMessageBox.critical(
            self,
            APP_NAME,
            str(error),
        )


# =========================================================
# START
# =========================================================

if __name__ == "__main__":

    app = QApplication(sys.argv)

    app.setApplicationName(APP_NAME)
    app.setApplicationVersion(VERSION)
    app.setStyle("Fusion")

    try:

        window = FreeNet()
        window.show()

    except Exception as error:

        logging.exception(
            "Ошибка запуска FreeNet"
        )

        QMessageBox.critical(
            None,
            "FreeNet — Ошибка запуска",
            f"{type(error).__name__}: {error}\n\n"
            f"Журнал: {LOGS}",
        )

        sys.exit(1)

    sys.exit(app.exec())