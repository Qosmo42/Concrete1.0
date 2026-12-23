"""Dashboards (phase 10): the teacher dashboard (all my classes at a glance, students who need
help, work to grade) and the admin control centre (platform health, activity, review queues,
security), each with Excel and PDF exports built on the server.

Privacy: the admin centre shows counts, never message content or personal details. A teacher
only sees the students of classes they teach. Every export is written to the audit log.
"""
from __future__ import annotations

import os
import platform
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path

from flask import Blueprint, abort, current_app, jsonify, request
from sqlalchemy import func

from ..extensions import db
from ..models import (Assignment, CallSession, Chapter, ClassMember, Classroom, Document, Exercise, Lesson, LessonProgress,
                      LiveSession, PointsLedger, Question, QuizAttempt, RoomMessage, SecurityEvent, StudyEvent, Submission,
                      Term, UsageLog, User, Video)
from ..permissions import has_permission
from ..security import audit, current_user, limiter, login_required
from ..services import reports
from ..services.points import _day_start, _local_day

bp = Blueprint("dashboards", __name__, url_prefix="/api")

AT_RISK_INACTIVE_DAYS = 7
AT_RISK_SCORE = 50          # % over the last 30 days, with at least 5 answers
AT_RISK_MISSING = 2         # homework past the deadline and not handed in


def _now():
    return datetime.now(timezone.utc)


def _aware(dt):
    return dt.replace(tzinfo=timezone.utc) if dt is not None and dt.tzinfo is None else dt


def _local(dt, fmt="%d/%m/%Y %H:%M") -> str:
    """Dates in reports use the school's time zone (APP_TIMEZONE), not UTC."""
    if not dt:
        return ""
    from zoneinfo import ZoneInfo
    try:
        tz = ZoneInfo(current_app.config.get("APP_TIMEZONE") or "Africa/Casablanca")
    except Exception:  # noqa: BLE001
        tz = timezone.utc
    return _aware(dt).astimezone(tz).strftime(fmt)


def _iso(dt):
    return _aware(dt).isoformat() if dt else None


def _name(u: User | None) -> str:
    return (u.full_name or u.username) if u else ""


def _days(n: int) -> list:
    today = _local_day()
    return [today - timedelta(days=i) for i in range(n - 1, -1, -1)]


def _series(datetimes, n: int) -> list[int]:
    count = Counter(_local_day(_aware(d)) for d in datetimes)
    return [count.get(d, 0) for d in _days(n)]


# =========================================================================== teacher
def _my_classes(me: User) -> list[Classroom]:
    q = Classroom.query.join(ClassMember, ClassMember.class_id == Classroom.id).filter(
        ClassMember.user_id == me.id, ClassMember.role == "teacher", Classroom.archived.is_(False))
    return q.order_by(Classroom.name).all()


def _students(class_ids: list[int]) -> dict[int, list[User]]:
    out: dict[int, list[User]] = defaultdict(list)
    for m in ClassMember.query.filter(ClassMember.class_id.in_(class_ids or [0]), ClassMember.role == "student"):
        if m.user and m.user.is_active:
            out[m.class_id].append(m.user)
    for k in out:
        out[k].sort(key=lambda u: _name(u).lower())
    return out


