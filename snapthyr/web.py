"""Loopback management console. All mutations require a CSRF token."""

import base64
import csv
import io
import json
import logging
import secrets
import tempfile
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from pathlib import Path

import pyotp
import qrcode
from flask import (
    Flask,
    abort,
    flash,
    g,
    jsonify,
    redirect,
    render_template,
    request,
    send_file,
    session,
)
from qrcode.image.svg import SvgPathImage
from werkzeug.security import check_password_hash, generate_password_hash
from werkzeug.utils import secure_filename

from .agent.backup import BackupAgent
from .agent.restore import RestoreEngine
from .agent.scheduler import rpo_status, tick
from .agent.verify import verify_job, verify_sample
from .constants import TIERS
from .service import (
    bounded,
    costs,
    exercise,
    initialize,
    label,
    register,
)

log = logging.getLogger("snapthyr.web")


class Worker:
    """Serialize catalogue mutations and expose status while the browser stays usable."""

    def __init__(self, rt):
        self.rt = rt
        self.pool = ThreadPoolExecutor(max_workers=1)
        self.lock = threading.Lock()
        self.current = None
        self.last = None

    def submit(self, title, fn, actor, background=False):
        if not self.lock.acquire(blocking=False):
            if background:
                return
            raise ValueError("An operation is already running. Try again when it finishes.")
        self.current = title

        def run():
            try:
                msg = fn()
                if self.rt.local:
                    self.rt.cloud.process_replication()
                if not background:
                    self.last = dict(id=secrets.token_hex(6), ok=True, text=msg or "Complete")
            except Exception as e:
                log.exception("Operation failed")
                error = str(e)[:350]
                self.rt.catalog.audit(actor, "operation.failed", f"{title} · {error}")
                if title.startswith("Verify"):
                    self.rt.notifier.alert("warning", "integrity_failure", error)
                if background:
                    self.rt.notifier.alert("warning", "scheduler", error)
                else:
                    self.last = dict(id=secrets.token_hex(6), ok=False, text=error)
            finally:
                self.current = None
                self.lock.release()

        self.pool.submit(run)


def rows(records, omit=()):
    return [{k: r[k] for k in r.keys() if k not in omit} for r in records]


def overview(rt, worker):
    cat = rt.catalog
    stats = cat.stats()
    stats["alerts_open"] = cat.one("SELECT count(*) FROM alerts WHERE acked=0 AND severity!='info'")[0]
    sources = rows(cat.sources(), ("db_config",))
    for s, health in zip(sources, rpo_status(rt), strict=True):
        s.update(health)
        s["location"] = ", ".join(json.loads(s.pop("paths")))
        if s["kind"] in ("mysql", "sqlite"):
            cfg = json.loads(cat.source(s["id"])["db_config"])
            s["location"] = cfg.get("path") or cfg.get("database")
        point = cat.last_job(s["id"])
        s["point"] = point["id"] if point else None
        s["size"] = point["bytes_source"] if point else 0
        s["receipts"] = {
            r["store"]: dict(r) for r in cat.q("SELECT * FROM receipts WHERE job_id=?", (s["point"],))
        }
        last_job = cat.one(
            "SELECT status FROM backup_jobs WHERE source_id=? ORDER BY id DESC LIMIT 1", (s["id"],)
        )
        s["latest_failed"] = bool(last_job and last_job["status"] == "failed")
    stats["points"] = cat.one(
        "SELECT COUNT(*) FROM backup_jobs WHERE status='success' AND expired=0 AND manifest_key IS NOT NULL"
    )[0]
    stats["suspect"] = cat.one("SELECT COUNT(*) FROM chunks WHERE suspect=1")[0]
    last = cat.one(
        "SELECT ts,detail FROM audit_log WHERE action IN ('verify.sample','verify.job') ORDER BY id DESC LIMIT 1"
    )
    return dict(
        stats=stats,
        schedules={tier: int(cat.setting(f"drill_days_{tier}", "0")) for tier in (1, 2, 3)},
        catalog_warning=cat.setting("catalog_copy_error"),
        sources=sources,
        policies=rows(cat.policies()),
        alerts=rows(cat.alerts(150)),
        audit=rows(cat.audit_log(250)),
        jobs=rows(cat.jobs(limit=250), ("wrapped_key",)),
        restores=rows(
            [
                r
                for r in cat.restore_events()
                if Path(r["target"]).parent == rt.cfg.home_path / "restored"
            ],
            ("target", "scope"),
        ),
        drills=rows(cat.drills()),
        trend=cat.storage_trend()[-500:],
        verify=dict(last) if last else None,
        tier=TIERS,
        classes=rt.primary().usage_by_class() if rt.local else None,
        regions=[rt.cfg.primary_region, rt.cfg.dr_region] if not rt.local else None,
        replication=rt.cloud.replication_status() if rt.local else None,
        location=str(rt.cfg.home_path),
        now=cat.now(),
        mode=rt.cfg.backend,
        active=worker.current,
        last=worker.last,
        mysql=bool(rt.cfg.database_url),
    )


