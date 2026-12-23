"""HTTP API v2, no framework. All protected routes derive their prefix from the verified token."""

import time
from shared.config import require, Problem, REGION, uid, ident
from shared import auth, transfer, records, rule_engine, mail, alerts, preview
from shared.s3_store import Store, info, run, meta, cat, dataset, reconcile, save_dataset, activity
from shared.http_utils import gateway


def page(rows, q):
    n = int(q.get("page", 1))
    size = int(q.get("page_size", 20))
    require(1 <= n and 1 <= size <= 200)
    return dict(page=n, page_size=size, total=len(rows), items=rows[(n - 1) * size : n * size])


def dispatch(method, path, data, q, authorization, ip):
    if path == "/health" and method == "GET":
        return 200, dict(status="ok", region=REGION, service="dataguard-ai")
    require(path.startswith("/api/v1/"), "Not found", 404)
    tail = path[8:]
    s = Store()
    if method == "POST" and tail in ("auth/signup", "auth/login"):
        new = tail.endswith("signup")
        return (201 if new else 200), auth.account(s, data, new, ip)
    user = auth.authorize(s, authorization)
    u = user["user_id"]
    get = method == "GET"
    post = method == "POST"
    if tail == "me" and get:
        return 200, user
    if tail == "preferences" and method in ("GET", "PUT"):
        k = meta(u) + "preferences.json"
        if get:
            return 200, s.get(k, dict(notify=True))
        require(set(data) == {"notify"} and type(data["notify"]) is bool)
        return 200, s.update(k, lambda _: data)
    if (get and tail == "ses/status") or (post and tail in ("ses/test-email", "ses/verify-email")):
        return 200, mail.hub(s, user, tail.split("/")[1], data, ip)
    if tail == "catalog" and get:
        return 200, rule_engine.catalog()
    if tail == "datasets":
        if post:
            return 201, save_dataset(s, user, data)
        require(get, "Method not allowed", 405)
        reconcile(s, u)
        rows = [
            x
            for x in s.rows(cat(u))
            if x["status"] == q.get("status", "ACTIVE")
            and q.get("search", "").lower() in x["dataset_name_normalized"]
        ]
        sort = q.get("sort", "")
        rows.sort(
            key=lambda x: x["dataset_name_normalized"]
            if sort == "name"
            else float(x["last_quality_score"] or -1)
            if sort == "score"
            else x["updated_at"],
            reverse=sort != "name",
        )
        return 200, page(rows, q)
    if get and tail in ("dashboard/summary", "dashboard/trends"):
        sets = [x for x in s.rows(cat(u)) if x["status"] == "ACTIVE"]
        if q.get("dataset_id"):
            sets = [info(s, u, ident(q["dataset_id"]))]
        trend = tail.endswith("trends")
        kind = "quality" if trend else "run"
        rows = [
            x | dict(dataset_name=a["dataset_name"], dataset_id=a["dataset_id"])
            for a in sets
            for x in s.rows(records.history(u, a["dataset_id"], kind))
        ]
        rows.sort(key=lambda x: x["created_at"], reverse=True)
        if trend:
            return 200, dict(items=rows[: max(1, min(int(q.get("limit") or 30), 200))][::-1])
        done = [a for a in rows if a["status"] in records.COMPLETE]
        return 200, dict(
            dataset_count=len(sets),
            total_runs=len(rows),
            completed=len(done),
            recent_runs=rows[:10],
            latest=done[0] if done else None,
            clean=sum(int(x["clean_row_count"]) for x in done),
            quarantined=sum(int(x["quarantined_row_count"]) for x in done),
            anomalies=sum(int(x["anomaly_count"]) for x in done),
        )
    parts = tail.split("/")
    require(len(parts) >= 2 and parts[0] == "datasets", "Not found", 404)
    d = ident(parts[1])
    ds = info(s, u, d)
    route = "/".join(parts[2:])

    def hist(kind):
        return s.rows(records.history(u, d, kind))

    def current(kind):
        return records.version(s, u, d, kind, ds["current_" + kind + "_version"])

    if not route and get:
        last = s.get(records.manifest(u, d, ds["last_run_id"])) if ds["last_run_id"] else None
        if last:
            last.pop("multi", None)
            last.pop("version_id", None)
        return 200, ds | {"latest_run": last}
    require(ds["status"] == "ACTIVE" or get, "Dataset archived", 409)
    if not route and method in ("PATCH", "DELETE"):
        return 200, save_dataset(s, user, data, d, method == "DELETE")
    if route == "uploads/initiate" and post:
        return 201, transfer.initiate(s, user, ds, data)
    if post and len(parts) == 5 and parts[2] == "uploads":
        r = ident(parts[3])
        key = records.manifest(u, d, r)
        m = s.need(key)
        if m.get("kind") == "validate" and parts[4] == "complete":
            return 200, dict(run_id=r, status=m["status"])
        require(m.get("kind") != "validate", "Upload closed", 409)
        if parts[4] == "refresh":
            return 200, transfer.links(s, m)
        if parts[4] == "abort":
            if m["status"] == "CANCELLED":
                return 200, {"status": "CANCELLED"}
            records.move(s, u, d, r, ["UPLOAD_PENDING"], "CANCELLED")
            if m["multi"] and not s.local:
                s.s3.abort_multipart_upload(
                    Bucket=s.bucket, Key=m["source_file_key"], UploadId=m["multi"]
                )
            return 200, {"status": "CANCELLED"}
        if parts[4] == "complete":
            if m["status"] == "UPLOAD_PENDING":
                require(time.time() < m["expires"], "Upload expired", 410)
                v = transfer.seal(s, m, data)
                records.move(
                    s,
                    u,
                    d,
                    r,
                    ["UPLOAD_PENDING"],
                    "QUEUED",
                    version_id=v,
                    kind="profile",
                    schema_version=ds["current_schema_version"],
                    policy=ds["schema_policy"],
                    dataset_name=ds["dataset_name"],
                    notification_email=ds["notification_email"],
                    notification_status="PENDING" if ds["notification_email"] else "OFF",
                )
            elif m["status"] != "QUEUED":
                require(m["status"] != "CANCELLED", "Upload cancelled", 409)
                return 200, dict(run_id=r, status=m["status"])
            return 202, records.queued(s, u, d, r)
    if route == "schema/history" and get:
        return 200, {"items": hist("schema")}
    if route == "schema" and get:
        r = q.get("run_id") or ds["last_run_id"]
        return 200, dict(
            approved=current("schema"),
            pending=s.get(run(u, d, r) + "profile/data_profile.json") if r else None,
            run_id=r,
        )
    if route == "schema/approve" and post:
        r = ident(data["run_id"])
        m = s.need(records.manifest(u, d, r))
        require(m["status"] == "SCHEMA_REVIEW_REQUIRED", "Already reviewed", 409)
        profile = s.need(run(u, d, r) + "profile/data_profile.json")
        expected = ds["current_schema_version"]
        require(
            data.get("expected", profile["compared_version"]) == expected,
            "Schema changed. Review again.",
            409,
        )
        if current("schema").get("fingerprint") != profile["fingerprint"]:
            records.commit(s, u, d, "schema", expected, profile)
        ds = info(s, u, d)
        if data.get("resume") is True:
            return 202, records.start(s, u, d, r, m, ds, user["email"])
        records.move(
            s,
            u,
            d,
            r,
            ["SCHEMA_REVIEW_REQUIRED"],
            "SCHEMA_REVIEW_REQUIRED",
            approved=True,
            schema_version=ds["current_schema_version"],
        )
        return 200, dict(schema_version=ds["current_schema_version"], run_id=r)
    if route == "rules":
        if get:
            return 200, dict(
                rules=current("rule").get("rules", []),
                history=hist("rule"),
                rule_version=ds["current_rule_version"],
                catalog=rule_engine.catalog(),
            )
        if method == "PUT":
            require(ds["current_schema_version"], "Approve schema first", 409)
            require(
                data.get("expected", ds["current_rule_version"]) == ds["current_rule_version"],
                "Refresh rule version",
                409,
            )
            return 200, records.commit(
                s,
                u,
                d,
                "rule",
                ds["current_rule_version"],
                dict(rules=rule_engine.validate(data["rules"])),
            )
    if route == "rules/suggestions" and post:
        require(ds["current_schema_version"], "Approve schema first", 409)
        return 200, dict(rules=rule_engine.suggestions(current("schema")))
    if route == "rules/preview" and post:
        require(ds["current_schema_version"], "Approve schema first", 409)
        return 200, preview.evaluate(
            s,
            u,
            d,
            data.get("source_run_id", ""),
            data.get("rules"),
            current("schema"),
            ds["current_schema_version"],
            ds["schema_policy"],
        )
    if route == "alerts":
        key = dataset(u, d) + "alerts.json"
        if get:
            return 200, s.get(key, alerts.defaults())
        if method == "PUT":
            settings = alerts.validate(data)
            s.update(key, lambda _: settings)
            activity(s, u, d, "Update alert thresholds")
            return 200, settings
    if route == "runs":
        if get:
            return 200, page(sorted(hist("run"), key=lambda x: x["created_at"], reverse=True), q)
        if post:
            r = ident(data.get("source_run_id") or data.get("upload_id") or ds["last_run_id"])
            source = s.need(records.manifest(u, d, r))
            return 202, records.start(
                s,
                u,
                d,
                r if source["status"] == "SCHEMA_REVIEW_REQUIRED" else uid(),
                source,
                ds,
                user["email"],
            )
    if get and len(parts) in (4, 5) and parts[2] == "runs":
        r = ident(parts[3])
        m = s.need(records.manifest(u, d, r))
        base = run(u, d, r)
        if len(parts) == 4:
            return 200, {k: v for k, v in m.items() if k not in ("multi", "version_id")}
        require(m["status"] in records.COMPLETE, "Report unavailable", 409)
        report = s.need(base + "results/final_report.json")
        if parts[4] == "results":
            return 200, report | dict(
                notification_status=m.get("notification_status"),
                column_metrics=report["profile"]["columns"],
            )
        if parts[4] == "downloads":
            return 200, dict(url=transfer.download_url(s, base, q.get("artifact")), expires_in=300)
    raise Problem("Not found", 404)


def lambda_handler(event, context):
    return gateway(event, dispatch)
