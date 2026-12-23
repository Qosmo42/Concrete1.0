"""v13 administration: per-account permissions, suspensions, user export & activity, platform overview,
analytics centre (date filters + CSV), AI control centre, platform settings, logo/favicon.

Every route checks its permission on the server. Nothing here returns a password hash, a token or an
API key.
"""
import csv
import io
import json
import os
import shutil
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pymupdf
from flask import Blueprint, Response, current_app, jsonify, request, send_from_directory
from sqlalchemy import func

from ..extensions import db
from ..models import (ROLE_LABELS, AuditLog, BacExam, ContentEvent, ContentReport, Document, ExamAttempt,
                      ExamPaper, Exercise, Lesson, LessonProgress, QuizAttempt, Setting, StudyEvent, Subject, UsageLog, User,
                      Video, VideoProgress)
from ..permissions import (GRANTABLE, PERMISSION_LABELS, PERMISSIONS, ROLE_GRANTS, can_manage_user, effective_permissions,
                           has_permission, role_permissions)
from ..security import audit, current_user, permission_required
from ..services import ai_control

bp = Blueprint("control", __name__, url_prefix="/api")


def _bad(msg, code=400):
    return jsonify(error=msg), code


def _json():
    return request.get_json(silent=True) or {}


def _aware(dt):
    return dt if dt is None or dt.tzinfo else dt.replace(tzinfo=timezone.utc)


# =========================================================================== permissions
@bp.get("/admin/permissions")
@permission_required("users.view")
def permission_matrix():
    roles = list(ROLE_LABELS)
    return jsonify(
        roles=[{"id": r, "label": ROLE_LABELS[r], "permissions": sorted(role_permissions(r)),
                "explicit": r in ROLE_GRANTS} for r in roles],
        permissions=[{"id": p, "label": PERMISSION_LABELS.get(p, p), "grantable": p in GRANTABLE, "default_role": need}
                     for p, need in PERMISSIONS.items()],
    )


@bp.put("/admin/users/<int:user_id>/permissions")
@permission_required("users.manage")
def set_user_permissions(user_id):
    actor = current_user()
    target = db.get_or_404(User, user_id)
    if not can_manage_user(actor, target):
        return _bad("Vous ne pouvez pas modifier les droits de ce compte.", 403)
    if target.role == "super_admin":
        return _bad("Les droits d’un super administrateur ne se modifient pas.")
    data = _json()
    mine = effective_permissions(actor)
    out = {}
    for key in ("grant", "revoke"):
        values = data.get(key) or []
        if not isinstance(values, list) or any(v not in GRANTABLE for v in values):
            return _bad("Permission non modifiable compte par compte.")
        if key == "grant" and any(v not in mine for v in values):
            return _bad("Vous ne pouvez accorder qu’une permission que vous avez vous-même.", 403)
        out[key] = sorted(set(values))
    if set(out["grant"]) & set(out["revoke"]):
        return _bad("Une permission ne peut pas être accordée et retirée à la fois.")
    before = target.overrides()
    target.perm_overrides = json.dumps(out)
    audit("user.permissions", target, details={"before": before, "after": out})
    db.session.commit()
    return jsonify(user=target.to_dict(private=True), permissions=sorted(effective_permissions(target)))


@bp.post("/admin/users/<int:user_id>/suspend")
@permission_required("users.manage")
def suspend_user(user_id):
    actor = current_user()
    target = db.get_or_404(User, user_id)
    if not can_manage_user(actor, target):
        return _bad("Vous ne pouvez pas suspendre ce compte.", 403)
    data = _json()
    try:
        days = float(data.get("days", 7))
    except (TypeError, ValueError):
        return _bad("Durée invalide.")
    if not 0 < days <= 365:
        return _bad("Durée : entre quelques heures et 365 jours.")
    reason = str(data.get("reason") or "").strip()[:255]
    if len(reason) < 3:
        return _bad("Indiquez la raison de la suspension.")
    target.suspended_until = datetime.now(timezone.utc) + timedelta(days=days)
    target.suspension_reason = reason
    target.session_version = (target.session_version or 1) + 1      # logs the account out everywhere
    from ..models import AuthToken
    AuthToken.query.filter_by(user_id=target.id).delete()
    audit("user.suspend", target, details={"days": days, "reason": reason})
    db.session.commit()
    return jsonify(user=target.to_dict(private=True))


