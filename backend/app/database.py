"""Explicit database engine/session factory.

Importing this module never opens a connection. Call get_engine() only from
application code that has already established its configuration.
"""
from __future__ import annotations

import os
from typing import Any

from sqlalchemy import Engine, create_engine
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session, sessionmaker


def get_database_url() -> str:
    """Return DATABASE_URL or fail with an actionable configuration message."""
    value = os.getenv("DATABASE_URL", "").strip()
    if not value:
        raise RuntimeError(
            "DATABASE_URL is not configured. Set it in the deployment environment "
            "or local .env loader before requesting a database engine."
        )
    return value


def create_database_engine(database_url: str | None = None) -> Engine:
    """Create an engine for PostgreSQL or SQLite without connecting immediately."""
    url_text = database_url or get_database_url()
    try:
        url = make_url(url_text)
    except Exception as exc:
        raise ValueError("DATABASE_URL is not a valid SQLAlchemy URL.") from exc

    if url.drivername not in {
        "postgresql",
        "postgresql+psycopg",
        "sqlite",
        "sqlite+pysqlite",
    }:
        raise ValueError(
            "Unsupported database driver. Use PostgreSQL (psycopg) or SQLite."
        )

    options: dict[str, Any] = {"pool_pre_ping": True}
    if url.drivername.startswith("sqlite"):
        options.pop("pool_pre_ping")
        if url.database in (None, "", ":memory:"):
            options["connect_args"] = {"check_same_thread": False}

    return create_engine(url, **options)


def create_session_factory(engine: Engine) -> sessionmaker[Session]:
    """Build a session factory; transaction boundaries remain caller-owned."""
    return sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
