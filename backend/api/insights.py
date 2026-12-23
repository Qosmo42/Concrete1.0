"""v10.3: pedagogical analytics (aggregated, no personal data) and progress certificates."""
import secrets
from collections import defaultdict
from datetime import datetime, timedelta, timezone

from flask import Blueprint, jsonify, request

from ..extensions import db
from ..models import Certificate, Chapter, Exercise, Lesson, Question, QuizAttempt, StudyEvent, User
from ..security import audit, current_user, login_required, permission_required, rate_limited
from .learn import _chapter_mastery

bp = Blueprint("insights", __name__, url_prefix="/api")

CERT_THRESHOLD = 70      # % of correct (last) answers in the chapter
CERT_MIN_ANSWERS = 10    # questions of the chapter answered at least once
MIN_QUESTION_ANSWERS = 5
CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"


# =========================================================================== analytics
@bp.get("/admin/analytics")
@permission_required("users.view")
def analytics():
    now = datetime.now(timezone.utc)
    days = request.args.get("days", 30, type=int)
    days = days if days in (7, 30, 90, 365) else 30
    since = now - timedelta(days=days)
    chapters = {c.id: c for c in Chapter.query.all()}
    students = [uid for (uid,) in User.query.filter_by(role="student", is_active=True).with_entities(User.id)]

    # Students' answers in the window, read once.
    answers = [(a.user_id, d) for a in QuizAttempt.query.filter(QuizAttempt.created_at >= since,
                                                                 QuizAttempt.user_id.in_(students or [0]))
               for d in a.details]
    q_stats = defaultdict(lambda: [0, 0])                  # question_id -> [correct, answered]
    for _, d in answers:
        q_stats[d["question_id"]][1] += 1
        q_stats[d["question_id"]][0] += int(bool(d["correct"]))
    q_rows = {q.id: q for q in Question.query.filter(Question.id.in_(list(q_stats) or [0]))}
    per_student_chapter = defaultdict(lambda: defaultdict(lambda: [0, 0]))
    for uid, d in answers:
        if (q := q_rows.get(d["question_id"])):
            cell = per_student_chapter[q.chapter_id][uid]
            cell[1] += 1
            cell[0] += int(bool(d["correct"]))

    chapter_rows = []
    for cid, c in sorted(chapters.items(), key=lambda kv: (kv[1].domain, kv[1].position)):
        studs = per_student_chapter.get(cid, {})
        answered = sum(v[1] for v in studs.values())
        rate = round(100 * sum(v[0] for v in studs.values()) / answered) if answered else None
        chapter_rows.append({
            "id": cid, "title": c.title, "published": c.published, "students": len(studs), "answers": answered, "success": rate,
            "lessons": Lesson.query.filter_by(chapter_id=cid, published=True).count(),
            "lessons_verified": Lesson.query.filter_by(chapter_id=cid, published=True, verified=True).count(),
            "questions": Question.query.filter_by(chapter_id=cid, published=True).count(),
            "exercises": Exercise.query.filter_by(chapter_id=cid, published=True).count(),
        })

    hardest = []
    for qid, (ok, n) in q_stats.items():
        q = q_rows.get(qid)
        if q and n >= MIN_QUESTION_ANSWERS and ok / n < 0.6:     # only the ones most students miss
            hardest.append({"id": qid, "prompt": q.prompt[:220], "chapter": chapters[q.chapter_id].title if q.chapter_id in chapters else "—",
                            "answers": n, "success": round(100 * ok / n), "verified": bool(getattr(q, "verified", False))})
    hardest.sort(key=lambda r: (r["success"], -r["answers"]))

    # Engagement of active student accounts (counts only).
    last_seen = dict(db.session.query(StudyEvent.user_id, db.func.max(StudyEvent.created_at))
                     .filter(StudyEvent.user_id.in_(students or [0])).group_by(StudyEvent.user_id).all())

    def _aware(dt):
        return dt if dt is None or dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    buckets = {"week": 0, "month": 0, "inactive": 0, "never": 0}
    for uid in students:
        seen = _aware(last_seen.get(uid))
        if seen is None:
            buckets["never"] += 1
        elif seen >= now - timedelta(days=7):
            buckets["week"] += 1
        elif seen >= now - timedelta(days=30):
            buckets["month"] += 1
        else:
            buckets["inactive"] += 1

    kinds = dict(db.session.query(StudyEvent.kind, db.func.count(StudyEvent.id))
                 .filter(StudyEvent.created_at >= since, StudyEvent.user_id.in_(students or [0])).group_by(StudyEvent.kind).all())
    gaps = [c for c in chapter_rows if c["published"] and (c["lessons"] == 0 or c["questions"] < 5 or c["exercises"] == 0)]
    return jsonify(days=days, students=len(students), engagement=buckets, activity=kinds,
                   chapters=chapter_rows, hardest=hardest[:10], gaps=gaps,
                   certificates=Certificate.query.filter_by(revoked=False).count(),
                   thresholds={"question_answers": MIN_QUESTION_ANSWERS})