@bp.delete("/admin/users/<int:user_id>/suspend")
@permission_required("users.manage")
def lift_suspension(user_id):
    actor = current_user()
    target = db.get_or_404(User, user_id)
    if not can_manage_user(actor, target):
        return _bad("Vous ne pouvez pas modifier ce compte.", 403)
    target.suspended_until = None
    target.suspension_reason = ""
    audit("user.unsuspend", target)
    db.session.commit()
    return jsonify(user=target.to_dict(private=True))


@bp.get("/admin/users/export.csv")
@permission_required("users.view")
def export_users():
    """CSV of accounts (no password hash, no token, no 2FA secret)."""
    q = User.query
    if (role := request.args.get("role")) in ROLE_LABELS:
        q = q.filter(User.role == role)
    out = io.StringIO()
    out.write("﻿")          # Excel opens UTF-8 (Arabic names) correctly with a BOM
    w = csv.writer(out, delimiter=";")
    w.writerow(["id", "identifiant", "nom", "email", "rôle", "actif", "suspendu jusqu'au", "filière", "niveau", "classe",
                "établissement", "matières", "créé le", "dernière connexion"])
    for u in q.order_by(User.id):
        w.writerow([u.id, u.username, u.full_name, u.email or "", ROLE_LABELS.get(u.role, u.role), "oui" if u.is_active else "non",
                    u.suspended_until.isoformat()[:16] if u.is_suspended else "", u.branch, u.level, u.class_name, u.school,
                    u.subject_slugs, u.created_at.isoformat()[:10] if u.created_at else "",
                    u.last_login_at.isoformat()[:16] if u.last_login_at else ""])
    audit("users.export", target_label="CSV", details={"role": role or "tous"})
    db.session.commit()
    return Response(out.getvalue(), mimetype="text/csv; charset=utf-8",
                    headers={"Content-Disposition": "attachment; filename=ilmova-comptes.csv", "Cache-Control": "no-store"})


@bp.get("/admin/users/<int:user_id>/activity")
@permission_required("users.view")
def user_activity(user_id):
    """Real learning activity of one account: lessons done, QCM, exams, last actions."""
    u = db.get_or_404(User, user_id)
    lessons_done = LessonProgress.query.filter_by(user_id=u.id).count()
    quizzes = QuizAttempt.query.filter_by(user_id=u.id).order_by(QuizAttempt.created_at.desc()).limit(200).all()
    quiz_avg = round(100 * sum(q.score for q in quizzes) / sum(q.total for q in quizzes)) if quizzes and sum(q.total for q in quizzes) else None
    exams = ExamAttempt.query.filter_by(user_id=u.id).order_by(ExamAttempt.started_at.desc()).limit(50).all()
    events = StudyEvent.query.filter_by(user_id=u.id).order_by(StudyEvent.created_at.desc()).limit(30).all()
    views = ContentEvent.query.filter_by(user_id=u.id).order_by(ContentEvent.created_at.desc()).limit(30).all()
    ai = UsageLog.query.filter_by(user_id=u.id).count()
    return jsonify(
        user=u.to_dict(private=True), permissions=sorted(effective_permissions(u)),
        lessons_done=lessons_done, quiz_count=len(quizzes), quiz_average=quiz_avg, ai_requests=ai,
        exams=[{"id": e.id, "exam_id": e.exam_id, "status": e.status, "score": e.self_score, "total": e.self_total,
                "started_at": e.started_at.isoformat() if e.started_at else None} for e in exams],
        events=[{"kind": e.kind, "created_at": e.created_at.isoformat()} for e in events],
        views=[{"type": v.content_type, "id": v.content_id, "action": v.action, "created_at": v.created_at.isoformat()} for v in views],
    )


# =========================================================================== overview
def _dir_size(path: Path) -> int:
    total = 0
    if path.exists():
        for p in path.rglob("*"):
            try:
                if p.is_file():
                    total += p.stat().st_size
            except OSError:
                pass
    return total


