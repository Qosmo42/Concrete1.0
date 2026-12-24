import ast
import os
import re
import shutil
import sqlite3
from datetime import datetime
from pathlib import Path

BASE = Path(__file__).resolve().parent
MAIN = BASE / "main.py"

DATA = (
        Path(os.environ.get("LOCALAPPDATA", str(Path.home())))
        / "FreeNet"
)

STAMP = datetime.now().strftime("%Y%m%d_%H%M%S_%f")
BACKUP = BASE / "version_backups" / f"update_060_{STAMP}"

print("=" * 60)
print(" FreeNet Desktop 0.6.0 - Strategy Lab Edition")
print("=" * 60)

if not MAIN.exists():
    raise SystemExit("ОШИБКА: main.py не найден.")

source = MAIN.read_text(encoding="utf-8-sig")

if not re.search(
        r'(?m)^VERSION\s*=\s*["\']0\.5\.0["\']',
        source
):
    raise SystemExit(
        "ОШИБКА: обновлятор предназначен только для версии 0.5.0."
    )

required = [
    "class FreeNet050(",
    "FreeNet = FreeNet050",
    "def main():",
    "class HistoryDatabase",
    "def service_catalog(",
    "def profiles_in(",
]

for marker in required:
    if marker not in source:
        raise SystemExit(
            f"ОШИБКА: неизвестная структура main.py: {marker}"
        )

if "class FreeNet060(" in source:
    raise SystemExit("Обновление уже установлено.")

BACKUP.mkdir(parents=True, exist_ok=False)

print("[1/5] Резервное копирование...")

shutil.copy2(MAIN, BACKUP / "main_050.py")

for name in [
    "settings.json",
    "custom_services.json",
]:
    file = DATA / name
    if file.is_file():
        shutil.copy2(file, BACKUP / name)

db_file = DATA / "history.sqlite3"

if db_file.is_file():
    from contextlib import closing

    with closing(sqlite3.connect(
            db_file.as_uri() + "?mode=ro",
            uri=True
    )) as old_db:
        with closing(sqlite3.connect(
                BACKUP / "history.sqlite3"
        )) as new_db:
            old_db.backup(new_db)

print("[2/5] Подготовка Strategy Lab...")

