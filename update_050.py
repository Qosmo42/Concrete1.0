from pathlib import Path
from datetime import datetime
import ast
import os
import shutil
import sqlite3
import sys


PROJECT = Path(__file__).resolve().parent

SOURCE = PROJECT / "main.py"
REQUIREMENTS = PROJECT / "requirements.txt"

if not SOURCE.is_file():
    raise SystemExit("ERROR: main.py not found")

original = SOURCE.read_text(encoding="utf-8-sig")

if 'VERSION = "0.4.0"' not in original:
    raise SystemExit(
        "ERROR: Expected FreeNet Desktop 0.4.0"
    )

if "class FreeNet(QMainWindow):" not in original:
    raise SystemExit(
        "ERROR: Main window class not found"
    )

if "\ndef main():" not in original:
    raise SystemExit(
        "ERROR: Entry point not found"
    )

try:
    import dns.resolver
except ImportError:
    raise SystemExit(
        "ERROR: Install dnspython before updating"
    )

timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")

backup_directory = PROJECT / "version_backups"
backup_directory.mkdir(exist_ok=True)

backup_path = backup_directory / f"main_040_{timestamp}.py"

shutil.copy2(SOURCE, backup_path)

data_directory = Path(
    os.environ.get("LOCALAPPDATA", str(Path.home()))
) / "FreeNet"

database = data_directory / "history.sqlite3"

if database.is_file():
    target = backup_directory / f"history_{timestamp}.sqlite3"

    with sqlite3.connect(database) as source_db:
        with sqlite3.connect(target) as backup_db:
            source_db.backup(backup_db)

settings = data_directory / "settings.json"

if settings.is_file():
    shutil.copy2(
        settings,
        backup_directory / f"settings_{timestamp}.json",
        )

