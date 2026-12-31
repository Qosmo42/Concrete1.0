"""Machine-readable recovery evidence for local monitors and CLI automation."""

from datetime import timedelta
from shutil import disk_usage

from .agent.scheduler import rpo_status
from .clock import parse_iso


def health(rt):
    cat = rt.catalog
    issues = []
    usage = disk_usage(rt.cfg.home_path)
    if usage.free < min(1024**3, usage.total // 20):
        issues.append("low_space")
    if cat.setting("catalog_copy_error"):
        issues.append("catalogue_copy_failed")
    if cat.one("SELECT 1 FROM chunks WHERE suspect=1"):
        issues.append("suspect_chunks")
    if cat.one("SELECT 1 FROM alerts WHERE acked=0 AND severity='critical'"):
        issues.append("critical_alert")
    if rt.local and rt.cloud.replication_status()["pending"]:
        issues.append("replication_pending")
    sources = []
    for row in rpo_status(rt):
        src = cat.source(row["source"])
        point = cat.last_job(src["id"])
        latest = cat.jobs(source_id=src["id"], limit=1)
        problems = []
        if not point:
            problems.append("no_restore_point")
        if latest and latest[0]["status"] != "success":
            problems.append("latest_job_" + latest[0]["status"])
        if row["breach"]:
            problems.append("rpo_missed")
        if point:
            for store in ("primary", "replica"):
                check = cat.one(
                    "SELECT * FROM receipts WHERE job_id=? AND store=?", (point["id"], store)
                )
                if not check:
                    problems.append(store + "_unchecked")
                elif check["failed"] or check["skipped"]:
                    problems.append(store + "_incomplete")
                elif (
                    not timedelta(0)
                    <= rt.clock.now() - parse_iso(check["checked_at"])
                    <= timedelta(days=7)
                ):
                    problems.append(store + "_stale")
        sources.append(
            {
                "name": row["source"],
                "job": point["id"] if point else None,
                "exposure_minutes": row["exposure_min"],
                "issues": problems,
            }
        )
    if not sources:
        issues.append("no_sources")
    return {
        "ok": not issues and not any(s["issues"] for s in sources),
        "storage": rt.cfg.backend,
        "same_device": rt.local,
        "workspace_free_bytes": usage.free,
        "issues": issues,
        "sources": sources,
    }