def _storage() -> dict:
    up = Path(current_app.config["UPLOAD_DIR"])
    folders = {}
    if up.exists():
        root_files = sum(p.stat().st_size for p in up.iterdir() if p.is_file())
        folders["documents (PDF)"] = root_files
        for d in sorted(p for p in up.iterdir() if p.is_dir()):
            folders[d.name] = _dir_size(d)
    db_size = 0
    url = current_app.config["SQLALCHEMY_DATABASE_URI"]
    if url.startswith("sqlite:///") and ":memory:" not in url and os.path.exists(url[10:]):
        db_size = os.path.getsize(url[10:])
    try:
        disk = shutil.disk_usage(up if up.exists() else ".")
        disk = {"total": disk.total, "free": disk.free}
    except OSError:
        disk = None
    return {"database": db_size, "uploads": sum(folders.values()), "folders": folders, "disk": disk,
            "backend": current_app.config.get("STORAGE_BACKEND", "local"), "upload_dir": "configuré" if up.exists() else "absent"}


def _top(content_type, model, since, until, label, limit=10, action="view"):
    rows = (db.session.query(ContentEvent.content_id, func.count(ContentEvent.id))
            .filter(ContentEvent.content_type == content_type, ContentEvent.action == action,
                    ContentEvent.created_at >= since, ContentEvent.created_at < until)
            .group_by(ContentEvent.content_id).order_by(func.count(ContentEvent.id).desc()).limit(limit).all())
    objs = {o.id: o for o in model.query.filter(model.id.in_([r[0] for r in rows] or [0]))}
    return [{"id": cid, "title": label(objs[cid]) if cid in objs else f"#{cid} (supprimé)", "count": n} for cid, n in rows]


@bp.get("/admin/overview")
@permission_required("users.view")
def overview():
    now = datetime.now(timezone.utc)
    d7, d30 = now - timedelta(days=7), now - timedelta(days=30)
    counts = {
        "students": User.query.filter_by(role="student").count(),
        "teachers": User.query.filter_by(role="professor").count(),
        "staff": User.query.filter(User.role.in_(("moderator", "content_editor", "admin", "super_admin"))).count(),
        "active_7d": User.query.filter(User.last_seen_at >= d7).count(),
        "active_30d": User.query.filter(User.last_seen_at >= d30).count(),
        "lessons": Lesson.query.count(), "lessons_published": Lesson.query.filter_by(published=True).count(),
        "pdfs": Document.query.count(), "pdfs_published": Document.query.filter_by(published=True).count(),
        "videos": Video.query.count(), "videos_published": Video.query.filter_by(status="published").count(),
        "exercises": Exercise.query.count(), "bac_exams": BacExam.query.count(), "exam_papers": ExamPaper.query.count(),
        "reports_open": ContentReport.query.filter(ContentReport.status.in_(("open", "in_progress"))).count(),
    }
    ai = {"requests_30d": UsageLog.query.filter(UsageLog.created_at >= d30).count(),
          "errors_30d": UsageLog.query.filter(UsageLog.created_at >= d30, UsageLog.status == "error").count(),
          "tokens_30d": int(db.session.query(func.coalesce(func.sum(UsageLog.prompt_tokens + UsageLog.completion_tokens), 0))
                            .filter(UsageLog.created_at >= d30).scalar() or 0),
          "by_feature": dict(db.session.query(UsageLog.feature, func.count(UsageLog.id)).filter(UsageLog.created_at >= d30)
                             .group_by(UsageLog.feature).all())}
    recent_users = [{"id": u.id, "username": u.username, "full_name": u.full_name, "role": ROLE_LABELS.get(u.role, u.role),
                     "created_at": u.created_at.isoformat() if u.created_at else None}
                    for u in User.query.order_by(User.created_at.desc()).limit(8)]
    recent_actions = [{"actor": a.actor_label, "action": a.action, "target": a.target_label,
                       "created_at": a.created_at.isoformat()} for a in AuditLog.query.order_by(AuditLog.created_at.desc()).limit(10)]
    subjects = {s.slug: s.name for s in Subject.query.all()}
    pop = (db.session.query(ContentEvent.subject_slug, func.count(ContentEvent.id))
           .filter(ContentEvent.created_at >= d30, ContentEvent.subject_slug != "").group_by(ContentEvent.subject_slug)
           .order_by(func.count(ContentEvent.id).desc()).all())
    health = []
    try:
        db.session.execute(db.text("SELECT 1"))
        health.append({"name": "Base de données", "ok": True})
    except Exception:  # noqa: BLE001
        db.session.rollback()
        health.append({"name": "Base de données", "ok": False})
    storage = _storage()
    if storage["disk"]:
        health.append({"name": "Espace disque", "ok": storage["disk"]["free"] > 1024 ** 3,
                       "detail": f"{storage['disk']['free'] // 1024 ** 2} Mo libres"})
    from ..services import ai_providers
    health.append({"name": "Fournisseur IA", "ok": ai_providers.configured(), "optional": True})
    health.append({"name": "E-mail", "ok": bool(current_app.config.get("SMTP_HOST")), "optional": True})
    from ..services import backups
    last = backups.list_backups()[0] if backups.available() and backups.list_backups() else None
    health.append({"name": "Sauvegarde récente (< 48 h)", "ok": bool(last and last.get("created_at") and
                   datetime.fromisoformat(last["created_at"]).replace(tzinfo=timezone.utc) > now - timedelta(hours=48)),
                   "detail": (last or {}).get("created_at", "aucune")[:16]})
    perf = {"ai_latency_ms": int(db.session.query(func.avg(UsageLog.latency_ms)).filter(UsageLog.created_at >= d7,
                                                                                          UsageLog.status == "ok").scalar() or 0)}
    return jsonify(
        counts=counts, ai=ai, storage=storage, health=health, performance=perf,
        recent_users=recent_users, recent_actions=recent_actions if has_permission(current_user(), "audit.view") else [],
        popular_subjects=[{"slug": s, "name": subjects.get(s, s), "views": n} for s, n in pop],
        top_lessons=_top("lesson", Lesson, d30, now + timedelta(seconds=1), lambda o: o.title, 8),
    )


