"""Runtime configuration for MYRIAD APIXTRACT.

Everything is intentionally local-first: no cloud services, no API keys.
Values can be overridden with environment variables (see .env.example).
"""

from __future__ import annotations

import os
from pathlib import Path

APP_NAME = "MYRIAD APIXTRACT"
APP_SLUG = "apixtract"
TAGLINE = "Understand APIs. Build Without Limits."
COMPANY = "MYRIAD"
VERSION = "1.0.0"

REPO_ROOT = Path(__file__).resolve().parents[2]

DEFAULT_MAX_UPLOAD_BYTES = 20 * 1024 * 1024  # 20 MB import files
DEFAULT_REQUEST_TIMEOUT = 15.0
DEFAULT_MAX_RESPONSE_BYTES = 2 * 1024 * 1024  # 2 MB read cap per response
DEFAULT_HISTORY_BODY_LIMIT = 200_000  # characters stored per history entry

ALLOWED_METHODS = ("GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS")


def data_dir() -> Path:
    """Directory for the SQLite database and generated files (inside the workspace)."""
    raw = os.environ.get("APIXTRACT_DATA_DIR", "").strip()
    path = Path(raw).expanduser() if raw else REPO_ROOT / "data"
    return path.resolve()


def ensure_data_dir() -> Path:
    path = data_dir()
    path.mkdir(parents=True, exist_ok=True)
    return path


def db_path() -> Path:
    return ensure_data_dir() / "apixtract.db"


def exports_dir() -> Path:
    path = ensure_data_dir() / "exports"
    path.mkdir(parents=True, exist_ok=True)
    return path


def frontend_dist() -> Path:
    """Built frontend (served by FastAPI when present)."""
    return REPO_ROOT / "frontend" / "dist"


def max_upload_bytes() -> int:
    try:
        return int(os.environ.get("APIXTRACT_MAX_UPLOAD_BYTES", DEFAULT_MAX_UPLOAD_BYTES))
    except ValueError:
        return DEFAULT_MAX_UPLOAD_BYTES


def cors_origins() -> list[str]:
    raw = os.environ.get(
        "APIXTRACT_CORS_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173",
    )
    return [origin.strip() for origin in raw.split(",") if origin.strip()]