# =========================================================================== certificates
def _cert(c: Certificate, public=False):
    d = {"code": c.code, "title": c.title, "mastery": c.mastery, "answered": c.answered,
         "created_at": c.created_at.isoformat(), "revoked": c.revoked,
         "name": c.user.full_name or c.user.username if c.user else "—"}
    if not public:
        d["chapter_id"] = c.chapter_id
    return d


def _new_code() -> str:
    while True:
        code = "".join(secrets.choice(CODE_ALPHABET) for _ in range(10))
        if not Certificate.query.filter_by(code=code).first():
            return code


@bp.get("/certificates")
@login_required
def my_certificates():
    me = current_user()
    mastery = _chapter_mastery(me)
    have = {c.chapter_id: c for c in Certificate.query.filter_by(user_id=me.id).all()}
    rows = []
    for c in Chapter.query.filter_by(published=True).order_by(Chapter.domain, Chapter.position):
        m = mastery.get(c.id) or {"percent": 0, "answered": 0}
        rows.append({"chapter_id": c.id, "title": c.title, "mastery": m["percent"], "answered": m["answered"],
                     "eligible": m["percent"] >= CERT_THRESHOLD and m["answered"] >= CERT_MIN_ANSWERS,
                     "certificate": _cert(have[c.id]) if c.id in have else None})
    return jsonify(chapters=rows, threshold=CERT_THRESHOLD, min_answers=CERT_MIN_ANSWERS)


@bp.post("/certificates")
@login_required
@rate_limited("certificate", default=10)
def issue_certificate():
    me = current_user()
    cid = (request.get_json(silent=True) or {}).get("chapter_id")
    chapter = db.session.get(Chapter, int(cid)) if str(cid).isdigit() else None
    if not chapter or not chapter.published:
        return jsonify(error="Chapitre introuvable."), 404
    existing = Certificate.query.filter_by(user_id=me.id, chapter_id=chapter.id).first()
    if existing and not existing.revoked:
        return jsonify(certificate=_cert(existing))
    m = _chapter_mastery(me).get(chapter.id) or {"percent": 0, "answered": 0}
    if m["percent"] < CERT_THRESHOLD or m["answered"] < CERT_MIN_ANSWERS:
        return jsonify(error=f"Pas encore : il faut au moins {CERT_MIN_ANSWERS} questions du chapitre et {CERT_THRESHOLD} % de réussite "
                             f"(vous : {m['answered']} questions, {m['percent']} %)."), 400
    if existing:                      # revoked earlier: re-issue with a new code
        db.session.delete(existing)
        db.session.flush()
    cert = Certificate(code=_new_code(), user_id=me.id, chapter_id=chapter.id, title=chapter.title,
                       mastery=m["percent"], answered=m["answered"])
    db.session.add(cert)
    db.session.commit()
    return jsonify(certificate=_cert(cert)), 201


@bp.get("/certificates/verify/<code>")
@rate_limited("certificate_verify", default=30)
def verify_certificate(code):
    c = Certificate.query.filter_by(code=str(code).upper()[:16]).first()
    if not c:
        return jsonify(valid=False, error="Aucune attestation ne porte ce code."), 404
    return jsonify(valid=not c.revoked, certificate=_cert(c, public=True))


@bp.post("/admin/certificates/<code>/revoke")
@permission_required("users.manage")
def revoke_certificate(code):
    c = Certificate.query.filter_by(code=str(code).upper()[:16]).first_or_404()
    c.revoked = True
    audit("certificate.revoke", target_label=f"{c.code} · {c.title}")
    db.session.commit()
    return jsonify(ok=True)
