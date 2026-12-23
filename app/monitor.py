from pathlib import Path
from watchdog.observers import Observer
from watchdog.events import FileSystemEventHandler
from PySide6.QtCore import QObject, Signal

class FolderSignals(QObject):
    file_detected = Signal(str)

class _Handler(FileSystemEventHandler):
    def __init__(self, signals):
        self.signals = signals

    def on_created(self, event):
        if not event.is_directory:
            self.signals.file_detected.emit(event.src_path)

    def on_modified(self, event):
        if not event.is_directory:
            self.signals.file_detected.emit(event.src_path)

class FolderMonitor:
    def __init__(self, callback):
        self.signals = FolderSignals()
        self.signals.file_detected.connect(callback)
        self.observer = None

    def start(self, folder):
        folder = Path(folder).expanduser().resolve()
        if not folder.is_dir():
            raise ValueError(f"Folder does not exist: {folder}")
        self.stop()
        self.observer = Observer()
        self.observer.schedule(_Handler(self.signals), str(folder), recursive=True)
        self.observer.start()

    def stop(self):
        if self.observer and self.observer.is_alive():
            self.observer.stop()
            self.observer.join(timeout=3)
        self.observer = None