def _student_facts(students: list[User], assignments: list[Assignment], class_of: dict[int, set]) -> dict[int, dict]:
    """Per student: last activity, 30-day QCM score, lessons done, homework (done / missing / late), grades."""
    ids = [u.id for u in students] or [0]
    since30 = _now() - timedelta(days=30)
    now = _now()
    last = dict(db.session.query(StudyEvent.user_id, func.max(StudyEvent.created_at))
                .filter(StudyEvent.user_id.in_(ids)).group_by(StudyEvent.user_id).all())
    for uid, at in (db.session.query(QuizAttempt.user_id, func.max(QuizAttempt.created_at))
                    .filter(QuizAttempt.user_id.in_(ids)).group_by(QuizAttempt.user_id)):
        if at and (last.get(uid) is None or _aware(at) > _aware(last[uid])):
            last[uid] = at
    score: dict[int, list[int]] = defaultdict(lambda: [0, 0])
    for a in QuizAttempt.query.filter(QuizAttempt.user_id.in_(ids), QuizAttempt.created_at >= since30):
        score[a.user_id][0] += a.score or 0
        score[a.user_id][1] += a.total or 0
    lessons = dict(db.session.query(LessonProgress.user_id, func.count()).filter(LessonProgress.user_id.in_(ids))
                   .group_by(LessonProgress.user_id).all())
    points = dict(db.session.query(PointsLedger.user_id, func.sum(PointsLedger.amount))
                  .filter(PointsLedger.user_id.in_(ids), PointsLedger.amount > 0).group_by(PointsLedger.user_id).all())
    subs: dict[tuple[int, int], Submission] = {}
    for s in Submission.query.filter(Submission.assignment_id.in_([a.id for a in assignments] or [0]),
                                     Submission.student_id.in_(ids)):
        subs[(s.student_id, s.assignment_id)] = s
    out = {}
    for u in students:
        mine = [a for a in assignments if a.class_id in class_of.get(u.id, set())]
        done = [subs[(u.id, a.id)] for a in mine if (u.id, a.id) in subs and subs[(u.id, a.id)].status == "submitted"]
        missing = [a for a in mine if a.due_at and _aware(a.due_at) < now
                   and not ((u.id, a.id) in subs and subs[(u.id, a.id)].status == "submitted")]
        grades = [s.grade for s in done if s.grade is not None]
        right, total = score.get(u.id, [0, 0])
        pct = round(100 * right / total) if total else None
        last_at = _aware(last.get(u.id)) if last.get(u.id) else None
        reasons = []
        if last_at is None or (now - last_at).days >= AT_RISK_INACTIVE_DAYS:
            reasons.append("inactif depuis plus de 7 jours" if last_at else "aucune activité")
        if pct is not None and total >= 5 and pct < AT_RISK_SCORE:
            reasons.append(f"QCM : {pct} % sur 30 jours")
        if len(missing) >= AT_RISK_MISSING:
            reasons.append(f"{len(missing)} devoirs non rendus")
        out[u.id] = {"id": u.id, "name": _name(u), "username": u.username, "last_active": _iso(last_at),
                     "score": pct, "answers": total, "lessons": lessons.get(u.id, 0),
                     "done": len(done), "assigned": len(mine), "missing": len(missing),
                     "late": sum(1 for s in done if s.late),
                     "grade": round(sum(grades) / len(grades), 2) if grades else None,
                     "points": int(points.get(u.id) or 0), "reasons": reasons}
    return out


def _gather(me: User, only_class: Classroom | None = None):
    classes = [only_class] if only_class else _my_classes(me)
    cids = [c.id for c in classes]
    by_class = _students(cids)
    class_of: dict[int, set] = defaultdict(set)
    for cid, members in by_class.items():
        for u in members:
            class_of[u.id].add(cid)
    students = list({u.id: u for c in classes for u in by_class.get(c.id, [])}.values())
    assignments = Assignment.query.filter(Assignment.class_id.in_(cids or [0])).order_by(Assignment.due_at).all()
    facts = _student_facts(students, assignments, class_of)
    return classes, by_class, students, assignments, facts


def _weak_chapters(students: list[User], limit: int = 8) -> list[dict]:
    from .learn import _chapter_mastery
    per: dict[int, list[int]] = defaultdict(list)
    for u in students:
        for cid, m in _chapter_mastery(u).items():
            if m["answered"] >= 3:
                per[cid].append(m["percent"])
    rows = []
    for cid, vals in per.items():
        ch = db.session.get(Chapter, cid)
        if ch and len(vals) >= 1:
            rows.append({"chapter_id": cid, "title": ch.title, "average": round(sum(vals) / len(vals)), "students": len(vals)})
    rows.sort(key=lambda r: (r["average"], -r["students"]))
    return rows[:limit]


def _teacher_gate(me: User):
    if not has_permission(me, "teaching.dashboard"):
        abort(403)