extension = r'''

# ============================================================
# FREEnet DESKTOP v0.5.0
# SMART NETWORK EDITION
# ============================================================

import ipaddress
import urllib.parse
import dns.resolver
import dns.exception

from PySide6.QtWidgets import (
    QInputDialog,
    QDialog,
    QDialogButtonBox,
)

from PySide6.QtCore import QUrl


EDITION = "Smart Network Edition"

CUSTOM_FILE = ROOT / "custom_services.json"


SERVICES["ИИ-агрегаторы"] = {
    "Arena AI": "https://arena.ai/",
    "OpenRouter": "https://openrouter.ai/",
    "Poe": "https://poe.com/",
    "HuggingChat": "https://huggingface.co/chat/",
    "You.com": "https://you.com/",
    "Duck.ai": "https://duck.ai/",
    "Together AI": "https://www.together.ai/",
    "Groq": "https://groq.com/",
}

SERVICES["ИИ для разработки"] = {
    "Cursor": "https://cursor.com/",
    "GitHub Copilot": "https://github.com/features/copilot",
    "Windsurf": "https://windsurf.com/",
    "Blackbox AI": "https://www.blackbox.ai/",
    "Replit": "https://replit.com/",
    "Bolt": "https://bolt.new/",
    "Vercel v0": "https://v0.dev/",
    "Lovable": "https://lovable.dev/",
    "Google AI Studio": "https://aistudio.google.com/",
}

SERVICES["Генерация контента"] = {
    "Midjourney": "https://www.midjourney.com/",
    "Leonardo AI": "https://leonardo.ai/",
    "ElevenLabs": "https://elevenlabs.io/",
    "Suno": "https://suno.com/",
    "Runway": "https://runwayml.com/",
    "Kling AI": "https://klingai.com/",
    "Pika": "https://pika.art/",
    "Ideogram": "https://ideogram.ai/",
    "Krea AI": "https://www.krea.ai/",
    "Adobe Firefly": "https://firefly.adobe.com/",
    "Stability AI": "https://stability.ai/",
    "Hailuo AI": "https://hailuoai.video/",
}

DEFAULT_FAVORITES = [
    "Arena AI",
    "Telegram",
    "Telegram Web",
    "YouTube",
    "Discord",
    "Steam Store",
    "Steam Community",
    "Steam Workshop",
    "Gemini",
    "Twitch",
    "Instagram",
    "Ubisoft Connect",
    "EA",
    "Apex Legends",
    "Rainbow Six Siege",
    "Helldivers 2",
    "Warframe",
    "ChatGPT",
    "Claude",
    "Grok",
    "DeepSeek",
]

DEFAULTS["favorites"] = DEFAULT_FAVORITES.copy()


def load_custom_services():
    if CUSTOM_FILE.exists():
        try:
            data = json.loads(
                CUSTOM_FILE.read_text(encoding="utf-8")
            )

            if isinstance(data, dict):
                return {
                    str(k): str(v)
                    for k, v in data.items()
                    if isinstance(v, str)
                    and v.startswith("https://")
                }

        except Exception:
            logging.exception("Custom service loading failed")

    return {}


def save_custom_services(data):
    temporary = CUSTOM_FILE.with_suffix(".tmp")

    temporary.write_text(
        json.dumps(
            data,
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )

    os.replace(temporary, CUSTOM_FILE)


def service_catalog():
    result = {}

    for category, items in SERVICES.items():
        if category != "Избранное":
            result.update(items)

    return result


SERVICES["Мои сервисы"] = load_custom_services()


def update_favorites(names):
    catalog = service_catalog()

    SERVICES["Избранное"] = {
        name: catalog[name]
        for name in names
        if name in catalog
    }


update_favorites(DEFAULT_FAVORITES)


# ============================================================
# ZAPRET INSTALLATION DISCOVERY
# ============================================================

def valid_zapret_directory(folder):
    try:
        return (
            folder.is_dir()
            and (folder / "bin").is_dir()
            and (
                (folder / "service.bat").exists()
                or bool(profiles_in(str(folder)))
            )
        )
    except OSError:
        return False


def discover_installations(configured=""):
    candidates = []

    def add(folder):
        try:
            folder = Path(folder).resolve()

            if (
                valid_zapret_directory(folder)
                and folder not in candidates
            ):
                candidates.append(folder)

        except (OSError, ValueError):
            pass

    for proc in psutil.process_iter(["name", "exe"]):
        try:
            name = (proc.info.get("name") or "").lower()

            if name not in {"winws.exe", "winws2.exe"}:
                continue

            executable = proc.info.get("exe")

            if executable:
                path = Path(executable)
                add(path.parent.parent)
                add(path.parent)

        except (
            psutil.NoSuchProcess,
            psutil.AccessDenied,
            OSError,
        ):
            continue

    try:
        service = psutil.win_service_get("zapret")

        value = os.path.expandvars(
            service.binpath()
        )

        match = re.search(
            r'(?i)([A-Z]:\\[^"]*?\\winws2?\.exe)',
            value,
        )

        if match:
            executable = Path(match.group(1))
            add(executable.parent.parent)

    except Exception:
        pass

    if configured:
        add(configured)

    common = [
        Path("C:/"),
        Path.home() / "Downloads",
        Path.home() / "Desktop",
        Path.home() / "Documents",
    ]

    for folder in common:
        try:
            if not folder.is_dir():
                continue

            for item in folder.glob("zapret*"):
                add(item)

        except OSError:
            continue

    return candidates


def installation_version(folder):
    match = re.search(
        r"(\d+\.\d+(?:\.\d+)?)",
        Path(folder).name,
    )

    return match.group(1) if match else "Неизвестна"


def installation_engine(folder):
    folder = Path(folder)

    if (folder / "bin" / "winws2.exe").is_file():
        return "winws2.exe"

    if (folder / "bin" / "winws.exe").is_file():
        return "winws.exe"

    return "Не найден"


# ============================================================
# DNS DIAGNOSTICS
# ============================================================

DNS_PROVIDERS = {
    "Cloudflare": "1.1.1.1",
    "Google": "8.8.8.8",
    "Quad9": "9.9.9.9",
    "AdGuard": "94.140.14.14",
}


def resolve_dns_test(name, address, domain):
    times = []
    errors = []
    records = set()

    for _ in range(3):
        start = time.perf_counter()

        try:
            resolver = dns.resolver.Resolver(
                configure=address is None
            )

            if address:
                resolver.nameservers = [address]

            resolver.timeout = 2
            resolver.lifetime = 3
            resolver.cache = None

            answer = resolver.resolve(
                domain,
                "A",
                search=False,
            )

            elapsed = (
                time.perf_counter() - start
            ) * 1000

            times.append(elapsed)

            for entry in answer:
                records.add(entry.to_text())

        except dns.resolver.NXDOMAIN:
            errors.append("NXDOMAIN")

        except dns.resolver.NoAnswer:
            errors.append("Нет записи A")

        except dns.resolver.NoNameservers:
            errors.append("Нет ответа DNS")

        except dns.exception.Timeout:
            errors.append("Тайм-аут")

        except Exception as exc:
            errors.append(type(exc).__name__)

    if len(times) == 3:
        state = "Доступен"
    elif times:
        state = "Нестабильно"
    else:
        state = errors[-1] if errors else "Ошибка"

    return {
        "name": name,
        "address": address or "Настройки ОС",
        "median": (
            round(statistics.median(times), 1)
            if times else None
        ),
        "success": len(times),
        "state": state,
        "records": sorted(records),
        "errors": errors,
    }


def resolve_doh_test(name, endpoint, domain):
    start = time.perf_counter()

    try:
        with httpx.Client(
            timeout=5.0,
            trust_env=False,
            follow_redirects=False,
        ) as client:

            response = client.get(
                endpoint,
                params={
                    "name": domain,
                    "type": "A",
                },
                headers={
                    "Accept": "application/dns-json"
                },
            )

            response.raise_for_status()
            data = response.json()

        elapsed = round(
            (time.perf_counter() - start) * 1000,
            1,
        )

        addresses = [
            entry.get("data", "")
            for entry in data.get("Answer", [])
            if entry.get("type") == 1
        ]

        code = data.get("Status")

        return {
            "name": name,
            "address": "HTTPS",
            "median": elapsed,
            "success": 1 if code == 0 and addresses else 0,
            "state": (
                "Доступен"
                if code == 0 and addresses
                else f"DNS Status {code}"
            ),
            "records": addresses,
            "errors": [],
            "doh": True,
        }

    except Exception as exc:
        return {
            "name": name,
            "address": "HTTPS",
            "median": None,
            "success": 0,
            "state": type(exc).__name__,
            "records": [],
            "errors": [type(exc).__name__],
            "doh": True,
        }


class DNSWorker(QThread):
    result_ready = Signal(object)
    completed = Signal()

    def __init__(self, domain):
        super().__init__()
        self.domain = domain

    def run(self):
        try:
            with ThreadPoolExecutor(
                max_workers=5
            ) as executor:

                futures = [
                    executor.submit(
                        resolve_dns_test,
                        "Системный DNS",
                        None,
                        self.domain,
                    )
                ]

                for name, address in DNS_PROVIDERS.items():
                    futures.append(
                        executor.submit(
                            resolve_dns_test,
                            name,
                            address,
                            self.domain,
                        )
                    )

                futures.append(
                    executor.submit(
                        resolve_doh_test,
                        "Cloudflare DoH",
                        "https://cloudflare-dns.com/dns-query",
                        self.domain,
                    )
                )

                futures.append(
                    executor.submit(
                        resolve_doh_test,
                        "Google DoH",
                        "https://dns.google/resolve",
                        self.domain,
                    )
                )

                for future in as_completed(futures):
                    try:
                        self.result_ready.emit(
                            future.result()
                        )
                    except Exception:
                        logging.exception("DNS task failed")

        finally:
            self.completed.emit()


# ============================================================
# REGION DIAGNOSTICS
# ============================================================

class RegionWorker(QThread):
    completed = Signal(object)

    def run(self):
        try:
            with httpx.Client(
                timeout=8.0,
                trust_env=False,
                follow_redirects=False,
            ) as client:

                response = client.get(
                    "https://ipinfo.io/json",
                    headers={
                        "Accept": "application/json"
                    },
                )

                response.raise_for_status()
                data = response.json()

            address = ipaddress.ip_address(
                data.get("ip", "")
            )

            if address.version == 4:
                masked = masked_ipv4(str(address))
            else:
                masked = address.exploded.split(":")
                masked = ":".join(masked[:2]) + ":xxxx:…"

            self.completed.emit({
                "ok": True,
                "ip": masked,
                "country": data.get("country", "—"),
                "organization": data.get("org", "—"),
                "version": address.version,
            })

        except Exception as exc:
            self.completed.emit({
                "ok": False,
                "error": type(exc).__name__,
            })


# ============================================================
# INTERFACE IMPROVEMENTS
# ============================================================

STYLE += """

QFrame#Sidebar QLabel {
    background: transparent;
}

QCheckBox::indicator {
    width: 17px;
    height: 17px;
}

QCheckBox::indicator:unchecked {
    border: 1px solid #52617D;
    background: #242C40;
    border-radius: 4px;
}

QCheckBox::indicator:checked {
    background: #6573DC;
    border: 2px solid #A8B1FF;
    border-radius: 4px;
}

QPushButton#Secondary:disabled {
    color: #68728A;
    background: #1C2332;
    border: 1px solid #293145;
}

QTableWidget::item:selected {
    background: #354578;
}

QScrollBar:horizontal {
    height: 9px;
    background: #151A26;
}

QScrollBar::handle:horizontal {
    background: #38435F;
    border-radius: 4px;
    min-width: 30px;
}

"""


# ============================================================
# UPDATED MAIN WINDOW
# ============================================================

class FreeNet050(FreeNet):

    def __init__(self):
        self.dns_worker = None
        self.region_worker = None
        self.dns_results = []
        self.installations = []
        self.automatic_mode = True

        super().__init__()

        favorites = self.settings.get(
            "favorites",
            DEFAULT_FAVORITES,
        )

        update_favorites(favorites)

        self.setWindowTitle(
            f"{APP_NAME} {VERSION} — {EDITION}"
        )

        self.sidebar_status.setToolTip(
            "Активный сетевой адаптер"
        )

        self.refresh_installations()
        self.update_catalog()
        self.improve_tables()

        self.log(
            "Модули Smart Network Edition загружены"
        )

    def build_ui(self):
        super().build_ui()

        self.add_page(
            "DNS Manager",
            self.dns_page(),
        )

        self.add_page(
            "Region Intelligence",
            self.region_page(),
        )

        self.add_page(
            "Мои сервисы",
            self.catalog_page(),
        )

        self.add_page(
            "Установленные сборки",
            self.installations_page(),
        )

        self.add_page(
            "Service Guard",
            self.guard_page(),
        )

        self.navigation.setVerticalScrollMode(
            QAbstractItemView.ScrollMode.ScrollPerPixel
        )

    def home_page(self):
        widget, layout = self.page(
            "Главная",
            "Smart Network Edition • Локальный мониторинг",
        )

        grid = QGridLayout()

        self.download_card = MetricCard("Загрузка")
        self.upload_card = MetricCard("Отдача")
        self.ping_card = MetricCard("Задержка")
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
            grid.addWidget(
                card,
                index // 3,
                index % 3,
            )

        layout.addLayout(grid)

        self.home_graph = TrafficGraph()

        layout.addWidget(
            label("Сетевая активность", "Section")
        )

        layout.addWidget(self.home_graph)

        self.home_game = label(
            "Игровой режим: ожидание",
            "Subtitle",
        )

        self.home_resources = label("", "Subtitle")

        layout.addWidget(self.home_game)
        layout.addWidget(self.home_resources)

        row = QHBoxLayout()

        row.addWidget(
            button(
                "Проверить сервисы",
                lambda: self.go("Проверка сервисов"),
            )
        )

        row.addWidget(
            button(
                "Smart Strategy",
                lambda: self.go("Smart Strategy"),
                True,
            )
        )

        row.addWidget(
            button(
                "DNS Manager",
                lambda: self.go("DNS Manager"),
                True,
            )
        )

        row.addWidget(
            button(
                "Регион",
                lambda: self.go("Region Intelligence"),
                True,
            )
        )

        layout.addLayout(row)

        self.last_check_label = label(
            "Последняя проверка: нет данных",
            "Subtitle",
        )

        layout.addWidget(self.last_check_label)
        layout.addStretch()

        return widget

    def network_page(self):
        widget = super().network_page()
        layout = widget.layout()

        self.ping_statistics = label(
            "Статистика появится после включения пинга.",
            "Subtitle",
        )

        layout.insertWidget(
            max(0, layout.count() - 1),
            self.ping_statistics,
        )

        return widget

    def receive_ping(self, result):
        super().receive_ping(result)

        valid = [
            number
            for number in self.ping_samples
            if number is not None
        ]

        if not valid:
            self.ping_statistics.setText(
                "Нет успешно измеренных ответов."
            )
            return

        ordered = sorted(valid)

        position = max(
            0,
            math.ceil(len(ordered) * 0.95) - 1,
        )

        p95 = ordered[position]

        self.ping_statistics.setText(
            f"Мин.: {min(valid):.1f} мс"
            f"     •     Среднее: {statistics.mean(valid):.1f} мс"
            f"     •     Медиана: {statistics.median(valid):.1f} мс"
            f"     •     P95: {p95:.1f} мс"
            f"     •     Макс.: {max(valid):.1f} мс"
        )

        self.network_loss.title.setText(
            "Нет ответа ICMP"
        )

    def improve_tables(self):
        for widget in (
            self.diagnostic_table,
            self.strategy_table,
            self.history_table,
            self.compare_table,
            self.game_table,
            self.dns_table,
            self.installation_table,
            self.catalog_table,
            self.guard_table,
            self.region_table,
        ):
            header = widget.horizontalHeader()

            header.setStretchLastSection(False)

            header.setSectionResizeMode(
                QHeaderView.ResizeMode.Stretch
            )

            header.setMinimumSectionSize(85)

        diagnostic_header = (
            self.diagnostic_table.horizontalHeader()
        )

        diagnostic_header.setSectionResizeMode(
            0,
            QHeaderView.ResizeMode.ResizeToContents,
        )

        diagnostic_header.setSectionResizeMode(
            1,
            QHeaderView.ResizeMode.ResizeToContents,
        )

        diagnostic_header.setSectionResizeMode(
            4,
            QHeaderView.ResizeMode.ResizeToContents,
        )

    def diagnostic_page(self):
        widget = super().diagnostic_page()

        layout = widget.layout()

        self.auto_mode_check = QCheckBox(
            "Автоматически определять метку конфигурации"
        )

        self.auto_mode_check.setChecked(True)

        self.auto_mode_check.toggled.connect(
            self.mode.setDisabled
        )

        self.mode.setEnabled(False)

        layout.insertWidget(3, self.auto_mode_check)

        filters = QHBoxLayout()

        self.result_search = QLineEdit()
        self.result_search.setPlaceholderText(
            "Поиск сервиса..."
        )

        self.result_filter = QComboBox()

        self.result_filter.addItems([
            "Все результаты",
            "Только успешные",
            "Только медленные",
            "HTTP 403 / 429",
            "Сетевые ошибки",
            "Избранные",
        ])

        filters.addWidget(self.result_search, 2)
        filters.addWidget(self.result_filter, 1)

        layout.insertLayout(4, filters)

        self.result_search.textChanged.connect(
            self.filter_results
        )

        self.result_filter.currentTextChanged.connect(
            self.filter_results
        )

        self.advanced_summary = label(
            "Подробная статистика появится после проверки.",
            "Subtitle",
        )

        layout.insertWidget(
            6,
            self.advanced_summary,
        )

        return widget

    def automatic_profile_label(self):
        names = process_names()
        zapret = bool(
            names & APPLICATIONS["Zapret"]
        )

        profile = installed_profile()

        if zapret:
            text = profile or "Профиль неизвестен"

            path = self.settings.get("zapret_path", "")

            if path and valid_zapret_directory(Path(path)):
                version = installation_version(path)

                text = (
                    f"Zapret {version} | {text}"
                    " [по записи службы]"
                )
            else:
                text = f"Zapret | {text}"

        else:
            text = "Без процесса Zapret"

        if self.warp_status == "Подключён":
            text += " | WARP ON"

        elif self.warp_status == "Отключён":
            text += " | WARP OFF"

        else:
            text += " | WARP ?"

        return text

    def start_diagnostics(self):
        if self.diagnostics_running():
            return

        if self.auto_mode_check.isChecked():
            self.mode.setCurrentText(
                self.automatic_profile_label()
            )

        selected = self.category.currentText()

        if selected in SERVICES and not SERVICES[selected]:
            QMessageBox.information(
                self,
                APP_NAME,
                "В этой категории пока нет сервисов.",
            )
            return

        self.result_search.clear()
        self.result_filter.setCurrentIndex(0)

        self.advanced_summary.setText(
            "Выполняется измерение..."
        )

        super().start_diagnostics()

        if self.diagnostics_running():
            self.auto_mode_check.setEnabled(False)

    def receive_result(self, result):
        super().receive_result(result)
        self.filter_results()

    def finish_diagnostics(self, data):
        super().finish_diagnostics(data)

        self.auto_mode_check.setEnabled(True)

        self.mode.setEnabled(
            not self.auto_mode_check.isChecked()
        )

        if not data.get("cancelled"):
            self.update_advanced_summary(
                data.get("results", [])
            )

            self.update_region_results()
            self.update_guard()

    def load_history_result(self):
        super().load_history_result()

        self.update_advanced_summary(
            self.current_results
        )

        self.update_region_results()
        self.update_guard()
        self.filter_results()

    def update_advanced_summary(self, results):
        if not results:
            self.advanced_summary.setText(
                "Нет результатов."
            )
            return

        total = len(results)

        responses = sum(
            result.get("code", 0) > 0
            for result in results
        )

        success = sum(
            200 <= result.get("code", 0) < 400
            for result in results
        )

        rejected = sum(
            result.get("code", 0) in (403, 429)
            for result in results
        )

        unavailable = sum(
            result.get("code", 0) == 0
            for result in results
        )

        self.advanced_summary.setText(
            f"Получен HTTP-ответ: {responses}/{total}"
            f" ({responses / total * 100:.1f}%)"
            f"    •    HTTP 403/429: {rejected}"
            f"    •    Без итогового HTTP-ответа: {unavailable}"
        )

        self.diagnostic_summary.setText(
            f"Успешный HTTP-статус: {success}/{total}"
            f"    •    Оценка прежней методики: "
            f"{calculate_score(results):.1f}/100"
        )

        self.last_check_label.setText(
            f"Последняя открытая проверка: "
            f"{success}/{total} успешных HTTP-ответов"
            f" • {rejected} отказов доступа"
        )

    def filter_results(self, *args):
        search = self.result_search.text().casefold()
        mode = self.result_filter.currentIndex()

        favorites = set(
            self.settings.get(
                "favorites",
                DEFAULT_FAVORITES,
            )
        )

        for index, result in enumerate(
            self.current_results
        ):
            name = result.get("name", "")
            code = result.get("code", 0)
            ms = result.get("ms")

            visible = search in name.casefold()

            if mode == 1:
                visible &= 200 <= code < 400

            elif mode == 2:
                visible &= ms is not None and ms >= 3000

            elif mode == 3:
                visible &= code in (403, 429)

            elif mode == 4:
                visible &= code == 0

            elif mode == 5:
                visible &= name in favorites

            self.diagnostic_table.setRowHidden(
                index,
                not visible,
            )

    # --------------------------------------------------------
    # DNS
    # --------------------------------------------------------

    def dns_page(self):
        widget, layout = self.page(
            "DNS Manager",
            "Сравнение DNS-резолверов без изменения настроек Windows",
        )

        row = QHBoxLayout()

        self.dns_system_card = MetricCard(
            "Системные DNS",
            "Определение...",
        )

        self.dns_best_card = MetricCard(
            "Минимальная медиана",
            "Нет данных",
        )

        row.addWidget(self.dns_system_card)
        row.addWidget(self.dns_best_card)

        layout.addLayout(row)

        row = QHBoxLayout()

        self.dns_domain = QLineEdit("example.com")

        self.dns_run = button(
            "Проверить DNS",
            self.start_dns,
        )

        row.addWidget(self.dns_domain, 1)
        row.addWidget(self.dns_run)

        layout.addLayout(row)

        self.dns_table = table([
            "Резолвер",
            "Адрес",
            "Время",
            "Ответы",
            "Состояние",
        ])

        self.dns_table.setMinimumHeight(290)

        self.dns_table.cellDoubleClicked.connect(
            self.show_dns_details
        )

        layout.addWidget(self.dns_table)

        self.dns_summary = label(
            "Введите имя публичного домена без https://.",
            "Subtitle",
        )

        layout.addWidget(self.dns_summary)

        layout.addWidget(
            label(
                "Запросы отправляются указанным DNS-провайдерам. "
                "Не вводите внутренние имена своей локальной сети. "
                "Обычный DNS и DoH измеряются разными методами.",
                "Subtitle",
            )
        )

        layout.addWidget(
            label(
                "Различия IP-адресов могут быть результатом работы CDN. "
                "Проверка не меняет выходной IP и настройки Windows.",
                "Subtitle",
            )
        )

        try:
            resolver = dns.resolver.Resolver()

            nameservers = [
                str(value)
                for value in resolver.nameservers
            ]

            self.dns_system_card.update_value(
                nameservers[0] if nameservers else "Не определён",
                f"Обнаружено: {len(nameservers)}",
                BLUE,
            )

        except Exception:
            self.dns_system_card.update_value(
                "Не определён",
                "",
                YELLOW,
            )

        layout.addStretch()

        return widget

    def start_dns(self):
        if self.dns_worker and self.dns_worker.isRunning():
            return

        domain = self.dns_domain.text().strip().rstrip(".")

        try:
            domain = domain.encode("idna").decode("ascii")

            if (
                len(domain) > 253
                or "." not in domain
                or not all(
                    re.fullmatch(
                        r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?",
                        part,
                    )
                    for part in domain.split(".")
                )
            ):
                raise ValueError

        except (ValueError, UnicodeError):
            QMessageBox.warning(
                self,
                APP_NAME,
                "Введите корректное доменное имя.",
            )
            return

        self.dns_results = []
        self.dns_table.setRowCount(0)
        self.dns_run.setEnabled(False)

        self.dns_summary.setText(
            f"Проверяется {domain}..."
        )

        self.dns_worker = DNSWorker(domain)

        self.dns_worker.result_ready.connect(
            self.receive_dns_result
        )

        self.dns_worker.completed.connect(
            self.finish_dns
        )

        self.dns_worker.start()

        self.log(
            "Запущена диагностика DNS"
        )

    def receive_dns_result(self, result):
        row = len(self.dns_results)

        self.dns_results.append(result)

        total = 1 if result.get("doh") else 3

        success = result["success"]

        color = (
            GREEN if success == total
            else YELLOW if success
            else RED
        )

        median = result["median"]

        set_row(
            self.dns_table,
            row,
            [
                result["name"],
                result["address"],
                f"{median} мс"
                if median is not None else "—",
                f"{success}/{total}",
                result["state"],
            ],
            {3: color, 4: color},
        )

    def finish_dns(self):
        self.dns_run.setEnabled(True)

        candidates = [
            item for item in self.dns_results
            if item["success"] == 3
            and item["median"] is not None
            and not item.get("doh")
        ]

        if candidates:
            best = min(
                candidates,
                key=lambda item: item["median"],
            )

            self.dns_best_card.update_value(
                f"{best['median']} мс",
                best["name"],
                GREEN,
            )
        else:
            self.dns_best_card.update_value(
                "Нет данных",
                "Нет трёх успешных ответов",
                YELLOW,
            )

        self.dns_summary.setText(
            "Проверка завершена. "
            "Двойной клик по строке — подробности. "
            "Минимальное время одного теста не гарантирует "
            "лучший DNS для всех сайтов."
        )

        self.log("Диагностика DNS завершена")

    def show_dns_details(self, row, column):
        if row >= len(self.dns_results):
            return

        result = self.dns_results[row]

        lines = [
            f"Резолвер: {result['name']}",
            f"Состояние: {result['state']}",
            "",
            "Полученные A-записи:",
        ]

        lines.extend(result["records"] or ["Нет"])

        if result["errors"]:
            lines.append("")
            lines.append("Ошибки:")
            lines.extend(result["errors"])

        QMessageBox.information(
            self,
            "DNS — подробности",
            "\n".join(lines),
        )

    # --------------------------------------------------------
    # REGION
    # --------------------------------------------------------

    def region_page(self):
        widget, layout = self.page(
            "Region Intelligence",
            "Выходной IP и результаты проверок ИИ-сервисов",
        )

        row = QHBoxLayout()

        self.region_ip_card = MetricCard(
            "Внешний IP",
            "Не проверен",
        )

        self.region_country_card = MetricCard(
            "Страна IP",
            "Не проверена",
        )

        row.addWidget(self.region_ip_card)
        row.addWidget(self.region_country_card)

        layout.addLayout(row)

        self.region_button = button(
            "Проверить внешний IP и регион",
            self.start_region_check,
        )

        layout.addWidget(self.region_button)

        self.region_provider = label(
            "Внешние запросы выполняются только по кнопке.",
            "Subtitle",
        )

        layout.addWidget(self.region_provider)

        self.region_table = table([
            "Сервис",
            "HTTPS",
            "Интерпретация",
        ])

        self.region_table.setMinimumHeight(310)

        layout.addWidget(self.region_table)

        layout.addWidget(
            button(
                "Проверить ИИ-сервисы",
                self.open_ai_tests,
                True,
            )
        )

        layout.addWidget(
            label(
                "HTTP 403 не доказывает региональную блокировку. "
                "HTTP 200 не подтверждает доступ к генерации "
                "или авторизацию пользователя.",
                "Subtitle",
            )
        )

        return widget

    def open_ai_tests(self):
        self.category.setCurrentText("ИИ-сервисы")
        self.go("Проверка сервисов")

    def start_region_check(self):
        if (
            self.region_worker
            and self.region_worker.isRunning()
        ):
            return

        answer = QMessageBox.question(
            self,
            APP_NAME,
            "Для определения региона будет отправлен "
            "HTTPS-запрос к ipinfo.io.\n\n"
            "Сервис увидит ваш выходной IP. "
            "Полный адрес в отчёты не записывается.\n\n"
            "Продолжить?",
        )

        if answer != QMessageBox.StandardButton.Yes:
            return

        self.region_button.setEnabled(False)

        self.region_provider.setText(
            "Выполняется проверка..."
        )

        self.region_worker = RegionWorker()

        self.region_worker.completed.connect(
            self.receive_region_result
        )

        self.region_worker.start()

    def receive_region_result(self, result):
        self.region_button.setEnabled(True)

        if result["ok"]:
            self.region_ip_card.update_value(
                result["ip"],
                f"IPv{result['version']}",
                BLUE,
            )

            self.region_country_card.update_value(
                result["country"],
                "По данным ipinfo.io",
                GREEN,
            )

            self.region_provider.setText(
                f"Организация: {result['organization']}"
            )

            self.log(
                "Завершена проверка региона"
            )
        else:
            self.region_provider.setText(
                f"Ошибка: {result['error']}"
            )

    def update_region_results(self):
        if not hasattr(self, "region_table"):
            return

        names = set()

        for category in (
            "ИИ-сервисы",
            "ИИ-агрегаторы",
            "ИИ для разработки",
            "Генерация контента",
        ):
            names.update(SERVICES[category])

        self.region_table.setRowCount(0)

        for result in self.current_results:
            if result["name"] not in names:
                continue

            code = result.get("code", 0)

            if 200 <= code < 400:
                state = "Веб-страница доступна"
                color = GREEN

            elif code == 403:
                state = "Причина отказа неизвестна"
                color = PURPLE

            elif code == 429:
                state = "Ограничение запросов"
                color = YELLOW

            elif code == 0:
                state = "Ошибка соединения"
                color = RED

            else:
                state = "Требуется проверка"
                color = ORANGE

            set_row(
                self.region_table,
                self.region_table.rowCount(),
                [
                    result["name"],
                    result["status"],
                    state,
                ],
                {1: color, 2: color},
            )

    # --------------------------------------------------------
    # CUSTOM CATALOG
    # --------------------------------------------------------

    def catalog_page(self):
        widget, layout = self.page(
            "Мои сервисы",
            "Пользовательские HTTPS-сайты и избранное",
        )

        self.catalog_search = QLineEdit()

        self.catalog_search.setPlaceholderText(
            "Найти сервис..."
        )

        self.catalog_search.textChanged.connect(
            self.update_catalog
        )

        layout.addWidget(self.catalog_search)

        self.catalog_table = table([
            "Название",
            "Адрес",
            "Избранное",
        ])

        self.catalog_table.setMinimumHeight(375)

        layout.addWidget(self.catalog_table)

        row = QHBoxLayout()

        row.addWidget(
            button(
                "Добавить сайт",
                self.add_custom_service,
            )
        )

        row.addWidget(
            button(
                "Избранное ±",
                self.toggle_favorite,
                True,
            )
        )

        row.addWidget(
            button(
                "Удалить свой сайт",
                self.remove_custom_service,
                True,
            )
        )

        layout.addLayout(row)

        layout.addWidget(
            button(
                "Перейти к проверке избранного",
                self.open_favorites,
                True,
            )
        )

        layout.addWidget(
            label(
                "Добавляйте только публичные HTTPS-адреса "
                "без паролей, токенов и персональных параметров.",
                "Subtitle",
            )
        )

        return widget

    def update_catalog(self, *args):
        if not hasattr(self, "catalog_table"):
            return

        catalog = service_catalog()

        favorites = self.settings.get(
            "favorites",
            DEFAULT_FAVORITES,
        )

        search = self.catalog_search.text().casefold()

        self.catalog_table.setRowCount(0)

        for name in sorted(catalog, key=str.casefold):
            if search not in name.casefold():
                continue

            favorite = name in favorites

            set_row(
                self.catalog_table,
                self.catalog_table.rowCount(),
                [
                    name,
                    catalog[name],
                    "Да" if favorite else "Нет",
                ],
                {2: GREEN if favorite else MUTED},
            )

    def selected_catalog_name(self):
        row = self.catalog_table.currentRow()

        if row < 0:
            return None

        return self.catalog_table.item(row, 0).text()

    def add_custom_service(self):
        name, ok = QInputDialog.getText(
            self,
            "Новый сервис",
            "Название:",
        )

        if not ok or not name.strip():
            return

        name = name.strip()

        if name in service_catalog():
            QMessageBox.warning(
                self,
                APP_NAME,
                "Такое название уже используется.",
            )
            return

        url, ok = QInputDialog.getText(
            self,
            "Новый сервис",
            "Публичный HTTPS-адрес:",
            text="https://",
        )

        if not ok:
            return

        url = url.strip()

        try:
            parsed = urllib.parse.urlsplit(url)

            hostname = parsed.hostname or ""

            if (
                parsed.scheme != "https"
                or "." not in hostname
                or parsed.username is not None
                or parsed.password is not None
                or parsed.query
                or parsed.fragment
                or parsed.port not in (None, 443)
                or hostname.lower().endswith(
                    (".local", ".localhost", ".lan", ".internal")
                )
            ):
                raise ValueError

            try:
                addr = ipaddress.ip_address(hostname)
            except ValueError:
                addr = None

            if addr is not None:
                raise ValueError

            if not re.fullmatch(
                r"[a-zA-Z0-9.-]+",
                hostname,
            ):
                raise ValueError

        except ValueError:
            QMessageBox.warning(
                self,
                APP_NAME,
                "Нужен публичный HTTPS-адрес без "
                "параметров и нестандартного порта.",
            )
            return

        SERVICES["Мои сервисы"][name] = url

        save_custom_services(
            SERVICES["Мои сервисы"]
        )

        self.update_catalog()

        self.log(
            "Добавлен пользовательский сервис"
        )

    def toggle_favorite(self):
        name = self.selected_catalog_name()

        if not name:
            return

        favorites = list(
            self.settings.get(
                "favorites",
                DEFAULT_FAVORITES,
            )
        )

        if name in favorites:
            favorites.remove(name)
        else:
            favorites.append(name)

        self.settings["favorites"] = favorites

        save_settings(self.settings)
        update_favorites(favorites)
        self.update_catalog()

    def remove_custom_service(self):
        name = self.selected_catalog_name()

        if not name:
            return

        if name not in SERVICES["Мои сервисы"]:
            QMessageBox.information(
                self,
                APP_NAME,
                "Встроенный сервис удалить нельзя.",
            )
            return

        del SERVICES["Мои сервисы"][name]

        save_custom_services(
            SERVICES["Мои сервисы"]
        )

        favorites = list(
            self.settings.get(
                "favorites",
                DEFAULT_FAVORITES,
            )
        )

        if name in favorites:
            favorites.remove(name)

        self.settings["favorites"] = favorites

        save_settings(self.settings)
        update_favorites(favorites)
        self.update_catalog()

    def open_favorites(self):
        self.category.setCurrentText("Избранное")
        self.go("Проверка сервисов")

    # --------------------------------------------------------
    # INSTALLATIONS
    # --------------------------------------------------------

    def installations_page(self):
        widget, layout = self.page(
            "Установленные сборки",
            "Обнаружение локальных версий Zapret",
        )

        self.installation_table = table([
            "Версия",
            "Движок",
            "Профилей",
            "Каталог",
        ])

        self.installation_table.setMinimumHeight(280)

        layout.addWidget(self.installation_table)

        row = QHBoxLayout()

        row.addWidget(
            button(
                "Найти сборки",
                self.refresh_installations,
            )
        )

        row.addWidget(
            button(
                "Использовать выбранную папку",
                self.use_installation,
                True,
            )
        )

        layout.addLayout(row)

        self.installation_info = label(
            "",
            "Subtitle",
        )

        layout.addWidget(self.installation_info)

        layout.addWidget(
            label(
                "Выбор папки изменяет только настройки FreeNet. "
                "Службы и BAT-профили не запускаются.",
                "Subtitle",
            )
        )

        layout.addStretch()

        return widget

    def refresh_installations(self):
        configured = self.settings.get(
            "zapret_path",
            "",
        )

        self.installations = discover_installations(
            configured
        )

        self.installation_table.setRowCount(0)

        for index, folder in enumerate(
            self.installations
        ):
            set_row(
                self.installation_table,
                index,
                [
                    installation_version(folder),
                    installation_engine(folder),
                    len(profiles_in(str(folder))),
                    str(folder),
                ],
                {0: BLUE, 2: GREEN},
            )

            self.installation_table.item(
                index,
                3,
            ).setToolTip(str(folder))

        self.installation_info.setText(
            f"Найдено сборок: {len(self.installations)}"
        )

        if (
            self.installations
            and not valid_zapret_directory(
                Path(configured)
            )
        ):
            folder = self.installations[0]

            self.settings["zapret_path"] = str(folder)

            self.zapret_path.setText(str(folder))

            save_settings(self.settings)

            self.refresh_profiles()

            self.log(
                "Автоматически обнаружена папка Zapret"
            )

    def use_installation(self):
        index = self.installation_table.currentRow()

        if index < 0:
            return

        folder = self.installations[index]

        self.settings["zapret_path"] = str(folder)

        self.zapret_path.setText(str(folder))

        save_settings(self.settings)

        self.refresh_profiles()

        self.go("Профили Zapret")

    # --------------------------------------------------------
    # SERVICE GUARD
    # --------------------------------------------------------

    def guard_page(self):
        widget, layout = self.page(
            "Service Guard",
            "Наблюдение за важными сервисами",
        )

        self.guard_table = table([
            "Сервис",
            "Результат",
            "Время",
            "Состояние",
        ])

        self.guard_table.setMinimumHeight(340)

        layout.addWidget(self.guard_table)

        layout.addWidget(
            button(
                "Обновить результаты",
                self.update_guard,
            )
        )

        layout.addWidget(
            button(
                "Настроить защищённые сервисы",
                lambda: self.go("Настройки"),
                True,
            )
        )

        layout.addWidget(
            label(
                "Service Guard показывает состояние по последней "
                "открытой проверке. Автоматическая смена и откат "
                "сетевых конфигураций не выполняются.",
                "Subtitle",
            )
        )

        self.guard_summary = label(
            "Откройте или выполните проверку.",
            "Subtitle",
        )

        layout.addWidget(self.guard_summary)

        layout.addStretch()

        return widget

    def update_guard(self):
        if not hasattr(self, "guard_table"):
            return

        protected = self.settings.get(
            "protected",
            DEFAULTS["protected"],
        )

        results = {
            result["name"]: result
            for result in self.current_results
        }

        self.guard_table.setRowCount(0)

        good = 0
        problems = 0
        missing = 0

        for name in protected:
            result = results.get(name)

            if result is None:
                status = "Не проверялся"
                latency = "—"
                state = "Нет данных"
                color = MUTED
                missing += 1

            else:
                status = result.get("status", "—")

                ms = result.get("ms")

                latency = (
                    f"{ms} мс"
                    if ms is not None else "—"
                )

                if (
                    200 <= result.get("code", 0) < 400
                    and result.get("success_rate", 0) == 1
                ):
                    if ms is not None and ms >= 3000:
                        state = "Медленно"
                        color = ORANGE
                        problems += 1

                    else:
                        state = "Ответ получен"
                        color = GREEN
                        good += 1

                else:
                    state = "Требуется проверка"
                    color = YELLOW
                    problems += 1

            set_row(
                self.guard_table,
                self.guard_table.rowCount(),
                [
                    name,
                    status,
                    latency,
                    state,
                ],
                {3: color},
            )

        self.guard_summary.setText(
            f"Ответ получен: {good}"
            f"    •    Требуют внимания: {problems}"
            f"    •    Нет данных: {missing}"
        )

    # --------------------------------------------------------
    # EXIT
    # --------------------------------------------------------

    def closeEvent(self, event):
        close_to_tray = (
            not self.closing
            and self.settings.get("close_to_tray", True)
            and self.tray is not None
        )

        if not close_to_tray:
            for worker in (
                self.dns_worker,
                self.region_worker,
            ):
                if worker and worker.isRunning():
                    QMessageBox.information(
                        self,
                        APP_NAME,
                        "Дождитесь завершения диагностики DNS "
                        "или определения региона.",
                    )

                    self.closing = False
                    event.ignore()
                    return

        super().closeEvent(event)


FreeNet = FreeNet050

'''

