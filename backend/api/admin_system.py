"""v9.3 admin: backups (export / import / automatic), maintenance mode, system health & cleanup."""
import json
import os
import platform
import shutil
import sqlite3
from datetime import datetime, timedelta, timezone
from pathlib import Path

from flask import Blueprint, current_app, jsonify, request, send_file

from ..extensions import db
from ..models import Setting
from ..security import audit, current_user, permission_required
from ..services import backups

bp = Blueprint("admin_system", __name__, url_prefix="/api/admin")

MAINT_KEY = "maintenance"
CONFIRM_WORD = "RESTAURER"


def _bad(msg, code=400):
    return jsonify(error=msg), code


def _password_ok(data) -> bool:
    return current_user().check_password(str((data or {}).get("password", ""))[:256])


# =========================================================================== backups
@bp.get("/backups")
@permission_required("system.backup")
def backups_status():
    return jsonify(backups.status())


@bp.post("/backups")
@permission_required("system.backup")
def backups_create():
    data = request.get_json(silent=True) or {}
    try:
        info = backups.create("manuel", include_files=bool(data.get("include_files", True)),
                              label=str(data.get("label", ""))[:120], user=current_user())
    except (backups.BackupError, RuntimeError, OSError, sqlite3.Error) as exc:
        return _bad(f"Sauvegarde impossible : {exc}", 500 if not isinstance(exc, backups.BackupError) else 400)
    audit("backup.create", target_label=info["name"], details={"size": info["size"], "files": info["files"]})
    db.session.commit()
    return jsonify(backup=info), 201


@bp.get("/backups/<name>/download")
@permission_required("system.backup")
def backups_download(name):
    try:
        path = backups.path_for_download(name)
    except backups.BackupError as exc:
        return _bad(str(exc), 404)
    audit("backup.download", target_label=name)
    db.session.commit()
    resp = send_file(path, as_attachment=True, download_name=name, mimetype="application/zip" if name.endswith(".zip") else "application/octet-stream")
    resp.headers["Cache-Control"] = "no-store"
    return resp


@bp.delete("/backups/<name>")
@permission_required("system.backup")
def backups_delete(name):
    if not _password_ok(request.get_json(silent=True)):
        return _bad("Mot de passe incorrect.", 403)
    try:
        backups.delete(name)
    except backups.BackupError as exc:
        return _bad(str(exc), 404)
    audit("backup.delete", target_label=name)
    db.session.commit()
    return jsonify(ok=True)


@bp.post("/backups/upload")
@permission_required("system.backup")
def backups_upload():
    """Import a backup file made on this or another Ilmova server. It is verified and stored;
    restoring is a separate, confirmed step."""
    request.max_content_length = current_app.config.get("BACKUP_MAX_UPLOAD_MB", 2048) * 1024 * 1024
    file = request.files.get("file")
    if not file or not file.filename:
        return _bad("Aucun fichier reçu.")
    if not file.filename.lower().endswith(".zip"):
        return _bad("Choisissez une sauvegarde Ilmova (.zip).")
    try:
        path = backups.store_upload(file)
    except backups.BackupError as exc:
        return _bad(str(exc))
    audit("backup.import", target_label=path.name)
    db.session.commit()
    return jsonify(backup=backups._describe(path)), 201


@bp.post("/backups/<name>/verify")
@permission_required("system.backup")
def backups_verify(name):
    try:
        manifest = backups.verify(backups.path_for_download(name))
    except backups.BackupError as exc:
        return jsonify(ok=False, message=str(exc))
    return jsonify(ok=True, message=f"Archive intacte : base vérifiée (schéma v{manifest['schema']}), "
                                    f"{manifest.get('file_count', 0)} fichier(s), {manifest.get('super_admins', 0)} super admin(s).",
                   manifest={k: manifest.get(k) for k in ("created_at", "app_version", "schema", "file_count", "rows", "label")})


@bp.post("/backups/<name>/restore")
@permission_required("system.backup")
def backups_restore(name):
    data = request.get_json(silent=True) or {}
    if str(data.get("confirm", "")).strip().upper() != CONFIRM_WORD:
        return _bad(f"Tapez {CONFIRM_WORD} pour confirmer.")
    if not _password_ok(data):
        return _bad("Mot de passe incorrect.", 403)
    actor = current_user().username
    try:
        path = backups.path_for_download(name)
        result = backups.restore(path, user=current_user())
    except backups.BackupError as exc:
        return _bad(str(exc))
    # The restored database has its own audit log: record the restore there too.
    try:
        audit("backup.restore", target_label=name, details={**result, "by": actor})
        db.session.commit()
    except Exception:   # noqa: BLE001 - the restore itself succeeded; logging must not undo it
        db.session.rollback()
    return jsonify(ok=True, **result)


@bp.put("/backups/settings")
@permission_required("system.backup")
def backups_settings():
    try:
        cfg = backups.save_settings(request.get_json(silent=True) or {})
    except (TypeError, ValueError):
        return _bad("Valeurs invalides.")
    audit("backup.settings", target_label="Sauvegardes automatiques", details=cfg)
    db.session.commit()
    return jsonify(settings=cfg)


# =========================================================================== maintenance mode
def maintenance() -> dict:
    try:
        data = json.loads(Setting.get(MAINT_KEY, "{}") or "{}")
    except ValueError:
        data = {}
    return {"on": bool(data.get("on")), "message": data.get("message") or "", "since": data.get("since")}


