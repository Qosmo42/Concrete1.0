import os
from pathlib import Path
from datetime import timedelta

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")


def get_config():
    env = os.getenv("APP_ENV", "development")
    production = env == "production"

    config = {
        "APP_ENV": env,
        "SECRET_KEY": os.getenv("SECRET_KEY"),
        "SQLALCHEMY_DATABASE_URI": os.getenv("DATABASE_URL"),
        "SQLALCHEMY_TRACK_MODIFICATIONS": False,
        "SUPABASE_URL": os.getenv("SUPABASE_URL"),
        "SUPABASE_SECRET_KEY": os.getenv("SUPABASE_SECRET_KEY"),
        "SUPABASE_BUCKET": os.getenv(
            "SUPABASE_BUCKET", "item-images"
        ),
        "SESSION_COOKIE_HTTPONLY": True,
        "SESSION_COOKIE_SECURE": production,
        "SESSION_COOKIE_SAMESITE": "Lax",
        "REMEMBER_COOKIE_HTTPONLY": True,
        "REMEMBER_COOKIE_SECURE": production,
        "REMEMBER_COOKIE_SAMESITE": "Lax",
        "PERMANENT_SESSION_LIFETIME": timedelta(hours=8),
        "WTF_CSRF_ENABLED": True,
        "MAX_CONTENT_LENGTH": 6 * 1024 * 1024,
        "RATELIMIT_STORAGE_URI": "memory://",
        "DEBUG": False,
    }

    if config["SQLALCHEMY_DATABASE_URI"]:
        if config["SQLALCHEMY_DATABASE_URI"].startswith(
            "postgresql"
        ):
            config["SQLALCHEMY_ENGINE_OPTIONS"] = {
                "pool_size": 3,
                "max_overflow": 2,
                "pool_pre_ping": True,
                "pool_recycle": 300,
            }

    return config


def validate_config(config):
    required = [
        "SECRET_KEY",
        "SQLALCHEMY_DATABASE_URI",
    ]

    if config["APP_ENV"] == "production":
        required += [
            "SUPABASE_URL",
            "SUPABASE_SECRET_KEY",
        ]

    missing = [
        key for key in required
        if not config.get(key)
    ]

    if missing:
        raise RuntimeError(
            "Missing configuration: " + ", ".join(missing)
        )

    if config["APP_ENV"] == "production":
        if not config["SQLALCHEMY_DATABASE_URI"].startswith(
            "postgresql+psycopg://"
        ):
            raise RuntimeError(
                "Production requires PostgreSQL."
            )

        if len(config["SECRET_KEY"]) < 32:
            raise RuntimeError("Invalid production secret.")
