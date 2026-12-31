"""Scheduling and housekeeping.

On Linux a cron entry (or an EventBridge rule) calls ``snapthyr tick`` every minute; the
tick starts every backup that is due under its policy and performs the periodic
duties: replication processing and monitoring, lifecycle, weekly sample verification,
RPO monitoring, key rotation. ``python -m snapthyr serve`` runs the same loop in-process.
"""

from __future__ import annotations

import logging
import time
from datetime import timedelta

from ..clock import parse_iso
from ..constants import REPLICATION_RTC_MINUTES
from ..runtime import Runtime
from .backup import BackupAgent
from .verify import verify_sample

log = logging.getLogger("snapthyr.scheduler")


def due_sources(rt: Runtime) -> list[dict]:
    now = rt.clock.now()
    due = []
    for s in rt.catalog.sources():
        if not s["policy_id"] or s["hostname"] == "Browser upload":
            continue
        p = rt.catalog.policy(s["policy_id"])
        if not p["enabled"]:
            continue
        last = rt.catalog.one(
            "SELECT started_at m, status FROM backup_jobs WHERE source_id=? ORDER BY id DESC LIMIT 1",
            (s["id"],),
        )
        interval = p["frequency_min"]
        if last and last["status"] == "failed":
            interval = min(interval, 5)
        if last is None or now - parse_iso(last["m"]) >= timedelta(minutes=interval):
            due.append(dict(s))
    return due


def rpo_status(rt: Runtime) -> list[dict]:
    """Current worst-case data-loss exposure per source (age of newest protected point + replication lag)."""
    now = rt.clock.now()
    repl_lag = 0.0
    if rt.local:
        repl_lag = rt.cloud.replication_status()["oldest_pending_s"] / 60
    out = []
    for s in rt.catalog.sources():
        p = rt.catalog.policy(s["policy_id"]) if s["policy_id"] else None
        last = rt.catalog.last_protected_at(s["id"])
        age = (now - parse_iso(last)).total_seconds() / 60 if last else None
        total = None if age is None else age + repl_lag
        out.append(
            {
                "source": s["name"],
                "tier": p["tier"] if p else None,
                "last_backup": last,
                "age_min": age,
                "replication_lag_min": repl_lag,
                "exposure_min": total,
                "target_rpo_min": p["rpo_min"] if p else None,
                "breach": bool(p and (total is None or total > p["rpo_min"])),
            }
        )
    return out


def tick(rt: Runtime, verify_every_days: int = 7, lifecycle_every_hours: int = 24) -> dict:
    """One scheduler pass. Idempotent and cheap when nothing is due."""
    out: dict = {
        "backups": [],
        "replication": None,
        "verify": None,
        "lifecycle": None,
        "rpo_breaches": [],
    }
    agent = BackupAgent(rt)
    for s in due_sources(rt):
        r = agent.run(s["name"])
        out["backups"].append({"source": s["name"], "job": r.job_id, "status": r.status, "kind": r.kind})
    from ..clock import iso

    cutoff = iso(rt.clock.now() - timedelta(days=2555))
    rt.catalog.x("UPDATE backup_jobs SET expired=1 WHERE expired=0 AND finished_at<?", (cutoff,))
    for s in rt.catalog.sources():
        if s["policy_id"]:
            agent.apply_retention(s, rt.catalog.policy(s["policy_id"]))
    if rt.local:
        out["replication"] = rt.cloud.process_replication()
        st = rt.cloud.replication_status()
        if st["rtc_breached"]:
            rt.notifier.alert(
                "warning",
                "replication_delay",
                f"Replication delay {st['oldest_pending_s'] / 60:.1f} min exceeds the "
                f"{REPLICATION_RTC_MINUTES} min limit ({st['pending']} objects pending)",
            )
        now = rt.clock.now()
        last_lc = rt.catalog.one("SELECT MAX(ts) m FROM audit_log WHERE action='lifecycle.run'")["m"]
        if last_lc is None or now - parse_iso(last_lc) >= timedelta(hours=lifecycle_every_hours):
            out["lifecycle"] = rt.cloud.run_lifecycle()
            rt.catalog.audit("scheduler", "lifecycle.run", str(out["lifecycle"]))
    last_v = rt.catalog.one("SELECT MAX(ts) m FROM audit_log WHERE action='verify.sample'")["m"]
    if rt.catalog.stats()["chunks"] and (
        last_v is None or rt.clock.now() - parse_iso(last_v) >= timedelta(days=verify_every_days)
    ):
        rep = verify_sample(rt, 25)
        out["verify"] = {"checked": rep.checked, "ok": rep.ok, "failed": len(rep.failed)}
    if hasattr(rt.kms, "rotate_if_due") and rt.kms.rotate_if_due():
        rt.notifier.alert("info", "key_event", "CMK rotated (yearly automatic rotation)")
    for r in rpo_status(rt):
        if r["breach"] and r["last_backup"] is not None:
            out["rpo_breaches"].append(r["source"])
            recent = rt.catalog.one(
                "SELECT COUNT(*) c FROM alerts WHERE kind='rpo_breach' AND message LIKE ? AND ts>=?",
                (f"%'{r['source']}'%", rt.catalog.now()[:13]),
            )["c"]
            if not recent:
                rt.notifier.alert(
                    "warning",
                    "rpo_breach",
                    f"RPO exposure of '{r['source']}' is {r['exposure_min']:.0f} min "
                    f"(target {r['target_rpo_min']} min)",
                )
    out["drills"] = scheduled_drills(rt)
    return out


def scheduled_drills(rt):
    """Run at most once per interval, even on failure or process restart."""
    from ..service import exercise

    cat = rt.catalog
    results = []
    for tier in (1, 2, 3):
        interval = int(cat.setting(f"drill_days_{tier}", "0"))
        if not interval or not any(s["tier"] == tier for s in cat.sources()):
            continue
        row = cat.one(
            "SELECT started_at FROM dr_drills WHERE tier=? AND kind='scheduled' ORDER BY id DESC LIMIT 1",
            (tier,),
        )
        if row and rt.clock.now() - parse_iso(row["started_at"]) < timedelta(days=interval):
            continue
        try:
            exercise(rt, tier, "scheduler", kind="scheduled")
        except ValueError as exc:
            results.append({"tier": tier, "error": str(exc)})
        else:
            results.append({"tier": tier, "ok": True})
    return results


def loop(
    rt: Runtime, interval_s: int = 60, stop=lambda: False
) -> None:  # pragma: no cover - long running
    while not stop():
        try:
            tick(rt)
        except Exception:
            log.exception("tick failed")
        time.sleep(interval_s)


def crontab_lines(python: str = "python3", home: str = "~/.snapthyr") -> list[str]:
    return [
        "# Snapthyr scheduler: one tick per minute starts due backups and housekeeping",
        f"* * * * * SNAPTHYR_HOME={home} {python} -m snapthyr tick >> {home}/tick.log 2>&1",
    ]


def windows_task(python: str = "python") -> str:
    return f'schtasks /Create /SC MINUTE /MO 1 /TN "Snapthyr tick" /TR "{python} -m snapthyr tick" /F'