extension = r'''

# ============================================================
# FreeNet Desktop 0.6.0 - Strategy Lab Edition
# ============================================================

import hashlib
import difflib
from collections import defaultdict
from PySide6.QtWidgets import QTabWidget


EDITION = "Strategy Lab Edition"

LAB_ROOT = ROOT / "StrategyLab"
LAB_SNAPSHOTS = LAB_ROOT / "Snapshots"
LAB_LIBRARY = LAB_ROOT / "library.json"
LAB_PRIORITIES = LAB_ROOT / "priorities.json"

LAB_ROOT.mkdir(parents=True, exist_ok=True)
LAB_SNAPSHOTS.mkdir(parents=True, exist_ok=True)


def lab_read_json(path, fallback):
    try:
        return json.loads(
            path.read_text(encoding="utf-8-sig")
        )
    except (OSError, ValueError, TypeError):
        return fallback


def lab_save_json(path, data):
    temporary = path.with_suffix(".tmp")

    temporary.write_text(
        json.dumps(
            data,
            ensure_ascii=False,
            indent=2
        ),
        encoding="utf-8"
    )

    os.replace(temporary, path)


def lab_hash(file):
    digest = hashlib.sha256()

    with file.open("rb") as stream:
        while True:
            block = stream.read(1024 * 256)

            if not block:
                break

            digest.update(block)

    return digest.hexdigest()


def lab_family(name):
    upper = name.upper()

    if "FAKE TLS AUTO" in upper:
        return "FAKE TLS AUTO"

    if "SIMPLE FAKE" in upper:
        return "SIMPLE FAKE"

    if "EXP" in upper:
        return "EXP"

    if "ALT" in upper:
        return "ALT"

    if upper == "GENERAL":
        return "GENERAL"

    return "Другое"


def lab_normalize(text):
    lines = []

    for line in text.splitlines():
        line = line.strip()

        if not line:
            continue

        if line.startswith("::"):
            continue

        if re.match(r"(?i)^@?rem(?:\s|$)", line):
            continue

        lines.append(line)

    return "\n".join(lines)


def lab_similarity(first, second):
    a = lab_normalize(first)
    b = lab_normalize(second)

    if not a or not b:
        return 0.0

    return round(
        difflib.SequenceMatcher(
            None,
            a,
            b,
            autojunk=True
        ).ratio() * 100,
        1
    )


def lab_inventory(folder):
    folder = Path(folder)

    items = {}
    errors = []

    groups = [
        (folder, "*.bat", "BAT"),
        (folder / "bin", "*", "Компонент"),
        (folder / "lists", "*", "Список"),
        (folder / "utils", "*.enabled", "Настройка"),
        (folder / "lua", "*.lua", "Lua"),
    ]

    for directory, mask, kind in groups:
        if not directory.is_dir():
            continue

        for file in sorted(
            directory.glob(mask),
            key=lambda x: x.name.casefold()
        ):
            try:
                if not file.is_file():
                    continue

                if file.is_symlink():
                    continue

                resolved = file.resolve()

                if not resolved.is_relative_to(folder.resolve()):
                    continue

                size = file.stat().st_size

                relative = str(file.relative_to(folder))

                if size > 32 * 1024 * 1024:
                    errors.append(
                        f"{relative}: пропущен, больше 32 МиБ"
                    )
                    continue

                items[relative] = {
                    "size": size,
                    "kind": kind,
                    "sha256": lab_hash(file),
                    "modified": datetime.fromtimestamp(
                        file.stat().st_mtime
                    ).strftime("%Y-%m-%d %H:%M:%S")
                }

            except OSError as error:
                errors.append(
                    f"{file.name}: {error}"
                )

    return items, errors


class LabScanWorker(QThread):
    completed = Signal(object)

    def __init__(self, folder):
        super().__init__()
        self.folder = Path(folder)

    def run(self):
        try:
            files, errors = lab_inventory(self.folder)

            profiles = []

            for file in profiles_in(self.folder):
                try:
                    if file.is_symlink():
                        continue

                    if not file.resolve().is_relative_to(
                        self.folder.resolve()
                    ):
                        continue

                    if file.stat().st_size > 256 * 1024:
                        errors.append(
                            f"{file.name}: слишком большой BAT"
                        )
                        continue

                    text = read_text_safe(file)

                    profile = {
                        "name": file.stem,
                        "filename": file.name,
                        "family": lab_family(file.stem),
                        "size": file.stat().st_size,
                        "lines": len(text.splitlines()),
                        "sha256": lab_hash(file),
                        "text": text,
                    }

                    profiles.append(profile)

                except Exception as error:
                    errors.append(
                        f"{file.name}: {error}"
                    )

            self.completed.emit({
                "ok": True,
                "folder": str(self.folder),
                "created": now_text(),
                "files": files,
                "profiles": profiles,
                "errors": errors,
            })

        except Exception as error:
            self.completed.emit({
                "ok": False,
                "error": str(error)
            })


class FreeNet060(FreeNet050):

    def __init__(self):
        self.lab_worker = None
        self.lab_data = None

        self.lab_library = lab_read_json(
            LAB_LIBRARY, []
        )

        if not isinstance(self.lab_library, list):
            self.lab_library = []

        self.lab_priorities = lab_read_json(
            LAB_PRIORITIES, {}
        )

        if not isinstance(self.lab_priorities, dict):
            self.lab_priorities = {}

        super().__init__()

        self.setWindowTitle(
            f"{APP_NAME} {VERSION} — {EDITION}"
        )

        self.lab_refresh_snapshots()
        self.lab_refresh_library()
        self.lab_refresh_priorities()
        self.lab_refresh_matrix()
        self.lab_restore_last_check()

        self.log(
            "Strategy Lab 0.6.0 загружен."
        )

    def build_ui(self):
        super().build_ui()

        self.add_page(
            "Strategy Lab",
            self.lab_page()
        )

        self.add_page(
            "Матрица профилей",
            self.matrix_page()
        )

        self.add_page(
            "Мои конфигурации",
            self.library_page()
        )

        self.add_page(
            "Приоритеты",
            self.priorities_page()
        )

    def lab_restore_last_check(self):
        try:
            rows = self.database.rows()

            if not rows:
                return

            last = rows[0]

            self.last_check_label.setText(
                f"Последняя проверка: {last[1]}  •  "
                f"{last[5]}  •  "
                f"{float(last[6]):.1f}/100"
            )

        except Exception:
            logging.exception(
                "Не удалось загрузить последнюю проверку"
            )

    def lab_page(self):
        widget, layout = self.page(
            "Strategy Lab",
            "Локальный анализ конфигураций и компонентов. "
            "BAT-файлы не запускаются."
        )

        cards = QGridLayout()

        self.lab_count_card = MetricCard(
            "Профилей", "—"
        )

        self.lab_unique_card = MetricCard(
            "Уникальных", "—"
        )

        self.lab_duplicate_card = MetricCard(
            "Дубликатов", "—"
        )

        self.lab_files_card = MetricCard(
            "Файлов", "—"
        )

        cards.addWidget(self.lab_count_card, 0, 0)
        cards.addWidget(self.lab_unique_card, 0, 1)
        cards.addWidget(self.lab_duplicate_card, 0, 2)
        cards.addWidget(self.lab_files_card, 0, 3)

        layout.addLayout(cards)

        self.lab_path = label(
            "Используется папка Zapret из настроек."
        )

        layout.addWidget(self.lab_path)

        actions = QHBoxLayout()

        self.lab_scan_button = button(
            "Сканировать сборку",
            self.lab_scan
        )

        actions.addWidget(self.lab_scan_button)

        actions.addWidget(button(
            "Сохранить снимок",
            self.lab_save_snapshot,
            True
        ))

        actions.addWidget(button(
            "Добавить в библиотеку",
            self.lab_add_candidate,
            True
        ))

        actions.addStretch()

        layout.addLayout(actions)

        self.lab_status = label(
            "Ожидание сканирования."
        )

        layout.addWidget(self.lab_status)

        tabs = QTabWidget()

        self.lab_profiles_table = table([
            "Профиль",
            "Семейство",
            "Байт",
            "Строк",
            "SHA-256",
            "Статус",
        ])

        self.lab_profiles_table.setMinimumHeight(320)

        tabs.addTab(
            self.lab_profiles_table,
            "Профили"
        )

        self.lab_files_table = table([
            "Файл",
            "Тип",
            "Размер",
            "Изменён",
            "SHA-256",
        ])

        self.lab_files_table.setMinimumHeight(320)

        tabs.addTab(
            self.lab_files_table,
            "Компоненты"
        )

        comparison = QWidget()
        compare_layout = QVBoxLayout(comparison)

        compare_controls = QHBoxLayout()

        self.lab_first = QComboBox()
        self.lab_second = QComboBox()

        compare_controls.addWidget(self.lab_first)
        compare_controls.addWidget(self.lab_second)

        compare_controls.addWidget(button(
            "Сравнить",
            self.lab_compare_profiles
        ))

        compare_layout.addLayout(compare_controls)

        self.lab_similarity_label = label(
            "Выбери два профиля."
        )

        compare_layout.addWidget(
            self.lab_similarity_label
        )

        self.lab_diff_output = QTextEdit()
        self.lab_diff_output.setReadOnly(True)
        self.lab_diff_output.setMinimumHeight(260)
        self.lab_diff_output.setFont(
            QFont("Consolas", 10)
        )

        compare_layout.addWidget(
            self.lab_diff_output
        )

        tabs.addTab(
            comparison,
            "Сравнение"
        )

        snapshots = QWidget()
        snapshots_layout = QVBoxLayout(snapshots)

        snapshot_controls = QHBoxLayout()

        self.lab_snapshot_a = QComboBox()
        self.lab_snapshot_b = QComboBox()

        snapshot_controls.addWidget(
            self.lab_snapshot_a
        )

        snapshot_controls.addWidget(
            self.lab_snapshot_b
        )

        snapshot_controls.addWidget(button(
            "Сравнить снимки",
            self.lab_compare_snapshots
        ))

        snapshots_layout.addLayout(
            snapshot_controls
        )

        self.lab_snapshot_output = QTextEdit()
        self.lab_snapshot_output.setReadOnly(True)
        self.lab_snapshot_output.setMinimumHeight(280)

        snapshots_layout.addWidget(
            self.lab_snapshot_output
        )

        tabs.addTab(
            snapshots,
            "Снимки сборок"
        )

        layout.addWidget(tabs)

        return widget

    def lab_scan(self):
        if (
            self.lab_worker is not None
            and self.lab_worker.isRunning()
        ):
            return

        folder = Path(
            self.settings.get("zapret_path", "")
        )

        if not folder.is_dir() or not profiles_in(folder):
            QMessageBox.warning(
                self,
                "Strategy Lab",
                "Не найдена сборка с профилями general*.bat."
            )
            return

        self.lab_path.setText(str(folder))

        self.lab_status.setText(
            "Сканирование файлов..."
        )

        self.lab_scan_button.setEnabled(False)

        self.lab_worker = LabScanWorker(folder)

        self.lab_worker.completed.connect(
            self.lab_scan_finished
        )

        self.lab_worker.finished.connect(
            self.lab_worker_finished
        )

        self.lab_worker.start()

    def lab_worker_finished(self):
        self.lab_scan_button.setEnabled(True)

    def lab_scan_finished(self, data):
        if not data.get("ok"):
            self.lab_status.setText(
                "Ошибка: " + data.get("error", "")
            )
            return

        self.lab_data = data

        profiles = data["profiles"]
        files = data["files"]

        hashes = defaultdict(list)

        for profile in profiles:
            hashes[profile["sha256"]].append(
                profile["name"]
            )

        duplicates = len(profiles) - len(hashes)

        self.lab_count_card.update_value(
            str(len(profiles)),
            "BAT-конфигурации",
            BLUE
        )

        self.lab_unique_card.update_value(
            str(len(hashes)),
            "По содержимому",
            GREEN
        )

        self.lab_duplicate_card.update_value(
            str(duplicates),
            "Точные совпадения",
            YELLOW if duplicates else GREEN
        )

        self.lab_files_card.update_value(
            str(len(files)),
            "В инвентаризации",
            PURPLE
        )

        self.lab_profiles_table.setRowCount(
            len(profiles)
        )

        self.lab_first.clear()
        self.lab_second.clear()

        for row, profile in enumerate(profiles):
            repeated = (
                len(hashes[profile["sha256"]]) > 1
            )

            status = (
                "Совпадение"
                if repeated
                else "Уникальный"
            )

            set_row(
                self.lab_profiles_table,
                row,
                [
                    profile["name"],
                    profile["family"],
                    str(profile["size"]),
                    str(profile["lines"]),
                    profile["sha256"][:12],
                    status,
                ],
                {
                    5: YELLOW if repeated else GREEN
                }
            )

            for column in [0, 4, 5]:
                self.lab_profiles_table.item(
                    row, column
                ).setToolTip(
                    profile["sha256"]
                    + "\n"
                    + "\n".join(
                        hashes[profile["sha256"]]
                    )
                )

            self.lab_first.addItem(profile["name"])
            self.lab_second.addItem(profile["name"])

        if len(profiles) > 1:
            self.lab_second.setCurrentIndex(1)

        self.lab_files_table.setRowCount(len(files))

        for row, (name, info) in enumerate(files.items()):
            set_row(
                self.lab_files_table,
                row,
                [
                    name,
                    info["kind"],
                    format_size(info["size"]),
                    info["modified"],
                    info["sha256"][:12]
                ]
            )

            self.lab_files_table.item(
                row, 0
            ).setToolTip(name)

            self.lab_files_table.item(
                row, 4
            ).setToolTip(info["sha256"])

        self.lab_profiles_table.horizontalHeader().setSectionResizeMode(
            0, QHeaderView.ResizeMode.Stretch
        )

        self.lab_files_table.horizontalHeader().setSectionResizeMode(
            0, QHeaderView.ResizeMode.Stretch
        )

        self.lab_status.setText(
            f"Сканирование завершено: {data['created']}  •  "
            f"Профилей: {len(profiles)}  •  "
            f"Пропусков и ошибок: {len(data['errors'])}"
        )

        self.lab_status.setToolTip(
            "\n".join(data["errors"])
        )

        self.log(
            f"Strategy Lab: {len(profiles)} профилей, "
            f"{len(hashes)} уникальных, "
            f"{len(files)} файлов."
        )

    def lab_compare_profiles(self):
        if not self.lab_data:
            return

        profiles = self.lab_data["profiles"]

        first = self.lab_first.currentIndex()
        second = self.lab_second.currentIndex()

        if first < 0 or second < 0:
            return

        a = profiles[first]
        b = profiles[second]

        similarity = lab_similarity(
            a["text"],
            b["text"]
        )

        identical = a["sha256"] == b["sha256"]

        self.lab_similarity_label.setText(
            f"Текстовая похожесть: {similarity:.1f}%  •  "
            f"Размеры: {a['size']} / {b['size']} байт  •  "
            + (
                "Полное совпадение"
                if identical
                else "Содержимое различается"
            )
        )

        difference = "\n".join(
            difflib.unified_diff(
                a["text"].splitlines(),
                b["text"].splitlines(),
                fromfile=a["filename"],
                tofile=b["filename"],
                lineterm=""
            )
        )

        if not difference:
            difference = (
                "Текстовые строки совпадают. "
                "Двоичное совпадение проверяется отдельно."
            )

        self.lab_diff_output.setPlainText(
            difference
        )

    def lab_save_snapshot(self):
        if not self.lab_data:
            QMessageBox.information(
                self,
                "Снимок",
                "Сначала выполни сканирование."
            )
            return

        name, accepted = QInputDialog.getText(
            self,
            "Сохранить снимок",
            "Название снимка:"
        )

        if not accepted or not name.strip():
            return

        snapshot = {
            "name": name.strip(),
            "created": self.lab_data["created"],
            "folder": self.lab_data["folder"],
            "files": self.lab_data["files"],
            "errors": self.lab_data["errors"],
            "version": VERSION,
        }

        filename = datetime.now().strftime(
            "%Y%m%d_%H%M%S_%f.json"
        )

        lab_save_json(
            LAB_SNAPSHOTS / filename,
            snapshot
        )

        self.lab_refresh_snapshots()

        self.log(
            "Сохранён снимок: " + name.strip()
        )

        QMessageBox.information(
            self,
            "Снимок",
            "Снимок метаданных и контрольных сумм сохранён."
        )

    def lab_refresh_snapshots(self):
        self.lab_snapshot_a.clear()
        self.lab_snapshot_b.clear()

        for file in sorted(
            LAB_SNAPSHOTS.glob("*.json"),
            reverse=True
        ):
            data = lab_read_json(file, {})

            if not isinstance(data, dict):
                continue

            if "files" not in data:
                continue

            title = (
                str(data.get("name", file.stem))
                + " | "
                + str(data.get("created", ""))
            )

            self.lab_snapshot_a.addItem(
                title, str(file)
            )

            self.lab_snapshot_b.addItem(
                title, str(file)
            )

        if self.lab_snapshot_b.count() > 1:
            self.lab_snapshot_b.setCurrentIndex(1)

    def lab_compare_snapshots(self):
        a_path = self.lab_snapshot_a.currentData()
        b_path = self.lab_snapshot_b.currentData()

        if not a_path or not b_path:
            return

        a = lab_read_json(Path(a_path), {})
        b = lab_read_json(Path(b_path), {})

        a_files = a.get("files", {})
        b_files = b.get("files", {})

        added = sorted(
            set(b_files) - set(a_files)
        )

        removed = sorted(
            set(a_files) - set(b_files)
        )

        changed = sorted(
            name
            for name in set(a_files) & set(b_files)
            if a_files[name].get("sha256")
            != b_files[name].get("sha256")
        )

        unchanged = (
            len(set(a_files) & set(b_files))
            - len(changed)
        )

        lines = [
            "СРАВНЕНИЕ СНИМКОВ A → B",
            "",
            "A: " + str(a.get("name", "")),
            "B: " + str(b.get("name", "")),
            "",
            f"Добавлено: {len(added)}",
            f"Удалено: {len(removed)}",
            f"Изменено: {len(changed)}",
            f"Без изменений: {unchanged}",
            "",
        ]

        if a.get("errors") or b.get("errors"):
            lines.extend([
                "ВНИМАНИЕ: один из снимков неполный.",
                "Пропущенные файлы могут выглядеть удалёнными.",
                ""
            ])

        for title, group in [
            ("ДОБАВЛЕННЫЕ", added),
            ("УДАЛЁННЫЕ", removed),
            ("ИЗМЕНЁННЫЕ", changed),
        ]:
            lines.append(title)
            lines.extend(group or ["Нет"])
            lines.append("")

        self.lab_snapshot_output.setPlainText(
            "\n".join(lines)
        )

    def matrix_page(self):
        widget, layout = self.page(
            "Матрица профилей",
            "Сравнение сохранённых HTTP-проверок "
            "в пределах выбранной сети и категории."
        )

        controls = QHBoxLayout()

        self.matrix_network = QComboBox()
        self.matrix_category = QComboBox()

        controls.addWidget(self.matrix_network)
        controls.addWidget(self.matrix_category)

        controls.addWidget(button(
            "Обновить",
            self.lab_refresh_matrix
        ))

        controls.addWidget(button(
            "Построить",
            self.lab_build_matrix,
            True
        ))

        layout.addLayout(controls)

        self.matrix_summary = label(
            "Нет данных."
        )

        layout.addWidget(self.matrix_summary)

        self.matrix_table = table(["Сервис"])
        self.matrix_table.setMinimumHeight(400)

        layout.addWidget(self.matrix_table)

        layout.addWidget(label(
            "Зелёный — все попытки успешны. "
            "Жёлтый — часть попыток успешна. "
            "Красный — успешных ответов нет. "
            "Это веб-проверки, а не проверка авторизации, "
            "голоса или матчмейкинга."
        ))

        return widget

    def lab_refresh_matrix(self):
        rows = self.database.rows()

        old_network = self.matrix_network.currentText()
        old_category = self.matrix_category.currentText()

        networks = sorted(
            {str(row[2]) for row in rows}
        )

        categories = sorted(
            {str(row[5]) for row in rows}
        )

        self.matrix_network.clear()
        self.matrix_category.clear()

        self.matrix_network.addItems(networks)
        self.matrix_category.addItems(categories)

        preferred_network = (
            old_network
            or self.settings.get("network_name", "")
        )

        index = self.matrix_network.findText(
            preferred_network
        )

        if index >= 0:
            self.matrix_network.setCurrentIndex(index)

        index = self.matrix_category.findText(
            old_category
        )

        if index >= 0:
            self.matrix_category.setCurrentIndex(index)

        self.lab_build_matrix()

    def lab_build_matrix(self):
        network = self.matrix_network.currentText()
        category = self.matrix_category.currentText()

        rows = [
            row for row in self.database.rows()
            if str(row[2]) == network
            and str(row[5]) == category
        ]

        profiles = []
        services = set()

        matrix = defaultdict(
            lambda: defaultdict(list)
        )

        for row in rows:
            profile = str(row[4])

            if profile not in profiles:
                profiles.append(profile)

            try:
                results = self.database.get(row[0])
            except Exception:
                continue

            if not isinstance(results, list):
                continue

            for result in results:
                if not isinstance(result, dict):
                    continue

                name = str(result.get("name", ""))

                if not name:
                    continue

                services.add(name)

                matrix[name][profile].append({
                    "rate": float(
                        result.get("success_rate", 0) or 0
                    ),
                    "ms": result.get("ms"),
                    "id": row[0],
                    "code": result.get("code", 0),
                    "attempts": result.get("attempts", 0),
                    "url": result.get("url", ""),
                })

        names = sorted(
            services,
            key=lambda name: (
                -self.lab_priority(name),
                name.casefold()
            )
        )

        self.matrix_table.clear()

        self.matrix_table.setColumnCount(
            len(profiles) + 2
        )

        self.matrix_table.setHorizontalHeaderLabels(
            ["Сервис", "Вес"] + profiles
        )

        self.matrix_table.setRowCount(len(names))

        header = self.matrix_table.horizontalHeader()

        header.setSectionResizeMode(
            QHeaderView.ResizeMode.Interactive
        )

        self.matrix_table.setColumnWidth(0, 190)
        self.matrix_table.setColumnWidth(1, 65)

        for index in range(len(profiles)):
            self.matrix_table.setColumnWidth(
                index + 2, 210
            )

            self.matrix_table.horizontalHeaderItem(
                index + 2
            ).setToolTip(profiles[index])

        for row_index, name in enumerate(names):
            self.matrix_table.setItem(
                row_index,
                0,
                QTableWidgetItem(name)
            )

            self.matrix_table.setItem(
                row_index,
                1,
                QTableWidgetItem(
                    str(self.lab_priority(name))
                )
            )

            for column, profile in enumerate(profiles, 2):
                entries = matrix[name].get(profile, [])

                if not entries:
                    item = QTableWidgetItem("—")
                    item.setForeground(QColor(MUTED))

                else:
                    rates = [
                        entry["rate"]
                        for entry in entries
                    ]

                    rate = statistics.mean(rates)

                    times = [
                        float(entry["ms"])
                        for entry in entries
                        if entry["rate"] > 0
                        and isinstance(
                            entry["ms"], (int, float)
                        )
                    ]

                    timing = (
                        f"{statistics.median(times):.0f} мс"
                        if times else "—"
                    )

                    item = QTableWidgetItem(
                        f"{rate * 100:.0f}% | {timing}"
                    )

                    if rate >= 0.999:
                        color = GREEN
                    elif rate > 0:
                        color = YELLOW
                    else:
                        color = RED

                    item.setForeground(QColor(color))

                    details = [
                        profile,
                        f"Проверок: {len(entries)}",
                        "Доля успеха усреднена по проверкам.",
                        "",
                    ]

                    for entry in entries[:15]:
                        details.append(
                            f"ID {entry['id']} | "
                            f"HTTP {entry['code']} | "
                            f"{entry['rate'] * 100:.0f}% | "
                            f"{entry['attempts']} попыток"
                        )

                    urls = {
                        str(entry["url"])
                        for entry in entries
                    }

                    if len(urls) > 1:
                        details.append(
                            "Внимание: разные URL."
                        )

                    item.setToolTip(
                        "\n".join(details)
                    )

                self.matrix_table.setItem(
                    row_index, column, item
                )

        self.matrix_summary.setText(
            f"Замеров: {len(rows)}  •  "
            f"Метки профилей: {len(profiles)}  •  "
            f"Сервисов: {len(names)}  •  "
            "Метка профиля не подтверждает "
            "фактический запуск конфигурации."
        )

    def lab_priority(self, name):
        defaults = {
            "Discord": 10,
            "YouTube": 10,
            "Telegram": 10,
            "Telegram Web": 10,
            "Steam Store": 10,
            "Steam Community": 10,
            "Steam Workshop": 10,
            "Ubisoft Connect": 10,
            "EA": 10,
            "Apex Legends": 10,
            "Rainbow Six Siege": 10,
            "Arena AI": 10,
            "Gemini": 9,
            "Twitch": 9,
            "Instagram": 9,
            "Warframe": 9,
            "Helldivers 2": 9,
            "ChatGPT": 8,
            "Claude": 8,
            "Grok": 8,
            "WhatsApp": 7,
        }

        try:
            value = int(
                self.lab_priorities.get(
                    name, defaults.get(name, 5)
                )
            )
        except (ValueError, TypeError):
            value = 5

        return max(1, min(10, value))

    def priorities_page(self):
        widget, layout = self.page(
            "Приоритеты сервисов",
            "Персональная важность сервисов от 1 до 10. "
            "Используется для сортировки матрицы."
        )

        controls = QHBoxLayout()

        controls.addWidget(button(
            "Изменить приоритет",
            self.lab_change_priority
        ))

        controls.addWidget(button(
            "Обновить",
            self.lab_refresh_priorities,
            True
        ))

        controls.addStretch()

        layout.addLayout(controls)

        self.priority_table = table([
            "Сервис",
            "Приоритет",
            "Важность",
        ])

        self.priority_table.setMinimumHeight(420)

        self.priority_table.cellDoubleClicked.connect(
            lambda *_: self.lab_change_priority()
        )

        layout.addWidget(self.priority_table)

        layout.addWidget(label(
            "Приоритеты не меняют системные настройки, "
            "маршрутизацию или старую оценку Smart Strategy."
        ))

        return widget

    def lab_refresh_priorities(self):
        catalog = service_catalog()

        self.priority_names = sorted(
            catalog.keys(),
            key=lambda name: (
                -self.lab_priority(name),
                name.casefold()
            )
        )

        self.priority_table.setRowCount(
            len(self.priority_names)
        )

        for row, name in enumerate(self.priority_names):
            value = self.lab_priority(name)

            if value >= 9:
                title = "Критическая"
                color = RED
            elif value >= 7:
                title = "Высокая"
                color = YELLOW
            elif value >= 4:
                title = "Обычная"
                color = BLUE
            else:
                title = "Низкая"
                color = MUTED

            set_row(
                self.priority_table,
                row,
                [
                    name,
                    f"{value}/10",
                    title,
                ],
                {1: color, 2: color}
            )

    def lab_change_priority(self):
        row = self.priority_table.currentRow()

        if row < 0:
            return

        name = self.priority_names[row]

        value, accepted = QInputDialog.getInt(
            self,
            "Приоритет",
            name,
            self.lab_priority(name),
            1,
            10,
            1
        )

        if not accepted:
            return

        self.lab_priorities[name] = value

        lab_save_json(
            LAB_PRIORITIES,
            self.lab_priorities
        )

        self.lab_refresh_priorities()
        self.lab_build_matrix()

    def library_page(self):
        widget, layout = self.page(
            "Мои конфигурации",
            "Библиотека кандидатов, заметок и исходных "
            "контрольных сумм."
        )

        controls = QHBoxLayout()

        controls.addWidget(button(
            "Изменить заметку",
            self.lab_edit_candidate
        ))

        controls.addWidget(button(
            "Удалить запись",
            self.lab_delete_candidate,
            True
        ))

        controls.addWidget(button(
            "Проверить актуальность",
            self.lab_check_candidates,
            True
        ))

        controls.addStretch()

        layout.addLayout(controls)

        self.library_table = table([
            "Название",
            "Основа",
            "Сеть",
            "Создано",
            "Состояние",
        ])

        self.library_table.setMinimumHeight(290)

        self.library_table.itemSelectionChanged.connect(
            self.lab_show_candidate
        )

        layout.addWidget(self.library_table)

        self.library_details = QTextEdit()
        self.library_details.setReadOnly(True)
        self.library_details.setMinimumHeight(160)

        layout.addWidget(self.library_details)

        layout.addWidget(label(
            "Библиотека хранит карточки кандидатов, "
            "а не рабочие копии BAT и не резервные "
            "копии системных служб."
        ))

        return widget

    def lab_add_candidate(self):
        if not self.lab_data:
            return

        row = self.lab_profiles_table.currentRow()

        if row < 0:
            QMessageBox.information(
                self,
                "Библиотека",
                "Выбери профиль на вкладке «Профили»."
            )
            return

        profile = self.lab_data["profiles"][row]

        name, accepted = QInputDialog.getText(
            self,
            "Новый кандидат",
            "Название конфигурации:"
        )

        if not accepted or not name.strip():
            return

        if any(
            item.get("name", "").casefold()
            == name.strip().casefold()
            for item in self.lab_library
        ):
            QMessageBox.warning(
                self,
                "Библиотека",
                "Такое название уже используется."
            )
            return

        self.lab_library.append({
            "name": name.strip(),
            "profile": profile["name"],
            "filename": profile["filename"],
            "folder": self.lab_data["folder"],
            "sha256": profile["sha256"],
            "created": now_text(),
            "network": self.settings.get(
                "network_name", ""
            ),
            "provider": self.settings.get(
                "provider", ""
            ),
            "notes": "",
        })

        self.lab_save_library()

        QMessageBox.information(
            self,
            "Библиотека",
            "Карточка кандидата сохранена."
        )

    def lab_save_library(self):
        lab_save_json(
            LAB_LIBRARY,
            self.lab_library
        )

        self.lab_refresh_library()

    def lab_refresh_library(self):
        self.library_table.setRowCount(
            len(self.lab_library)
        )

        for row, item in enumerate(self.lab_library):
            set_row(
                self.library_table,
                row,
                [
                    item.get("name", ""),
                    item.get("profile", ""),
                    item.get("network", ""),
                    item.get("created", ""),
                    "Не проверено",
                ],
                {4: MUTED}
            )

        self.library_details.clear()

    def lab_show_candidate(self):
        row = self.library_table.currentRow()

        if not 0 <= row < len(self.lab_library):
            return

        data = self.lab_library[row]

        self.library_details.setPlainText(
            "\n".join([
                "Название: " + data.get("name", ""),
                "Основа: " + data.get("profile", ""),
                "Папка: " + data.get("folder", ""),
                "Провайдер: " + data.get("provider", ""),
                "Сеть: " + data.get("network", ""),
                "SHA-256: " + data.get("sha256", ""),
                "",
                "Заметки:",
                data.get("notes", "")
            ])
        )

    def lab_edit_candidate(self):
        row = self.library_table.currentRow()

        if not 0 <= row < len(self.lab_library):
            return

        item = self.lab_library[row]

        text, accepted = QInputDialog.getMultiLineText(
            self,
            "Заметки",
            item.get("name", ""),
            item.get("notes", "")
        )

        if accepted:
            item["notes"] = text

            self.lab_save_library()

            self.library_table.selectRow(row)
            self.lab_show_candidate()

    def lab_delete_candidate(self):
        row = self.library_table.currentRow()

        if not 0 <= row < len(self.lab_library):
            return

        answer = QMessageBox.question(
            self,
            "Удаление",
            "Удалить карточку кандидата?\n"
            "Исходный BAT не будет удалён."
        )

        if answer != QMessageBox.StandardButton.Yes:
            return

        self.lab_library.pop(row)

        self.lab_save_library()

    def lab_check_candidates(self):
        for row, item in enumerate(self.lab_library):
            try:
                folder = Path(
                    item.get("folder", "")
                )

                filename = item.get("filename", "")

                if (
                    not filename
                    or Path(filename).name != filename
                    or not filename.lower().endswith(".bat")
                ):
                    raise ValueError("Некорректный файл")

                file = folder / filename

                if (
                    not file.is_file()
                    or file.is_symlink()
                    or file.stat().st_size > 256 * 1024
                ):
                    status = "Недоступен"
                    color = RED

                elif lab_hash(file) == item.get("sha256"):
                    status = "BAT совпадает"
                    color = GREEN

                else:
                    status = "BAT изменён"
                    color = YELLOW

            except Exception:
                status = "Ошибка"
                color = RED

            cell = self.library_table.item(row, 4)

            if cell:
                cell.setText(status)
                cell.setForeground(QColor(color))

    def closeEvent(self, event):
        if (
            self.lab_worker is not None
            and self.lab_worker.isRunning()
        ):
            QMessageBox.information(
                self,
                "Strategy Lab",
                "Дождись завершения сканирования."
            )

            event.ignore()
            return

        super().closeEvent(event)


FreeNet = FreeNet060

# ============================================================
# End of FreeNet 0.6.0
# ============================================================

'''

