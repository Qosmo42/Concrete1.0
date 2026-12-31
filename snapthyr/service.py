"""Shared operations for the web console, scheduled agent and command line."""

import os
import platform
import re
import socket
import sqlite3
import tempfile
import time
from pathlib import Path

from .agent.restore import RestoreEngine
from .agent.scheduler import rpo_status
from .constants import (
    COST_SHARES,
    MISC_MONTHLY_USD,
    PRICES_USD_GB_MONTH,
    TAPE_MONTHLY_USD,
    TAPE_UPFRONT_USD,
    TIERS,
)


def initialize(rt):
    cat = rt.catalog
    if cat.one("PRAGMA quick_check")[0] != "ok":
        raise RuntimeError("Catalogue consistency check failed. Restore a verified copy.")
    if not cat.policies():
        for n, name in enumerate(["Critical", "Business", "Archive"], 1):
            t = TIERS[n]
            cat.add_policy(
                name,
                n,
                t["frequency_min"],
                t["rpo_min"],
                t["rto_min"],
                t["strategy"],
                full_every_days=30 if n == 3 else 7,
            )
    for row in cat.q("SELECT id FROM backup_jobs WHERE status='running'"):
        cat.finish_job(row["id"], "failed", error="Interrupted before completion")
        rt.notifier.alert("warning", "job_failed", f"Job {row['id']} was interrupted. Run a new backup.")
    for table in ("restore_events", "dr_drills"):
        cat.x(
            f"UPDATE {table} SET status='failed', detail='Interrupted before completion' WHERE status='running'"
        )


def bounded(value, low, high):
    num = int(value)
    if not low <= num <= high:
        raise ValueError(f"Choose a number between {low} and {high}")
    return num


def label(value):
    name = value.strip()
    if not re.fullmatch(r"[\w][\w .-]{0,58}[\w-]", name):
        raise ValueError("Use 2 to 60 letters, numbers, spaces, dashes or underscores")
    return name


def register(rt, form):
    name, kind = label(form["name"]), form["kind"]
    policy = rt.catalog.policy(int(form["policy"]))
    if not policy or kind not in {"files", "sqlite", "mysql"}:
        raise ValueError("Select a source type and policy")
    if rt.catalog.source(name):
        raise ValueError("Choose a unique source name")
    paths, db = [], {}
    if kind == "mysql":
        for k, pattern in (
            ("database", r"\w+"),
            ("user", r"[\w.]+"),
            ("host", r"[\w][\w.:-]*"),
            ("password_env", r"[A-Za-z_]\w*"),
        ):
            if not re.fullmatch(pattern, form[k]):
                raise ValueError(f"Check the MySQL {k} field")
            db[k] = form[k]
        if db["password_env"] not in os.environ:
            raise ValueError("Set the database password environment variable before starting the agent")
        db["port"] = bounded(form["port"], 1, 65535)
    else:
        raw = form["path"].strip().strip('"')
        if not raw or not Path(raw).expanduser().is_absolute():
            raise ValueError("Use an absolute path on the computer running Snapthyr")
        path = Path(raw).expanduser().resolve(strict=True)
        home = rt.cfg.home_path.resolve()
        if path.is_relative_to(home) or home.is_relative_to(path):
            raise ValueError("Keep the backup source and the Snapthyr data folder separate")
        if kind == "sqlite":
            if not path.is_file():
                raise ValueError("Select a SQLite file")
            db = {"path": str(path)}
        else:
            paths = [str(path)]
    return rt.catalog.add_source(
        name,
        kind,
        paths,
        [v.strip() for v in form.get("excludes", "").split(",") if v.strip()],
        db,
        policy["id"],
        form.get("hostname") or socket.gethostname(),
        platform.system(),
    )


def costs(gb, months=36):
    items = {k: round(gb * v * PRICES_USD_GB_MONTH[k], 4) for k, v in COST_SHARES.items()}
    monthly = sum(items.values()) * 2 + MISC_MONTHLY_USD
    tape = TAPE_UPFRONT_USD + TAPE_MONTHLY_USD * months
    return dict(
        items=items,
        monthly=monthly,
        cloud=monthly * months,
        tape=tape,
        saving=100 * (1 - monthly * months / tape),
        gb=gb,
        months=months,
    )


def exercise(rt, tier, user, kind="drill"):
    """Recover from the secondary store only. Keep rehearsal output isolated."""
    sources = [s for s in rt.catalog.sources() if s["tier"] == tier]
    if not sources:
        raise ValueError("Register a source in this tier first")
    if rt.local:
        rt.cloud.process_replication()
    spec = TIERS[tier]
    cat = rt.catalog
    exposure = [r["exposure_min"] for r in rpo_status(rt) if r["tier"] == tier]
    rpo = max(exposure) if all(v is not None for v in exposure) else None
    did = cat.add_drill(tier, kind, spec["rto_min"], spec["rpo_min"])
    started = time.monotonic()
    stages = {}

    def step(name, fn):
        start = time.monotonic()
        try:
            return fn()
        finally:
            stages[name] = (time.monotonic() - start) / 60

    def recover(root):
        restored = []
        for s in sources:
            point = cat.last_job(s["id"])
            if not point:
                raise ValueError(f"No recovery point for {s['name']}")
            result = RestoreEngine(rt).restore(
                s["id"], root / str(s["id"]), replica_only=True, requested_by=user
            )
            if not result.ok or not result.files_restored:
                raise ValueError(
                    f"{s['name']} · {result.message or result.status}. Check replica readiness and archive retrieval."
                )
            restored.extend(result.restored)
        return restored

    def smoke(files):
        for path in files:
            if path.endswith(".sqlite"):
                con = sqlite3.connect(Path(path).as_uri() + "?mode=ro", uri=True)
                try:
                    if con.execute("pragma integrity_check").fetchone()[0] != "ok":
                        raise ValueError("SQLite integrity check failed")
                finally:
                    con.close()

    try:
        with tempfile.TemporaryDirectory(prefix="snapthyr-rehearsal-") as d:
            files = step("Restore and verify", lambda: recover(Path(d)))
            step("Check databases", lambda: smoke(files))
            msg = f"Verified {len(files)} {'file' if len(files) == 1 else 'files'} from the replica in an isolated folder."
            status = "success"
    except Exception as e:
        status, msg = "failed", str(e)
    elapsed = (time.monotonic() - started) / 60
    cat.finish_drill(did, status, elapsed, rpo, stages, msg)
    cat.audit(user, "dr.rehearsal", msg)
    rt.notifier.alert("info" if status == "success" else "critical", "dr_drill", msg)
    if status == "success" and (rpo is None or rpo > spec["rpo_min"] or elapsed > spec["rto_min"]):
        rt.notifier.alert(
            "warning",
            "dr_target",
            f"Tier {tier} restored, but a recovery target was missed or could not be measured.",
        )
    if status != "success":
        raise ValueError(msg)
    return msg
