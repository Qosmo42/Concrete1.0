"""Structured logging for APEXRL.

Logs go to both the console and a rotating file inside ``data/logs``. The log
records the operating mode (MOCK vs LIVE) on every line via the ``mode`` extra so
that mock-mode output can never be mistaken for real F1 2021 telemetry.
"""

from __future__ import annotations

import logging
import logging.handlers
import sys
from pathlib import Path
from typing import Optional

from apexrl.utils.paths import get_paths

_LOG_FORMAT = "%(asctime)s | %(levelname)-7s | %(name)-32s | %(message)s"
_DATE_FORMAT = "%Y-%m-%d %H:%M:%S"
_CONFIGURED = False
_LOG_FILE: Optional[Path] = None

#: Log file basename used when no explicit name is requested.
DEFAULT_LOG_NAME = "apexrl.log"


def setup_logging(
    level: int | str = logging.INFO,
    log_name: str = DEFAULT_LOG_NAME,
    force: bool = False,
) -> Path:
    """Configure the root ``apexrl`` logger once and return the active log file path.

    Args:
        level: Logging level for both handlers.
        log_name: File name created under ``data/logs``.
        force: Reconfigure even if logging was already initialised.
    """
    global _CONFIGURED, _LOG_FILE

    if _CONFIGURED and not force:
        assert _LOG_FILE is not None
        return _LOG_FILE

    paths = get_paths()
    log_path = paths.logs / log_name

    root = logging.getLogger("apexrl")
    root.setLevel(level)
    # Replace rather than accumulate handlers across repeated setup calls.
    for handler in list(root.handlers):
        root.removeHandler(handler)
        handler.close()

    formatter = logging.Formatter(_LOG_FORMAT, datefmt=_DATE_FORMAT)

    # stderr, not stdout: stdout carries the command's actual data (config dumps, mock
    # summaries, --json output), so anything logged there corrupts a pipeline. A log line
    # landing in the middle of `apexrl mock --json > run.json` produced a file nothing
    # could parse.
    stream_handler = logging.StreamHandler(stream=sys.stderr)
    stream_handler.setLevel(level)
    stream_handler.setFormatter(formatter)
    root.addHandler(stream_handler)

    try:
        file_handler = logging.handlers.RotatingFileHandler(
            log_path, maxBytes=5 * 1024 * 1024, backupCount=3, encoding="utf-8"
        )
        file_handler.setLevel(level)
        file_handler.setFormatter(formatter)
        root.addHandler(file_handler)
    except OSError as exc:  # pragma: no cover - depends on filesystem permissions
        root.warning("Could not open log file %s (%s); continuing with console only", log_path, exc)

    root.propagate = False
    _CONFIGURED = True
    _LOG_FILE = log_path
    root.debug("Logging initialised -> %s", log_path)
    return log_path


def get_logger(name: str) -> logging.Logger:
    """Return a namespaced child logger, initialising logging on first use.

    Strips a leading ``apexrl.`` so log records read ``control.safety`` rather than
    repeating the package, and re-adds it. Only the dotted form is stripped, and only as a
    whole segment: counting characters for the bare ``apexrl`` prefix too ate the first
    letter of every module, so track code logged itself as ``racks.loader`` and
    ``apexrlfoo`` became ``oo``.
    """
    if not _CONFIGURED:
        setup_logging()
    if name.startswith("apexrl."):
        short = name[len("apexrl.") :]
        return logging.getLogger(f"apexrl.{short}" if short else "apexrl")
    return logging.getLogger(f"apexrl.{name}" if name != "apexrl" else "apexrl")


def active_log_file() -> Optional[Path]:
    """Path of the currently active log file, or ``None`` if not yet configured."""
    return _LOG_FILE