@bp.get("/teacher/dashboard")
@login_required
def teacher_dashboard():
    me = current_user()
    _teacher_gate(me)
    classes, by_class, students, assignments, facts = _gather(me)
    ids = [u.id for u in students] or [0]
    now = _now()
    week = now - timedelta(days=7)
    events = [e.created_at for e in StudyEvent.query.filter(StudyEvent.user_id.in_(ids),
                                                            StudyEvent.created_at >= _day_start(_days(14)[0]))]
    attempts = [a.created_at for a in QuizAttempt.query.filter(QuizAttempt.user_id.in_(ids),
                                                               QuizAttempt.created_at >= _day_start(_days(14)[0]))]
    to_grade = (Submission.query.join(Assignment, Assignment.id == Submission.assignment_id)
                .filter(Assignment.class_id.in_([c.id for c in classes] or [0]), Submission.status == "submitted",
                        Submission.grade.is_(None)).order_by(Submission.submitted_at).all())
    cmap = {c.id: c for c in classes}
    amap = {a.id: a for a in assignments}
    sessions = (LiveSession.query.filter(LiveSession.class_id.in_(list(cmap) or [0]), LiveSession.status.in_(("scheduled", "live")))
                .order_by(LiveSession.scheduled_at).limit(8).all())
    class_rows = []
    for c in classes:
        ss = by_class.get(c.id, [])
        fs = [facts[u.id] for u in ss]
        scores = [f["score"] for f in fs if f["score"] is not None]
        mine = [a for a in assignments if a.class_id == c.id]
        due = [a for a in mine if a.due_at and _aware(a.due_at) < now]
        expected = len(due) * len(ss)
        handed = sum(f["done"] for f in fs)
        class_rows.append({
            "id": c.id, "name": c.name, "students": len(ss),
            "active7": sum(1 for f in fs if f["last_active"] and datetime.fromisoformat(f["last_active"]) >= week),
            "score": round(sum(scores) / len(scores)) if scores else None,
            "assignments": len(mine), "open": sum(1 for a in mine if not a.closed and (not a.due_at or _aware(a.due_at) >= now)),
            "to_grade": sum(1 for s in to_grade if s.assignment_id in {a.id for a in mine}),
            "completion": round(100 * min(handed, expected) / expected) if expected else None,
            "at_risk": sum(1 for f in fs if f["reasons"]),
        })
    at_risk = []
    for c in classes:
        for u in by_class.get(c.id, []):
            f = facts[u.id]
            if f["reasons"]:
                at_risk.append({**f, "class_id": c.id, "class_name": c.name})
    at_risk.sort(key=lambda r: (-len(r["reasons"]), r["name"].lower()))
    scores = [f["score"] for f in facts.values() if f["score"] is not None]
    deadlines = [{"id": a.id, "title": a.title, "class_name": cmap[a.class_id].name, "due_at": _iso(a.due_at),
                  "handed": 0, "students": len(by_class.get(a.class_id, []))}
                 for a in assignments if a.due_at and now <= _aware(a.due_at) <= now + timedelta(days=7) and not a.closed]
    handed = Counter(s.assignment_id for s in Submission.query.filter(Submission.assignment_id.in_([d["id"] for d in deadlines] or [0]),
                                                                      Submission.status == "submitted"))
    for d in deadlines:
        d["handed"] = handed.get(d["id"], 0)
    return jsonify(
        kpis={"classes": len(classes), "students": len(students),
              "active7": sum(1 for f in facts.values() if f["last_active"] and datetime.fromisoformat(f["last_active"]) >= week),
              "score": round(sum(scores) / len(scores)) if scores else None, "to_grade": len(to_grade),
              "at_risk": len({r["id"] for r in at_risk}), "live": len(sessions)},
        days=[d.isoformat() for d in _days(14)], activity={"events": _series(events, 14), "quizzes": _series(attempts, 14)},
        classes=class_rows, at_risk=at_risk[:30],
        to_grade=[{"id": s.id, "assignment_id": s.assignment_id, "title": amap[s.assignment_id].title,
                   "class_name": cmap[amap[s.assignment_id].class_id].name, "student": _name(s.student), "late": s.late,
                   "submitted_at": _iso(s.submitted_at)} for s in to_grade[:12]],
        deadlines=deadlines,
        live=[{"id": s.id, "class_id": s.class_id, "class_name": cmap[s.class_id].name, "title": s.title, "status": s.status,
               "scheduled_at": _iso(s.scheduled_at)} for s in sessions],
        weak_chapters=_weak_chapters(students),
        rules={"inactive_days": AT_RISK_INACTIVE_DAYS, "score": AT_RISK_SCORE, "missing": AT_RISK_MISSING},
    )


