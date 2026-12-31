"""Synchronise the SQLite catalogue to MySQL on Amazon RDS (or any SQLAlchemy URL).

The dashboard and history live on RDS (Table 3.3); the agent keeps SQLite.
Tables are mirrored with an upsert per primary key. Works with
``mysql+pymysql://user:pass@host/db`` and ``sqlite:///file.db`` (used in tests).
"""

from __future__ import annotations

from sqlalchemy import (
    BigInteger,
    Column,
    Float,
    Integer,
    LargeBinary,
    MetaData,
    String,
    Table,
    Text,
    create_engine,
)

from .catalog import ALL_TABLES, Catalog

md = MetaData()


def _t(name, *cols):
    return Table(name, md, *cols)


def string_col(name, length=255, **kw):
    return Column(name, String(length), **kw)


def int_col(name, **kw):
    return Column(name, Integer, **kw)


def text_col(name, **kw):
    return Column(name, Text, **kw)


policies = _t(
    "policies",
    int_col("id", primary_key=True),
    string_col("name", 128),
    int_col("tier"),
    int_col("frequency_min"),
    int_col("retention_days"),
    int_col("rpo_min"),
    int_col("rto_min"),
    string_col("strategy", 64),
    int_col("full_every_days"),
    int_col("enabled"),
    string_col("created_at", 32),
)
sources = _t(
    "sources",
    int_col("id", primary_key=True),
    string_col("name", 128),
    string_col("hostname"),
    string_col("os"),
    string_col("kind", 32),
    text_col("paths"),
    text_col("excludes"),
    text_col("db_config"),
    int_col("policy_id"),
    string_col("created_at", 32),
)
backup_jobs = _t(
    "backup_jobs",
    int_col("id", primary_key=True),
    int_col("source_id"),
    string_col("kind", 32),
    string_col("status", 32),
    string_col("started_at", 32),
    string_col("finished_at", 32),
    int_col("files_total"),
    int_col("files_changed"),
    Column("bytes_source", BigInteger),
    Column("bytes_read", BigInteger),
    Column("bytes_uploaded", BigInteger),
    int_col("chunks_total"),
    int_col("chunks_new"),
    int_col("chunks_dedup"),
    string_col("key_id"),
    Column("wrapped_key", LargeBinary),
    string_col("manifest_key", 512),
    string_col("manifest_version"),
    text_col("error"),
    int_col("expired"),
)
chunks = _t(
    "chunks",
    string_col("fingerprint", 96, primary_key=True),
    string_col("storage_key", 512),
    Column("size", BigInteger),
    Column("raw_size", BigInteger),
    int_col("key_job_id"),
    int_col("ref_count"),
    string_col("created_at", 32),
    int_col("suspect"),
)
job_files = _t(
    "job_files",
    int_col("job_id", primary_key=True),
    string_col("path", 512, primary_key=True),
    Column("size", BigInteger),
    Column("mtime_ns", BigInteger),
    int_col("mode"),
    string_col("sha256", 64),
    text_col("chunks"),
    int_col("changed"),
)
restore_events = _t(
    "restore_events",
    int_col("id", primary_key=True),
    int_col("job_id"),
    int_col("source_id"),
    string_col("requested_by", 128),
    string_col("scope", 512),
    string_col("target", 512),
    string_col("started_at", 32),
    string_col("finished_at", 32),
    int_col("files_restored"),
    int_col("files_failed"),
    Column("bytes_restored", BigInteger),
    int_col("verified"),
    string_col("status", 32),
    text_col("detail"),
)
dr_drills = _t(
    "dr_drills",
    int_col("id", primary_key=True),
    int_col("tier"),
    string_col("kind", 32),
    string_col("started_at", 32),
    string_col("finished_at", 32),
    string_col("status", 32),
    Column("target_rto_min", Float),
    Column("observed_rto_min", Float),
    Column("target_rpo_min", Float),
    Column("observed_rpo_min", Float),
    text_col("stages"),
    text_col("detail"),
)
alerts = _t(
    "alerts",
    int_col("id", primary_key=True),
    string_col("ts", 32),
    string_col("severity", 16),
    string_col("kind", 64),
    text_col("message"),
    int_col("acked"),
)
audit_log = _t(
    "audit_log",
    int_col("id", primary_key=True),
    string_col("ts", 32),
    string_col("actor", 128),
    string_col("action", 128),
    text_col("detail"),
    string_col("ip", 64),
)
users = _t(
    "users",
    int_col("id", primary_key=True),
    string_col("username", 128),
    string_col("pw_hash", 255),
    string_col("totp_secret", 64),
    string_col("role", 32),
    string_col("created_at", 32),
)


def sync_to_sql(cat: Catalog, url: str) -> dict[str, int]:
    """Mirror every table into ``url``. Returns rows copied per table."""
    engine = create_engine(url, future=True)
    md.create_all(engine)
    copied = {}
    with engine.begin() as conn:
        for name in ALL_TABLES:
            if name == "users":
                continue
            table = md.tables[name]
            cols = [c.name for c in table.columns]
            rows = [{c: r[c] for c in cols} for r in cat.q(f"SELECT {','.join(cols)} FROM {name}")]
            pk = [c.name for c in table.primary_key.columns]
            for r in rows:
                cond = [table.c[k] == r[k] for k in pk]
                conn.execute(table.delete().where(*cond))
            if rows:
                conn.execute(table.insert(), rows)
            copied[name] = len(rows)
    engine.dispose()
    return copied
