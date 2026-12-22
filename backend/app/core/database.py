from collections.abc import Generator

from sqlalchemy import create_engine, text
from sqlalchemy.orm import (
    DeclarativeBase,
    Session,
    sessionmaker,
)

from backend.app.core.config import settings

engine = create_engine(
    settings.database_url,
    pool_pre_ping=True,
    pool_size=5,
    max_overflow=10,
    pool_timeout=10,
    pool_recycle=1800,
    connect_args={"connect_timeout": 5},
)


SessionLocal = sessionmaker(
    bind=engine,
    autoflush=False,
    expire_on_commit=False,
)


class Base(DeclarativeBase):
    pass


def get_db() -> Generator[Session, None, None]:

    db = SessionLocal()

    try:
        yield db

    except Exception:
        db.rollback()
        raise

    finally:
        db.close()


def check_database_connection() -> bool:

    with engine.connect() as connection:
        result = connection.execute(text("SELECT 1")).scalar()

        return result == 1


def init_db() -> None:

    # Import models to register their metadata.
    import backend.app.models  # noqa: F401

    Base.metadata.create_all(bind=engine)


def close_database() -> None:

    engine.dispose()
