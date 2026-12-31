"""Metadata catalogue (3.3.7, Figure 3.9).

Six core tables from the example model: sources, policies, backup_jobs, chunks,
restore_events, dr_drills. Three supporting tables are added for the dashboard:
job_files (restore-point browsing), alerts, audit_log and users.

The agent keeps the catalogue in SQLite for speed and independence; it can be
synchronised to MySQL (Amazon RDS) for the dashboard and a copy is written to S3
after every job so the system can be rebuilt if the database is lost.
"""

from __future__ import annotations

import json
import sqlite3
import threading
from collections.abc import Iterable
from contextlib import contextmanager
from pathlib import Path
from typing import Any

from .clock import Clock, iso

SCHEMA = """
CREATE TABLE IF NOT EXISTS settings (name TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS receipts (
  job_id INTEGER NOT NULL, store TEXT NOT NULL, checked_at TEXT NOT NULL,
  checked INTEGER NOT NULL, skipped INTEGER NOT NULL, failed INTEGER NOT NULL,
  PRIMARY KEY(job_id,store)
);
CREATE TABLE IF NOT EXISTS policies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT UNIQUE NOT NULL,
  tier INTEGER NOT NULL,
  frequency_min INTEGER NOT NULL,
  retention_days INTEGER NOT NULL DEFAULT 2555,
  rpo_min INTEGER NOT NULL,
  rto_min INTEGER NOT NULL,
  strategy TEXT NOT NULL,
  full_every_days INTEGER NOT NULL DEFAULT 7,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sources (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT UNIQUE NOT NULL,
  hostname TEXT,
  os TEXT,
  kind TEXT NOT NULL DEFAULT 'files',
  paths TEXT NOT NULL DEFAULT '[]',
  excludes TEXT NOT NULL DEFAULT '[]',
  db_config TEXT NOT NULL DEFAULT '{}',
  policy_id INTEGER REFERENCES policies(id),
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS backup_jobs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source_id INTEGER NOT NULL REFERENCES sources(id),
  kind TEXT NOT NULL,
  status TEXT NOT NULL,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  files_total INTEGER DEFAULT 0,
  files_changed INTEGER DEFAULT 0,
  bytes_source INTEGER DEFAULT 0,
  bytes_read INTEGER DEFAULT 0,
  bytes_uploaded INTEGER DEFAULT 0,
  chunks_total INTEGER DEFAULT 0,
  chunks_new INTEGER DEFAULT 0,
  chunks_dedup INTEGER DEFAULT 0,
  key_id TEXT,
  wrapped_key BLOB,
  manifest_key TEXT,
  manifest_version TEXT,
  error TEXT,
  expired INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS chunks (
  fingerprint TEXT PRIMARY KEY,
  storage_key TEXT NOT NULL,
  size INTEGER NOT NULL,
  raw_size INTEGER NOT NULL DEFAULT 0,
  key_job_id INTEGER NOT NULL,
  ref_count INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  suspect INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS job_files (
  job_id INTEGER NOT NULL REFERENCES backup_jobs(id),
  path TEXT NOT NULL,
  size INTEGER NOT NULL,
  mtime_ns INTEGER NOT NULL,
  mode INTEGER NOT NULL DEFAULT 420,
  sha256 TEXT,
  chunks TEXT NOT NULL,
  changed INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (job_id, path)
);
CREATE TABLE IF NOT EXISTS restore_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  job_id INTEGER NOT NULL,
  source_id INTEGER,
  requested_by TEXT,
  scope TEXT,
  target TEXT,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  files_restored INTEGER DEFAULT 0,
  files_failed INTEGER DEFAULT 0,
  bytes_restored INTEGER DEFAULT 0,
  verified INTEGER DEFAULT 0,
  status TEXT NOT NULL,
  detail TEXT
);
CREATE TABLE IF NOT EXISTS dr_drills (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tier INTEGER NOT NULL,
  kind TEXT NOT NULL DEFAULT 'drill',
  started_at TEXT NOT NULL,
  finished_at TEXT,
  status TEXT NOT NULL,
  target_rto_min REAL,
  observed_rto_min REAL,
  target_rpo_min REAL,
  observed_rpo_min REAL,
  stages TEXT NOT NULL DEFAULT '{}',
  detail TEXT
);
CREATE TABLE IF NOT EXISTS alerts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts TEXT NOT NULL,
  severity TEXT NOT NULL,
  kind TEXT NOT NULL,
  message TEXT NOT NULL,
  acked INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts TEXT NOT NULL,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  detail TEXT,
  ip TEXT
);
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE NOT NULL,
  pw_hash TEXT NOT NULL,
  totp_secret TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'admin',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_jobs_source ON backup_jobs(source_id, finished_at);
CREATE INDEX IF NOT EXISTS ix_alerts_ts ON alerts(ts);
CREATE INDEX IF NOT EXISTS ix_audit_ts ON audit_log(ts);
"""