# =========================================================================== analytics centre
def _range():
    try:
        start = datetime.fromisoformat(request.args.get("from")) if request.args.get("from") else None
        end = datetime.fromisoformat(request.args.get("to")) if request.args.get("to") else None
    except ValueError:
        raise ValueError("Dates au format AAAA-MM-JJ.")
    now = datetime.now(timezone.utc)
    end = (_aware(end) + timedelta(days=1)) if end else now + timedelta(seconds=1)
    start = _aware(start) if start else end - timedelta(days=30)
    if start >= end:
        raise ValueError("La date de début doit précéder la date de fin.")
    if end - start > timedelta(days=800):
        raise ValueError("Période limitée à 800 jours.")
    return start, end


def _analytics(start, end) -> dict:
    first, last = start.date(), (end - timedelta(microseconds=1)).date()
    days = [first + timedelta(days=i) for i in range((last - first).days + 1)]

    def per_day(rows):
        c = Counter()
        for (dt,) in rows:
            if dt:
                c[_aware(dt).date()] += 1
        return [c.get(d, 0) for d in days]

    registrations = per_day(db.session.query(User.created_at).filter(User.created_at >= start, User.created_at < end).all())
    study = per_day(db.session.query(StudyEvent.created_at).filter(StudyEvent.created_at >= start, StudyEvent.created_at < end).all())
    views = per_day(db.session.query(ContentEvent.created_at).filter(ContentEvent.created_at >= start, ContentEvent.created_at < end).all())
    ai = per_day(db.session.query(UsageLog.created_at).filter(UsageLog.created_at >= start, UsageLog.created_at < end).all())
    active = Counter()
    for uid, dt in db.session.query(StudyEvent.user_id, StudyEvent.created_at).filter(
            StudyEvent.created_at >= start, StudyEvent.created_at < end):
        active[(_aware(dt).date(), uid)] += 1
    dau = Counter(d for d, _ in active)
    months = defaultdict(lambda: {"registrations": 0, "study": 0, "views": 0, "ai": 0})
    for i, d in enumerate(days):
        m = d.strftime("%Y-%m")
        months[m]["registrations"] += registrations[i]
        months[m]["study"] += study[i]
        months[m]["views"] += views[i]
        months[m]["ai"] += ai[i]

    # Videos: real view events + watch progress rows
    watched = (db.session.query(VideoProgress.video_id, func.count(VideoProgress.id))
               .filter(VideoProgress.updated_at >= start, VideoProgress.updated_at < end)
               .group_by(VideoProgress.video_id).order_by(func.count(VideoProgress.id).desc()).limit(10).all())
    vids = {v.id: v for v in Video.query.filter(Video.id.in_([w[0] for w in watched] or [0]))}
    exercises = (db.session.query(ContentEvent.content_id, func.count(ContentEvent.id))
                 .filter(ContentEvent.content_type == "exercise", ContentEvent.created_at >= start, ContentEvent.created_at < end)
                 .group_by(ContentEvent.content_id).order_by(func.count(ContentEvent.id).desc()).limit(10).all())
    ex_objs = {e.id: e for e in Exercise.query.filter(Exercise.id.in_([e[0] for e in exercises] or [0]))}
    attempts = ExamAttempt.query.filter(ExamAttempt.started_at >= start, ExamAttempt.started_at < end).all()
    exam_rows = defaultdict(lambda: {"attempts": 0, "submitted": 0, "scores": []})
    for a in attempts:
        r = exam_rows[a.exam_id]
        r["attempts"] += 1
        if a.status == "submitted":
            r["submitted"] += 1
        if a.score is not None and a.max_score:
            r["scores"].append(20 * a.score / a.max_score)
    exams = {e.id: e for e in BacExam.query.filter(BacExam.id.in_(list(exam_rows) or [0]))}
    exam_perf = [{"id": k, "title": exams[k].title if k in exams else f"#{k}", "attempts": v["attempts"], "submitted": v["submitted"],
                  "average_20": round(sum(v["scores"]) / len(v["scores"]), 1) if v["scores"] else None}
                 for k, v in sorted(exam_rows.items(), key=lambda kv: -kv[1]["attempts"])][:15]
    quiz = QuizAttempt.query.filter(QuizAttempt.created_at >= start, QuizAttempt.created_at < end).all()
    subjects = {s.slug: s.name for s in Subject.query.all()}
    pop = (db.session.query(ContentEvent.subject_slug, func.count(ContentEvent.id))
           .filter(ContentEvent.created_at >= start, ContentEvent.created_at < end, ContentEvent.subject_slug != "")
           .group_by(ContentEvent.subject_slug).order_by(func.count(ContentEvent.id).desc()).all())
    return {
        "from": start.date().isoformat(), "to": (end - timedelta(seconds=1)).date().isoformat(),
        "days": [d.isoformat() for d in days],
        "series": {"registrations": registrations, "study": study, "views": views, "ai": ai,
                   "active_users": [dau.get(d, 0) for d in days]},
        "monthly": [{"month": m, **v} for m, v in sorted(months.items())],
        "totals": {"registrations": sum(registrations), "study_events": sum(study), "content_views": sum(views),
                   "ai_requests": sum(ai), "quiz_attempts": len(quiz), "exam_attempts": len(attempts),
                   "active_users": len({uid for _, uid in active})},
        "top_lessons": _top("lesson", Lesson, start, end, lambda o: o.title),
        "top_documents_downloaded": _top("document", Document, start, end, lambda o: o.title, action="download"),
        "top_documents_viewed": _top("document", Document, start, end, lambda o: o.title),
        "top_videos": [{"id": vid, "title": vids[vid].title if vid in vids else f"#{vid}", "count": n} for vid, n in watched],
        "top_exercises": [{"id": eid, "title": ex_objs[eid].title if eid in ex_objs else f"#{eid}", "count": n} for eid, n in exercises],
        "exam_performance": exam_perf,
        "subject_popularity": [{"slug": s, "name": subjects.get(s, s), "count": n} for s, n in pop],
    }


