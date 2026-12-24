"""Environment-specific configuration and secrets management."""
from __future__ import annotations
import os
from pathlib import Path
from typing import List

def _load_env_file():
    try:
        from dotenv import load_dotenv
        root = Path(__file__).resolve().parents[1]
        load_dotenv(root / ".env")
        load_dotenv(Path(__file__).resolve().parent / ".env")
    except ImportError:
        pass
    for env_path in [Path(__file__).resolve().parents[1] / ".env", Path(__file__).resolve().parent / ".env"]:
        if env_path.exists():
            for line in env_path.read_text(encoding="utf-8", errors="ignore").splitlines():
                line = line.strip()
                if line and not line.startswith("#") and "=" in line:
                    key, value = line.split("=", 1)
                    os.environ.setdefault(key.strip(), value.strip().strip("\"'"))

_load_env_file()

def _resolve_data_dir():
    if "DATA_PATH" in os.environ:
        return Path(os.environ["DATA_PATH"])
    candidates = [Path(__file__).resolve().parent / "data", Path(__file__).resolve().parents[1] / "data", Path.cwd() / "data", Path.cwd() / "backend" / "data"]
    for candidate in candidates:
        if candidate.exists() and ((candidate / "active" / "accounts.md").exists() or (candidate / "accounts.md").exists()):
            return candidate
    return candidates[0]

class Settings:
    ENVIRONMENT = os.getenv("ENVIRONMENT", "development")
    BACKEND_DIR = Path(__file__).resolve().parent
    ROOT_DIR = Path(__file__).resolve().parents[1] if (Path(__file__).resolve().parents[1] / "backend").exists() else Path(__file__).resolve().parent
    DATA_DIR = _resolve_data_dir()
    MONGODB_URI = os.getenv("MONGODB_URI", "")
    MONGODB_DATABASE = os.getenv("MONGODB_DATABASE", "product_feedback_tracker")
    DATASET_VERSION = os.getenv("DATASET_VERSION", "")
    ALLOWED_ORIGINS: List[str] = [origin.strip() for origin in os.getenv("ALLOWED_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(",") if origin.strip()]
    OPENAI_API_KEY = os.getenv("OPENAI_API_KEY", "")
    GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "")
    EMBEDDINGS_PROVIDER = os.getenv("EMBEDDINGS_PROVIDER", "local")
    DUPLICATE_THRESHOLD = float(os.getenv("DUPLICATE_THRESHOLD", "0.85"))
    HOST = os.getenv("HOST", "0.0.0.0")
    PORT = int(os.getenv("PORT", "8000"))
    EMAILS_FROM = os.getenv("EMAILS_FROM", "RelayIQ Feedback Ops <notifications@relayiq.com>")
    RESEND_API_KEY = os.getenv("RESEND_API_KEY", "")
    SENDGRID_API_KEY = os.getenv("SENDGRID_API_KEY", "")
    SMTP_HOST = os.getenv("SMTP_HOST", "")
    SMTP_PORT = int(os.getenv("SMTP_PORT", "587"))
    SMTP_USER = os.getenv("SMTP_USER", "")
    SMTP_PASSWORD = os.getenv("SMTP_PASSWORD", "")
    SMTP_TLS = os.getenv("SMTP_TLS", "true").lower() in ("true", "1", "yes")

settings = Settings()
