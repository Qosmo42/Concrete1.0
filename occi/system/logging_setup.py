"""Local rotating-file logging configuration for OCCI.

Logs are written only to the local user data folder (``%LOCALAPPDATA%\\OCCI\\logs``).
Raw transcript text must never be logged at INFO level to protect user privacy.
"""

from __future__ import annotations

import logging
from logging.handlers import RotatingFileHandler
from pathlib import Path

DEFAULT_LOG_FORMAT = "%(asctime)s | %(levelname)-8s | %(name)s | %(message)s"


def configure_logging(
    log_dir: Path,
    level: str = "INFO",
    max_bytes: int = 5 * 1024 * 1024,
    backup_count: int = 5,
    log_filename: str = "occi.log",
) -> Path:
    """Configure OCCI's rotating local file logger and console stream logger.

    Args:
        log_dir: Directory where log files are stored. Created if missing.
        level: Logging level name (e.g. ``"INFO"``, ``"DEBUG"``, ``"WARNING"``).
        max_bytes: Maximum size of a single log file before rotation.
        backup_count: Number of rotated backup log files to retain.
        log_filename: Name of the primary log file.

    Returns:
        Path to the active log file.
    """
    log_dir.mkdir(parents=True, exist_ok=True)
    log_file = log_dir / log_filename

    numeric_level = getattr(logging, level.upper(), logging.INFO)
    root_logger = logging.getLogger()
    root_logger.setLevel(numeric_level)

    # Clear existing OCCI handlers so repeated calls (e.g. in tests) do not duplicate lines.
    for handler in list(root_logger.handlers):
        root_logger.removeHandler(handler)
        handler.close()

    formatter = logging.Formatter(DEFAULT_LOG_FORMAT)

    file_handler = RotatingFileHandler(
        filename=log_file,
        maxBytes=max_bytes,
        backupCount=backup_count,
        encoding="utf-8",
    )
    file_handler.setLevel(numeric_level)
    file_handler.setFormatter(formatter)

    console_handler = logging.StreamHandler()
    console_handler.setLevel(numeric_level)
    console_handler.setFormatter(formatter)

    root_logger.addHandler(file_handler)
    root_logger.addHandler(console_handler)

    return log_file