@bp.get("/admin/analytics/center")
@permission_required("analytics.view")
def analytics_center():
    try:
        start, end = _range()
    except ValueError as exc:
        return _bad(str(exc))
    return jsonify(_analytics(start, end))


CSV_SECTIONS = {"daily": "Activité par jour", "monthly": "Activité par mois", "top_lessons": "Leçons les plus vues",
                "top_documents_downloaded": "PDF les plus téléchargés", "top_documents_viewed": "PDF les plus consultés",
                "top_videos": "Vidéos les plus regardées", "top_exercises": "Exercices les plus tentés",
                "exam_performance": "Performance aux examens", "subject_popularity": "Popularité des matières"}


@bp.get("/admin/analytics/export.csv")
@permission_required("analytics.view")
def analytics_csv():
    section = request.args.get("section", "daily")
    if section not in CSV_SECTIONS:
        return _bad("Section inconnue.")
    try:
        start, end = _range()
    except ValueError as exc:
        return _bad(str(exc))
    data = _analytics(start, end)
    out = io.StringIO()
    out.write("﻿")
    w = csv.writer(out, delimiter=";")
    if section == "daily":
        w.writerow(["jour", "inscriptions", "actions d'étude", "consultations", "requêtes IA", "utilisateurs actifs"])
        s = data["series"]
        for i, d in enumerate(data["days"]):
            w.writerow([d, s["registrations"][i], s["study"][i], s["views"][i], s["ai"][i], s["active_users"][i]])
    elif section == "monthly":
        w.writerow(["mois", "inscriptions", "actions d'étude", "consultations", "requêtes IA"])
        for m in data["monthly"]:
            w.writerow([m["month"], m["registrations"], m["study"], m["views"], m["ai"]])
    elif section == "exam_performance":
        w.writerow(["id", "examen", "tentatives", "rendues", "moyenne /20 (auto-évaluée)"])
        for r in data[section]:
            w.writerow([r["id"], r["title"], r["attempts"], r["submitted"], r["average_20"] if r["average_20"] is not None else ""])
    elif section == "subject_popularity":
        w.writerow(["matière", "consultations"])
        for r in data[section]:
            w.writerow([r["name"], r["count"]])
    else:
        w.writerow(["id", "titre", "nombre"])
        for r in data[section]:
            w.writerow([r["id"], r["title"], r["count"]])
    name = f"ilmova-{section}-{data['from']}_{data['to']}.csv"
    return Response(out.getvalue(), mimetype="text/csv; charset=utf-8",
                    headers={"Content-Disposition": f"attachment; filename={name}", "Cache-Control": "no-store"})


