"""Read-only, offline access to the bundled UDMSR snapshot."""

import sqlite3
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

__version__ = "1.0.1"
DATABASE = Path(__file__).resolve().parent / "data" / "UDMSR.sqlite"


@contextmanager
def connect(database: str | Path = DATABASE) -> Iterator[sqlite3.Connection]:
    """Open a read-only snapshot and close it on context exit. Rows support name access."""
    uri = Path(database).resolve().as_uri() + "?mode=ro"
    db = sqlite3.connect(uri, uri=True)
    try:
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA query_only=ON")
        if db.execute("PRAGMA user_version").fetchone()[0] != 1:
            raise ValueError("Expected a UDMSR schema version 1 snapshot.")
        yield db
    finally:
        db.close()