def create_app(rt, *, scheduler=True):
    initialize(rt)
    app = Flask(__name__)
    app.config.update(
        SECRET_KEY=secrets.token_bytes(32),
        MAX_CONTENT_LENGTH=256 * 1024**2,
        SESSION_COOKIE_SAMESITE="Strict",
        SESSION_COOKIE_HTTPONLY=True,
        MAX_FORM_MEMORY_SIZE=512 * 1024,
        MAX_FORM_PARTS=120,
        SESSION_COOKIE_NAME="snapthyr_" + secrets.token_hex(4),
        PERMANENT_SESSION_LIFETIME=timedelta(minutes=45),
        TRUSTED_HOSTS=["127.0.0.1", "localhost", "[::1]"],
    )
    app.worker = Worker(rt)
    authlock = threading.Lock()
    otp_seeds, failures = {}, {}

    def csrf():
        return session.setdefault("csrf", secrets.token_urlsafe(32))

    app.jinja_env.globals["csrf"] = csrf

    @app.before_request
    def authorize():
        if request.routing_exception is not None:
            raise request.routing_exception
        if request.endpoint == "static":
            return
        if request.method == "POST":
            origin = request.headers.get("Origin")
            if origin and origin != request.host_url.rstrip("/"):
                abort(403)
            token = request.headers.get("X-CSRF-Token") or request.form.get("csrf", "")
            if not session.get("csrf") or not secrets.compare_digest(session["csrf"], token):
                abort(403)
        g.user = session.get("user")
        if request.endpoint not in ("home", "auth", "logout"):
            if not g.user:
                return (
                    (jsonify(error="Session expired. Sign in again."), 401)
                    if request.path.startswith("/api/")
                    else redirect("/")
                )
        g.worker = app.worker
        g.rt = rt
        g.cat = rt.catalog
        if g.user and request.method == "POST":
            g.cat.audit(g.user, request.path, request.remote_addr or "")

    @app.after_request
    def secure(response):
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; "
            "base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'"
        )
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "same-origin"
        if request.endpoint != "static":
            response.headers["Cache-Control"] = "no-store"
        return response

    @app.errorhandler(413)
    def large(_):
        return jsonify(
            error="Select less than 256 MiB per upload, or register the folder under Sources."
        ), 413

    @app.get("/")
    def home():
        if g.user:
            return render_template("app.html", user=g.user, mode=g.rt.cfg.backend)
        setup = not rt.catalog.one("SELECT id FROM users LIMIT 1")
        qr = secret = None
        if setup and request.args.get("setup"):
            with authlock:
                if len(otp_seeds) > 100:
                    otp_seeds.clear()
                secret = otp_seeds.setdefault(csrf(), pyotp.random_base32())
            uri = pyotp.TOTP(secret).provisioning_uri("Administrator", issuer_name="Snapthyr")
            svg = qrcode.make(uri, image_factory=SvgPathImage, border=2).to_string()
            qr = "data:image/svg+xml;base64," + base64.b64encode(svg).decode()
        return render_template("login.html", setup=setup, qr=qr, secret=secret)

    def enter(name):
        session.clear()
        session.permanent = True
        session["user"] = name
        return redirect("/")

    @app.post("/auth")
    def auth():
        name = request.form.get("username", "").strip()
        pwd = request.form.get("password", "")
        code = request.form.get("otp", "").strip()
        cat = rt.catalog
        with authlock:
            ip = request.remote_addr
            attempts = failures[ip] = [t for t in failures.get(ip, []) if time.time() - t < 60]
            setup = not cat.one("SELECT id FROM users LIMIT 1")
            if len(attempts) >= 6:
                flash("Too many attempts. Wait one minute and try again.")
                return redirect("/")
            row = cat.one("SELECT * FROM users WHERE username=?", (name,))
            secret = otp_seeds.get(csrf()) if setup else (row["totp_secret"] if row else None)
            if setup and (len(pwd) < 12 or not 2 <= len(name) <= 50):
                flash("Choose a username and a password of at least 12 characters.")
                return redirect("/?setup=1")
            if (
                secret
                and (setup or check_password_hash(row["pw_hash"], pwd))
                and code.isascii()
                and code.isdigit()
                and pyotp.TOTP(secret).verify(code)
                and int(cat.setting("last_otp", "-1")) < int(time.time() // 30)
            ):
                if setup:
                    cat.x(
                        "INSERT INTO users(username,pw_hash,totp_secret,created_at) VALUES(?,?,?,?)",
                        (name, generate_password_hash(pwd), secret, cat.now()),
                    )
                    otp_seeds.clear()
                cat.save_setting("last_otp", int(time.time() // 30))
                attempts.clear()
                cat.audit(name, "admin.created" if setup else "login", ip=ip)
                return enter(name)
            attempts.append(time.time())
            cat.audit("anonymous", "login.denied", ip=ip)
            if len(attempts) == 3:
                rt.notifier.alert(
                    "warning",
                    "security_event",
                    "Three unsuccessful sign-in attempts in one minute.",
                )
            flash("Check your credentials and use a fresh authenticator code.")
            return redirect("/?setup=1" if setup else "/")

    @app.post("/logout")
    def logout():
        if g.user:
            g.cat.audit(g.user, "logout")
        session.clear()
        return redirect("/")

    @app.get("/api/state")
    def state():
        return jsonify(overview(g.rt, g.worker))

    @app.get("/api/status")
    def status():
        return jsonify(active=g.worker.current, last=g.worker.last)

    @app.get("/api/cost")
    def cost():
        try:
            return jsonify(
                costs(bounded(request.args["gb"], 1, 10**8), bounded(request.args["months"], 1, 120))
            )
        except ValueError as e:
            return jsonify(error=str(e)), 400

    @app.get("/api/points/<int:sid>")
    def points(sid):
        return jsonify(rows(g.cat.restore_points(sid)))

    @app.get("/api/files/<int:jid>")
    def files(jid):
        job = g.cat.job(jid)
        if not job or job["expired"] or not job["manifest_key"]:
            abort(404)
        g.cat.audit(g.user, "browse", f"job={jid}")
        return jsonify(rows(g.cat.job_files(jid), ("chunks",)))

    @app.get("/api/trail")
    def trail():
        return jsonify(g.rt.cloud.cloudtrail() if g.rt.local else [])

    @app.get("/export/<table>")
    def export(table):
        if table not in {"backup_jobs", "audit_log", "dr_drills", "restore_events"}:
            abort(404)
        g.cat.audit(g.user, "report.export", table)
        out = io.StringIO()
        writer = csv.writer(out)
        with g.cat.tx() as con:
            cursor = con.execute(f"SELECT * FROM {table} ORDER BY id DESC")
            keys = [k[0] for k in cursor.description if k[0] != "wrapped_key"]
            writer.writerow(keys)
            for r in cursor:
                writer.writerow(
                    [
                        "'" + v
                        if isinstance(v, str) and v.startswith(("=", "+", "-", "@", "\t", "\r"))
                        else v
                        for v in (r[k] for k in keys)
                    ]
                )
        return send_file(
            io.BytesIO(out.getvalue().encode("utf-8-sig")),
            mimetype="text/csv",
            as_attachment=True,
            download_name=f"Snapthyr-{table}.csv",
        )

    @app.get("/api/compare/<int:jid>")
    def compare(jid):
        from .recovery import compare

        try:
            return jsonify(compare(g.cat, jid))
        except ValueError as exc:
            return jsonify(error=str(exc)), 400

    @app.post("/api/recovery-key")
    def new_key():
        from .recovery import new_identity

        recipient, secret = new_identity()
        return jsonify(recipient=recipient, secret=secret)

    @app.post("/kit/open")
    def open_kit():
        from .recovery import MAX_KIT, unlock

        try:
            data = unlock(
                request.files["kit"].stream.read(MAX_KIT + 1024**2 + 1),
                request.files["key"].stream.read(4097).decode("utf8"),
            )
        except (KeyError, ValueError):
            return jsonify(error="Cannot open kit. Check the key and the encrypted file."), 400
        return send_file(
            io.BytesIO(data),
            as_attachment=True,
            download_name="Snapthyr-recovered.zip",
            mimetype="application/zip",
        )

    @app.post("/kit/<int:eid>")
    @app.get("/download/<int:eid>")
    def download(eid):
        from .recovery import download as checked_download

        ev = g.cat.one("SELECT * FROM restore_events WHERE id=? AND verified=1", (eid,))
        if not ev:
            abort(404)
        creating = request.method == "POST"
        try:
            out, name = checked_download(
                g.rt, ev, request.form.get("recipient", "") if creating else None
            )
        except (OSError, ValueError) as exc:
            g.cat.audit(g.user, "download.refused", f"restore={eid}")
            if creating:
                return jsonify(error=str(exc)), 409
            return (
                "Restore output unavailable or changed. Restore again before downloading.",
                409,
                {"Content-Type": "text/plain"},
            )
        g.cat.audit(g.user, "kit.export" if creating else "download", f"restore={eid}")
        return send_file(
            out, as_attachment=True, download_name=name, mimetype="application/octet-stream"
        )

    @app.post("/api/<action>")
    def action(action):
        rt, cat, worker, user = g.rt, g.cat, g.worker, g.user
        data = request.form.to_dict()

        def queue(title, fn):
            worker.submit(title, fn, user)
            return jsonify(queued=True)

        try:
            if action == "drill_schedule":
                tier = bounded(data["tier"], 1, 3)
                days = int(data["days"])
                if days not in (0, 1, 7, 30):
                    raise ValueError("Choose a supported frequency")
                cat.save_setting(f"drill_days_{tier}", days)
                cat.audit(user, "dr.schedule", f"tier={tier} interval_days={days}")
                return jsonify(message="Drill schedule saved")
            if action == "ack":
                cat.ack_alert(int(data["id"]))
                return jsonify(message="Alert acknowledged")
            if action == "policy":
                n = bounded(data["tier"], 1, 3)
                name = label(data["name"])
                prior = cat.policy(name)
                if worker.current:
                    raise ValueError("Wait for the current operation before changing policies")
                if (
                    prior
                    and int(data["days"]) < prior["retention_days"]
                    and data.get("confirm") != "yes"
                ):
                    raise ValueError("Confirm the shorter retention period before saving")
                if prior and str(prior["id"]) != data.get("id"):
                    raise ValueError("Choose a unique policy name")
                pid = cat.add_policy(
                    name,
                    n,
                    bounded(data["interval"], 1, 43200),
                    TIERS[n]["rpo_min"],
                    TIERS[n]["rto_min"],
                    TIERS[n]["strategy"],
                    bounded(data["days"], 1, 2555),
                    bounded(data["full"], 1, 365),
                )
                cat.x("UPDATE policies SET enabled=? WHERE id=?", (int("enabled" in data), pid))
                return jsonify(message="Policy saved")
            if action == "assign":
                if worker.current:
                    raise ValueError("Wait for the current operation before changing schedules")
                if cat.source(int(data["source"]))["hostname"] == "Browser upload":
                    raise ValueError("Uploads are one-time backups")
                pid = int(data["policy"]) or None
                if pid and not cat.policy(pid):
                    raise ValueError("Policy not found")
                cat.x("UPDATE sources SET policy_id=? WHERE id=?", (pid, int(data["source"])))
                return jsonify(message="Schedule updated")
            if action == "source":
                register(rt, data)
                return jsonify(
                    message="Source registered. The scheduler checks for due jobs every minute."
                )
            if action == "backup":
                src = cat.source(int(data["source"]))
                if not src or src["hostname"] == "Browser upload":
                    raise ValueError("Select a registered source")

                def backup():
                    job = BackupAgent(rt).run(src["name"], data.get("kind") or None, raise_on_error=True)
                    return f"Job #{job.job_id} complete. {job.message or str(job.files_total) + ' files protected.'}"

                return queue("Backing up " + src["name"], backup)
            if action == "upload":
                group = request.files.getlist("files")
                if not group or len(group) > 100 or worker.current:
                    raise ValueError("Select 1–100 files when no other job is running")
                root = rt.cfg.home_path / "inbox"
                root.mkdir(exist_ok=True)
                tmp = tempfile.TemporaryDirectory(dir=root)
                try:
                    for file in group:
                        fname = secure_filename(file.filename or "")
                        if not fname or (Path(tmp.name) / fname).exists():
                            raise ValueError("Use distinct file names with letters or numbers")
                        file.save(Path(tmp.name) / fname)
                    name = label(data["name"])
                    if cat.source(name):
                        raise ValueError("Use a new name for this upload")
                    sid = cat.add_source(name, paths=[tmp.name], hostname="Browser upload")

                    def upload():
                        try:
                            result = BackupAgent(rt).run(name, "full", True)
                            return f"Upload #{result.job_id} protected. Open Restore to download a verified copy."
                        finally:
                            tmp.cleanup()
                            cat.x("UPDATE sources SET paths='[]' WHERE id=?", (sid,))

                    return queue("Encrypting upload", upload)
                except Exception:
                    tmp.cleanup()
                    raise
            if action in ("restore", "verify", "thaw"):
                jid = int(data["job"])
                job = cat.job(jid)
                if not job or not job["manifest_key"] or job["expired"] or job["status"] != "success":
                    raise ValueError("Choose a retained restore point")
                sid = job["source_id"]
                selection = request.form.getlist("path") or None

                def restore():
                    out = rt.cfg.home_path / "restored" / (f"job-{jid}-" + secrets.token_hex(6))
                    report = RestoreEngine(rt).restore(
                        sid,
                        out,
                        job_id=jid,
                        paths=selection,
                        requested_by=user,
                        replica_only=data.get("region") == "replica",
                    )
                    if report.needs_thaw:
                        raise ValueError("Archive retrieval requested. Retry when the copy is ready.")
                    if not report.ok:
                        raise ValueError(report.message or str(report.failures[:1]) or "Restore failed")
                    return f"Restore #{report.event_id} verified. Download it from Restore history."

                def verify():
                    result = verify_job(rt, jid, replica_only=data.get("region") == "replica")
                    if result.failed:
                        raise ValueError(
                            f"{len(result.failed)} failed, {len(result.repaired)} repaired. Run verification again."
                        )
                    return f"Verified {result.ok} chunks. Skipped {result.skipped_archived} archived chunks."

                def thaw():
                    report = RestoreEngine(rt).thaw(
                        sid, jid, paths=selection, replica_only=data.get("region") == "replica"
                    )
                    return f"Requested {report['objects_requested']} archived objects. Estimate {report['eta_seconds'] / 3600:g} hours."

                return queue(
                    f"{action.title()} · job #{jid}",
                    {"restore": restore, "verify": verify, "thaw": thaw}[action],
                )
            if action == "sample":

                def sample():
                    rep = verify_sample(rt, 25)
                    if rep.failed:
                        raise ValueError("Integrity issues found. Review Alerts before restoring.")
                    return f"{rep.ok} chunks verified, {rep.skipped_archived} archived."

                return queue("Checking integrity", sample)
            if action == "drill":
                tier = bounded(data["tier"], 1, 3)
                return queue(f"Testing tier {tier}", lambda: exercise(rt, tier, user))
            if action == "tick":

                def run_tick():
                    result = tick(rt)
                    return f"Scheduler checked all sources. {len(result['backups'])} jobs ran."

                return queue("Checking schedules", run_tick)
            abort(404)
        except (OSError, ValueError, KeyError, TypeError) as e:
            return jsonify(error=str(e)), 400

    stop = threading.Event()
    app.stop_event = stop
    if scheduler:

        def schedule():
            while not stop.is_set():
                app.worker.submit("Checking schedules", lambda: tick(rt), "scheduler", background=True)
                stop.wait(60)

        threading.Thread(target=schedule, daemon=True).start()
    return app
