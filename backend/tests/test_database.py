import pytest
from sqlalchemy import Engine
from sqlalchemy.orm import Session

from app.database import (
    create_database_engine,
    create_session_factory,
    get_database_url,
)


def test_missing_database_url_fails_clearly(monkeypatch):
    monkeypatch.delenv("DATABASE_URL", raising=False)
    with pytest.raises(RuntimeError, match="DATABASE_URL is not configured"):
        get_database_url()


def test_invalid_database_url_is_rejected():
    with pytest.raises(ValueError, match="valid SQLAlchemy URL"):
        create_database_engine("not a database URL")


def test_unsupported_driver_is_rejected():
    with pytest.raises(ValueError, match="Unsupported database driver"):
        create_database_engine("mysql+pymysql://user:pass@localhost/db")


def test_sqlite_engine_and_session_factory():
    engine = create_database_engine("sqlite+pysqlite:///:memory:")
    assert isinstance(engine, Engine)
    factory = create_session_factory(engine)
    with factory() as session:
        assert isinstance(session, Session)
    engine.dispose()


def test_postgres_engine_is_constructed_without_connecting():
    engine = create_database_engine(
        "postgresql+psycopg://user:password@localhost:5432/mitma"
    )
    assert engine.dialect.name == "postgresql"
    engine.dispose()
