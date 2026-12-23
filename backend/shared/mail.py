import os, time
from html import escape
from .config import client, local, REGION, uid, require
from .auth import throttle
from .s3_store import meta, Store, run
from .records import manifest, COMPLETE


def status(s, user):
    email = user["email"]
    sender = "sender@local.invalid" if local() else os.environ["SES_SENDER_EMAIL"]
    if local():
        verified = s.get(meta(user["user_id"]) + "simulation.json", {}).get("verified")
        a, b = "Success", "Success" if verified else "NotStarted"
        sandbox = True
        enabled = True
    else:
        account = client("sesv2").get_account()
        sandbox = not account["ProductionAccessEnabled"]
        enabled = account["SendingEnabled"]
        attrs = client("ses").get_identity_verification_attributes(Identities=[sender, email])[
            "VerificationAttributes"
        ]
        a, b = [attrs.get(v, {}).get("VerificationStatus", "NotStarted") for v in (sender, email)]
    return dict(
        sender_email=sender,
        sender_status=a,
        user_email=email,
        user_email_status=b,
        sandbox_mode=sandbox,
        sending_enabled=enabled,
        region=REGION,
        simulation=local(),
    )


def deliver(s, user, title, detail):
    state = status(s, user)
    require(
        state["sender_status"] == state["user_email_status"] == "Success" and state["sending_enabled"],
        "Verify both identities and check sending access",
        409,
    )
    html = (
        '<div style="background:#060714;color:#00F5FF;padding:28px;font-family:sans-serif"><h1>DataGuard AI</h1><h2 style="color:#ff77ed">'
        + escape(title)
        + "</h2><p>"
        + escape(detail)
        + "</p></div>"
    )
    if local():
        s.immutable(meta(user["user_id"]) + "outbox/" + uid() + ".html", html.encode())
        return "SIMULATED"
    client("ses").send_email(
        Source=state["sender_email"],
        Destination={"ToAddresses": [user["email"]]},
        Message={
            "Subject": {"Data": title, "Charset": "UTF-8"},
            "Body": {"Html": {"Data": html, "Charset": "UTF-8"}},
        },
    )
    return "SENT"


def hub(s, user, action, data, ip):
    if action == "status":
        return status(s, user)
    verify = action == "verify-email"
    require(
        set(data) == {"email" if verify else "recipient_email"}
        and list(data.values())[0] == user["email"],
        "Only your registered address is allowed",
        403,
    )
    throttle(s, "mail-ip", ip, 3600, 12)
    throttle(s, action, user["email"], 60, 1)
    if verify:
        if local():
            s.update(meta(user["user_id"]) + "simulation.json", lambda _: dict(verified=True))
        else:
            client("ses").verify_email_identity(EmailAddress=user["email"])
        return {"status": "SIMULATED" if local() else "REQUESTED"}
    return {
        "status": deliver(
            s, user, "DataGuard AI test alert", "Notifications are configured for this address."
        )
    }


def set_status(s, u, d, r, value):
    s.update(manifest(u, d, r), lambda x: x | dict(notification_status=value))
    # Mail is a separate projection. Never transition processing state here.
    from .records import history

    def refresh(rows):
        for row in rows:
            if row["run_id"] == r:
                row["notification_status"] = value
        return rows

    s.update(history(u, d, "run"), refresh)


def notify(u, d, r, part=0):
    s = Store()
    m = s.need(manifest(u, d, r))
    require(m["status"] in (*COMPLETE, "FAILED"))
    if not m.get("notification_email"):
        return
    key = run(u, d, r) + "results/notification_sent.json"
    report = s.get(run(u, d, r) + "results/final_report.json", {})
    threshold_alerts = report.get("threshold_alerts", [])
    if not m.get("email_summary_enabled", True) and not threshold_alerts:
        marker = s.update(
            key,
            lambda old: old
            if old and old.get("status") in ("SENT", "SIMULATED", "NO_ALERT")
            else dict(status="NO_ALERT"),
        )
        set_status(s, u, d, r, marker["status"])
        return
    owner = uid()
    t = time.time()

    def reserve(old):
        if old and old["status"] in ("SENT", "SIMULATED", "NO_ALERT"):
            return old
        require(not old or old.get("until", 0) < t, "Delivery in progress", 409)
        return dict(status="SENDING", until=t + 90, owner=owner)

    marker = s.update(key, reserve)
    if marker["owner"] == owner:
        try:
            throttle(s, "summary", m["notification_email"], 3600, 20)
            detail = (
                f"{m['dataset_name']} · {r} · {m['status']} · score {m.get('quality_score', '—')} · "
                f"clean {m.get('clean_row_count', 0)} · quarantine {m.get('quarantined_row_count', 0)} · "
                f"{m.get('anomaly_count', 0)} potential anomalies"
            )
            title = "DataGuard AI run summary"
            if threshold_alerts:
                title = "DataGuard AI threshold alert"
                details = "; ".join(
                    f"{x['metric']} {x['condition']} {x['threshold']} (actual {x['actual']:.2f})"
                    for x in threshold_alerts
                )
                detail += " · Threshold alerts: " + details
            result = deliver(
                s,
                dict(email=m["notification_email"], user_id=u),
                title,
                detail,
            )
        except Exception:
            s.update(key, lambda x: dict(status="RETRY") if x["owner"] == owner else x)
            raise
        marker = s.update(key, lambda x: dict(status=result, owner=owner))
    set_status(s, u, d, r, marker["status"])


def fail(u, d, r, part=0):
    s = Store()
    marker = s.get(run(u, d, r) + "results/notification_sent.json", {})
    if marker.get("status") not in ("SENT", "SIMULATED", "NO_ALERT"):
        set_status(s, u, d, r, "EMAIL_FAILED")
