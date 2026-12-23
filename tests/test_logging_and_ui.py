"""Unit tests for local rotating file logging and M0 app smoke checks."""

from __future__ import annotations

import logging
import os
from pathlib import Path

from occi.config import load_config
from occi.system.logging_setup import configure_logging
from occi.system.model_manifest import ManifestCheckResult


def test_configure_logging_writes_local_file(tmp_path: Path) -> None:
    """configure_logging creates the log directory and writes formatted log records."""
    log_dir = tmp_path / "logs"
    log_file = configure_logging(log_dir=log_dir, level="INFO")

    logger = logging.getLogger("occi.test")
    logger.info("Smoke log entry")
    for handler in logging.getLogger().handlers:
        handler.flush()

    assert log_file.exists()
    content = log_file.read_text(encoding="utf-8")
    assert "Smoke log entry" in content

    for handler in list(logging.getLogger().handlers):
        logging.getLogger().removeHandler(handler)
        handler.close()


def test_main_window_instantiates_offscreen(tmp_path: Path) -> None:
    """MainWindow opens cleanly in headless Qt offscreen mode when manifest fails."""
    os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
    from PySide6.QtWidgets import QApplication

    from occi.ui.main_window import MainWindow

    app = QApplication.instance() or QApplication([])
    cfg = load_config()
    manifest_result = ManifestCheckResult(
        ok=False,
        listening_allowed=False,
        manifest_path=tmp_path / "MANIFEST.json",
        errors=["No models registered yet."],
    )
    window = MainWindow(
        config=cfg,
        manifest_result=manifest_result,
        show_startup_dialogs=False,
        data_dir=tmp_path,
    )
    window.show()
    assert window.windowTitle().startswith("OCCI")
    assert not window._listen_button.isEnabled()
    window.close()
    app.processEvents()
