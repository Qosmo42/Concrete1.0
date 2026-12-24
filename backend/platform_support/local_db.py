"""Connection settings shared by Deciplain's own SQLite databases (project state, trusted devices).

Durability is unchanged: those databases use WAL with synchronous=FULL, so each commit is on disk when it returns.
What changes is closing: by default the last connection to close checkpoints the log into the database and deletes it,
and the next connection re-creates it. Deciplain opens a connection per operation, so every operation paid for that
(on Windows' disks, tens of milliseconds). Here the log is kept between connections and checkpointed automatically as it
grows, and its size on disk is bounded.

Because the log can then outlive its connections, a database must be removed with `remove_database`, never by deleting
only the .db file: a log left behind could be applied to a new database of the same name."""
from __future__ import annotations

import sqlite3
from pathlib import Path
from typing import Union

_NO_CKPT_ON_CLOSE = getattr(sqlite3, "SQLITE_DBCONFIG_NO_CKPT_ON_CLOSE", None)  # Python 3.12+
JOURNAL_SIZE_LIMIT = 16 * 1024 * 1024
SIDE_FILES = ("-wal", "-shm", "-journal")


def keep_log_between_connections(conn: sqlite3.Connection) -> None:
    """Call right after opening a connection to a WAL database. Without Python 3.12's setconfig, nothing changes."""
    if _NO_CKPT_ON_CLOSE is not None:
        try:
            conn.setconfig(_NO_CKPT_ON_CLOSE, True)
        except (AttributeError, sqlite3.Error):
            return
    conn.execute(f"PRAGMA journal_size_limit={JOURNAL_SIZE_LIMIT};")


def remove_database(path: Union[str, Path]) -> None:
    """Removes a database and its log files: the logs first, so a stopped removal never leaves a log without its
    database."""
    base = Path(path)
    for suffix in (*SIDE_FILES, ""):
        try:
            Path(f"{base}{suffix}").unlink()
        except FileNotFoundError:
            pass