# =========================================================================== AI control centre
@bp.get("/admin/ai/control")
@permission_required("ai.configure")
def ai_control_get():
    from ..services import ai_providers, runtime_settings
    desc = runtime_settings.describe(current_app._get_current_object())
    extra = {"AI_EXTRA_API_KEY": "Clé API du fournisseur supplémentaire (compatible OpenAI)"}
    providers = [{"key": f["key"], "label": extra.get(f["key"], f["label"]),
                  "configured": bool(f.get("configured") or f.get("value"))}
                 for f in desc["fields"] if f["kind"] == "secret" and f["key"].endswith("API_KEY")]
    return jsonify(control=ai_control.control(), features=ai_control.FEATURES, configured=ai_providers.configured(),
                   providers=providers, roles=ROLE_LABELS)


@bp.put("/admin/ai/control")
@permission_required("ai.configure")
def ai_control_put():
    try:
        out = ai_control.save_control(_json())
    except ValueError as exc:
        return _bad(str(exc))
    audit("ai.control", target_label="Centre IA", details={"keys": sorted(_json().keys())})
    db.session.commit()
    return jsonify(control=out)


@bp.get("/admin/ai/prompts")
@permission_required("ai.configure")
def ai_prompts():
    return jsonify(prompts=list(ai_control.prompts().values()))


@bp.put("/admin/ai/prompts/<key>")
@permission_required("ai.configure")
def ai_prompt_put(key):
    try:
        ai_control.save_prompt(key, _json().get("text"))
    except KeyError:
        return _bad("Prompt inconnu.", 404)
    except ValueError as exc:
        return _bad(str(exc))
    audit("ai.prompt", target_label=key)
    db.session.commit()
    return jsonify(prompt=ai_control.prompts()[key])


