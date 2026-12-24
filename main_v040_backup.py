from __future__ import annotations

import sys
import os
import re
import csv
import json
import time
import math
import socket
import sqlite3
import zipfile
import difflib
import logging
import platform
import subprocess
import statistics
import threading
import shutil

from pathlib import Path
from datetime import datetime
from collections import deque
from concurrent.futures import ThreadPoolExecutor, as_completed

import psutil
import httpx

from PySide6.QtCore import (
    Qt,
    QTimer,
    QThread,
    Signal,
    QPointF,
    QSettings,
    QLockFile,
)

from PySide6.QtGui import (
    QColor,
    QPainter,
    QPen,
    QPainterPath,
    QFont,
    QAction,
    QDesktopServices,
)

from PySide6.QtCore import QUrl

from PySide6.QtWidgets import (
    QApplication,
    QMainWindow,
    QWidget,
    QVBoxLayout,
    QHBoxLayout,
    QGridLayout,
    QLabel,
    QPushButton,
    QListWidget,
    QStackedWidget,
    QFrame,
    QTableWidget,
    QTableWidgetItem,
    QHeaderView,
    QAbstractItemView,
    QComboBox,
    QLineEdit,
    QCheckBox,
    QSpinBox,
    QTextEdit,
    QProgressBar,
    QFileDialog,
    QMessageBox,
    QSystemTrayIcon,
    QMenu,
    QStyle,
    QScrollArea,
    QSplitter,
)


# ============================================================
# APPLICATION
# ============================================================

APP_NAME = "FreeNet Desktop"
VERSION = "0.4.0"
EDITION = "Network Intelligence"

ROOT = Path(
    os.environ.get("LOCALAPPDATA", str(Path.home()))
) / "FreeNet"

LOGS = ROOT / "Logs"
REPORTS = ROOT / "Reports"
BACKUPS = ROOT / "Backups"

for folder in (ROOT, LOGS, REPORTS, BACKUPS):
    folder.mkdir(parents=True, exist_ok=True)

SETTINGS_FILE = ROOT / "settings.json"
DATABASE_FILE = ROOT / "history.sqlite3"

logging.basicConfig(
    filename=LOGS / f"{datetime.now():%Y-%m-%d}.log",
    level=logging.INFO,
    encoding="utf-8",
    format="%(asctime)s | %(levelname)s | %(message)s",
)

DEFAULTS = {
    "adapter": "Автоматически",
    "network_name": "Моя сеть",
    "provider": "",
    "tariff": 800,
    "zapret_path": r"C:\zapret-discord-youtube-2.0.0",
    "close_to_tray": True,
    "ping_enabled": False,
    "ping_target": "1.1.1.1",
    "repeats": 2,
    "game_mode": True,
    "protected": [
        "Steam Store",
        "Steam Community",
        "Steam Workshop",
    ],
}

GREEN = "#51DBA5"
BLUE = "#8191FF"
YELLOW = "#F6C65B"
ORANGE = "#FF985B"
RED = "#FF647E"
PURPLE = "#BA99FF"
MUTED = "#929DB5"


# ============================================================
# SERVICES
# ============================================================

SERVICES = {
    "Игры и лаунчеры": {
        "Steam Store": "https://store.steampowered.com/",
        "Steam Community": "https://steamcommunity.com/",
        "Steam Workshop": "https://steamcommunity.com/workshop/",
        "Steam Support": "https://help.steampowered.com/",
        "EA": "https://www.ea.com/",
        "EA Help": "https://help.ea.com/",
        "EA Account": "https://myaccount.ea.com/",
        "Apex Legends": "https://www.ea.com/games/apex-legends",
        "Ubisoft": "https://www.ubisoft.com/",
        "Ubisoft Connect": "https://ubisoftconnect.com/",
        "Rainbow Six Siege":
            "https://www.ubisoft.com/game/rainbow-six/siege",
        "Warframe": "https://www.warframe.com/",
        "Helldivers 2":
            "https://www.playstation.com/games/helldivers-2/",
        "Arrowhead": "https://www.arrowheadgamestudios.com/",
        "Rockstar": "https://www.rockstargames.com/",
        "Epic Games": "https://store.epicgames.com/",
        "Battle.net": "https://www.battle.net/",
        "Xbox": "https://www.xbox.com/",
        "PlayStation": "https://www.playstation.com/",
        "GOG": "https://www.gog.com/",
        "Riot Games": "https://www.riotgames.com/",
        "NVIDIA": "https://www.nvidia.com/",
        "FACEIT": "https://www.faceit.com/",
    },

    "ИИ-сервисы": {
        "ChatGPT": "https://chatgpt.com/",
        "OpenAI": "https://openai.com/",
        "OpenAI Platform": "https://platform.openai.com/",
        "Gemini": "https://gemini.google.com/",
        "Google AI Studio": "https://aistudio.google.com/",
        "Google AI": "https://ai.google/",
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
        "Vercel v0": "https://v0.dev/",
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
        "Netflix": "https://www.netflix.com/",
    },

    "Мессенджеры": {
        "Telegram": "https://telegram.org/",
        "Telegram Web": "https://web.telegram.org/",
        "Telegram Links": "https://t.me/",
        "Discord": "https://discord.com/",
        "Discord Status": "https://discordstatus.com/",
        "WhatsApp": "https://www.whatsapp.com/",
        "Signal": "https://signal.org/",
    },

    "Социальные сети": {
        "Instagram": "https://www.instagram.com/",
        "Facebook": "https://www.facebook.com/",
        "X": "https://x.com/",
        "Reddit": "https://www.reddit.com/",
        "Pinterest": "https://www.pinterest.com/",
        "LinkedIn": "https://www.linkedin.com/",
    },

    "Контрольные сайты": {
        "Google": "https://www.google.com/",
        "Яндекс": "https://ya.ru/",
        "Microsoft": "https://www.microsoft.com/",
        "GitHub": "https://github.com/",
        "Wikipedia": "https://www.wikipedia.org/",
        "Ubuntu": "https://ubuntu.com/",
    },
}

GAME_PROCESSES = {
    "Apex Legends": {"r5apex.exe", "r5apex_dx12.exe"},
    "Rainbow Six Siege": {
        "rainbowsix.exe",
        "rainbowsix_dx11.exe",
        "rainbowsix_dx12.exe",
    },
    "Helldivers 2": {"helldivers2.exe"},
    "Warframe": {"warframe.x64.exe"},
    "Counter-Strike 2": {"cs2.exe"},
    "Dota 2": {"dota2.exe"},
    "PUBG": {"tslgame.exe"},
    "Fortnite": {"fortniteclient-win64-shipping.exe"},
    "GTA V": {"gta5.exe", "gta5_enhanced.exe"},
    "Valorant": {"valorant-win64-shipping.exe"},
    "Battlefield 2042": {"bf2042.exe"},
    "Minecraft": {"minecraft.windows.exe"},
    "Overwatch": {"overwatch.exe"},
}

APPLICATIONS = {
    "Zapret": {"winws.exe", "winws2.exe"},
    "WARP": {"warp-svc.exe", "cloudflare warp.exe"},
    "Steam": {"steam.exe"},
    "EA App": {"eadesktop.exe", "ealauncher.exe"},
    "Ubisoft Connect": {"upc.exe", "ubisoftconnect.exe"},
    "Epic Games": {"epicgameslauncher.exe"},
    "qBittorrent": {"qbittorrent.exe"},
    "Telegram": {"telegram.exe"},
    "Discord": {"discord.exe", "discordptb.exe", "discordcanary.exe"},
}


# ============================================================
# UTILITIES
# ============================================================

def load_settings():
    result = DEFAULTS.copy()

    if SETTINGS_FILE.exists():
        try:
            data = json.loads(
                SETTINGS_FILE.read_text(encoding="utf-8")
            )
            if isinstance(data, dict):
                result.update(data)
        except Exception:
            logging.exception("Settings loading failed")

    return result