@bp.put("/maintenance")
@permission_required("system.manage")
def set_maintenance():
    data = request.get_json(silent=True) or {}
    cur = maintenance()
    on = bool(data.get("on", cur["on"]))
    msg = str(data.get("message", cur["message"]) or "").strip()[:300]
    Setting.put(MAINT_KEY, json.dumps({"on": on, "message": msg,
                                       "since": (cur["since"] if cur["on"] and on else datetime.now(timezone.utc).isoformat()) if on else None},
                                      ensure_ascii=False))
    audit("system.maintenance", target_label="Mode maintenance", details={"on": on})
    db.session.commit()
    return jsonify(maintenance=maintenance())


def maintenance_gate():
    """before_request hook: while maintenance is on, only staff (and sign-in) can use the API."""
    path = request.path
    if not path.startswith("/api/") or path in ("/api/site", "/api/health", "/api/public/health") \
            or path.startswith("/api/auth/"):
        return None
    m = maintenance()
    if not m["on"]:
        return None
    from ..permissions import has_permission
    if has_permission(current_user(), "content.manage_own"):
        return None
    return jsonify(error=m["message"] or "Le site est en maintenance. Revenez dans quelques minutes.",
                   maintenance=True), 503


# =========================================================================== system health + cleanup
@bp.get("/system")
@permission_required("system.manage")
def system_info():
    from .. import migrations
    from ..services import attachments, runtime_settings
    from ..services.scheduler import _started
    cfg = current_app.config
    uploads = Path(cfg["UPLOAD_DIR"])
    try:
        disk = shutil.disk_usage(uploads if uploads.exists() else ".")
        disk = {"total": disk.total, "free": disk.free}
    except OSError:
        disk = None
    db_size = 0
    if backups.available() and os.path.exists(backups.db_path()):
        db_size = os.path.getsize(backups.db_path())
    tables = {}
    for t in ("user", "lesson", "question", "document", "msg_message", "notification", "audit_log", "security_event", "usage_log"):
        try:
            tables[t] = db.session.execute(db.text(f'SELECT COUNT(*) FROM "{t}"')).scalar()
        except Exception:   # noqa: BLE001
            db.session.rollback()
    services = [
        {"name": "Assistant IA (OpenRouter)", "ok": bool(cfg.get("OPENROUTER_API_KEY"))},
        {"name": "Google Gemini", "ok": bool(cfg.get("GEMINI_API_KEY")), "optional": True},
        {"name": "E-mail (SMTP)", "ok": bool(cfg.get("SMTP_HOST")), "optional": True},
        {"name": "Images IA", "ok": (cfg.get("IMAGE_GEN_PROVIDER") or "auto") != "off"},
        {"name": "OCR (Tesseract)", "ok": attachments.tesseract_available(), "optional": True},
        {"name": "Notifications push", "ok": bool(cfg.get("WEB_PUSH_ENABLED"))},
        {"name": "Rappels automatiques", "ok": bool(_started) or not cfg.get("SCHEDULER_ENABLED", True), "optional": True},
    ]
    return jsonify(
        app_version=backups.APP_VERSION, python=platform.python_version(), platform=platform.platform(terse=True),
        schema=migrations._current_version(), schema_latest=migrations.LATEST, db_size=db_size,
        uploads_size=backups._dir_size(uploads), disk=disk, tables=tables, services=services,
        maintenance=maintenance(), realtime=cfg.get("REALTIME_MODE"), timezone=cfg.get("APP_TIMEZONE"),
        secret_key_ok=len(cfg.get("SECRET_KEY") or "") >= 32,
        settings_overrides=sum(1 for f in runtime_settings.describe(current_app._get_current_object())["fields"] if f["source"] == "admin"),
        last_backup=(backups.list_backups()[0] if backups.available() and backups.list_backups() else None),
    )


@bp.post("/system/cleanup")
@permission_required("system.manage")
def system_cleanup():
    task = str((request.get_json(silent=True) or {}).get("task", ""))
    from ..models import Notification, SecurityEvent, UsageLog
    now = datetime.now(timezone.utc)
    if task == "notifications":
        n = Notification.query.filter(Notification.created_at < now - timedelta(days=60)).delete(synchronize_session=False)
        msg = f"{n} notification(s) de plus de 60 jours supprimée(s)."
    elif task == "usage":
        n = UsageLog.query.filter(UsageLog.created_at < now - timedelta(days=90)).delete(synchronize_session=False)
        msg = f"{n} ligne(s) d’utilisation IA de plus de 90 jours supprimée(s)."
    elif task == "security":
        n = SecurityEvent.query.filter(SecurityEvent.created_at < now - timedelta(days=90)).delete(synchronize_session=False)
        msg = f"{n} événement(s) de sécurité de plus de 90 jours supprimé(s)."
    elif task == "attachments":
        from ..services import attachments
        before = backups._dir_size(Path(current_app.config["UPLOAD_DIR"]))
        attachments.cleanup(current_app.config["UPLOAD_DIR"])
        freed = before - backups._dir_size(Path(current_app.config["UPLOAD_DIR"]))
        msg = f"Pièces jointes expirées de l’assistant supprimées ({freed / 1e6:.1f} Mo libérés)."
    elif task == "vacuum":
        if not backups.available():
            return _bad("Disponible avec SQLite uniquement.")
        db.session.commit()
        before = os.path.getsize(backups.db_path())
        con = sqlite3.connect(backups.db_path())
        try:
            con.execute("VACUUM")
        finally:
            con.close()
        after = os.path.getsize(backups.db_path())
        msg = f"Base optimisée : {before / 1e6:.1f} Mo → {after / 1e6:.1f} Mo."
    else:
        return _bad("Tâche inconnue.")
    audit("system.cleanup", target_label=task, details={"result": msg})
    db.session.commit()
    return jsonify(ok=True, message=msg)
