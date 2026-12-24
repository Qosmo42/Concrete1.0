import psycopg
from dotenv import load_dotenv

from .config import ROOT


def connect() -> psycopg.Connection:
    load_dotenv(ROOT / ".env")
    conn = psycopg.connect(dbname="ecommerce_pipeline", autocommit=True)
    if conn.execute("SELECT current_database()").fetchone()[0] != "ecommerce_pipeline":
        conn.close()
        raise RuntimeError("Unexpected database")
    return conn


def initialize() -> None:
    with connect() as conn, conn.transaction():
        for script in ("schema", "indexes", "views"):
            conn.execute((ROOT / "database" / f"{script}.sql").read_text())