def save_settings(data):
    temporary = SETTINGS_FILE.with_suffix(".tmp")

    temporary.write_text(
        json.dumps(data, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )

    os.replace(temporary, SETTINGS_FILE)


def now_text():
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")


def natural_key(text):
    return [
        int(s) if s.isdigit() else s.lower()
        for s in re.split(r"(\d+)", str(text))
    ]


def read_text_safe(path):
    raw = path.read_bytes()

    for encoding in ("utf-8-sig", "cp1251", "cp866"):
        try:
            return raw.decode(encoding)
        except UnicodeDecodeError:
            continue

    return raw.decode("utf-8", errors="replace")


def format_size(value):
    for unit in ("Б", "КиБ", "МиБ", "ГиБ", "ТиБ"):
        if value < 1024:
            return f"{value:.1f} {unit}"
        value /= 1024

    return f"{value:.1f} ПиБ"


def available_adapters():
    return list(psutil.net_if_stats().keys())


def auto_adapter():
    addresses = psutil.net_if_addrs()
    states = psutil.net_if_stats()

    local_ip = None

    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
            sock.connect(("1.1.1.1", 53))
            local_ip = sock.getsockname()[0]
    except OSError:
        pass

    if local_ip:
        for name, items in addresses.items():
            if any(
                    item.family == socket.AF_INET
                    and item.address == local_ip
                    for item in items
            ):
                return name

    candidates = []

    for name, state in states.items():
        if not state.isup:
            continue

        if "loopback" in name.lower():
            continue

        has_ipv4 = any(
            item.family == socket.AF_INET
            and not item.address.startswith("127.")
            for item in addresses.get(name, [])
        )

        if has_ipv4:
            candidates.append(name)

    return candidates[0] if candidates else ""


def masked_ipv4(value):
    parts = value.split(".")

    if len(parts) == 4:
        return ".".join(parts[:2]) + ".xxx.xxx"

    return "—"


def local_addresses(adapter):
    return [
        item.address
        for item in psutil.net_if_addrs().get(adapter, [])
        if item.family == socket.AF_INET
    ]


def process_names():
    names = set()

    for proc in psutil.process_iter(["name"]):
        try:
            name = proc.info.get("name") or ""
            names.add(name.lower())
        except (psutil.NoSuchProcess, psutil.AccessDenied):
            continue

    return names


def service_status(name):
    if os.name != "nt":
        return "Недоступно"

    try:
        return psutil.win_service_get(name).status()
    except psutil.NoSuchProcess:
        return "Не установлена"
    except Exception:
        return "Неизвестно"


def installed_profile():
    if os.name != "nt":
        return ""

    try:
        import winreg

        key_path = r"SYSTEM\CurrentControlSet\Services\zapret"

        with winreg.OpenKey(
                winreg.HKEY_LOCAL_MACHINE,
                key_path,
        ) as key:
            return str(
                winreg.QueryValueEx(
                    key,
                    "zapret-discord-youtube",
                )[0]
            )

    except Exception:
        return ""


def profiles_in(path):
    if not path or not str(path).strip():
        return []

    folder = Path(path)

    if not folder.is_dir():
        return []

    return sorted(
        [
            file
            for file in folder.glob("general*.bat")
            if file.is_file()
        ],
        key=lambda item: natural_key(item.name),
    )


def get_color(code, milliseconds):
    if code in (403, 429):
        return PURPLE

    if not 200 <= code < 400:
        return RED

    if milliseconds is None:
        return RED

    if milliseconds < 1000:
        return GREEN

    if milliseconds < 3000:
        return YELLOW

    if milliseconds < 8000:
        return ORANGE

    return RED


def quality_text(code, ms):
    if code == 403:
        return "Доступ отклонён"

    if code == 429:
        return "Лимит запросов"

    if not 200 <= code < 400 or ms is None:
        return "Ошибка"

    if ms < 300:
        return "Отлично"

    if ms < 1000:
        return "Хорошо"

    if ms < 3000:
        return "Замедление"

    if ms < 8000:
        return "Медленно"

    return "Критически медленно"


# ============================================================
# DATABASE
# ============================================================

class HistoryDatabase:

    def __init__(self):
        self.db = sqlite3.connect(DATABASE_FILE)

        self.db.execute("""
            CREATE TABLE IF NOT EXISTS runs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                created TEXT NOT NULL,
                network TEXT NOT NULL,
                adapter TEXT NOT NULL,
                profile TEXT NOT NULL,
                category TEXT NOT NULL,
                score REAL NOT NULL,
                results TEXT NOT NULL
            )
        """)

        self.db.commit()

    def add(self, network, adapter, profile, category, score, results):
        cursor = self.db.execute(
            """
            INSERT INTO runs
            (created, network, adapter, profile, category, score, results)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                now_text(),
                network,
                adapter,
                profile,
                category,
                score,
                json.dumps(results, ensure_ascii=False),
            ),
        )

        self.db.commit()
        return cursor.lastrowid

    def rows(self):
        return self.db.execute(
            """
            SELECT id, created, network, adapter, profile,
                   category, score
            FROM runs
            ORDER BY id DESC
            LIMIT 1000
            """
        ).fetchall()

    def get(self, run_id):
        row = self.db.execute(
            "SELECT results FROM runs WHERE id = ?",
            (run_id,),
        ).fetchone()

        return json.loads(row[0]) if row else []

    def close(self):
        self.db.close()


# ============================================================
# HTTP DIAGNOSTICS
# ============================================================

def check_once(url):
    start = time.perf_counter()

    result = {
        "code": 0,
        "ms": None,
        "error": "",
        "protocol": "",
        "redirects": 0,
        "tcp_ms": None,
        "tls_ms": None,
        "headers_ms": None,
    }

    starts = {}
    durations = {}

    def trace(event, info):
        point = time.perf_counter()

        if event.endswith(".started"):
            starts[event.rsplit(".", 1)[0]] = point

        elif event.endswith(".complete"):
            key = event.rsplit(".", 1)[0]

            if key in starts:
                elapsed = (point - starts[key]) * 1000
                durations[key] = durations.get(key, 0) + elapsed

    try:
        timeout = httpx.Timeout(
            connect=5.0,
            read=6.0,
            write=5.0,
            pool=5.0,
        )

        with httpx.Client(
                timeout=timeout,
                follow_redirects=True,
                max_redirects=5,
                trust_env=False,
                headers={
                    "User-Agent": f"FreeNetDesktop/{VERSION}",
                    "Accept": "text/html,*/*",
                },
        ) as client:

            request = client.build_request(
                "GET",
                url,
                extensions={"trace": trace},
            )

            response = client.send(request, stream=True)

            try:
                result["ms"] = round(
                    (time.perf_counter() - start) * 1000
                )

                result["code"] = response.status_code
                result["protocol"] = response.http_version
                result["redirects"] = len(response.history)

                for key, value in durations.items():
                    if key.endswith("connect_tcp"):
                        result["tcp_ms"] = round(value)
                    elif key.endswith("start_tls"):
                        result["tls_ms"] = round(value)
                    elif key.endswith("receive_response_headers"):
                        result["headers_ms"] = round(value)

            finally:
                response.close()

    except httpx.ConnectTimeout:
        result["error"] = "Тайм-аут подключения"

    except httpx.ReadTimeout:
        result["error"] = "Тайм-аут ответа"

    except httpx.TimeoutException:
        result["error"] = "Тайм-аут"

    except httpx.TooManyRedirects:
        result["error"] = "Слишком много переходов"

    except httpx.ConnectError as exc:
        text = str(exc).lower()

        if "certificate" in text or "ssl" in text:
            result["error"] = "Ошибка TLS"

        elif (
                "getaddrinfo" in text
                or "name resolution" in text
                or "11001" in text
        ):
            result["error"] = "Ошибка DNS"

        else:
            result["error"] = "Ошибка подключения"

    except Exception as exc:
        result["error"] = type(exc).__name__

    result["elapsed_ms"] = round(
        (time.perf_counter() - start) * 1000
    )

    return result


def median_field(samples, field):
    values = [
        sample[field]
        for sample in samples
        if sample.get(field) is not None
    ]

    if not values:
        return None

    return round(statistics.median(values))


def check_service(name, url, repeats, cancel):
    samples = []

    for _ in range(repeats):
        if cancel.is_set():
            break

        sample = check_once(url)
        samples.append(sample)

    if not samples:
        return None

    successful = [
        item for item in samples
        if 200 <= item["code"] < 400
    ]

    http_responses = [
        item for item in samples
        if item["code"] > 0
    ]

    representative = (
        successful[-1]
        if successful
        else http_responses[-1]
        if http_responses
        else samples[-1]
    )

    selected = successful or http_responses

    ms = median_field(selected, "ms")
    code = representative["code"]

    success_rate = len(successful) / len(samples)

    quality = quality_text(code, ms)

    if 0 < success_rate < 1:
        quality = "Нестабильно"

    return {
        "name": name,
        "url": url,
        "code": code,
        "ms": ms,
        "status": (
            f"HTTP {code}"
            if code
            else representative["error"]
        ),
        "quality": quality,
        "success_rate": success_rate,
        "attempts": len(samples),
        "protocol": representative["protocol"],
        "redirects": representative["redirects"],
        "tcp_ms": median_field(selected, "tcp_ms"),
        "tls_ms": median_field(selected, "tls_ms"),
        "headers_ms": median_field(selected, "headers_ms"),
        "samples": samples,
    }


def calculate_score(results):
    if not results:
        return 0.0

    scores = []

    for item in results:
        rate = item.get("success_rate", 0)
        ms = item.get("ms")

        if not rate or ms is None:
            scores.append(0)
            continue

        if ms < 300:
            speed = 1.0
        elif ms < 1000:
            speed = 0.9
        elif ms < 3000:
            speed = 0.65
        elif ms < 8000:
            speed = 0.35
        else:
            speed = 0.05

        scores.append(
            100 * rate * (0.65 + 0.35 * speed)
        )

    return round(statistics.mean(scores), 1)


class DiagnosticWorker(QThread):
    result_ready = Signal(object)
    completed = Signal(object)

    def __init__(self, services, repeats):
        super().__init__()

        self.services = services
        self.repeats = repeats
        self.cancel_event = threading.Event()

    def stop(self):
        self.cancel_event.set()

    def run(self):
        results = []

        try:
            with ThreadPoolExecutor(max_workers=5) as executor:
                futures = {
                    executor.submit(
                        check_service,
                        name,
                        url,
                        self.repeats,
                        self.cancel_event,
                    ): name
                    for name, url in self.services.items()
                }

                for future in as_completed(futures):
                    if self.cancel_event.is_set():
                        for task in futures:
                            task.cancel()
                        break

                    try:
                        item = future.result()

                        if item:
                            results.append(item)
                            self.result_ready.emit(item)

                    except Exception:
                        logging.exception("Diagnostic task failed")

        finally:
            self.completed.emit({
                "results": results,
                "cancelled": self.cancel_event.is_set(),
            })


# ============================================================
# PING
# ============================================================

class PingWorker(QThread):
    measured = Signal(object)

    def __init__(self, target):
        super().__init__()
        self.target = target

    def run(self):
        try:
            if not re.fullmatch(
                    r"[A-Za-z0-9][A-Za-z0-9.\-]{0,252}",
                    self.target,
            ):
                self.measured.emit(None)
                return

            result = subprocess.run(
                [
                    "ping.exe",
                    "-4",
                    "-n",
                    "1",
                    "-w",
                    "1000",
                    self.target,
                ],
                capture_output=True,
                timeout=4,
                creationflags=getattr(
                    subprocess,
                    "CREATE_NO_WINDOW",
                    0,
                ),
            )

            raw = result.stdout.decode(
                "cp866",
                errors="ignore",
            )

            if result.returncode != 0 or "TTL=" not in raw.upper():
                self.measured.emit(None)
                return

            reply_line = next(
                (
                    line
                    for line in raw.splitlines()
                    if "TTL=" in line.upper()
                ),
                "",
            )

            before_ttl = re.split(
                r"TTL=",
                reply_line,
                flags=re.IGNORECASE,
            )[0]

            matches = re.findall(
                r"([=<])\s*(\d+)",
                before_ttl,
            )

            if matches:
                operator, value = matches[-1]
                number = 0.5 if operator == "<" else float(value)
                self.measured.emit(number)
            else:
                self.measured.emit(None)

        except Exception:
            self.measured.emit(None)


# ============================================================
# WARP STATUS
# ============================================================

class WarpWorker(QThread):
    detected = Signal(str)

    def run(self):
        candidates = [
            shutil.which("warp-cli.exe"),
            str(
                Path(
                    os.environ.get("ProgramFiles", r"C:\Program Files")
                )
                / "Cloudflare"
                / "Cloudflare WARP"
                / "warp-cli.exe"
            ),
        ]

        cli = next(
            (
                item for item in candidates
                if item and Path(item).is_file()
            ),
            None,
        )

        if not cli:
            self.detected.emit("CLI не найден")
            return

        try:
            result = subprocess.run(
                [cli, "status"],
                capture_output=True,
                timeout=4,
                creationflags=getattr(
                    subprocess,
                    "CREATE_NO_WINDOW",
                    0,
                ),
            )

            text = result.stdout.decode(
                "utf-8",
                errors="replace",
            ).lower()

            if "disconnected" in text:
                status = "Отключён"
            elif "connecting" in text:
                status = "Подключается"
            elif re.search(r"\bconnected\b", text):
                status = "Подключён"
            else:
                status = "Не определён"

            self.detected.emit(status)

        except Exception:
            self.detected.emit("CLI недоступен")


# ============================================================
# INTERFACE COMPONENTS
# ============================================================

STYLE = """
QWidget {
    background: #10131B;
    color: #E7EAF4;
    font-family: "Segoe UI";
    font-size: 10pt;
}

QFrame#Sidebar {
    background: #151925;
    border-right: 1px solid #252C40;
}

QFrame#Card {
    background: #191F2D;
    border: 1px solid #293145;
    border-radius: 12px;
}

QFrame#Card QLabel {
    background: transparent;
    border: none;
}

QLabel#Title {
    font-size: 21pt;
    font-weight: 700;
}

QLabel#Subtitle {
    color: #929DB5;
    font-size: 10pt;
}

QLabel#Metric {
    font-size: 17pt;
    font-weight: 700;
}

QLabel#Section {
    font-size: 13pt;
    font-weight: 600;
}

QLabel#Logo {
    font-size: 21pt;
    color: #8997FF;
    font-weight: 800;
    background: transparent;
}