def class_report(me: User, c: Classroom) -> reports.Report:
    classes, by_class, students, assignments, facts = _gather(me, only_class=c)
    fs = [facts[u.id] for u in by_class.get(c.id, [])]
    scores = [f["score"] for f in fs if f["score"] is not None]
    rep = reports.Report(title=f"Rapport de classe · {c.name}", subtitle=f"Professeur : {_name(me)}" + (f" · {c.school}" if getattr(c, "school", "") else ""))
    rep.kpis = [("Élèves", len(fs)), ("Moyenne QCM (30 j)", f"{round(sum(scores) / len(scores))} %" if scores else "—"),
                ("Devoirs", len(assignments)), ("Élèves à suivre", sum(1 for f in fs if f["reasons"]))]
    rep.tables.append(reports.Table(
        "Élèves", ["Élève", "Identifiant", "Dernière activité", "Leçons", "QCM 30 j (%)", "Réponses 30 j", "Devoirs rendus",
                   "Non rendus (échus)", "En retard", "Moyenne devoirs /20", "SVT Points", "À suivre"],
        [[f["name"], f["username"], _local(datetime.fromisoformat(f["last_active"]), "%d/%m/%Y") if f["last_active"] else "", f["lessons"], f["score"], f["answers"], f"{f['done']}/{f['assigned']}",
          f["missing"], f["late"], f["grade"], f["points"], " ; ".join(f["reasons"])] for f in fs],
        note=f"« À suivre » : inactif {AT_RISK_INACTIVE_DAYS} jours, moins de {AT_RISK_SCORE} % aux QCM (5 réponses au moins) ou {AT_RISK_MISSING} devoirs non rendus."))
    subs = defaultdict(list)
    for s in Submission.query.filter(Submission.assignment_id.in_([a.id for a in assignments] or [0]), Submission.status == "submitted"):
        subs[s.assignment_id].append(s)
    rep.tables.append(reports.Table(
        "Devoirs", ["Devoir", "Type", "Date limite", "Rendus", "En retard", "Non rendus", "Moyenne /20"],
        [[a.title, a.kind, _local(a.due_at), len(subs[a.id]),
          sum(1 for s in subs[a.id] if s.late), max(0, len(fs) - len(subs[a.id])),
          round(sum(s.grade for s in subs[a.id] if s.grade is not None) / max(1, sum(1 for s in subs[a.id] if s.grade is not None)), 2)
          if any(s.grade is not None for s in subs[a.id]) else None] for a in assignments]))
    rep.tables.append(reports.Table("Chapitres à revoir", ["Chapitre", "Réussite moyenne (%)", "Élèves concernés"],
                                    [[w["title"], w["average"], w["students"]] for w in _weak_chapters(by_class.get(c.id, []), limit=30)],
                                    note="Réussite aux QCM (dernière réponse à chaque question), chapitres avec 3 réponses ou plus par élève."))
    from .live_class import _minutes
    lives = LiveSession.query.filter_by(class_id=c.id, status="ended").order_by(LiveSession.started_at.desc()).limit(20).all()
    rows = []
    for s in lives:
        pres = _minutes(s)
        present = sum(1 for f in fs if pres.get(f["id"], {}).get("minutes", 0) >= 1)
        rows.append([s.title, _local(s.started_at), present, len(fs),
                     round(sum(pres.get(f["id"], {}).get("minutes", 0) for f in fs) / max(1, present))])
    rep.tables.append(reports.Table("Classes en direct", ["Séance", "Date", "Présents", "Élèves", "Minutes moyennes"], rows))
    return rep