print("[3/5] Формирование main.py...")

source = re.sub(
    r'(?m)^VERSION\s*=\s*["\']0\.5\.0["\']',
    'VERSION = "0.6.0"',
    source,
    count=1
)

source = re.sub(
    r'(?m)^EDITION\s*=\s*["\']Smart Network Edition["\']',
    'EDITION = "Strategy Lab Edition"',
    source
)

source = source.replace(
    "Smart Network Edition",
    "Strategy Lab Edition"
)

source = source.replace(
    "v0.5.0",
    "v0.6.0"
)

source = source.replace(
    "FreeNet 0.5.0",
    "FreeNet 0.6.0"
)

entry = re.search(
    r'(?m)^def main\(\):',
    source
)

if not entry:
    raise SystemExit(
        "Не найдена точка входа main()."
    )

source = (
        source[:entry.start()]
        + extension
        + "\n\n"
        + source[entry.start():]
)

print("[4/5] Проверка синтаксиса...")

ast.parse(source)
compile(source, str(MAIN), "exec")

if "class FreeNet060(FreeNet050):" not in source:
    raise SystemExit(
        "Ошибка формирования класса FreeNet060."
    )

if "FreeNet = FreeNet060" not in source:
    raise SystemExit(
        "Ошибка подключения нового интерфейса."
    )

print("[5/5] Установка обновления...")

temporary = MAIN.with_name("main_060.new")

temporary.write_text(
    source,
    encoding="utf-8"
)

os.replace(temporary, MAIN)

print()
print("=" * 60)
print(" FreeNet Desktop 0.6.0 установлен")
print(" Strategy Lab Edition")
print("=" * 60)
print()
print("Резервная копия:")
print(BACKUP)
print()
print("Исходный main.py сохранён.")
print("Настройки и история не удалены.")
print("Системные службы не изменялись.")
print("Файлы Zapret не изменялись.")
print()
print("Запуск:")
print(r".\.venv\Scripts\python.exe main.py")
print()