QListWidget {
    background: transparent;
    border: none;
    outline: none;
}

QListWidget::item {
    color: #ADB7CF;
    min-height: 34px;
    padding: 2px 10px;
    margin: 2px 4px;
    border-radius: 7px;
}

QListWidget::item:hover {
    background: #252D42;
    color: white;
}

QListWidget::item:selected {
    background: #343D70;
    color: #F1F2FF;
    font-weight: 600;
}

QPushButton {
    background: #6573DC;
    color: white;
    border: none;
    border-radius: 8px;
    padding: 9px 15px;
    font-weight: 600;
}

QPushButton:hover {
    background: #7886ED;
}

QPushButton:pressed {
    background: #535FC5;
}

QPushButton:disabled {
    background: #2A3145;
    color: #707B98;
}

QPushButton#Secondary {
    background: #252E42;
    color: #CBD3EB;
    border: 1px solid #35415E;
}

QPushButton#Secondary:hover {
    background: #35415E;
}

QPushButton#Danger {
    background: #713849;
    color: #FFD6DE;
}

QTableWidget {
    background: #171D2A;
    alternate-background-color: #1B2231;
    border: 1px solid #293145;
    border-radius: 8px;
    gridline-color: #252D40;
    selection-background-color: #364476;
    selection-color: white;
    outline: none;
}

QTableWidget::item {
    padding: 5px;
}

QHeaderView::section {
    background: #222A3E;
    color: #BFC9E3;
    border: none;
    padding: 9px;
    font-weight: 600;
}

QTextEdit, QLineEdit, QComboBox, QSpinBox {
    background: #191F2D;
    color: #E5E9F7;
    border: 1px solid #303A52;
    border-radius: 7px;
    padding: 8px;
    selection-background-color: #4958A5;
}

QComboBox QAbstractItemView {
    background: #20283B;
    color: white;
    selection-background-color: #46548C;
}

QTextEdit:focus, QLineEdit:focus, QComboBox:focus {
    border: 1px solid #7D8CEE;
}

QCheckBox {
    spacing: 9px;
    padding: 5px;
}

QProgressBar {
    background: #232B3E;
    border: none;
    border-radius: 5px;
    height: 16px;
    text-align: center;
    color: white;
}

QProgressBar::chunk {
    background: #687AE7;
    border-radius: 5px;
}

QScrollArea {
    border: none;
    background: transparent;
}

QScrollBar:vertical {
    width: 9px;
    background: #151A26;
}

QScrollBar::handle:vertical {
    background: #38435F;
    min-height: 25px;
    border-radius: 4px;
}

QScrollBar::add-line:vertical,
QScrollBar::sub-line:vertical {
    height: 0;
}

QMenu {
    background: #1E2536;
    border: 1px solid #34405B;
}

QMenu::item {
    padding: 8px 20px;
}

QMenu::item:selected {
    background: #3A487A;
}