CORE_TABLES = ["sources", "policies", "backup_jobs", "chunks", "restore_events", "dr_drills"]
ALL_TABLES = CORE_TABLES + ["job_files", "alerts", "audit_log", "users"]


class Catalog:
    def __init__(self, path: str | Path = ":memory:", clock: Clock | None = None):
        self.path = str(path)
        self.clock = clock or Clock()
        if self.path != ":memory:":
            Path(self.path).parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        self.db = sqlite3.connect(self.path, check_same_thread=False)
        self.db.row_factory = sqlite3.Row
        self.db.execute("PRAGMA foreign_keys=ON")
        self.db.execute("PRAGMA busy_timeout=15000")
        self.db.execute("PRAGMA synchronous=FULL")
        self.db.executescript(SCHEMA)
        self.db.commit()

    # ------------------------------------------------------------- primitives
    def setting(self, name, default=""):
        row = self.one("SELECT value FROM settings WHERE name=?", (name,))
        return row["value"] if row else default

    def save_setting(self, name, value):
        self.x("INSERT OR REPLACE INTO settings VALUES (?,?)", (name, str(value)))

    def now(self) -> str:
        return iso(self.clock.now())

    @contextmanager
    def tx(self):
        with self._lock:
            try:
                yield self.db
                self.db.commit()
            except Exception:
                self.db.rollback()
                raise

    def q(self, sql: str, args: Iterable[Any] = ()) -> list[sqlite3.Row]:
        with self._lock:
            return self.db.execute(sql, tuple(args)).fetchall()

    def one(self, sql: str, args: Iterable[Any] = ()) -> sqlite3.Row | None:
        r = self.q(sql, args)
        return r[0] if r else None

    def x(self, sql: str, args: Iterable[Any] = ()) -> int:
        with self.tx() as db:
            return db.execute(sql, tuple(args)).lastrowid

    def close(self) -> None:
        self.db.close()

    # --------------------------------------------------------------- policies
    def add_policy(
        self,
        name: str,
        tier: int,
        frequency_min: int,
        rpo_min: int,
        rto_min: int,
        strategy: str,
        retention_days: int = 2555,
        full_every_days: int = 7,
    ) -> int:
        row = self.one("SELECT id FROM policies WHERE name=?", (name,))
        if row:
            self.x(
                """UPDATE policies SET tier=?, frequency_min=?, rpo_min=?, rto_min=?, strategy=?,
                      retention_days=?, full_every_days=? WHERE id=?""",
                (
                    tier,
                    frequency_min,
                    rpo_min,
                    rto_min,
                    strategy,
                    retention_days,
                    full_every_days,
                    row["id"],
                ),
            )
            return row["id"]
        return self.x(
            """INSERT INTO policies(name,tier,frequency_min,retention_days,rpo_min,rto_min,
                         strategy,full_every_days,created_at) VALUES (?,?,?,?,?,?,?,?,?)""",
            (
                name,
                tier,
                frequency_min,
                retention_days,
                rpo_min,
                rto_min,
                strategy,
                full_every_days,
                self.now(),
            ),
        )

    def policies(self) -> list[sqlite3.Row]:
        return self.q("SELECT * FROM policies ORDER BY tier, name")

    def policy(self, id_or_name) -> sqlite3.Row | None:
        col = "id" if isinstance(id_or_name, int) else "name"
        return self.one(f"SELECT * FROM policies WHERE {col}=?", (id_or_name,))

    # ---------------------------------------------------------------- sources
    def add_source(
        self,
        name: str,
        kind: str = "files",
        paths: list[str] | None = None,
        excludes: list[str] | None = None,
        db_config: dict | None = None,
        policy_id: int | None = None,
        hostname: str = "",
        os_name: str = "",
    ) -> int:
        row = self.one("SELECT id FROM sources WHERE name=?", (name,))
        vals = (
            hostname,
            os_name,
            kind,
            json.dumps(paths or []),
            json.dumps(excludes or []),
            json.dumps(db_config or {}),
            policy_id,
        )
        if row:
            self.x(
                """UPDATE sources SET hostname=?, os=?, kind=?, paths=?, excludes=?, db_config=?,
                      policy_id=? WHERE id=?""",
                vals + (row["id"],),
            )
            return row["id"]
        return self.x(
            """INSERT INTO sources(hostname,os,kind,paths,excludes,db_config,policy_id,name,created_at)
                         VALUES (?,?,?,?,?,?,?,?,?)""",
            vals + (name, self.now()),
        )

    def sources(self) -> list[sqlite3.Row]:
        return self.q(
            "SELECT s.*, p.name AS policy_name, p.tier AS tier FROM sources s "
            "LEFT JOIN policies p ON p.id=s.policy_id ORDER BY s.name"
        )

    def source(self, id_or_name) -> sqlite3.Row | None:
        col = "id" if isinstance(id_or_name, int) else "name"
        return self.one(f"SELECT * FROM sources WHERE {col}=?", (id_or_name,))

    # ------------------------------------------------------------------- jobs
    def start_job(self, source_id: int, kind: str) -> int:
        return self.x(
            "INSERT INTO backup_jobs(source_id,kind,status,started_at) VALUES (?,?,?,?)",
            (source_id, kind, "running", self.now()),
        )

    def finish_job(self, job_id: int, status: str, **fields) -> None:
        fields["status"] = status
        fields["finished_at"] = self.now()
        cols = ", ".join(f"{k}=?" for k in fields)
        self.x(f"UPDATE backup_jobs SET {cols} WHERE id=?", (*fields.values(), job_id))

    def update_job(self, job_id: int, **fields) -> None:
        cols = ", ".join(f"{k}=?" for k in fields)
        self.x(f"UPDATE backup_jobs SET {cols} WHERE id=?", (*fields.values(), job_id))

    def job(self, job_id: int) -> sqlite3.Row | None:
        return self.one("SELECT * FROM backup_jobs WHERE id=?", (job_id,))

    def jobs(self, source_id: int | None = None, limit: int = 100, status: str | None = None):
        sql, args = (
            "SELECT j.*, s.name AS source_name FROM backup_jobs j JOIN sources s ON s.id=j.source_id",
            [],
        )
        cond = []
        if source_id is not None:
            cond.append("j.source_id=?")
            args.append(source_id)
        if status:
            cond.append("j.status=?")
            args.append(status)
        if cond:
            sql += " WHERE " + " AND ".join(cond)
        sql += " ORDER BY j.id DESC LIMIT ?"
        args.append(limit)
        return self.q(sql, args)

    def last_job(self, source_id: int, kind: str | None = None, before_id: int | None = None):
        sql = "SELECT * FROM backup_jobs WHERE source_id=? AND status='success' AND expired=0 AND manifest_key IS NOT NULL"
        args: list = [source_id]
        if kind:
            sql += " AND kind=?"
            args.append(kind)
        if before_id:
            sql += " AND id<?"
            args.append(before_id)
        return self.one(sql + " ORDER BY id DESC LIMIT 1", args)

    def job_at(self, source_id: int, when_iso: str):
        """Latest successful, non-expired job that finished at or before ``when_iso``."""
        return self.one(
            "SELECT * FROM backup_jobs WHERE source_id=? AND status='success' AND expired=0 "
            "AND manifest_key IS NOT NULL AND finished_at<=? ORDER BY id DESC LIMIT 1",
            (source_id, when_iso),
        )

    def last_protected_at(self, source_id: int) -> str | None:
        """Time of the newest successful run (including 'no changes' runs): the RPO reference."""
        r = self.one(
            "SELECT MAX(finished_at) m FROM backup_jobs WHERE source_id=? AND status='success'",
            (source_id,),
        )
        return r["m"] if r else None

    def restore_points(self, source_id: int):
        return self.q(
            "SELECT id, kind, finished_at, files_total, bytes_source, bytes_uploaded "
            "FROM backup_jobs WHERE source_id=? AND status='success' AND expired=0 "
            "AND manifest_key IS NOT NULL ORDER BY id DESC",
            (source_id,),
        )

    # ------------------------------------------------------------- job_files
    def add_job_files(self, job_id: int, entries: list[dict]) -> None:
        with self.tx() as db:
            db.executemany(
                "INSERT OR REPLACE INTO job_files(job_id,path,size,mtime_ns,mode,sha256,chunks,changed) "
                "VALUES (?,?,?,?,?,?,?,?)",
                [
                    (
                        job_id,
                        e["path"],
                        e["size"],
                        e["mtime_ns"],
                        e.get("mode", 0o644),
                        e.get("sha256"),
                        json.dumps(e["chunks"]),
                        int(e.get("changed", 1)),
                    )
                    for e in entries
                ],
            )

    def job_files(self, job_id: int, prefix: str | None = None):
        if prefix:
            folder = prefix.rstrip("/") + "/"
            return self.q(
                "SELECT * FROM job_files WHERE job_id=? AND (path=? OR substr(path,1,?)=?) ORDER BY path",
                (job_id, prefix, len(folder), folder),
            )
        return self.q("SELECT * FROM job_files WHERE job_id=? ORDER BY path", (job_id,))

    # ----------------------------------------------------------------- chunks
    def chunk(self, fp: str):
        return self.one("SELECT * FROM chunks WHERE fingerprint=?", (fp,))

    def add_chunk(self, fp: str, storage_key: str, size: int, raw_size: int, key_job_id: int) -> None:
        self.x(
            "INSERT INTO chunks(fingerprint,storage_key,size,raw_size,key_job_id,ref_count,created_at) "
            "VALUES (?,?,?,?,?,1,?)",
            (fp, storage_key, size, raw_size, key_job_id, self.now()),
        )

    def bump_chunk(self, fp: str, by: int = 1) -> None:
        self.x("UPDATE chunks SET ref_count=ref_count+? WHERE fingerprint=?", (by, fp))

    def mark_suspect(self, fp: str) -> None:
        self.x("UPDATE chunks SET suspect=1 WHERE fingerprint=?", (fp,))

    def random_chunks(self, n: int):
        return self.q("SELECT * FROM chunks ORDER BY RANDOM() LIMIT ?", (n,))

    # ----------------------------------------------------------------- events
    def add_restore_event(self, **f) -> int:
        f.setdefault("started_at", self.now())
        cols = ",".join(f)
        ph = ",".join("?" * len(f))
        return self.x(f"INSERT INTO restore_events({cols}) VALUES ({ph})", tuple(f.values()))

    def finish_restore_event(self, id_: int, **f) -> None:
        f["finished_at"] = self.now()
        cols = ", ".join(f"{k}=?" for k in f)
        self.x(f"UPDATE restore_events SET {cols} WHERE id=?", (*f.values(), id_))

    def restore_events(self, limit: int = 50):
        return self.q("SELECT * FROM restore_events ORDER BY id DESC LIMIT ?", (limit,))

    def add_drill(self, tier: int, kind: str, target_rto: float, target_rpo: float) -> int:
        return self.x(
            "INSERT INTO dr_drills(tier,kind,started_at,status,target_rto_min,target_rpo_min) "
            "VALUES (?,?,?,?,?,?)",
            (tier, kind, self.now(), "running", target_rto, target_rpo),
        )

    def finish_drill(
        self,
        id_: int,
        status: str,
        observed_rto: float | None,
        observed_rpo: float | None,
        stages: dict,
        detail: str = "",
    ) -> None:
        self.x(
            "UPDATE dr_drills SET finished_at=?, status=?, observed_rto_min=?, observed_rpo_min=?, "
            "stages=?, detail=? WHERE id=?",
            (self.now(), status, observed_rto, observed_rpo, json.dumps(stages), detail, id_),
        )

    def drills(self, limit: int = 50):
        return self.q("SELECT * FROM dr_drills ORDER BY id DESC LIMIT ?", (limit,))

    # ----------------------------------------------------------- alerts/audit
    def add_alert(self, severity: str, kind: str, message: str) -> int:
        return self.x(
            "INSERT INTO alerts(ts,severity,kind,message) VALUES (?,?,?,?)",
            (self.now(), severity, kind, message),
        )

    def alerts(self, limit: int = 100, unacked_only: bool = False):
        sql = "SELECT * FROM alerts" + (" WHERE acked=0" if unacked_only else "")
        return self.q(sql + " ORDER BY id DESC LIMIT ?", (limit,))

    def ack_alert(self, id_: int) -> None:
        self.x("UPDATE alerts SET acked=1 WHERE id=?", (id_,))

    def audit(self, actor: str, action: str, detail: str = "", ip: str = "") -> None:
        self.x(
            "INSERT INTO audit_log(ts,actor,action,detail,ip) VALUES (?,?,?,?,?)",
            (self.now(), actor, action, detail, ip),
        )

    def audit_log(self, limit: int = 200):
        return self.q("SELECT * FROM audit_log ORDER BY id DESC LIMIT ?", (limit,))

    # ------------------------------------------------------------------ stats
    def storage_trend(self, source_id: int | None = None):
        """Cumulative bytes uploaded per finished job (for the dashboard chart)."""
        sql = (
            "SELECT id, finished_at, bytes_source, bytes_uploaded FROM backup_jobs "
            "WHERE status='success'"
        )
        args: list = []
        if source_id:
            sql += " AND source_id=?"
            args.append(source_id)
        rows = self.q(sql + " ORDER BY id", args)
        total, out = 0, []
        for r in rows:
            total += r["bytes_uploaded"] or 0
            out.append(
                {
                    "job": r["id"],
                    "at": r["finished_at"],
                    "source_bytes": r["bytes_source"],
                    "uploaded": r["bytes_uploaded"],
                    "cumulative": total,
                }
            )
        return out

    def stats(self) -> dict:
        def one(sql):
            return (self.one(sql) or [0])[0] or 0

        return {
            "sources": one("SELECT COUNT(*) FROM sources"),
            "jobs": one("SELECT COUNT(*) FROM backup_jobs"),
            "jobs_success": one("SELECT COUNT(*) FROM backup_jobs WHERE status='success'"),
            "jobs_failed": one("SELECT COUNT(*) FROM backup_jobs WHERE status='failed'"),
            "chunks": one("SELECT COUNT(*) FROM chunks"),
            "stored_bytes": one("SELECT SUM(size) FROM chunks"),
            "logical_bytes": one("SELECT SUM(bytes_source) FROM backup_jobs WHERE status='success'"),
            "uploaded_bytes": one("SELECT SUM(bytes_uploaded) FROM backup_jobs WHERE status='success'"),
            "alerts_open": one("SELECT COUNT(*) FROM alerts WHERE acked=0"),
            "drills": one("SELECT COUNT(*) FROM dr_drills"),
        }

    # ------------------------------------------------------------ persistence
    def snapshot_bytes(self) -> bytes:
        """Consistent copy of the whole catalogue (written to S3 after every job)."""
        import os
        import tempfile

        fd, tmp = tempfile.mkstemp(suffix=".db")
        os.close(fd)
        try:
            dst = sqlite3.connect(tmp)
            with self._lock:
                self.db.backup(dst)
            dst.close()
            return Path(tmp).read_bytes()
        finally:
            os.unlink(tmp)

    @classmethod
    def from_bytes(cls, data: bytes, path: str | Path, clock: Clock | None = None) -> Catalog:
        Path(path).parent.mkdir(parents=True, exist_ok=True)
        Path(path).write_bytes(data)
        return cls(path, clock)
