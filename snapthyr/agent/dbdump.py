"""Database backups (FR2): consistent dumps that then go through the normal pipeline.

* ``sqlite`` - uses the SQLite online-backup API (consistent while the DB is in use)
* ``mysql``  - uses ``mysqldump --single-transaction`` (InnoDB consistent snapshot)

The dump is stored under the virtual path ``__db__/<source>/<name>.<ext>``.
"""

from __future__ import annotations

import os
import shutil
import sqlite3
import subprocess
import time
from pathlib import Path

from .scanner import FileMeta


def virtual_path(source: str, name: str, ext: str) -> str:
    return f"__db__/{source}/{name}.{ext}"


def dump_database(source_name: str, kind: str, cfg: dict, workdir: Path) -> FileMeta:
    workdir.mkdir(parents=True, exist_ok=True)
    if kind == "sqlite":
        src = Path(cfg["path"])
        out = workdir / f"{src.stem}.sqlite"
        a = sqlite3.connect(src.resolve().as_uri() + "?mode=ro", uri=True)
        b = sqlite3.connect(out)
        try:
            a.backup(b)
            if b.execute("PRAGMA quick_check").fetchone()[0] != "ok":
                raise RuntimeError("The SQLite snapshot failed its integrity check")
        finally:
            a.close()
            b.close()
        vp = virtual_path(source_name, src.stem, "sqlite")
    elif kind == "mysql":
        import re

        name = cfg["database"]
        if not re.fullmatch(r"[A-Za-z0-9_]+", name):
            raise ValueError("Invalid database name")
        out = workdir / f"{name}.sql"
        env = dict(os.environ)
        if cfg.get("password_env"):
            env["MYSQL_PWD"] = os.environ.get(cfg["password_env"], "")
        elif cfg.get("password"):
            env["MYSQL_PWD"] = cfg["password"]
        cmd = [
            cfg.get("mysqldump", "mysqldump"),
            "--single-transaction",
            "--routines",
            "--triggers",
            "--events",
            "-h",
            cfg.get("host", "127.0.0.1"),
            "-P",
            str(cfg.get("port", 3306)),
            "-u",
            cfg.get("user", "root"),
            name,
        ]
        with open(out, "wb") as fh:
            r = subprocess.run(cmd, stdout=fh, stderr=subprocess.PIPE, env=env, timeout=3600)
        if r.returncode != 0:
            raise RuntimeError(f"mysqldump failed: {r.stderr.decode(errors='replace')[:500]}")
        vp = virtual_path(source_name, name, "sql")
    else:
        raise ValueError(f"unsupported database kind: {kind}")
    st = out.stat()
    return FileMeta(vp, str(out), st.st_size, time.time_ns(), 0o600)


def load_database(kind: str, dump_file: Path, cfg: dict) -> str:
    """Apply a restored dump to the target database server / file."""
    if kind == "sqlite":
        target = Path(cfg["path"])
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(dump_file, target)
        return f"restored SQLite database to {target}"
    if kind == "mysql":
        env = dict(os.environ)
        if cfg.get("password_env"):
            env["MYSQL_PWD"] = os.environ.get(cfg["password_env"], "")
        elif cfg.get("password"):
            env["MYSQL_PWD"] = cfg["password"]
        cmd = [
            cfg.get("mysql", "mysql"),
            "-h",
            cfg.get("host", "127.0.0.1"),
            "-P",
            str(cfg.get("port", 3306)),
            "-u",
            cfg.get("user", "root"),
            cfg["database"],
        ]
        with open(dump_file, "rb") as fh:
            r = subprocess.run(cmd, stdin=fh, stderr=subprocess.PIPE, env=env, timeout=3600)
        if r.returncode != 0:
            raise RuntimeError(f"mysql load failed: {r.stderr.decode(errors='replace')[:500]}")
        return f"restored MySQL database {cfg['database']}"
    raise ValueError(kind)