QToolTip {
    background: #242D42;
    color: white;
    border: 1px solid #46547A;
    padding: 5px;
}
"""


def label(text, kind=""):
    item = QLabel(text)

    if kind:
        item.setObjectName(kind)

    item.setWordWrap(True)
    item.setTextFormat(Qt.TextFormat.PlainText)

    return item


def button(text, callback, secondary=False):
    item = QPushButton(text)

    if secondary:
        item.setObjectName("Secondary")

    item.clicked.connect(callback)

    return item


def table(headers):
    item = QTableWidget(0, len(headers))

    item.setHorizontalHeaderLabels(headers)
    item.setAlternatingRowColors(True)
    item.verticalHeader().setVisible(False)
    item.verticalHeader().setDefaultSectionSize(37)

    item.setEditTriggers(
        QAbstractItemView.EditTrigger.NoEditTriggers
    )

    item.setSelectionBehavior(
        QAbstractItemView.SelectionBehavior.SelectRows
    )

    item.setSelectionMode(
        QAbstractItemView.SelectionMode.SingleSelection
    )

    item.horizontalHeader().setStretchLastSection(True)

    item.horizontalHeader().setSectionResizeMode(
        QHeaderView.ResizeMode.Interactive
    )

    item.setShowGrid(False)

    return item


def set_row(widget, row, values, colors=None):
    if row >= widget.rowCount():
        widget.setRowCount(row + 1)

    for column, value in enumerate(values):
        cell = QTableWidgetItem(str(value))

        if colors and column in colors:
            cell.setForeground(QColor(colors[column]))

        widget.setItem(row, column, cell)


class MetricCard(QFrame):

    def __init__(self, title, value="—", hint=""):
        super().__init__()

        self.setObjectName("Card")
        self.setMinimumHeight(113)

        layout = QVBoxLayout(self)
        layout.setContentsMargins(15, 12, 15, 12)

        self.title = label(title, "Subtitle")
        self.value = label(value, "Metric")
        self.hint = label(hint, "Subtitle")

        layout.addWidget(self.title)
        layout.addWidget(self.value)
        layout.addWidget(self.hint)

    def update_value(self, value, hint=None, color=None):
        self.value.setText(str(value))

        if hint is not None:
            self.hint.setText(str(hint))

        if color:
            self.value.setStyleSheet(
                f"color: {color}; background: transparent;"
            )


class TrafficGraph(QWidget):

    def __init__(self):
        super().__init__()

        self.setMinimumHeight(176)

        self.download = deque(maxlen=120)
        self.upload = deque(maxlen=120)

    def append(self, download, upload):
        self.download.append(max(download, 0))
        self.upload.append(max(upload, 0))

        self.update()

    def clear(self):
        self.download.clear()
        self.upload.clear()
        self.update()

    def paintEvent(self, event):
        painter = QPainter(self)

        painter.setRenderHint(
            QPainter.RenderHint.Antialiasing
        )

        painter.fillRect(
            self.rect(),
            QColor("#191F2D"),
        )

        width = self.width()
        height = self.height()

        left = 60
        right = 18
        top = 30
        bottom = 24

        area_w = max(1, width - left - right)
        area_h = max(1, height - top - bottom)

        peak = max(
            [1.0] + list(self.download) + list(self.upload)
        )

        maximum = max(5, math.ceil(peak * 1.15))

        painter.setFont(QFont("Segoe UI", 8))

        for i in range(5):
            y = top + area_h * i / 4
            number = maximum * (1 - i / 4)

            painter.setPen(QPen(QColor("#2C354B"), 1))

            painter.drawLine(
                QPointF(left, y),
                QPointF(width - right, y),
            )

            painter.setPen(QColor(MUTED))

            painter.drawText(
                5,
                int(y + 4),
                f"{number:.1f}",
            )

        painter.setPen(QColor(GREEN))
        painter.drawText(left, 18, "Загрузка")

        painter.setPen(QColor(BLUE))
        painter.drawText(left + 105, 18, "Отдача")

        painter.setPen(QColor(MUTED))
        painter.drawText(
            max(left + 200, width - 110),
            18,
            "Мбит/с",
        )

        for source, color in (
                (self.download, GREEN),
                (self.upload, BLUE),
        ):
            if len(source) < 2:
                continue

            path = QPainterPath()
            values = list(source)

            for index, value in enumerate(values):
                x = left + (
                        (120 - len(values) + index)
                        / 119
                        * area_w
                )

                y = top + area_h * (
                        1 - min(value / maximum, 1)
                )

                if index == 0:
                    path.moveTo(x, y)
                else:
                    path.lineTo(x, y)

            painter.setPen(QPen(QColor(color), 2.3))
            painter.drawPath(path)

        painter.setPen(QColor(MUTED))

        painter.drawText(
            left,
            height - 6,
            "Последние 120 измерений",
            )

        painter.end()


# ============================================================
# MAIN WINDOW
# ============================================================

class FreeNet(QMainWindow):

    def __init__(self):
        super().__init__()

        self.settings = load_settings()
        self.database = HistoryDatabase()

        self.worker = None
        self.ping_worker = None
        self.warp_worker = None

        self.current_adapter = ""
        self.last_counter = None
        self.last_counter_time = 0.0

        self.ping_samples = deque(maxlen=60)
        self.active_games = []
        self.processes = set()
        self.warp_status = "Проверка..."
        self.current_results = []
        self.current_context = {}
        self.closing = False

        self.setWindowTitle(
            f"{APP_NAME} {VERSION} — {EDITION}"
        )

        self.resize(1260, 820)
        self.setMinimumSize(940, 620)

        self.setWindowIcon(
            self.style().standardIcon(
                QStyle.StandardPixmap.SP_ComputerIcon
            )
        )

        self.build_ui()
        self.create_tray()

        self.refresh_profiles()
        self.refresh_history()
        self.refresh_processes()
        self.update_traffic()
        self.update_system_info()
        self.check_warp()

        self.traffic_timer = QTimer(self)
        self.traffic_timer.timeout.connect(self.update_traffic)
        self.traffic_timer.start(1000)

        self.process_timer = QTimer(self)
        self.process_timer.timeout.connect(self.refresh_processes)
        self.process_timer.start(4000)

        self.ping_timer = QTimer(self)
        self.ping_timer.timeout.connect(self.start_ping)
        self.ping_timer.start(3000)

        self.warp_timer = QTimer(self)
        self.warp_timer.timeout.connect(self.check_warp)
        self.warp_timer.start(30000)

        self.log(
            f"FreeNet Desktop {VERSION} успешно запущен"
        )

    # --------------------------------------------------------
    # Interface
    # --------------------------------------------------------

    def build_ui(self):
        central = QWidget()

        self.setCentralWidget(central)

        root = QHBoxLayout(central)
        root.setContentsMargins(0, 0, 0, 0)
        root.setSpacing(0)

        sidebar = QFrame()
        sidebar.setObjectName("Sidebar")
        sidebar.setFixedWidth(224)

        sidebar_layout = QVBoxLayout(sidebar)
        sidebar_layout.setContentsMargins(12, 20, 12, 15)

        sidebar_layout.addWidget(label("FreeNet", "Logo"))

        sidebar_layout.addWidget(
            label("NETWORK INTELLIGENCE", "Subtitle")
        )

        sidebar_layout.addSpacing(14)

        self.navigation = QListWidget()

        sidebar_layout.addWidget(self.navigation, 1)

        sidebar_layout.addWidget(
            label(f"Desktop v{VERSION}", "Subtitle")
        )

        self.sidebar_status = label(
            "Инициализация...",
            "Subtitle",
        )

        sidebar_layout.addWidget(self.sidebar_status)

        self.stack = QStackedWidget()

        root.addWidget(sidebar)
        root.addWidget(self.stack, 1)

        self.pages = {}

        self.add_page("Главная", self.home_page())
        self.add_page("Мониторинг сети", self.network_page())
        self.add_page("Проверка сервисов", self.diagnostic_page())
        self.add_page("Smart Strategy", self.strategy_page())
        self.add_page("Профили Zapret", self.profile_page())
        self.add_page("Игровой режим", self.gaming_page())
        self.add_page("Торренты", self.torrent_page())
        self.add_page("История", self.history_page())
        self.add_page("Сравнение", self.compare_page())
        self.add_page("Система", self.system_page())
        self.add_page("Резервные копии", self.backup_page())
        self.add_page("Журнал", self.log_page())
        self.add_page("Настройки", self.settings_page())

        self.navigation.currentRowChanged.connect(
            self.stack.setCurrentIndex
        )

        self.navigation.setCurrentRow(0)

    def add_page(self, name, widget):
        index = self.stack.count()

        self.pages[name] = index

        self.navigation.addItem(name)

        scroll = QScrollArea()
        scroll.setWidgetResizable(True)
        scroll.setWidget(widget)

        self.stack.addWidget(scroll)

    def go(self, page):
        self.navigation.setCurrentRow(self.pages[page])

    def page(self, title, subtitle):
        widget = QWidget()

        layout = QVBoxLayout(widget)
        layout.setContentsMargins(24, 21, 24, 24)
        layout.setSpacing(13)

        layout.addWidget(label(title, "Title"))
        layout.addWidget(label(subtitle, "Subtitle"))

        return widget, layout

    def home_page(self):
        widget, layout = self.page(
            "Главная",
            "Состояние подключения и локальных сетевых компонентов",
        )

        grid = QGridLayout()

        self.download_card = MetricCard("Загрузка")
        self.upload_card = MetricCard("Отдача")
        self.ping_card = MetricCard("Пинг")
        self.adapter_card = MetricCard("Подключение")
        self.zapret_card = MetricCard("Zapret")
        self.warp_card = MetricCard("Cloudflare WARP")

        cards = [
            self.download_card,
            self.upload_card,
            self.ping_card,
            self.adapter_card,
            self.zapret_card,
            self.warp_card,
        ]

        for index, card in enumerate(cards):
            grid.addWidget(card, index // 3, index % 3)

        layout.addLayout(grid)

        layout.addWidget(
            label("Сетевая активность", "Section")
        )

        self.home_graph = TrafficGraph()
        layout.addWidget(self.home_graph)

        self.home_game = label(
            "Игровой режим: ожидание",
            "Subtitle",
        )

        self.home_resources = label("", "Subtitle")

        layout.addWidget(self.home_game)
        layout.addWidget(self.home_resources)

        actions = QHBoxLayout()

        actions.addWidget(
            button(
                "Проверить сервисы",
                lambda: self.go("Проверка сервисов"),
            )
        )

        actions.addWidget(
            button(
                "Smart Strategy",
                lambda: self.go("Smart Strategy"),
                True,
            )
        )

        actions.addWidget(
            button(
                "Мониторинг",
                lambda: self.go("Мониторинг сети"),
                True,
            )
        )

        layout.addLayout(actions)
        layout.addStretch()

        return widget

    def network_page(self):
        widget, layout = self.page(
            "Мониторинг сети",
            "Текущая нагрузка адаптера и качество ICMP-соединения",
        )

        row = QHBoxLayout()

        self.network_adapter = MetricCard("Адаптер")
        self.network_jitter = MetricCard("Джиттер")
        self.network_loss = MetricCard("Потери")

        row.addWidget(self.network_adapter)
        row.addWidget(self.network_jitter)
        row.addWidget(self.network_loss)

        layout.addLayout(row)

        self.network_graph = TrafficGraph()
        self.network_graph.setMinimumHeight(225)

        layout.addWidget(self.network_graph)

        self.network_details = QTextEdit()
        self.network_details.setReadOnly(True)
        self.network_details.setMinimumHeight(155)

        layout.addWidget(self.network_details)

        self.ping_toggle = QCheckBox(
            "Включить периодическое измерение пинга"
        )

        self.ping_toggle.setChecked(
            bool(self.settings.get("ping_enabled", False))
        )

        self.ping_toggle.toggled.connect(
            self.toggle_ping
        )

        layout.addWidget(self.ping_toggle)

        layout.addWidget(
            label(
                "ICMP-пинг не равен задержке конкретного игрового "
                "сервера. Измерения выполняются по системному маршруту.",
                "Subtitle",
            )
        )

        layout.addStretch()

        return widget

    def diagnostic_page(self):
        widget, layout = self.page(
            "Проверка сервисов",
            "HTTPS-диагностика с повторными измерениями",
        )

        row = QHBoxLayout()

        self.category = QComboBox()
        self.category.addItems(list(SERVICES))
        self.category.addItem("Все категории")

        self.mode = QComboBox()
        self.mode.setEditable(True)

        self.mode.addItems([
            "Без дополнительных программ",
            "Текущая конфигурация",
            "ALT14",
            "ALT14 + WARP",
        ])

        self.mode.setCurrentIndex(1)

        row.addWidget(self.category, 2)
        row.addWidget(self.mode, 2)

        self.start_button = button(
            "Начать",
            self.start_diagnostics,
        )

        self.stop_button = button(
            "Остановить",
            self.stop_diagnostics,
            True,
        )

        self.stop_button.setEnabled(False)

        row.addWidget(self.start_button)
        row.addWidget(self.stop_button)

        layout.addLayout(row)

        self.progress = QProgressBar()
        self.progress.setRange(0, 100)
        self.progress.setValue(0)

        layout.addWidget(self.progress)

        self.diagnostic_summary = label(
            "Выберите категорию и укажите фактическую конфигурацию.",
            "Subtitle",
        )

        layout.addWidget(self.diagnostic_summary)

        self.diagnostic_table = table([
            "Сервис",
            "Состояние",
            "Время",
            "Успех",
            "Качество",
            "TLS",
            "Переходы",
        ])

        self.diagnostic_table.setMinimumHeight(345)

        for index, width in enumerate(
                [165, 175, 95, 75, 178, 85, 90]
        ):
            self.diagnostic_table.setColumnWidth(index, width)

        self.diagnostic_table.cellDoubleClicked.connect(
            self.show_result
        )

        layout.addWidget(self.diagnostic_table, 1)

        row = QHBoxLayout()

        row.addWidget(
            button(
                "Экспорт CSV",
                self.export_csv,
                True,
            )
        )

        row.addWidget(
            button(
                "Экспорт JSON",
                self.export_json,
                True,
            )
        )

        row.addStretch()

        layout.addLayout(row)

        layout.addWidget(
            label(
                "Двойной клик по результату — подробности. "
                "Проверяются публичные веб-страницы, а не авторизация, "
                "игровые серверы или голосовые соединения.",
                "Subtitle",
            )
        )

        return widget

    def strategy_page(self):
        widget, layout = self.page(
            "Smart Strategy",
            "Сравнение конфигураций на основе сохранённых проверок",
        )

        row = QHBoxLayout()

        self.strategy_profiles = MetricCard("Профилей найдено")
        self.strategy_current = MetricCard("Запись службы")
        self.strategy_best = MetricCard("Лучшая оценка")

        row.addWidget(self.strategy_profiles)
        row.addWidget(self.strategy_current)
        row.addWidget(self.strategy_best)

        layout.addLayout(row)

        self.strategy_category = QComboBox()
        self.strategy_category.addItems(list(SERVICES))
        self.strategy_category.addItem("Все категории")

        layout.addWidget(self.strategy_category)

        self.strategy_table = table([
            "Конфигурация",
            "Проверок",
            "Оценка",
            "Успешность",
            "Медиана",
        ])

        self.strategy_table.setMinimumHeight(265)
        self.strategy_table.setColumnWidth(0, 220)

        layout.addWidget(self.strategy_table)

        actions = QHBoxLayout()

        actions.addWidget(
            button(
                "Обновить рейтинг",
                self.refresh_strategy,
            )
        )

        actions.addWidget(
            button(
                "Новая проверка",
                lambda: self.go("Проверка сервисов"),
                True,
            )
        )

        actions.addWidget(
            button(
                "Анализ профилей",
                lambda: self.go("Профили Zapret"),
                True,
            )
        )

        layout.addLayout(actions)

        self.strategy_info = label(
            "Для сравнения выполните проверки с разными метками.",
            "Subtitle",
        )

        layout.addWidget(self.strategy_info)

        layout.addWidget(
            label(
                "Рейтинг учитывает только текущую именованную сеть "
                "и выбранную категорию. Метка конфигурации задаётся "
                "пользователем. BAT-файлы автоматически не выполняются.",
                "Subtitle",
            )
        )

        self.strategy_category.currentTextChanged.connect(
            self.refresh_strategy
        )

        layout.addStretch()

        return widget

    def profile_page(self):
        widget, layout = self.page(
            "Профили Zapret",
            "Просмотр локальной сборки и сравнение содержимого BAT-файлов",
        )

        self.profile_path_label = label("", "Subtitle")
        layout.addWidget(self.profile_path_label)

        row = QHBoxLayout()

        self.profile_a = QComboBox()
        self.profile_b = QComboBox()

        row.addWidget(self.profile_a, 1)
        row.addWidget(self.profile_b, 1)

        row.addWidget(
            button(
                "Сравнить",
                self.compare_profiles,
            )
        )

        layout.addLayout(row)

        actions = QHBoxLayout()

        actions.addWidget(
            button(
                "Обновить",
                self.refresh_profiles,
                True,
            )
        )

        actions.addWidget(
            button(
                "Информация о профиле",
                self.inspect_profile,
                True,
            )
        )

        actions.addWidget(
            button(
                "Открыть папку",
                self.open_zapret_folder,
                True,
            )
        )

        layout.addLayout(actions)

        self.profile_output = QTextEdit()
        self.profile_output.setReadOnly(True)

        self.profile_output.setFont(
            QFont("Consolas", 10)
        )

        self.profile_output.setMinimumHeight(360)

        layout.addWidget(self.profile_output)

        layout.addWidget(
            label(
                "Сравнение выполняется как анализ текста. "
                "Команды и аргументы из файлов не исполняются.",
                "Subtitle",
            )
        )

        return widget

    def gaming_page(self):
        widget, layout = self.page(
            "Игровой режим",
            "Обнаружение игровых процессов без вмешательства в игры",
        )

        self.game_card = MetricCard(
            "Состояние",
            "Ожидание игры",
        )

        layout.addWidget(self.game_card)

        self.game_toggle = QCheckBox(
            "Не начинать тяжёлые проверки во время игры"
        )

        self.game_toggle.setChecked(
            bool(self.settings.get("game_mode", True))
        )

        self.game_toggle.toggled.connect(
            self.toggle_game_mode
        )

        layout.addWidget(self.game_toggle)

        self.game_table = table([
            "Игра / приложение",
            "Состояние",
            "Тип",
        ])

        self.game_table.setMinimumHeight(340)
        self.game_table.setColumnWidth(0, 270)
        self.game_table.setColumnWidth(1, 170)

        layout.addWidget(self.game_table)

        layout.addWidget(
            label(
                "FreeNet не изменяет процессы игр, античиты, "
                "приоритеты CPU или системный реестр.",
                "Subtitle",
            )
        )

        return widget

    def torrent_page(self):
        widget, layout = self.page(
            "Торренты",
            "Локальная диагностика процесса qBittorrent",
        )

        row = QHBoxLayout()

        self.qbit_status = MetricCard("qBittorrent")
        self.qbit_memory = MetricCard("Оперативная память")
        self.qbit_io = MetricCard("Записано процессом")

        row.addWidget(self.qbit_status)
        row.addWidget(self.qbit_memory)
        row.addWidget(self.qbit_io)

        layout.addLayout(row)

        self.qbit_info = QTextEdit()
        self.qbit_info.setReadOnly(True)
        self.qbit_info.setMinimumHeight(225)

        layout.addWidget(self.qbit_info)

        layout.addWidget(
            button(
                "Обновить информацию",
                self.update_qbit,
                True,
            )
        )

        layout.addWidget(
            label(
                "Счётчики ввода-вывода процесса не являются скоростью "
                "торрентов. Web API и управление загрузками пока не "
                "подключены. Общий трафик доступен в мониторинге.",
                "Subtitle",
            )
        )

        layout.addStretch()

        return widget

    def history_page(self):
        widget, layout = self.page(
            "История",
            "Результаты завершённых проверок сохраняются локально",
        )

        self.history_table = table([
            "ID",
            "Дата",
            "Сеть",
            "Конфигурация",
            "Категория",
            "Оценка",
        ])

        self.history_table.setMinimumHeight(370)

        for index, width in enumerate(
                [52, 165, 140, 170, 175, 80]
        ):
            self.history_table.setColumnWidth(index, width)

        layout.addWidget(self.history_table)

        row = QHBoxLayout()

        row.addWidget(
            button(
                "Открыть результат",
                self.load_history_result,
            )
        )

        row.addWidget(
            button(
                "Сравнить проверки",
                lambda: self.go("Сравнение"),
                True,
            )
        )

        row.addWidget(
            button(
                "Обновить",
                self.refresh_history,
                True,
            )
        )

        layout.addLayout(row)

        return widget

    def compare_page(self):
        widget, layout = self.page(
            "Сравнение",
            "Сопоставление двух сохранённых измерений",
        )

        self.compare_a = QComboBox()
        self.compare_b = QComboBox()

        layout.addWidget(self.compare_a)
        layout.addWidget(self.compare_b)

        layout.addWidget(
            button(
                "Сравнить результаты",
                self.compare_runs,
            )
        )

        self.compare_summary = label(
            "Выберите две проверки",
            "Subtitle",
        )

        layout.addWidget(self.compare_summary)

        self.compare_table = table([
            "Сервис",
            "Проверка A",
            "Проверка B",
            "Изменение",
            "Результат",
        ])

        self.compare_table.setColumnWidth(0, 190)
        self.compare_table.setColumnWidth(1, 145)
        self.compare_table.setColumnWidth(2, 145)
        self.compare_table.setColumnWidth(3, 125)
        self.compare_table.setMinimumHeight(315)

        layout.addWidget(self.compare_table)

        return widget

    def system_page(self):
        widget, layout = self.page(
            "Системная диагностика",
            "Локальные компоненты, адаптеры и состояние служб",
        )

        self.system_info = QTextEdit()
        self.system_info.setReadOnly(True)
        self.system_info.setFont(QFont("Consolas", 10))
        self.system_info.setMinimumHeight(420)

        layout.addWidget(self.system_info)

        row = QHBoxLayout()

        row.addWidget(
            button("Обновить", self.update_system_info)
        )

        row.addWidget(
            button(
                "Сохранить отчёт",
                self.save_system_report,
                True,
            )
        )

        layout.addLayout(row)

        return widget

    def backup_page(self):
        widget, layout = self.page(
            "Резервные копии",
            "Сохранение настроек FreeNet и текстовых файлов Zapret",
        )

        self.backup_info = QTextEdit()
        self.backup_info.setReadOnly(True)
        self.backup_info.setMinimumHeight(270)

        layout.addWidget(self.backup_info)

        layout.addWidget(
            button(
                "Создать резервную копию",
                self.create_backup,
            )
        )

        layout.addWidget(
            button(
                "Открыть папку резервных копий",
                lambda: self.open_folder(BACKUPS),
                True,
            )
        )

        layout.addWidget(
            label(
                "Исполняемые файлы, драйверы и системный реестр "
                "в резервную копию не включаются. "
                "Автоматическое восстановление не выполняется.",
                "Subtitle",
            )
        )

        self.update_backup_list()

        layout.addStretch()

        return widget

    def log_page(self):
        widget, layout = self.page(
            "Журнал",
            "Локальные события текущего сеанса",
        )

        self.log_output = QTextEdit()
        self.log_output.setReadOnly(True)
        self.log_output.setFont(QFont("Consolas", 10))
        self.log_output.setMinimumHeight(410)

        layout.addWidget(self.log_output)

        row = QHBoxLayout()

        row.addWidget(
            button(
                "Открыть папку журналов",
                lambda: self.open_folder(LOGS),
                True,
            )
        )

        row.addWidget(
            button(
                "Очистить окно",
                self.log_output.clear,
                True,
            )
        )

        layout.addLayout(row)

        return widget

    def settings_page(self):
        widget, layout = self.page(
            "Настройки",
            "Параметры приложения сохраняются только на этом устройстве",
        )

        layout.addWidget(label("Сеть", "Section"))

        grid = QGridLayout()
        grid.setVerticalSpacing(10)

        self.adapter_select = QComboBox()
        self.adapter_select.addItem("Автоматически")
        self.adapter_select.addItems(available_adapters())

        selected = self.settings.get(
            "adapter", "Автоматически"
        )

        if self.adapter_select.findText(selected) >= 0:
            self.adapter_select.setCurrentText(selected)

        self.network_name = QLineEdit(
            str(self.settings.get("network_name", "Моя сеть"))
        )

        self.provider = QLineEdit(
            str(self.settings.get("provider", ""))
        )

        self.tariff = QSpinBox()
        self.tariff.setRange(0, 100000)
        self.tariff.setSuffix(" Мбит/с")
        self.tariff.setValue(
            int(self.settings.get("tariff", 800))
        )

        self.ping_target = QLineEdit(
            str(self.settings.get("ping_target", "1.1.1.1"))
        )

        self.repeats = QSpinBox()
        self.repeats.setRange(1, 5)
        self.repeats.setValue(
            int(self.settings.get("repeats", 2))
        )

        fields = [
            ("Сетевой адаптер", self.adapter_select),
            ("Название сети", self.network_name),
            ("Провайдер", self.provider),
            ("Номинальный тариф", self.tariff),
            ("Адрес для пинга", self.ping_target),
            ("Повторений проверки", self.repeats),
        ]

        for row, (text, field) in enumerate(fields):
            grid.addWidget(label(text), row, 0)
            grid.addWidget(field, row, 1)

        grid.setColumnStretch(1, 1)

        layout.addLayout(grid)

        layout.addWidget(label("Zapret", "Section"))

        row = QHBoxLayout()

        self.zapret_path = QLineEdit(
            str(self.settings.get("zapret_path", ""))
        )

        row.addWidget(self.zapret_path, 1)

        row.addWidget(
            button(
                "Выбрать папку",
                self.select_zapret_folder,
                True,
            )
        )

        layout.addLayout(row)

        self.tray_check = QCheckBox(
            "Сворачивать приложение в системный трей при закрытии"
        )

        self.tray_check.setChecked(
            bool(self.settings.get("close_to_tray", True))
        )

        layout.addWidget(self.tray_check)

        layout.addWidget(
            label(
                "Защищённые сервисы при сравнении",
                "Section",
            )
        )

        self.protected_edit = QLineEdit(
            ", ".join(
                self.settings.get(
                    "protected",
                    DEFAULTS["protected"],
                )
            )
        )

        layout.addWidget(self.protected_edit)

        layout.addWidget(
            label(
                "Укажите точные названия сервисов через запятую. "
                "Ухудшения будут выделены в разделе сравнения.",
                "Subtitle",
            )
        )

        layout.addWidget(
            button(
                "Сохранить настройки",
                self.apply_settings,
            )
        )

        layout.addStretch()

        return widget

    # --------------------------------------------------------
    # Monitoring
    # --------------------------------------------------------

    def resolve_adapter(self):
        selected = self.settings.get(
            "adapter", "Автоматически"
        )

        states = psutil.net_if_stats()

        if (
                selected != "Автоматически"
                and selected in states
                and states[selected].isup
        ):
            return selected

        return auto_adapter()

    def update_traffic(self):
        try:
            adapter = self.resolve_adapter()

            if adapter != self.current_adapter:
                self.current_adapter = adapter
                self.last_counter = None

                self.home_graph.clear()
                self.network_graph.clear()
                self.ping_samples.clear()

            counters = psutil.net_io_counters(
                pernic=True
            ).get(adapter)

            current_time = time.monotonic()

            down = 0.0
            up = 0.0

            if counters and self.last_counter:
                elapsed = max(
                    0.1,
                    current_time - self.last_counter_time,
                    )

                down = max(
                    0,
                    counters.bytes_recv
                    - self.last_counter.bytes_recv,
                    ) * 8 / elapsed / 1_000_000

                up = max(
                    0,
                    counters.bytes_sent
                    - self.last_counter.bytes_sent,
                    ) * 8 / elapsed / 1_000_000

            self.last_counter = counters
            self.last_counter_time = current_time

            self.download_card.update_value(
                f"{down:.2f} Мбит/с",
                f"{down / 8.388608:.2f} МиБ/с",
                GREEN,
            )

            self.upload_card.update_value(
                f"{up:.2f} Мбит/с",
                f"{up / 8.388608:.2f} МиБ/с",
                BLUE,
            )

            self.home_graph.append(down, up)
            self.network_graph.append(down, up)

            stats = psutil.net_if_stats().get(adapter)

            speed = (
                f"{stats.speed} Мбит/с"
                if stats and stats.speed > 0
                else "Скорость не определена"
            )

            self.adapter_card.update_value(
                adapter or "Нет подключения",
                speed,
                GREEN if adapter else RED,
                )

            self.network_adapter.update_value(
                adapter or "Не найден",
                speed,
                BLUE,
                )

            self.sidebar_status.setText(
                adapter or "Нет активного адаптера"
            )

            addresses = [
                masked_ipv4(item)
                for item in local_addresses(adapter)
            ]

            details = [
                f"Сеть: {self.settings.get('network_name', '—')}",
                f"Адаптер: {adapter or '—'}",
                f"Локальный IPv4: {', '.join(addresses) or '—'}",
                f"Согласованная скорость: {speed}",
                f"MTU: {stats.mtu if stats else '—'}",
                f"Цель пинга: {self.settings.get('ping_target')}",
            ]

            if counters:
                details.extend([
                    f"Получено: {format_size(counters.bytes_recv)}",
                    f"Передано: {format_size(counters.bytes_sent)}",
                    f"Ошибки RX/TX: {counters.errin} / {counters.errout}",
                    f"Потери RX/TX: {counters.dropin} / {counters.dropout}",
                ])

            self.network_details.setPlainText(
                "\n".join(details)
            )

            ram = psutil.Process().memory_info().rss

            self.home_resources.setText(
                f"CPU системы: {psutil.cpu_percent():.0f}%"
                f"     •     RAM системы: "
                f"{psutil.virtual_memory().percent:.0f}%"
                f"     •     FreeNet: {format_size(ram)}"
            )

        except Exception:
            logging.exception("Traffic update failed")

    def toggle_ping(self, enabled):
        self.settings["ping_enabled"] = enabled
        save_settings(self.settings)

        if enabled:
            self.start_ping()
        else:
            self.ping_samples.clear()

            self.ping_card.update_value(
                "Отключён",
                "Включается в мониторинге",
                MUTED,
            )

            self.network_jitter.update_value("—")
            self.network_loss.update_value("—")

    def start_ping(self):
        if not self.settings.get("ping_enabled", False):
            self.ping_card.update_value(
                "Отключён",
                "Включается в мониторинге",
                MUTED,
            )
            return

        if self.ping_worker and self.ping_worker.isRunning():
            return

        self.ping_worker = PingWorker(
            self.settings.get("ping_target", "1.1.1.1")
        )

        self.ping_worker.measured.connect(
            self.receive_ping
        )

        self.ping_worker.start()

    def receive_ping(self, result):
        if not self.settings.get("ping_enabled", False):
            return

        self.ping_samples.append(result)

        valid = [
            value for value in self.ping_samples
            if value is not None
        ]

        total = len(self.ping_samples)

        loss = 100 * (total - len(valid)) / max(1, total)

        jitter = (
            statistics.mean([
                abs(valid[i] - valid[i - 1])
                for i in range(1, len(valid))
            ])
            if len(valid) > 1
            else 0
        )

        self.network_loss.update_value(
            f"{loss:.1f}%",
            f"Измерений: {total}",
            GREEN if loss == 0 else ORANGE,
        )

        self.network_jitter.update_value(
            f"{jitter:.1f} мс",
            "Среднее изменение задержки",
            GREEN if jitter < 10 else YELLOW,
        )

        if result is not None:
            self.ping_card.update_value(
                f"{result:.1f} мс",
                f"Среднее: {statistics.mean(valid):.1f} мс",
                GREEN if result < 60 else YELLOW,
            )
        else:
            self.ping_card.update_value(
                "Нет ответа",
                "ICMP может быть недоступен",
                ORANGE,
            )

    def check_warp(self):
        if self.warp_worker and self.warp_worker.isRunning():
            return

        self.warp_worker = WarpWorker()

        self.warp_worker.detected.connect(
            self.receive_warp
        )

        self.warp_worker.start()

    def receive_warp(self, status):
        self.warp_status = status

        self.warp_card.update_value(
            status,
            "Официальный CLI",
            GREEN if status == "Подключён"
            else MUTED if status == "Отключён"
            else YELLOW,
        )

    def refresh_processes(self):
        try:
            self.processes = process_names()

            zapret_running = bool(
                self.processes & APPLICATIONS["Zapret"]
            )

            profile = installed_profile()

            self.zapret_card.update_value(
                "Запущен" if zapret_running else "Не запущен",
                profile or "Профиль службы неизвестен",
                GREEN if zapret_running else MUTED,
                )

            self.active_games = [
                name
                for name, processes in GAME_PROCESSES.items()
                if self.processes & processes
            ]

            rows = []

            for name, processes in APPLICATIONS.items():
                rows.append((
                    name,
                    bool(self.processes & processes),
                    "Приложение",
                ))

            for name, processes in GAME_PROCESSES.items():
                rows.append((
                    name,
                    bool(self.processes & processes),
                    "Игра",
                ))

            self.game_table.setRowCount(0)

            for row, (name, running, kind) in enumerate(rows):
                set_row(
                    self.game_table,
                    row,
                    [
                        name,
                        "Запущено" if running else "Не запущено",
                        kind,
                    ],
                    {1: GREEN if running else MUTED},
                )

            if self.active_games:
                names = ", ".join(self.active_games)

                self.game_card.update_value(
                    names,
                    "Обнаружена игровая сессия",
                    GREEN,
                )

                self.home_game.setText(
                    f"Обнаружена игра: {names}"
                )
            else:
                self.game_card.update_value(
                    "Ожидание игры",
                    "Игровые процессы не обнаружены",
                    MUTED,
                )

                self.home_game.setText(
                    "Игровой режим: ожидание"
                )

            self.update_qbit()

        except Exception:
            logging.exception("Process monitoring failed")

    def toggle_game_mode(self, enabled):
        self.settings["game_mode"] = enabled
        save_settings(self.settings)

    def update_qbit(self):
        found = None

        for proc in psutil.process_iter(["name"]):
            try:
                if (
                        proc.info.get("name") or ""
                ).lower() == "qbittorrent.exe":
                    found = proc
                    break

            except (psutil.NoSuchProcess, psutil.AccessDenied):
                continue

        lines = []

        if found:
            self.qbit_status.update_value(
                "Запущен",
                f"PID: {found.pid}",
                GREEN,
            )

            try:
                memory = found.memory_info().rss

                self.qbit_memory.update_value(
                    format_size(memory),
                    "Рабочий набор процесса",
                )

                io = found.io_counters()

                self.qbit_io.update_value(
                    format_size(io.write_bytes),
                    "С момента запуска",
                )

                lines.append(
                    f"Прочитано процессом: "
                    f"{format_size(io.read_bytes)}"
                )

                lines.append(
                    f"Записано процессом: "
                    f"{format_size(io.write_bytes)}"
                )

            except Exception:
                lines.append(
                    "Статистика процесса недоступна."
                )

        else:
            self.qbit_status.update_value(
                "Не запущен",
                "Клиент не обнаружен",
                MUTED,
            )

            self.qbit_memory.update_value("—")
            self.qbit_io.update_value("—")

        lines.extend(["", "Локальные накопители:", ""])

        for partition in psutil.disk_partitions():
            try:
                usage = psutil.disk_usage(
                    partition.mountpoint
                )

                lines.append(
                    f"{partition.device}   "
                    f"Свободно {format_size(usage.free)} "
                    f"из {format_size(usage.total)}"
                )

            except Exception:
                continue

        self.qbit_info.setPlainText("\n".join(lines))

    # --------------------------------------------------------
    # Diagnostics
    # --------------------------------------------------------

    def diagnostics_running(self):
        return bool(
            self.worker and self.worker.isRunning()
        )

    def start_diagnostics(self):
        if self.diagnostics_running():
            return

        if (
                self.settings.get("game_mode", True)
                and self.active_games
        ):
            QMessageBox.information(
                self,
                "Игровой режим",
                "Обнаружена запущенная игра.\n"
                "Новая проверка отложена для защиты соединения.",
            )
            return

        category = self.category.currentText()

        if category == "Все категории":
            services = {}

            for items in SERVICES.values():
                services.update(items)

        else:
            services = SERVICES[category].copy()

        mode = self.mode.currentText().strip()

        if not mode:
            QMessageBox.warning(
                self,
                APP_NAME,
                "Укажите метку конфигурации.",
            )
            return

        self.current_context = {
            "created": now_text(),
            "category": category,
            "profile": mode,
            "network": self.settings.get(
                "network_name",
                "Моя сеть",
            ),
            "adapter": self.current_adapter,
            "warp": self.warp_status,
            "zapret_process": bool(
                self.processes & APPLICATIONS["Zapret"]
            ),
            "service_profile": installed_profile(),
            "repeats": int(
                self.settings.get("repeats", 2)
            ),
        }

        self.current_results = []

        self.diagnostic_table.setRowCount(0)

        self.progress.setRange(0, len(services))
        self.progress.setValue(0)

        self.start_button.setEnabled(False)
        self.stop_button.setEnabled(True)
        self.category.setEnabled(False)
        self.mode.setEnabled(False)

        self.diagnostic_summary.setText(
            f"Проверяется сервисов: {len(services)}"
        )

        self.log(
            f"Начата проверка: {category}; "
            f"конфигурация: {mode}"
        )

        self.worker = DiagnosticWorker(
            services,
            self.current_context["repeats"],
        )

        self.worker.result_ready.connect(
            self.receive_result
        )

        self.worker.completed.connect(
            self.finish_diagnostics
        )

        self.worker.start()

    def stop_diagnostics(self):
        if self.diagnostics_running():
            self.worker.stop()

            self.stop_button.setEnabled(False)

            self.diagnostic_summary.setText(
                "Остановка после завершения текущих запросов..."
            )

    def show_result_row(self, result):
        row = self.diagnostic_table.rowCount()

        ms = result.get("ms")
        tls = result.get("tls_ms")

        rate = result.get("success_rate", 0)

        color = get_color(result["code"], ms)

        if 0 < rate < 1:
            color = ORANGE

        set_row(
            self.diagnostic_table,
            row,
            [
                result["name"],
                result["status"],
                f"{ms} мс" if ms is not None else "—",
                f"{rate * 100:.0f}%",
                result["quality"],
                f"{tls} мс" if tls is not None else "—",
                result.get("redirects", 0),
            ],
            {
                1: color,
                2: color,
                3: color,
                4: color,
            },
        )

    def receive_result(self, result):
        self.current_results.append(result)

        self.show_result_row(result)

        count = len(self.current_results)

        self.progress.setValue(count)

        self.diagnostic_summary.setText(
            f"Проверено: {count} из {self.progress.maximum()}"
            f"     •     {result['name']}"
        )

    def finish_diagnostics(self, data):
        self.start_button.setEnabled(True)
        self.stop_button.setEnabled(False)
        self.category.setEnabled(True)
        self.mode.setEnabled(True)

        results = data["results"]

        if data["cancelled"]:
            self.diagnostic_summary.setText(
                "Проверка остановлена. "
                "Неполный результат не участвует в рейтинге."
            )

            self.log("Проверка остановлена пользователем")
            return

        if not results:
            self.diagnostic_summary.setText(
                "Результаты отсутствуют."
            )
            return

        if len(results) != self.progress.maximum():
            self.diagnostic_summary.setText(
                "Получен неполный результат. "
                "Он не участвует в рейтинге."
            )
            return

        score = calculate_score(results)

        success = sum(
            item["success_rate"] == 1
            for item in results
        )

        slow = sum(
            item["ms"] is not None
            and item["ms"] >= 3000
            for item in results
        )

        self.diagnostic_summary.setText(
            f"Стабильно доступны: {success}/{len(results)}"
            f"     •     Медленные: {slow}"
            f"     •     Оценка: {score}/100"
        )

        context = self.current_context

        try:
            run_id = self.database.add(
                context["network"],
                context["adapter"],
                context["profile"],
                context["category"],
                score,
                results,
            )

            report = {
                **context,
                "id": run_id,
                "score": score,
                "results": results,
            }

            path = REPORTS / (
                f"report_{datetime.now():%Y%m%d_%H%M%S_%f}.json"
            )

            path.write_text(
                json.dumps(
                    report,
                    ensure_ascii=False,
                    indent=2,
                ),
                encoding="utf-8",
            )

            self.log(
                f"Проверка #{run_id} завершена. "
                f"Оценка: {score}/100"
            )

            self.refresh_history()

        except Exception as exc:
            logging.exception("Saving diagnostic report failed")

            QMessageBox.warning(
                self,
                APP_NAME,
                f"Не удалось сохранить отчёт:\n{exc}",
            )

    def show_result(self, row, column):
        if row >= len(self.current_results):
            return

        item = self.current_results[row]

        lines = [
            f"Сервис: {item['name']}",
            f"Адрес: {item['url']}",
            f"Состояние: {item['status']}",
            f"Качество: {item['quality']}",
            f"Протокол: {item.get('protocol') or '—'}",
            f"Переходов: {item.get('redirects', 0)}",
            "",
            f"Успешность: {item['success_rate'] * 100:.0f}%",
            f"Попыток: {item.get('attempts', 1)}",
            "",
        ]

        fields = [
            ("Общее время", "ms"),
            ("Подключение TCP с DNS", "tcp_ms"),
            ("Согласование TLS", "tls_ms"),
            ("Ожидание заголовков", "headers_ms"),
        ]

        for title, key in fields:
            value = item.get(key)

            lines.append(
                f"{title}: "
                + (f"{value} мс" if value is not None else "—")
            )

        lines.extend([
            "",
            "Повторные измерения:",
        ])

        for index, sample in enumerate(
                item.get("samples", []),
                start=1,
        ):
            status = (
                f"HTTP {sample['code']}"
                if sample.get("code")
                else sample.get("error", "Ошибка")
            )

            lines.append(
                f"{index}. {status} — "
                f"{sample.get('elapsed_ms', '—')} мс"
            )

        QMessageBox.information(
            self,
            item["name"],
            "\n".join(lines),
        )

    # --------------------------------------------------------
    # Profiles
    # --------------------------------------------------------

    def refresh_profiles(self):
        folder = self.settings.get("zapret_path", "")

        self.profiles = profiles_in(folder)

        self.profile_a.clear()
        self.profile_b.clear()

        for file in self.profiles:
            self.profile_a.addItem(file.name)
            self.profile_b.addItem(file.name)

            if self.mode.findText(file.stem) == -1:
                self.mode.addItem(file.stem)

        if len(self.profiles) > 1:
            self.profile_b.setCurrentIndex(1)

        self.strategy_profiles.update_value(
            str(len(self.profiles)),
            "Локальные BAT-файлы",
            GREEN if self.profiles else MUTED,
        )

        self.strategy_current.update_value(
            installed_profile() or "Не определён",
            "Не гарантия активной конфигурации",
            BLUE,
            )

        self.profile_path_label.setText(
            folder or "Путь не выбран"
        )

        if not self.profiles:
            self.profile_output.setPlainText(
                "Профили не обнаружены.\n\n"
                "FreeNet может работать без Zapret.\n"
                "Если сборка установлена, выберите её папку "
                "в настройках."
            )
            return

        lines = [
            f"Обнаружено профилей: {len(self.profiles)}",
            "",
        ]

        for file in self.profiles:
            try:
                lines.append(
                    f"{file.name:<42} "
                    f"{format_size(file.stat().st_size)}"
                )
            except OSError:
                continue

        self.profile_output.setPlainText(
            "\n".join(lines)
        )

    def inspect_profile(self):
        index = self.profile_a.currentIndex()

        if index < 0 or index >= len(self.profiles):
            return

        file = self.profiles[index]

        try:
            text = read_text_safe(file)

            arguments = re.findall(
                r"(?<!\w)--[A-Za-z0-9_-]+",
                text,
            )

            unique = sorted(set(arguments))

            lines = [
                f"Файл: {file.name}",
                f"Размер: {format_size(file.stat().st_size)}",
                f"Строк: {len(text.splitlines())}",
                f"Обнаружено аргументов: {len(arguments)}",
                f"Уникальных имён аргументов: {len(unique)}",
                "",
                "Имена обнаруженных параметров:",
                "",
            ]

            lines.extend(unique)

            lines.extend([
                "",
                "Анализ статический: условные команды BAT "
                "и подстановка переменных не выполнялись.",
            ])

            self.profile_output.setPlainText(
                "\n".join(lines)
            )

        except Exception as exc:
            self.profile_output.setPlainText(str(exc))

    def compare_profiles(self):
        a = self.profile_a.currentIndex()
        b = self.profile_b.currentIndex()

        if a < 0 or b < 0:
            return

        try:
            file_a = self.profiles[a]
            file_b = self.profiles[b]

            text_a = read_text_safe(file_a)
            text_b = read_text_safe(file_b)

            diff = list(
                difflib.unified_diff(
                    text_a.splitlines(),
                    text_b.splitlines(),
                    fromfile=file_a.name,
                    tofile=file_b.name,
                    lineterm="",
                )
            )

            if not diff:
                result = "Текстовое содержимое совпадает."
            else:
                result = "\n".join(diff)

            self.profile_output.setPlainText(result)

        except Exception as exc:
            self.profile_output.setPlainText(str(exc))

    def open_zapret_folder(self):
        path = self.settings.get("zapret_path", "")

        if path and Path(path).is_dir():
            self.open_folder(Path(path))
        else:
            QMessageBox.information(
                self,
                APP_NAME,
                "Папка Zapret не найдена.",
            )

    def refresh_strategy(self, *args):
        if not hasattr(self, "strategy_table"):
            return

        category = self.strategy_category.currentText()

        network = self.settings.get(
            "network_name",
            "Моя сеть",
        )

        grouped = {}

        for row in self.database.rows():
            run_id, created, net, adapter, mode, cat, score = row

            if net != network or cat != category:
                continue

            data = grouped.setdefault(
                mode,
                {
                    "scores": [],
                    "rates": [],
                    "times": [],
                },
            )

            data["scores"].append(score)

            for result in self.database.get(run_id):
                data["rates"].append(
                    result.get("success_rate", 0)
                )

                if (
                        result.get("ms") is not None
                        and result.get("success_rate", 0) > 0
                ):
                    data["times"].append(result["ms"])

        ranking = []

        for mode, data in grouped.items():
            score = statistics.mean(data["scores"])

            rate = (
                statistics.mean(data["rates"]) * 100
                if data["rates"]
                else 0
            )

            median = (
                statistics.median(data["times"])
                if data["times"]
                else None
            )

            ranking.append((
                mode,
                len(data["scores"]),
                score,
                rate,
                median,
            ))

        ranking.sort(
            key=lambda row: row[2],
            reverse=True,
        )

        self.strategy_table.setRowCount(0)

        for index, item in enumerate(ranking):
            mode, count, score, rate, median = item

            color = (
                GREEN if score >= 85
                else YELLOW if score >= 65
                else RED
            )

            set_row(
                self.strategy_table,
                index,
                [
                    mode,
                    count,
                    f"{score:.1f}/100",
                    f"{rate:.1f}%",
                    f"{median:.0f} мс"
                    if median is not None else "—",
                ],
                {2: color},
            )

        if ranking:
            best = ranking[0]

            self.strategy_best.update_value(
                f"{best[2]:.1f}/100",
                best[0],
                GREEN,
            )

            self.strategy_info.setText(
                f"Сеть: {network}. "
                f"Конфигураций: {len(ranking)}. "
                f"Проверок лидера: {best[1]}. "
                "При малом числе проверок вывод предварительный."
            )

        else:
            self.strategy_best.update_value(
                "Нет данных",
                "Выполните проверки",
                MUTED,
            )

            self.strategy_info.setText(
                f"Для сети «{network}» пока нет результатов "
                "в выбранной категории."
            )

    # --------------------------------------------------------
    # History and comparison
    # --------------------------------------------------------

    def refresh_history(self):
        rows = self.database.rows()

        self.history_table.setRowCount(0)

        self.compare_a.clear()
        self.compare_b.clear()

        for index, row in enumerate(rows):
            run_id, created, net, adapter, mode, category, score = row

            set_row(
                self.history_table,
                index,
                [
                    run_id,
                    created,
                    net,
                    mode,
                    category,
                    f"{score:.1f}",
                ],
                {5: GREEN if score >= 85 else YELLOW},
            )

            title = (
                f"#{run_id} | {created} | "
                f"{net} | {mode} | {category}"
            )

            self.compare_a.addItem(title, run_id)
            self.compare_b.addItem(title, run_id)

        if len(rows) >= 2:
            self.compare_a.setCurrentIndex(1)
            self.compare_b.setCurrentIndex(0)

        self.refresh_strategy()

    def load_history_result(self):
        if self.diagnostics_running():
            return

        row = self.history_table.currentRow()

        if row < 0:
            return

        run_id = int(
            self.history_table.item(row, 0).text()
        )

        results = self.database.get(run_id)

        self.current_results = results
        self.current_context = {"history_id": run_id}

        self.diagnostic_table.setRowCount(0)

        for result in results:
            self.show_result_row(result)

        self.progress.setRange(0, max(1, len(results)))
        self.progress.setValue(len(results))

        self.diagnostic_summary.setText(
            f"Открыта сохранённая проверка #{run_id}"
        )

        self.go("Проверка сервисов")

    def compare_runs(self):
        first = self.compare_a.currentData()
        second = self.compare_b.currentData()

        if first is None or second is None:
            return

        if first == second:
            QMessageBox.information(
                self,
                APP_NAME,
                "Выберите две разные проверки.",
            )
            return

        a = {
            item["name"]: item
            for item in self.database.get(first)
        }

        b = {
            item["name"]: item
            for item in self.database.get(second)
        }

        names = sorted(set(a) & set(b))

        self.compare_table.setRowCount(0)

        protected = {
            value.casefold()
            for value in self.settings.get("protected", [])
        }

        worse_count = 0
        better_count = 0
        warnings = 0

        def display(item):
            if item.get("ms") is None:
                return item["status"]

            return (
                f"{item['code']} / "
                f"{item['ms']} мс"
            )

        for row, name in enumerate(names):
            old = a[name]
            new = b[name]

            old_rate = old.get("success_rate", 0)
            new_rate = new.get("success_rate", 0)

            old_ms = old.get("ms")
            new_ms = new.get("ms")

            change = "—"
            state = "Без изменений"
            color = MUTED

            if new_rate < old_rate:
                state = "Ухудшение"
                color = RED

            elif new_rate > old_rate:
                state = "Улучшение"
                color = GREEN

            elif (
                    old_rate > 0
                    and old_ms is not None
                    and new_ms is not None
            ):
                delta = new_ms - old_ms

                change = f"{delta:+d} мс"

                threshold = max(100, old_ms * 0.2)

                if delta > threshold:
                    state = "Ухудшение"
                    color = RED

                elif delta < -threshold:
                    state = "Улучшение"
                    color = GREEN

            if state == "Ухудшение":
                worse_count += 1

                if name.casefold() in protected:
                    state = "ЗАЩИЩЁН: хуже"
                    warnings += 1

            elif state == "Улучшение":
                better_count += 1

            set_row(
                self.compare_table,
                row,
                [
                    name,
                    display(old),
                    display(new),
                    change,
                    state,
                ],
                {
                    3: color,
                    4: color,
                },
            )

        self.compare_summary.setText(
            f"Общих сервисов: {len(names)}"
            f"     •     Лучше: {better_count}"
            f"     •     Хуже: {worse_count}"
            f"     •     Защищённых ухудшено: {warnings}"
        )

    # --------------------------------------------------------
    # Reports
    # --------------------------------------------------------

    def export_csv(self):
        if not self.current_results:
            return

        path, _ = QFileDialog.getSaveFileName(
            self,
            "Экспорт CSV",
            str(REPORTS / "FreeNet.csv"),
            "CSV (*.csv)",
        )

        if not path:
            return

        fields = [
            "name",
            "url",
            "code",
            "status",
            "ms",
            "quality",
            "success_rate",
            "attempts",
            "protocol",
            "redirects",
            "tcp_ms",
            "tls_ms",
            "headers_ms",
        ]

        try:
            with open(
                    path,
                    "w",
                    newline="",
                    encoding="utf-8-sig",
            ) as file:
                writer = csv.DictWriter(
                    file,
                    fieldnames=fields,
                    extrasaction="ignore",
                    delimiter=";",
                )

                writer.writeheader()
                writer.writerows(self.current_results)

            self.log("Выполнен экспорт CSV")

        except OSError as exc:
            QMessageBox.warning(self, APP_NAME, str(exc))

    def export_json(self):
        if not self.current_results:
            return

        path, _ = QFileDialog.getSaveFileName(
            self,
            "Экспорт JSON",
            str(REPORTS / "FreeNet.json"),
            "JSON (*.json)",
        )

        if not path:
            return

        try:
            Path(path).write_text(
                json.dumps(
                    {
                        **self.current_context,
                        "results": self.current_results,
                    },
                    ensure_ascii=False,
                    indent=2,
                ),
                encoding="utf-8",
            )

            self.log("Выполнен экспорт JSON")

        except OSError as exc:
            QMessageBox.warning(self, APP_NAME, str(exc))

    def update_system_info(self):
        memory = psutil.virtual_memory()

        lines = [
            f"{APP_NAME} {VERSION}",
            f"Дата: {now_text()}",
            "",
            "ОПЕРАЦИОННАЯ СИСТЕМА",
            "",
            f"Windows: {platform.platform()}",
            f"Архитектура: {platform.machine()}",
            f"Python: {platform.python_version()}",
            f"CPU: {platform.processor()}",
            f"Физических ядер: {psutil.cpu_count(logical=False)}",
            f"Логических потоков: {psutil.cpu_count()}",
            f"Оперативная память: {format_size(memory.total)}",
            "",
            "СЕТЕВЫЕ АДАПТЕРЫ",
            "",
        ]

        for name, stats in psutil.net_if_stats().items():
            lines.append(
                f"{name}: "
                f"{'Активен' if stats.isup else 'Отключён'}"
            )

            lines.append(
                f"  MTU: {stats.mtu}; "
                f"скорость: {stats.speed} Мбит/с"
            )

            for address in local_addresses(name):
                lines.append(
                    f"  IPv4: {masked_ipv4(address)}"
                )

            lines.append("")

        lines.extend([
            "СЛУЖБЫ",
            "",
        ])

        for name in [
            "zapret",
            "WinDivert",
            "WinDivert14",
            "BFE",
            "Dnscache",
            "EABackgroundService",
            "Steam Client Service",
        ]:
            lines.append(
                f"{name}: {service_status(name)}"
            )

        lines.extend([
            "",
            "КОМПОНЕНТЫ",
            "",
            f"WARP CLI: {self.warp_status}",
            f"Профиль службы Zapret: "
            f"{installed_profile() or 'Не определён'}",
            "",
        ])

        processes = process_names()

        for name, group in APPLICATIONS.items():
            lines.append(
                f"{name}: "
                f"{'Запущен' if group & processes else 'Не обнаружен'}"
            )

        self.system_info.setPlainText("\n".join(lines))

    def save_system_report(self):
        path = REPORTS / (
            f"system_{datetime.now():%Y%m%d_%H%M%S}.txt"
        )

        try:
            path.write_text(
                self.system_info.toPlainText(),
                encoding="utf-8",
            )

            self.log("Системный отчёт сохранён")

            QMessageBox.information(
                self,
                APP_NAME,
                f"Отчёт сохранён:\n{path}",
            )

        except OSError as exc:
            QMessageBox.warning(
                self,
                APP_NAME,
                str(exc),
            )

    # --------------------------------------------------------
    # Backup
    # --------------------------------------------------------

    def create_backup(self):
        path = BACKUPS / (
            f"FreeNet_{datetime.now():%Y%m%d_%H%M%S_%f}.zip"
        )

        source = self.settings.get("zapret_path", "")

        try:
            with zipfile.ZipFile(
                    path,
                    "w",
                    zipfile.ZIP_DEFLATED,
            ) as archive:

                archive.writestr(
                    "FreeNet/settings.json",
                    json.dumps(
                        self.settings,
                        ensure_ascii=False,
                        indent=2,
                    ),
                )

                if source and Path(source).is_dir():
                    folder = Path(source)

                    patterns = [
                        "*.bat",
                        "lists/*.txt",
                        "utils/*.enabled",
                    ]

                    for pattern in patterns:
                        for file in folder.glob(pattern):
                            if (
                                    file.is_file()
                                    and not file.is_symlink()
                                    and file.stat().st_size < 20_000_000
                            ):
                                relative = file.relative_to(
                                    folder
                                )

                                archive.write(
                                    file,
                                    "Zapret/" + relative.as_posix(),
                                    )

            with zipfile.ZipFile(path, "r") as archive:
                failed = archive.testzip()

                if failed:
                    raise OSError(
                        f"Ошибка проверки архива: {failed}"
                    )

            self.update_backup_list()
            self.log("Создана резервная копия")

            QMessageBox.information(
                self,
                APP_NAME,
                f"Резервная копия создана:\n{path.name}",
            )

        except Exception as exc:
            logging.exception("Backup failed")

            QMessageBox.warning(
                self,
                APP_NAME,
                str(exc),
            )

    def update_backup_list(self):
        files = sorted(
            BACKUPS.glob("*.zip"),
            reverse=True,
        )

        if not files:
            self.backup_info.setPlainText(
                "Резервные копии пока не создавались."
            )
            return

        self.backup_info.setPlainText(
            "\n".join(
                f"{file.name}    {format_size(file.stat().st_size)}"
                for file in files
            )
        )

    # --------------------------------------------------------
    # Settings
    # --------------------------------------------------------

    def select_zapret_folder(self):
        path = QFileDialog.getExistingDirectory(
            self,
            "Выберите папку Zapret",
            str(Path.home()),
        )

        if path:
            self.zapret_path.setText(path)

    def apply_settings(self):
        if self.diagnostics_running():
            QMessageBox.information(
                self,
                APP_NAME,
                "Дождитесь завершения проверки.",
            )
            return

        network_name = self.network_name.text().strip()

        if not network_name:
            QMessageBox.warning(
                self,
                APP_NAME,
                "Укажите название сети.",
            )
            return

        target = self.ping_target.text().strip()

        if not re.fullmatch(
                r"[A-Za-z0-9][A-Za-z0-9.\-]{0,252}",
                target,
        ):
            QMessageBox.warning(
                self,
                APP_NAME,
                "Укажите корректный IPv4 или домен для пинга.",
            )
            return

        self.settings.update({
            "adapter": self.adapter_select.currentText(),
            "network_name": network_name,
            "provider": self.provider.text().strip(),
            "tariff": self.tariff.value(),
            "ping_target": target,
            "repeats": self.repeats.value(),
            "zapret_path": self.zapret_path.text().strip(),
            "close_to_tray": self.tray_check.isChecked(),
            "protected": [
                item.strip()
                for item in self.protected_edit.text().split(",")
                if item.strip()
            ],
        })

        try:
            save_settings(self.settings)

            self.ping_samples.clear()
            self.last_counter = None

            self.refresh_profiles()
            self.refresh_strategy()
            self.update_traffic()

            self.log("Настройки сохранены")

            QMessageBox.information(
                self,
                APP_NAME,
                "Настройки успешно сохранены.",
            )

        except Exception as exc:
            QMessageBox.warning(
                self,
                APP_NAME,
                str(exc),
            )

    def open_folder(self, path):
        QDesktopServices.openUrl(
            QUrl.fromLocalFile(str(path))
        )

    def log(self, text):
        logging.info(text)

        if hasattr(self, "log_output"):
            self.log_output.append(
                f"[{datetime.now():%H:%M:%S}] {text}"
            )

    # --------------------------------------------------------
    # Tray
    # --------------------------------------------------------

    def create_tray(self):
        self.tray = None

        if not QSystemTrayIcon.isSystemTrayAvailable():
            return

        self.tray = QSystemTrayIcon(
            self.windowIcon(),
            self,
        )

        self.tray.setToolTip(
            f"FreeNet Desktop {VERSION}"
        )

        menu = QMenu(self)

        for name in [
            "Главная",
            "Мониторинг сети",
            "Smart Strategy",
            "Игровой режим",
            "Торренты",
        ]:
            action = QAction(name, self)

            action.triggered.connect(
                lambda checked=False, page=name:
                self.open_from_tray(page)
            )

            menu.addAction(action)

        menu.addSeparator()

        exit_action = QAction("Выход", self)
        exit_action.triggered.connect(self.quit_app)

        menu.addAction(exit_action)

        self.tray.setContextMenu(menu)

        self.tray.activated.connect(
            self.tray_activated
        )

        self.tray.show()

    def tray_activated(self, reason):
        if reason == QSystemTrayIcon.ActivationReason.DoubleClick:
            self.showNormal()
            self.raise_()
            self.activateWindow()

    def open_from_tray(self, page):
        self.showNormal()
        self.go(page)
        self.raise_()
        self.activateWindow()

    def quit_app(self):
        if self.diagnostics_running():
            self.stop_diagnostics()

            QMessageBox.information(
                self,
                APP_NAME,
                "Останавливается проверка. "
                "После её завершения повторите выход.",
            )

            return

        self.closing = True
        self.close()

    def closeEvent(self, event):
        if (
                not self.closing
                and self.settings.get("close_to_tray", True)
                and self.tray is not None
        ):
            self.hide()
            event.ignore()
            return

        if self.diagnostics_running():
            event.ignore()
            self.stop_diagnostics()

            QMessageBox.information(
                self,
                APP_NAME,
                "Дождитесь завершения активных запросов.",
            )

            return

        self.traffic_timer.stop()
        self.process_timer.stop()
        self.ping_timer.stop()
        self.warp_timer.stop()

        for worker in (
                self.ping_worker,
                self.warp_worker,
                self.worker,
        ):
            if worker and worker.isRunning():
                worker.wait()

        if self.tray:
            self.tray.hide()

        self.database.close()

        logging.info("FreeNet closed")

        event.accept()


# ============================================================
# ENTRY POINT
# ============================================================

def main():
    app = QApplication(sys.argv)

    app.setApplicationName(APP_NAME)
    app.setOrganizationName("FreeNet")
    app.setApplicationVersion(VERSION)

    app.setStyle("Fusion")
    app.setStyleSheet(STYLE)

    lock = QLockFile(
        str(ROOT / "application.lock")
    )

    if not lock.tryLock(100):
        QMessageBox.information(
            None,
            APP_NAME,
            "FreeNet уже запущен.\n"
            "Проверьте системный трей.",
        )
        return 0

    def exception_handler(exc_type, value, traceback):
        logging.error(
            "Unhandled exception",
            exc_info=(exc_type, value, traceback),
        )

        QMessageBox.critical(
            None,
            APP_NAME,
            f"Произошла ошибка:\n\n"
            f"{exc_type.__name__}: {value}\n\n"
            "Подробности сохранены в журнал.",
        )

    sys.excepthook = exception_handler

    window = FreeNet()
    window.show()

    result = app.exec()

    lock.unlock()

    return result


if __name__ == "__main__":
    sys.exit(main())