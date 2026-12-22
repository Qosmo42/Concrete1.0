"""SQLite connection, schema, and transaction management for Mini Spinnaker."""

from __future__ import annotations

import sqlite3
import threading
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator

SCHEMA_VERSION = 1

SCHEMA = """
CREATE TABLE IF NOT EXISTS schema_version (
    version INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS applications (
    name TEXT PRIMARY KEY,
    display_name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS load_balancers (
    id TEXT PRIMARY KEY,
    application TEXT NOT NULL,
    name TEXT NOT NULL,
    protocol TEXT NOT NULL,
    port INTEGER NOT NULL,
    health_check_path TEXT NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE(application, name),
    FOREIGN KEY(application) REFERENCES applications(name) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS firewalls (
    id TEXT PRIMARY KEY,
    application TEXT NOT NULL,
    name TEXT NOT NULL,
    rules_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE(application, name),
    FOREIGN KEY(application) REFERENCES applications(name) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS server_groups (
    id TEXT PRIMARY KEY,
    application TEXT NOT NULL,
    cluster TEXT NOT NULL,
    name TEXT NOT NULL,
    version INTEGER NOT NULL,
    image TEXT NOT NULL,
    capacity_min INTEGER NOT NULL,
    capacity_max INTEGER NOT NULL,
    capacity_desired INTEGER NOT NULL,
    zone TEXT NOT NULL,
    load_balancer TEXT,
    firewall TEXT,
    enabled INTEGER NOT NULL DEFAULT 0,
    destroyed INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    destroyed_at TEXT,
    operation_key TEXT,
    instance_seq INTEGER NOT NULL DEFAULT 0,
    UNIQUE(application, cluster, version),
    UNIQUE(application, name),
    FOREIGN KEY(application) REFERENCES applications(name) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_server_groups_app_cluster
    ON server_groups(application, cluster);

CREATE TABLE IF NOT EXISTS instances (
    id TEXT PRIMARY KEY,
    server_group_id TEXT NOT NULL,
    seq INTEGER NOT NULL,
    zone TEXT NOT NULL,
    health TEXT NOT NULL DEFAULT 'STARTING',
    ready_at REAL NOT NULL,
    health_override TEXT,
    created_at TEXT NOT NULL,
    UNIQUE(server_group_id, seq),
    FOREIGN KEY(server_group_id) REFERENCES server_groups(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_instances_server_group
    ON instances(server_group_id);

CREATE TABLE IF NOT EXISTS pipelines (
    id TEXT PRIMARY KEY,
    application TEXT NOT NULL,
    name TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 1,
    definition_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE(application, name),
    FOREIGN KEY(application) REFERENCES applications(name) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS executions (
    id TEXT PRIMARY KEY,
    application TEXT NOT NULL,
    pipeline_id TEXT NOT NULL,
    pipeline_name TEXT NOT NULL,
    status TEXT NOT NULL,
    trigger_json TEXT NOT NULL,
    parameters_json TEXT NOT NULL,
    state_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    started_at TEXT,
    finished_at TEXT,
    updated_at TEXT NOT NULL,
    error TEXT
);

CREATE INDEX IF NOT EXISTS idx_executions_app_created
    ON executions(application, created_at);
CREATE INDEX IF NOT EXISTS idx_executions_pipeline_status
    ON executions(pipeline_id, status);

CREATE TABLE IF NOT EXISTS idempotency (
    operation_key TEXT PRIMARY KEY,
    application TEXT NOT NULL,
    kind TEXT NOT NULL,
    result_json TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_idempotency_app
    ON idempotency(application);

CREATE TABLE IF NOT EXISTS audit_events (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    application TEXT NOT NULL,
    actor TEXT NOT NULL,
    operation TEXT NOT NULL,
    target TEXT NOT NULL,
    details_json TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_app_seq
    ON audit_events(application, seq);

CREATE TABLE IF NOT EXISTS cron_state (
    pipeline_id TEXT NOT NULL,
    trigger_index INTEGER NOT NULL,
    last_fired_minute TEXT NOT NULL,
    PRIMARY KEY (pipeline_id, trigger_index)
);
"""


class Database:
    """A single shared SQLite connection guarded by an RLock.

    SQLite is never touched from an unguarded thread: reads and writes acquire the
    reentrant lock, and nested ``transaction()`` blocks become savepoints so domain
    operations can compose safely.
    """

    def __init__(self, path: str | Path) -> None:
        self.path = str(path)
        self._lock = threading.RLock()
        self._depth = 0
        if self.path != ":memory:":
            Path(self.path).parent.mkdir(parents=True, exist_ok=True)
        self._conn = sqlite3.connect(
            self.path,
            check_same_thread=False,
            isolation_level=None,
            timeout=10.0,
        )
        self._conn.row_factory = sqlite3.Row
        with self._lock:
            self._conn.execute("PRAGMA foreign_keys = ON")
            self._conn.execute("PRAGMA busy_timeout = 5000")
            if self.path != ":memory:":
                self._conn.execute("PRAGMA journal_mode = WAL")
            self._conn.execute("PRAGMA synchronous = NORMAL")
            self._initialize_locked()

    def _initialize_locked(self) -> None:
        self._conn.executescript(SCHEMA)
        row = self._conn.execute(
            "SELECT version FROM schema_version ORDER BY rowid DESC LIMIT 1"
        ).fetchone()
        if row is None:
            self._conn.execute(
                "INSERT INTO schema_version(version) VALUES (?)", (SCHEMA_VERSION,)
            )

    @contextmanager
    def transaction(self) -> Iterator[sqlite3.Connection]:
        with self._lock:
            nested = self._depth > 0
            savepoint = f"sp_{self._depth}"
            if nested:
                self._conn.execute(f"SAVEPOINT {savepoint}")
            else:
                self._conn.execute("BEGIN IMMEDIATE")
            self._depth += 1
            try:
                yield self._conn
            except BaseException:
                self._depth -= 1
                if nested:
                    self._conn.execute(f"ROLLBACK TO {savepoint}")
                    self._conn.execute(f"RELEASE {savepoint}")
                else:
                    self._conn.execute("ROLLBACK")
                raise
            else:
                self._depth -= 1
                if nested:
                    self._conn.execute(f"RELEASE {savepoint}")
                else:
                    self._conn.execute("COMMIT")

    def query(self, sql: str, params: tuple = ()) -> list[sqlite3.Row]:
        with self._lock:
            return self._conn.execute(sql, params).fetchall()

    def query_one(self, sql: str, params: tuple = ()) -> sqlite3.Row | None:
        with self._lock:
            return self._conn.execute(sql, params).fetchone()

    def execute(self, sql: str, params: tuple = ()) -> sqlite3.Cursor:
        with self._lock:
            return self._conn.execute(sql, params)

    def close(self) -> None:
        with self._lock:
            self._conn.close()
