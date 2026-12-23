import os
from pathlib import Path
from PySide6.QtCore import Qt, QThread, Signal
from PySide6.QtWidgets import (
    QMainWindow, QWidget, QVBoxLayout, QHBoxLayout, QLabel, QPushButton,
    QFileDialog, QMessageBox, QTableWidget, QTableWidgetItem, QLineEdit,
    QGroupBox, QHeaderView, QStatusBar
)
from app.database import init_db, add_scan, get_scans
from app.monitor import FolderMonitor
from core.file_validator import validate_file
from core.hash_engine import sha256_file
from core.defender_engine import scan_with_defender

ROOT = Path(__file__).resolve().parents[1]
QUARANTINE_DIR = ROOT / "quarantine"
QUARANTINE_DIR.mkdir(exist_ok=True)

class ScanWorker(QThread):
    finished_scan = Signal(str, str, str, str)

    def __init__(self, file_path):
        super().__init__()
        self.file_path = file_path

    def run(self):
        valid, message = validate_file(self.file_path)
        if not valid:
            self.finished_scan.emit(self.file_path, "", "INVALID", message)
            return
        try:
            digest = sha256_file(self.file_path)
        except Exception as exc:
            self.finished_scan.emit(self.file_path, "", "READ_ERROR", str(exc))
            return
        result = scan_with_defender(self.file_path)
        self.finished_scan.emit(
            self.file_path, digest, result["status"], result["details"]
        )

