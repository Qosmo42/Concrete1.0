"""Environment-based configuration for Clear Air Window Flask Backend."""

from __future__ import annotations

import os
import secrets
from datetime import timedelta
from pathlib import Path

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BACKEND_DIR / ".env")
# Also optionally pick up MONGODB_URI / OPENAQ_API_KEY from sibling Five-Engine/.env if unset
_sibling_env = BACKEND_DIR.parent / "Five-Engine" / ".env"
if _sibling_env.exists():
    load_dotenv(_sibling_env, override=False)


def _bool_env(key: str, default: bool) -> bool:
    raw = os.getenv(key)
    if raw is None or raw.strip() == "":
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


def _int_env(key: str, default: int) -> int:
    raw = os.getenv(key)
    if raw is None or raw.strip() == "":
        return default
    try:
        return int(raw)
    except ValueError:
        return default


def _parse_origins(raw: str) -> list[str]:
    items = [o.strip() for o in (raw or "").split(",") if o.strip()]
    return items or [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:8081",
        "http://127.0.0.1:8081",
        "http://localhost:19006",
    ]


class BaseConfig:
    ENV_NAME = os.getenv("FLASK_ENV", "development")
    DEBUG = _bool_env("FLASK_DEBUG", False)
    TESTING = False

    # Secrets: generated ephemerally in dev/test only if unset; REQUIRED in production
    SECRET_KEY = os.getenv("SECRET_KEY") or secrets.token_urlsafe(32)
    JWT_SECRET_KEY = os.getenv("JWT_SECRET_KEY") or secrets.token_urlsafe(32)
    JWT_ACCESS_TOKEN_EXPIRES = timedelta(
        minutes=_int_env("JWT_ACCESS_TOKEN_EXPIRES_MINUTES", 30)
    )
    JWT_REFRESH_TOKEN_EXPIRES = timedelta(
        days=_int_env("JWT_REFRESH_TOKEN_EXPIRES_DAYS", 14)
    )
    JWT_TOKEN_LOCATION = ["headers"]
    JWT_HEADER_NAME = "Authorization"
    JWT_HEADER_TYPE = "Bearer"

    # MongoDB Atlas
    MONGODB_URI = os.getenv("MONGODB_URI", "").strip()
    DATABASE_NAME = os.getenv("DATABASE_NAME", os.getenv("MONGODB_DB_NAME", "clear_air_window")).strip()
    MONGODB_TIMEOUT_MS = _int_env("MONGODB_TIMEOUT_MS", 20000)

    # CORS
    FRONTEND_ORIGINS = _parse_origins(os.getenv("FRONTEND_ORIGINS", ""))

    # Flask-Mail
    MAIL_SERVER = os.getenv("MAIL_SERVER", "").strip()
    MAIL_PORT = _int_env("MAIL_PORT", 587)
    MAIL_USE_TLS = _bool_env("MAIL_USE_TLS", True)
    MAIL_USE_SSL = _bool_env("MAIL_USE_SSL", False)
    MAIL_USERNAME = os.getenv("MAIL_USERNAME", "").strip()
    MAIL_PASSWORD = os.getenv("MAIL_PASSWORD", "").strip()
    MAIL_DEFAULT_SENDER = os.getenv("MAIL_DEFAULT_SENDER", "noreply@clearairwindow.local").strip()
    REQUIRE_EMAIL_VERIFICATION = _bool_env("REQUIRE_EMAIL_VERIFICATION", False)

    @property
    def mail_configured(self) -> bool:
        return bool(self.MAIL_SERVER and self.MAIL_USERNAME and self.MAIL_PASSWORD)

    # Security & Token Lifetimes
    LOGIN_RATE_LIMIT_MAX_ATTEMPTS = _int_env("LOGIN_RATE_LIMIT_MAX_ATTEMPTS", 10)
    LOGIN_RATE_LIMIT_WINDOW_SECONDS = _int_env("LOGIN_RATE_LIMIT_WINDOW_SECONDS", 300)
    RESET_TOKEN_EXPIRES_MINUTES = _int_env("RESET_TOKEN_EXPIRES_MINUTES", 30)
    VERIFY_TOKEN_EXPIRES_HOURS = _int_env("VERIFY_TOKEN_EXPIRES_HOURS", 24)
    BCRYPT_LOG_ROUNDS = _int_env("BCRYPT_LOG_ROUNDS", 12)

    # Intelligence Engine path
    FIVE_ENGINE_PATH = str(
        (BACKEND_DIR / os.getenv("FIVE_ENGINE_PATH", "../Five-Engine")).resolve()
    )
    ENGINE_DATA_MODE = os.getenv("ENGINE_DATA_MODE", "auto").strip().lower()
    OPENAQ_API_KEY = os.getenv("OPENAQ_API_KEY", "").strip()

    # Future push notification flag (never claim delivery when False)
    FCM_ENABLED = _bool_env("FCM_ENABLED", False)

    # Use in-memory repositories ONLY when explicitly testing
    USE_MOCK_DB = False


class DevelopmentConfig(BaseConfig):
    DEBUG = _bool_env("FLASK_DEBUG", True)


class TestingConfig(BaseConfig):
    TESTING = True
    DEBUG = False
    USE_MOCK_DB = True
    BCRYPT_LOG_ROUNDS = 4  # fast hashing in automated tests
    JWT_SECRET_KEY = "test-jwt-secret-key-do-not-use-in-production-32bytes"
    SECRET_KEY = "test-flask-secret-key-do-not-use-in-production"
    REQUIRE_EMAIL_VERIFICATION = False
    ENGINE_DATA_MODE = "simulation"
    LOGIN_RATE_LIMIT_MAX_ATTEMPTS = 100


class ProductionConfig(BaseConfig):
    DEBUG = False
    TESTING = False

    def __init__(self) -> None:
        if not os.getenv("SECRET_KEY") or not os.getenv("JWT_SECRET_KEY"):
            raise RuntimeError(
                "SECRET_KEY and JWT_SECRET_KEY must be set in environment for production."
            )
        if not os.getenv("MONGODB_URI"):
            raise RuntimeError("MONGODB_URI must be set in environment for production.")


def get_config(config_name: str | None = None) -> BaseConfig:
    env = (config_name or os.getenv("FLASK_ENV", "development")).strip().lower()
    if env == "testing":
        return TestingConfig()
    if env == "production":
        return ProductionConfig()
    return DevelopmentConfig()