@bp.get("/classes/<int:class_id>/report")
@login_required
def export_class_report(class_id):
    me = current_user()
    _teacher_gate(me)
    c = db.session.get(Classroom, class_id) or abort(404)
    m = ClassMember.query.filter_by(class_id=c.id, user_id=me.id, role="teacher").first()
    if m is None:
        abort(404)
    fmt = request.args.get("format", "pdf")
    if fmt not in ("pdf", "xlsx"):
        return jsonify(error="Format : pdf ou xlsx."), 400
    if not limiter.allow(f"report:{me.id}", 20):
        return jsonify(error="Trop d'exports d'affilée. Patientez une minute."), 429
    rep = class_report(me, c)
    audit("report.class", target_label=c.name, details={"class_id": c.id, "format": fmt})
    db.session.commit()
    return reports.send(rep, fmt, f"rapport-{c.name}-{_local_day().isoformat()}")


# =========================================================================== admin
def _dir_size(path: str) -> int:
    total = 0
    for root, _dirs, files in os.walk(path):
        for f in files:
            try:
                total += os.path.getsize(os.path.join(root, f))
            except OSError:
                pass
    return total


def _admin_data() -> dict:
    now = _now()
    d1, d7, d30 = now - timedelta(days=1), now - timedelta(days=7), now - timedelta(days=30)
    start30 = _day_start(_days(30)[0])
    roles = dict(db.session.query(User.role, func.count()).filter(User.password_hash.isnot(None)).group_by(User.role).all())
    active = {}
    for label, since in (("day", d1), ("week", d7), ("month", d30)):
        ids = {u for (u,) in db.session.query(StudyEvent.user_id).filter(StudyEvent.created_at >= since).distinct()}
        ids |= {u for (u,) in db.session.query(User.id).filter(User.last_login_at >= since)}
        active[label] = len(ids)
    series = {
        "study": _series([r for (r,) in db.session.query(StudyEvent.created_at).filter(StudyEvent.created_at >= start30)], 30),
        "quizzes": _series([r for (r,) in db.session.query(QuizAttempt.created_at).filter(QuizAttempt.created_at >= start30)], 30),
        "messages": _series([r for (r,) in db.session.query(RoomMessage.created_at).filter(RoomMessage.created_at >= start30)], 30),
        "signups": _series([r for (r,) in db.session.query(User.created_at).filter(User.created_at >= start30)], 30),
    }
    content = {
        "chapters": Chapter.query.filter_by(published=True).count(),
        "lessons": Lesson.query.filter_by(published=True).count(), "lessons_draft": Lesson.query.filter_by(published=False).count(),
        "questions": Question.query.filter_by(published=True).count(),
        "questions_unverified": Question.query.filter_by(published=True, verified=False).count(),
        "exercises": Exercise.query.filter_by(published=True).count(),
        "documents": Document.query.filter_by(status="ready").count(), "documents_failed": Document.query.filter_by(status="failed").count(),
        "videos": Video.query.filter_by(status="published").count(), "videos_pending": Video.query.filter_by(status="pending").count(),
        "terms": Term.query.count(),
    }
    teaching = {
        "classes": Classroom.query.filter_by(archived=False).count(),
        "assignments30": Assignment.query.filter(Assignment.created_at >= d30).count(),
        "submissions30": Submission.query.filter(Submission.submitted_at >= d30).count(),
        "live30": LiveSession.query.filter(LiveSession.status == "ended", LiveSession.ended_at >= d30).count(),
        "live_upcoming": LiveSession.query.filter(LiveSession.status.in_(("scheduled", "live"))).count(),
        "calls30": CallSession.query.filter(CallSession.started_at >= d30).count(),
        "points30": int(db.session.query(func.coalesce(func.sum(PointsLedger.amount), 0))
                        .filter(PointsLedger.amount > 0, PointsLedger.created_at >= d30).scalar() or 0),
    }
    top = Counter()
    qmap = {}
    for a in QuizAttempt.query.filter(QuizAttempt.created_at >= d30):
        for d in a.details:
            top[d.get("question_id")] += 1
    if top:
        for qid, cid in db.session.query(Question.id, Question.chapter_id).filter(Question.id.in_([k for k in top if k])):
            qmap[qid] = cid
    per_ch = Counter()
    for qid, n in top.items():
        if qid in qmap:
            per_ch[qmap[qid]] += n
    top_chapters = [{"title": (db.session.get(Chapter, cid).title if db.session.get(Chapter, cid) else "?"), "answers": n}
                    for cid, n in per_ch.most_common(6)]
    sec = dict(db.session.query(SecurityEvent.severity, func.count()).filter(SecurityEvent.created_at >= d7)
               .group_by(SecurityEvent.severity).all())
    security = {"info": sec.get("info", 0), "warning": sec.get("warning", 0), "critical": sec.get("critical", 0),
                "unresolved": SecurityEvent.query.filter(SecurityEvent.resolved.is_(False), SecurityEvent.severity != "info").count(),
                "blocked_users": User.query.filter(User.is_active.is_(False)).count()}
    ai_rows = db.session.query(UsageLog.status, func.count(), func.coalesce(func.sum(UsageLog.prompt_tokens + UsageLog.completion_tokens), 0)) \
        .filter(UsageLog.created_at >= d30).group_by(UsageLog.status).all()
    ai = {"requests": sum(n for _, n, _ in ai_rows), "errors": sum(n for s, n, _ in ai_rows if s == "error"),
          "tokens": int(sum(t for _, _, t in ai_rows))}
    db_path = (current_app.config.get("SQLALCHEMY_DATABASE_URI") or "").replace("sqlite:///", "")
    from ..migrations import LATEST, _current_version
    from ..config import BASE_DIR
    backups = BASE_DIR / "database" / "backups"           # where migrations.backup_if_needed writes
    system = {
        "db_mb": round(os.path.getsize(db_path) / 1e6, 1) if db_path and os.path.exists(db_path) else None,
        "uploads_mb": round(_dir_size(current_app.config["UPLOAD_DIR"]) / 1e6, 1) if os.path.isdir(current_app.config["UPLOAD_DIR"]) else 0,
        "schema": _current_version(), "schema_latest": LATEST, "python": platform.python_version(),
        "backups": len(list(backups.glob("*.db"))) if backups.is_dir() else 0,
        "last_backup": (max((p.stat().st_mtime for p in backups.glob("*.db")), default=None) if backups.is_dir() else None),
    }
    if system["last_backup"]:
        system["last_backup"] = datetime.fromtimestamp(system["last_backup"], timezone.utc).isoformat()
    review = [
        {"label": "Vidéos à vérifier", "count": content["videos_pending"], "link": "/admin/videos"},
        {"label": "Questions publiées non vérifiées par un professeur", "count": content["questions_unverified"], "link": "/admin/bibliotheque"},
        {"label": "Documents en échec d’analyse", "count": content["documents_failed"], "link": "/admin"},
        {"label": "Alertes de sécurité non traitées", "count": security["unresolved"], "link": "/admin/securite"},
    ]
    return {"users": {"roles": roles, "total": sum(roles.values()), "active": active,
                      "new7": User.query.filter(User.created_at >= d7).count()},
            "days": [d.isoformat() for d in _days(30)], "series": series, "content": content, "teaching": teaching,
            "top_chapters": top_chapters, "security": security, "ai": ai, "system": system, "review": review}