updated = original.replace(
    'VERSION = "0.4.0"',
    'VERSION = "0.5.0"',
    1,
)

updated = updated.replace(
    'EDITION = "Network Intelligence"',
    'EDITION = "Smart Network Edition"',
    1,
)

updated = updated.replace(
    'label("NETWORK INTELLIGENCE", "Subtitle")',
    'label("SMART NETWORK EDITION", "Subtitle")',
)

updated = updated.replace(
    "\ndef main():",
    "\n" + extension + "\n\ndef main():",
    1,
    )

try:
    ast.parse(updated)
    compile(updated, "main.py", "exec")
except SyntaxError as exc:
    raise SystemExit(
        f"ERROR: Generated file failed syntax check: {exc}"
    )

temporary = SOURCE.with_suffix(".new")

temporary.write_text(
    updated,
    encoding="utf-8",
)

os.replace(temporary, SOURCE)

if REQUIREMENTS.exists():
    requirements = REQUIREMENTS.read_text(
        encoding="utf-8-sig"
    )
else:
    requirements = (
        "PySide6>=6.8,<7\n"
        "psutil>=6.0,<8\n"
        "httpx>=0.27,<1\n"
        "pyinstaller>=6.10,<7\n"
    )

if "dnspython" not in requirements.lower():
    requirements += "\ndnspython>=2.6,<3\n"

REQUIREMENTS.write_text(
    requirements,
    encoding="utf-8",
)

print()
print("=" * 60)
print("FreeNet Desktop updated to 0.5.0")
print("Smart Network Edition")
print("=" * 60)
print()
print("Syntax check: OK")
print("Previous main.py backup:")
print(backup_path)
print()
print("Updated file:")
print(SOURCE)
print()
print("No Windows network settings were changed.")
print()