@bp.get("/admin/ai/logs")
@permission_required("usage.view")
def ai_logs():
    q = UsageLog.query
    if (st := request.args.get("status")) in ("ok", "error", "fallback"):
        q = q.filter(UsageLog.status == st)
    if (feat := request.args.get("feature")):
        q = q.filter(UsageLog.feature == feat)
    try:
        start, end = _range()
    except ValueError as exc:
        return _bad(str(exc))
    q = q.filter(UsageLog.created_at >= start, UsageLog.created_at < end)
    page = max(1, request.args.get("page", 1, type=int))
    total = q.count()
    rows = q.order_by(UsageLog.created_at.desc()).offset((page - 1) * 50).limit(50).all()
    users = {u.id: u.username for u in User.query.filter(User.id.in_([r.user_id for r in rows if r.user_id] or [0]))}
    stats = db.session.query(UsageLog.feature, UsageLog.status, func.count(UsageLog.id),
                             func.coalesce(func.sum(UsageLog.prompt_tokens + UsageLog.completion_tokens), 0)).filter(
        UsageLog.created_at >= start, UsageLog.created_at < end).group_by(UsageLog.feature, UsageLog.status).all()
    return jsonify(total=total, page=page, items=[r.to_dict() | {"user": users.get(r.user_id)} for r in rows],
                   stats=[{"feature": f, "status": s, "requests": n, "tokens": int(t)} for f, s, n, t in stats])


# =========================================================================== platform settings
PLATFORM_KEY = "platform.settings"
# Every key here is enforced somewhere (see platform_setting() callers); nothing decorative.
PLATFORM_DEFAULTS = {
    "content_default_visibility": "public",   # admin.upload_document: visibility of a new PDF when not chosen
    "allow_pdf_download": True,               # PDF reader shows the download button (the file stays readable online)
    "collect_view_stats": True,               # content_events.record: store per-view events (counters always kept)
    "data_retention_days": 365,               # content_events.purge_old: view/download events older than this are deleted
    "max_pdf_mb": 100,                        # upload/replace size limit for documents
}


def platform_setting(key: str):
    return platform_settings()[key]


def pdf_limit_mb() -> int:
    return max(5, min(2048, int(platform_setting("max_pdf_mb") or current_app.config.get("PDF_MAX_MB", 100))))


def platform_settings() -> dict:
    try:
        stored = json.loads(Setting.get(PLATFORM_KEY, "{}") or "{}")
    except ValueError:
        stored = {}
    return PLATFORM_DEFAULTS | {k: v for k, v in stored.items() if k in PLATFORM_DEFAULTS}


@bp.get("/admin/platform-settings")
@permission_required("system.manage")
def get_platform_settings():
    from ..services import runtime_settings, backups
    from .admin_system import maintenance
    desc = runtime_settings.describe(current_app._get_current_object())
    reg = [f for f in desc["fields"] if f["group"] == "site"]
    return jsonify(settings=platform_settings(), defaults=PLATFORM_DEFAULTS, registration=reg, maintenance=maintenance(),
                   backups=backups.settings() if backups.available() else None,
                   limits={"upload_mb": current_app.config["MAX_CONTENT_LENGTH"] // 1024 ** 2,
                           "pdf_mb": current_app.config.get("PDF_MAX_MB"), "video_mb": current_app.config.get("VIDEO_MAX_MB")},
                   security={"session_idle_minutes": current_app.config.get("SESSION_IDLE_MINUTES"),
                             "admin_idle_minutes": current_app.config.get("ADMIN_SESSION_IDLE_MINUTES"),
                             "login_max_failures": current_app.config.get("LOGIN_MAX_FAILURES"),
                             "cookie_secure": bool(current_app.config.get("SESSION_COOKIE_SECURE"))})


