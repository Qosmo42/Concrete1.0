"""Logging helper for DRISHTI modules."""

from __future__ import annotations

import logging
from pathlib import Path

from config.settings import DEFAULT_LOG_PATH

_CONFIGURED = False


def get_logger(name: str, log_path: Path | None = None) -> logging.Logger:
    """Return a configured logger writing to console and optionally to a file.

    Avoids duplicate handlers across Streamlit reruns.
    """
    global _CONFIGURED
    root_logger = logging.getLogger("drishti")

    if not _CONFIGURED:
        root_logger.setLevel(logging.INFO)
        formatter = logging.Formatter(
            fmt="%(asctime)s | %(levelname)-8s | %(name)s | %(message)s",
            datefmt="%Y-%m-%d %H:%M:%S",
        )

        console_handler = logging.StreamHandler()
        console_handler.setFormatter(formatter)
        root_logger.addHandler(console_handler)

        target_log = Path(log_path) if log_path is not None else DEFAULT_LOG_PATH
        try:
            target_log.parent.mkdir(parents=True, exist_ok=True)
            file_handler = logging.FileHandler(target_log, encoding="utf-8")
            file_handler.setFormatter(formatter)
            root_logger.addHandler(file_handler)
        except OSError:
            # Fall back to console-only logging if filesystem path is read-only.
            pass

        root_logger.propagate = False
        _CONFIGURED = True

    if name == "drishti" or name.startswith("drishti."):
        return logging.getLogger(name)
    return logging.getLogger(f"drishti.{name}")
