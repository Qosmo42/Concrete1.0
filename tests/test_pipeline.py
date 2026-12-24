import csv
from uuid import uuid4

import psycopg
import pytest

from src.database import connect, initialize
from src.generate_data import generate
from src.pipeline import run
from src.transform import clean


@pytest.fixture
def database(monkeypatch):
    schema = "test_" + uuid4().hex
    with connect() as admin:
        admin.execute(f"CREATE SCHEMA {schema}")
        try:
            monkeypatch.setenv("PGOPTIONS", f"-c search_path={schema}")
            initialize()
            with connect() as conn:
                yield conn
        finally:
            admin.execute(f"DROP SCHEMA {schema} CASCADE")


def test_clean():
    assert clean("categories", {"id": "1", "name": "  office  supplies "}) == {
        "id": 1, "name": "Office Supplies"}


def test_load_and_rerun(database, tmp_path):
    generate(tmp_path, 10, 5, 25, 42)
    first = run(tmp_path)
    assert database.execute(
        "SELECT rejected, duplicates, extracted-accepted FROM pipeline_logs WHERE run_id=%s",
        (first,)).fetchone() == (6, 1, 6)
    second = run(tmp_path)
    assert database.execute("SELECT inserted,updated FROM pipeline_logs WHERE run_id=%s",
                            (second,)).fetchone() == (0, 0)
    with (tmp_path / "categories.csv").open("w", newline="") as out:
        csv.writer(out).writerows([["id", "name"], [1, "Devices"], [101, "Books"]])
    third = run(tmp_path)
    assert database.execute("SELECT inserted,updated FROM pipeline_logs WHERE run_id=%s",
                            (third,)).fetchone() == (1, 1)
    assert database.execute("SELECT sum(revenue) FROM order_sales").fetchone() == database.execute(
        "SELECT sum(amount) FROM payments WHERE status='Success'").fetchone()


def test_atomic_failure(database, tmp_path):
    generate(tmp_path, 5, 5, 5, 1)
    (tmp_path / "shipments.jsonl").unlink()
    with pytest.raises(FileNotFoundError):
        run(tmp_path)
    assert database.execute("SELECT count(*) FROM customers").fetchone() == (0,)
    assert database.execute("SELECT status,inserted FROM pipeline_logs").fetchone() == ("failed", 0)


def test_constraints(database):
    with pytest.raises(psycopg.errors.ForeignKeyViolation):
        database.execute("INSERT INTO products(id,category_id,name,price) VALUES (1,99,'Lamp',1)")
    with pytest.raises(psycopg.errors.CheckViolation):
        database.execute("INSERT INTO categories(id,name) VALUES (0,'Home')")
