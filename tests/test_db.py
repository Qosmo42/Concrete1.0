import os
import stat

from sqlmodel import select

from app import models
from app.db import init_db, make_engine, session_scope


def test_init_creates_tables_and_restricts_mode(settings):
    engine = make_engine(settings.db_path)
    init_db(engine)
    assert settings.db_path.exists()
    assert stat.S_IMODE(os.stat(settings.db_path).st_mode) == 0o600
    with session_scope(engine) as s:
        s.add(models.Task(kind="generic", input="{}"))
    with session_scope(engine) as s:
        t = s.exec(select(models.Task)).one()
        assert t.status == models.QUEUED
        assert t.run_count == 0 and t.approve_all is False


def test_wal_mode(settings):
    engine = make_engine(settings.db_path)
    init_db(engine)
    with engine.connect() as c:
        assert c.exec_driver_sql("PRAGMA journal_mode").scalar() == "wal"