@bp.get("/admin/dashboard")
@login_required
def admin_dashboard():
    me = current_user()
    if not has_permission(me, "users.view"):
        abort(403)
    data = _admin_data()
    if not has_permission(me, "security.view"):
        data.pop("security", None)
    if not has_permission(me, "usage.view"):
        data.pop("ai", None)
    return jsonify(data)


ROLE_FR = {"student": "Élèves", "professor": "Professeurs", "admin": "Administrateurs", "super_admin": "Super administrateurs"}


def admin_report(data: dict) -> reports.Report:
    u, c, t, s = data["users"], data["content"], data["teaching"], data.get("system", {})
    rep = reports.Report(title="Centre de contrôle · rapport de la plateforme", subtitle="Chiffres agrégés, sans données personnelles.")
    rep.kpis = [("Comptes", u["total"]), ("Actifs aujourd’hui", u["active"]["day"]), ("Actifs 7 jours", u["active"]["week"]),
                ("Actifs 30 jours", u["active"]["month"]), ("Nouveaux comptes (7 j)", u["new7"]), ("Classes", t["classes"]),
                ("Leçons publiées", c["lessons"]), ("Questions publiées", c["questions"])]
    rep.tables.append(reports.Table("Comptes par rôle", ["Rôle", "Comptes"], [[ROLE_FR.get(k, k), v] for k, v in sorted(u["roles"].items())]))
    rep.tables.append(reports.Table("Activité (30 jours)", ["Jour", "Actions d’étude", "QCM", "Messages", "Inscriptions"],
                                    [[d, data["series"]["study"][i], data["series"]["quizzes"][i], data["series"]["messages"][i],
                                      data["series"]["signups"][i]] for i, d in enumerate(data["days"])]))
    labels = {"chapters": "Chapitres publiés", "lessons": "Leçons publiées", "lessons_draft": "Leçons en brouillon",
              "questions": "Questions publiées", "questions_unverified": "dont non vérifiées", "exercises": "Exercices publiés",
              "documents": "Documents prêts", "documents_failed": "Documents en échec", "videos": "Vidéos publiées",
              "videos_pending": "Vidéos à vérifier", "terms": "Termes du dictionnaire"}
    rep.tables.append(reports.Table("Contenu", ["Élément", "Nombre"], [[labels[k], v] for k, v in c.items()]))
    tl = {"classes": "Classes actives", "assignments30": "Devoirs créés (30 j)", "submissions30": "Copies rendues (30 j)",
          "live30": "Classes en direct terminées (30 j)", "live_upcoming": "Classes en direct prévues", "calls30": "Appels (30 j)",
          "points30": "SVT Points gagnés (30 j)"}
    rep.tables.append(reports.Table("Enseignement", ["Indicateur", "Valeur"], [[tl[k], v] for k, v in t.items()]))
    rep.tables.append(reports.Table("Chapitres travaillés (30 j)", ["Chapitre", "Réponses aux QCM"],
                                    [[x["title"], x["answers"]] for x in data["top_chapters"]]))
    if "security" in data:
        sec = data["security"]
        rep.tables.append(reports.Table("Sécurité (7 jours)", ["Indicateur", "Valeur"],
                                        [["Événements info", sec["info"]], ["Avertissements", sec["warning"]], ["Critiques", sec["critical"]],
                                         ["Alertes non traitées", sec["unresolved"]], ["Comptes bloqués", sec["blocked_users"]]]))
    if "ai" in data:
        rep.tables.append(reports.Table("Assistant IA (30 jours)", ["Indicateur", "Valeur"],
                                        [["Requêtes", data["ai"]["requests"]], ["Erreurs", data["ai"]["errors"]], ["Jetons", data["ai"]["tokens"]]]))
    rep.tables.append(reports.Table("Système", ["Indicateur", "Valeur"],
                                    [["Base de données (Mo)", s.get("db_mb")], ["Fichiers envoyés (Mo)", s.get("uploads_mb")],
                                     ["Schéma", f"v{s.get('schema')} / v{s.get('schema_latest')}"], ["Sauvegardes", s.get("backups")],
                                     ["Dernière sauvegarde", (s.get("last_backup") or "")[:16].replace("T", " ")], ["Python", s.get("python")]]))
    return rep


@bp.get("/admin/report")
@login_required
def export_admin_report():
    me = current_user()
    if not has_permission(me, "users.view"):
        abort(403)
    fmt = request.args.get("format", "pdf")
    if fmt not in ("pdf", "xlsx"):
        return jsonify(error="Format : pdf ou xlsx."), 400
    if not limiter.allow(f"report:{me.id}", 20):
        return jsonify(error="Trop d'exports d'affilée. Patientez une minute."), 429
    data = _admin_data()
    if not has_permission(me, "security.view"):
        data.pop("security", None)
    if not has_permission(me, "usage.view"):
        data.pop("ai", None)
    audit("report.admin", target_label="plateforme", details={"format": fmt})
    db.session.commit()
    return reports.send(admin_report(data), fmt, f"svt-ai-rapport-{_local_day().isoformat()}")
