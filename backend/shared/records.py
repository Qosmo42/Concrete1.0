from .config import require, now, Problem
from .s3_store import run, cat, dataset, encode, activity, meta
from .queues import send
from . import alerts

COMPLETE = ("COMPLETED", "COMPLETED_WITH_WARNINGS")
FINISHED = (*COMPLETE, "FAILED", "CANCELLED")


def manifest(u, d, r):
    return run(u, d, r) + "run_manifest.json"


def history(u, d, kind):
    return dataset(u, d) + "history/" + kind + "_history.csv"


def version_key(u, d, kind, v):
    require(v and v.startswith("v") and v[1:].isdigit(), "Invalid version")
    return dataset(u, d) + ("schemas/schema_" if kind == "schema" else "rules/rules_") + v + ".json"


def version(s, u, d, kind, v):
    return s.need(version_key(u, d, kind, v)) if v else {}


def commit(s, u, d, kind, expected, payload):
    field = "current_" + kind + "_version"
    v = "v%03d" % (int((expected or "v0")[1:]) + 1)
    key = version_key(u, d, kind, v)
    # A committed immutable version can be projected again after interruption.
    blob = payload | {kind + "_version": v}
    try:
        s.immutable(key, encode(blob))
    except Problem:
        existing = s.need(key)
        if kind == "rule":

            def entries(doc):
                return [{k: v for k, v in rule.items() if k != "rule_id"} for rule in doc["rules"]]

            if entries(existing) == entries(blob):
                blob = existing
        if existing != blob:
            raise Problem("Version conflict. Refresh the dataset.", 409)

    def set_version(rows):
        row = next(x for x in rows if x["dataset_id"] == d)
        require(row[field] in (expected, v), "Stale version", 409)
        row.update({field: v, "updated_at": now()})
        return rows

    log = {
        "change_summary": "Approved " + v,
        "created_at": now(),
        kind + "_version": v,
        kind + "_file_key": key,
    }
    if kind == "schema":
        log.update(schema_fingerprint=payload["fingerprint"], approved_by=u, approval_status="APPROVED")
    else:
        log.update(rule_count=len(payload["rules"]), created_by=u)
    s.upsert(history(u, d, kind), log, kind + "_version")
    s.update(cat(u), set_version)
    activity(s, u, d, kind + " " + v)
    return blob


def sync(s, u, d, r):
    key = manifest(u, d, r)

    def project(rows):
        x = s.need(key)
        old = next((a for a in rows if a["run_id"] == r), {})
        return [a for a in rows if a["run_id"] != r] + [
            x | dict(run_number=old.get("run_number", len(rows) + 1))
        ]

    s.update(history(u, d, "run"), project)

    def update(rows):
        x = s.need(key)
        for row in rows:
            if row["dataset_id"] == d:
                prev = row["last_run_id"]
                if prev and prev != r and s.need(manifest(u, d, prev))["created_at"] > x["created_at"]:
                    continue
                row.update(last_run_id=r, last_run_status=x["status"])
                if x.get("quality_score") != None:
                    row["last_quality_score"] = x["quality_score"]
        return rows

    s.update(cat(u), update)


def move(s, u, d, r, allowed, status, **fields):
    def apply(old):
        require(old and old["status"] in allowed, "State changed. Refresh.", 409)
        return old | fields | dict(status=status)

    return s.update(manifest(u, d, r), apply)


def queued(s, u, d, r):
    sync(s, u, d, r)
    send("MAIN", u, d, r)
    return {"run_id": r, "status": "QUEUED"}


def start(s, u, d, r, source, ds, email):
    require(
        ds["current_rule_version"] and ds["current_schema_version"],
        "Approve schema and save rules first",
        409,
    )
    require(
        source.get("version_id") and source["status"] not in ("UPLOAD_PENDING", "FAILED", "CANCELLED"),
        "Select a profiled source",
    )
    profile = s.need(run(u, d, source["run_id"]) + "profile/data_profile.json")
    expected = version(s, u, d, "schema", ds["current_schema_version"])
    require(
        expected["fingerprint"] == profile["fingerprint"]
        or profile.get("compatibility", {}).get("compatible")
        and profile.get("compared_version") == ds["current_schema_version"]
        and profile["compatibility"]["policy"] == ds["schema_policy"],
        "Approve this source schema first",
        409,
    )
    prior = max(s.rows(history(u, d, "quality")), key=lambda x: x["created_at"], default={})
    alert_settings = s.get(dataset(u, d) + "alerts.json", alerts.defaults())
    email_summary = bool(ds["notification_email"]) and s.get(meta(u) + "preferences.json", {}).get(
        "notify", True
    )
    alert_email = alerts.configured(alert_settings)
    fields = {
        k: source[k]
        for k in (
            "source_file_key",
            "source_file_name",
            "file_size_bytes",
            "file_format",
            "format_options",
            "version_id",
        )
    }
    fields.update(
        schema_version=ds["current_schema_version"],
        rule_version=ds["current_rule_version"],
        prior=prior.get("run_id", ""),
        dataset_name=ds["dataset_name"],
        notification_email=ds["notification_email"] if email_summary else email if alert_email else "",
        email_summary_enabled=email_summary,
        alert_settings=alert_settings,
        notification_status="PENDING" if email_summary or alert_email else "OFF",
        kind="validate",
    )
    if not fields["notification_email"]:
        fields["notification_status"] = "OFF"
    base = run(u, d, r)
    if r == source["run_id"]:
        move(s, u, d, r, ["SCHEMA_REVIEW_REQUIRED"], "QUEUED", **fields)
    else:
        s.immutable(base + "profile/data_profile.json", encode(profile))
        s.immutable(
            manifest(u, d, r),
            encode(dict(user_id=u, dataset_id=d, run_id=r, status="QUEUED", created_at=now(), **fields)),
        )
    return queued(s, u, d, r)


def publish(s, u, d, r):
    m = s.need(manifest(u, d, r))
    if m["status"] in COMPLETE:
        report = s.need(run(u, d, r) + "results/final_report.json")
        row = dict(
            run_id=r,
            dataset_id=d,
            created_at=m["completed_at"],
            overall_score=m["quality_score"],
            row_count=m["row_count"],
            null_count=report["null_count"],
            duplicate_count=report["duplicate_count"],
            anomaly_count=report["anomaly_count"],
        )
        row.update({k + "_score": v for k, v in report["dimensions"].items()})
        s.upsert(history(u, d, "quality"), row, "run_id")
    sync(s, u, d, r)
    if m["notification_email"] and m.get("notification_status") == "PENDING":
        send("EMAIL", u, d, r)
        s.update(
            manifest(u, d, r),
            lambda x: x | {"notification_status": "QUEUED"}
            if x.get("notification_status") == "PENDING"
            else x,
        )


def fail(u, d, r, part=0):
    from .s3_store import Store

    s = Store()
    key = manifest(u, d, r)

    def finish(x):
        if x["status"] in FINISHED or x["status"] == "SCHEMA_REVIEW_REQUIRED":
            return x
        return x | dict(
            status="FAILED",
            completed_at=now(),
            error_code="PROCESSING_ERROR",
            error_message="Check format, file limits and processing logs.",
        )

    m = s.update(key, finish)
    if m["status"] in ("FAILED", *COMPLETE):
        publish(s, u, d, r)