class MainWindow(QMainWindow):
    def __init__(self):
        super().__init__()
        init_db()
        self.monitor = FolderMonitor(self.on_monitored_file)
        self.active_workers = []
        self.setWindowTitle("SENTINEL | File Security")
        self.resize(1120, 760)
        self.setMinimumSize(900, 620)
        self._build_ui()
        self.refresh_history()

    def _build_ui(self):
        self.setStyleSheet("""
            QMainWindow, QWidget { background:#0b1220; color:#e5edf8; font-family:Segoe UI; }
            QLabel#title { font-size:27px; font-weight:700; color:#f8fafc; }
            QLabel#muted { color:#9aabc2; font-size:12px; }
            QGroupBox { border:1px solid #26364d; border-radius:12px; margin-top:12px; padding:14px; font-weight:600; }
            QGroupBox::title { subcontrol-origin:margin; left:14px; padding:0 5px; color:#7dd3fc; }
            QPushButton { background:#1769aa; color:white; border:0; border-radius:8px; padding:11px 16px; font-weight:600; }
            QPushButton:hover { background:#2184ce; }
            QPushButton:disabled { background:#344256; color:#9aa8b8; }
            QLineEdit { background:#111d30; border:1px solid #34465f; border-radius:7px; padding:9px; color:#fff; }
            QTableWidget { background:#101b2c; alternate-background-color:#142238; gridline-color:#26364d; border:1px solid #26364d; border-radius:8px; }
            QHeaderView::section { background:#17263b; color:#bcd0e8; padding:8px; border:0; }
        """)
        root = QWidget()
        layout = QVBoxLayout(root)
        layout.setContentsMargins(26, 22, 26, 22)
        layout.setSpacing(16)

        header = QHBoxLayout()
        title_box = QVBoxLayout()
        title = QLabel("SENTINEL")
        title.setObjectName("title")
        subtitle = QLabel("Windows File Security Assistant")
        subtitle.setObjectName("muted")
        title_box.addWidget(title)
        title_box.addWidget(subtitle)
        header.addLayout(title_box)
        header.addStretch()
        self.status_label = QLabel("LOCAL PROTECTION · DEFENDER INTEGRATION")
        self.status_label.setStyleSheet("color:#7dd3fc; font-weight:600;")
        header.addWidget(self.status_label)
        layout.addLayout(header)

        notice = QLabel(
            "A clean scan means no threat was reported by Microsoft Defender; it is not a 100% safety guarantee. "
            "SENTINEL does not intercept downloads before they are saved."
        )
        notice.setWordWrap(True)
        notice.setStyleSheet("background:#17263b; border:1px solid #334b69; border-radius:8px; padding:12px; color:#c5d5e8;")
        layout.addWidget(notice)

        scan_group = QGroupBox("File scanning")
        scan_layout = QVBoxLayout(scan_group)
        row = QHBoxLayout()
        self.file_path = QLineEdit()
        self.file_path.setPlaceholderText("Choose a file to scan...")
        browse = QPushButton("Browse file")
        browse.clicked.connect(self.choose_file)
        scan_btn = QPushButton("Scan with Microsoft Defender")
        scan_btn.clicked.connect(self.scan_selected)
        row.addWidget(self.file_path, 1)
        row.addWidget(browse)
        row.addWidget(scan_btn)
        scan_layout.addLayout(row)
        layout.addWidget(scan_group)

        monitor_group = QGroupBox("Folder monitoring")
        monitor_layout = QVBoxLayout(monitor_group)
        monitor_row = QHBoxLayout()
        default_downloads = Path.home() / "Downloads"
        self.monitor_path = QLineEdit(str(default_downloads))
        choose_folder = QPushButton("Choose folder")
        choose_folder.clicked.connect(self.choose_monitor_folder)
        self.monitor_btn = QPushButton("Start monitoring")
        self.monitor_btn.clicked.connect(self.toggle_monitor)
        monitor_row.addWidget(self.monitor_path, 1)
        monitor_row.addWidget(choose_folder)
        monitor_row.addWidget(self.monitor_btn)
        monitor_layout.addLayout(monitor_row)
        layout.addWidget(monitor_group)

        history_group = QGroupBox("Recent scan history")
        history_layout = QVBoxLayout(history_group)
        self.history = QTableWidget(0, 4)
        self.history.setHorizontalHeaderLabels(["Date", "File", "Result", "SHA-256"])
        self.history.horizontalHeader().setSectionResizeMode(0, QHeaderView.ResizeToContents)
        self.history.horizontalHeader().setSectionResizeMode(1, QHeaderView.Stretch)
        self.history.horizontalHeader().setSectionResizeMode(2, QHeaderView.ResizeToContents)
        self.history.horizontalHeader().setSectionResizeMode(3, QHeaderView.Stretch)
        self.history.setAlternatingRowColors(True)
        self.history.setEditTriggers(QTableWidget.NoEditTriggers)
        history_layout.addWidget(self.history)
        layout.addWidget(history_group, 1)

        footer = QHBoxLayout()
        open_quarantine = QPushButton("Open quarantine folder")
        open_quarantine.clicked.connect(self.open_quarantine)
        refresh = QPushButton("Refresh history")
        refresh.clicked.connect(self.refresh_history)
        footer.addWidget(open_quarantine)
        footer.addStretch()
        footer.addWidget(refresh)
        layout.addLayout(footer)

        self.setCentralWidget(root)
        self.setStatusBar(QStatusBar())
        self.statusBar().showMessage("Ready. Microsoft Defender performs the malware scan.")

    def choose_file(self):
        path, _ = QFileDialog.getOpenFileName(self, "Select file to scan", str(Path.home()))
        if path:
            self.file_path.setText(path)

    def choose_monitor_folder(self):
        folder = QFileDialog.getExistingDirectory(self, "Choose folder to monitor", self.monitor_path.text())
        if folder:
            self.monitor_path.setText(folder)

    def scan_selected(self):
        path = self.file_path.text().strip()
        if not path:
            QMessageBox.information(self, "Select a file", "Choose a file before starting a scan.")
            return
        self.start_scan(path)

    def start_scan(self, path):
        worker = ScanWorker(path)
        worker.finished_scan.connect(self.on_scan_finished)
        worker.finished.connect(lambda: self._cleanup_worker(worker))
        self.active_workers.append(worker)
        self.statusBar().showMessage(f"Scanning: {path}")
        worker.start()

    def _cleanup_worker(self, worker):
        if worker in self.active_workers:
            self.active_workers.remove(worker)

    def on_scan_finished(self, path, digest, status, details):
        add_scan(path, digest, status, details)
        self.refresh_history()
        self.statusBar().showMessage(f"Scan completed: {status}", 10000)
        if status == "THREAT_REPORTED":
            QMessageBox.warning(
                self, "Defender reported a threat",
                "Microsoft Defender output indicates a threat. Do not open the file. "
                "Open Windows Security and follow its recommended remediation steps.\n\n" + details[-1200:]
            )
        elif status == "NO_THREAT_REPORTED":
            QMessageBox.information(
                self, "Scan complete",
                "Microsoft Defender did not report a threat. This is not a guarantee that the file is safe."
            )
        else:
            QMessageBox.warning(self, f"Scan result: {status}", details[-1600:])

    def toggle_monitor(self):
        if self.monitor.observer:
            self.monitor.stop()
            self.monitor_btn.setText("Start monitoring")
            self.statusBar().showMessage("Folder monitoring stopped.")
            return
        try:
            self.monitor.start(self.monitor_path.text())
            self.monitor_btn.setText("Stop monitoring")
            self.statusBar().showMessage(f"Monitoring: {self.monitor_path.text()}")
        except Exception as exc:
            QMessageBox.critical(self, "Cannot start monitoring", str(exc))

    def on_monitored_file(self, path):
        # Ignore transient events for files still being written; scan worker validates readability.
        if os.path.isfile(path):
            self.statusBar().showMessage(f"New or changed file detected: {path}", 8000)
            self.start_scan(path)

    def refresh_history(self):
        rows = get_scans()
        self.history.setRowCount(len(rows))
        for r, row in enumerate(rows):
            date, path, digest, status, details = row
            values = [date, path, status, digest[:20] + "…" if digest else ""]
            for c, value in enumerate(values):
                item = QTableWidgetItem(str(value))
                item.setToolTip(details if c == 2 else str(value))
                self.history.setItem(r, c, item)

    def open_quarantine(self):
        QUARANTINE_DIR.mkdir(exist_ok=True)
        os.startfile(str(QUARANTINE_DIR))

    def closeEvent(self, event):
        self.monitor.stop()
        for worker in self.active_workers:
            worker.wait(1500)
        event.accept()