@bp.put("/admin/platform-settings")
@permission_required("system.manage")
def put_platform_settings():
    data = _json()
    cur = platform_settings()
    for k, v in data.items():
        if k not in PLATFORM_DEFAULTS:
            continue
        default = PLATFORM_DEFAULTS[k]
        if isinstance(default, bool):
            cur[k] = bool(v)
        elif isinstance(default, int):
            try:
                cur[k] = max(0, min(100000, int(v)))
            except (TypeError, ValueError):
                return _bad(f"« {k} » : nombre entier attendu.")
        elif k == "content_default_visibility":
            if v not in ("public", "members"):
                return _bad("Visibilité invalide.")
            cur[k] = v
    if cur["max_pdf_mb"]:
        current_app.config["PDF_MAX_MB"] = max(5, min(2048, cur["max_pdf_mb"]))
    Setting.put(PLATFORM_KEY, json.dumps(cur))
    audit("platform.settings", target_label="Paramètres", details={"keys": sorted(data)})
    db.session.commit()
    return jsonify(settings=cur)


# =========================================================================== logo & favicon
ASSET_KINDS = {"logo": 1024, "favicon": 256}


@bp.post("/admin/site/assets/<kind>")
@permission_required("site.customize")
def upload_asset(kind):
    """Logo or favicon: PNG/JPEG/WEBP only, re-encoded as PNG (SVG refused: it can carry scripts)."""
    if kind not in ASSET_KINDS:
        return _bad("Élément inconnu.", 404)
    f = request.files.get("file")
    if not f:
        return _bad("Aucun fichier reçu.")
    raw = f.read(5 * 1024 * 1024 + 1)
    if len(raw) > 5 * 1024 * 1024:
        return _bad("Image trop lourde (5 Mo max).")
    if not (raw[:8] == b"\x89PNG\r\n\x1a\n" or raw[:3] == b"\xff\xd8\xff" or (raw[:4] == b"RIFF" and raw[8:12] == b"WEBP")):
        return _bad("Formats acceptés : PNG, JPEG, WEBP.")
    try:
        pix = pymupdf.Pixmap(raw)
        size = ASSET_KINDS[kind]
        if max(pix.width, pix.height) > size:
            scale = size / max(pix.width, pix.height)
            pix = pymupdf.Pixmap(pix, int(pix.width * scale) or 1, int(pix.height * scale) or 1, None)
        png = pix.tobytes("png")
    except Exception:  # noqa: BLE001
        return _bad("Image illisible.")
    folder = Path(current_app.config["UPLOAD_DIR"]) / "site"
    folder.mkdir(parents=True, exist_ok=True)
    (folder / f"{kind}.png").write_bytes(png)
    from .workspace import site_config, SITE_KEY
    cfg = site_config()
    stamp = str(int(datetime.now().timestamp()))
    stored = json.loads(Setting.get(SITE_KEY, "{}") or "{}")
    stored[f"{kind}_version"] = stamp
    Setting.put(SITE_KEY, json.dumps(stored, ensure_ascii=False))
    audit("site.asset", target_label=kind)
    db.session.commit()
    return jsonify(url=f"/api/site/{kind}?v={stamp}", site=cfg)


@bp.delete("/admin/site/assets/<kind>")
@permission_required("site.customize")
def delete_asset(kind):
    if kind not in ASSET_KINDS:
        return _bad("Élément inconnu.", 404)
    path = Path(current_app.config["UPLOAD_DIR"]) / "site" / f"{kind}.png"
    if path.exists():
        path.unlink()
    from .workspace import SITE_KEY
    stored = json.loads(Setting.get(SITE_KEY, "{}") or "{}")
    stored.pop(f"{kind}_version", None)
    Setting.put(SITE_KEY, json.dumps(stored, ensure_ascii=False))
    audit("site.asset_delete", target_label=kind)
    db.session.commit()
    return jsonify(ok=True)


@bp.get("/site/<kind>")
def site_asset(kind):
    if kind not in ASSET_KINDS:
        return _bad("Introuvable.", 404)
    folder = Path(current_app.config["UPLOAD_DIR"]) / "site"
    if not (folder / f"{kind}.png").exists():
        return _bad("Introuvable.", 404)
    resp = send_from_directory(folder, f"{kind}.png", mimetype="image/png", max_age=86400)
    resp.headers["X-Content-Type-Options"] = "nosniff"
    return resp
