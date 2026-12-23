"""v10 — Mon bilan : rapport de la semaine, points à travailler, auto-évaluation, export de mes données.

Read-only views over tables that already exist (StudyEvent, QuizAttempt, LessonProgress, PointsLedger,
SciItem…). Every query is filtered on the signed-in user: a student only ever sees their own data.
"""
import json
from datetime import datetime, timedelta, timezone

from flask import Blueprint, Response, jsonify, request
from sqlalchemy import func

from ..extensions import db
from ..models import (Chapter, FlashcardState, LessonProgress, Note, PlanItem, PointsLedger, QuizAttempt, SciItem,
                      StudyEvent, UserBadge)
from ..security import audit, current_user, login_required
from .learn import _chapter_mastery

bp = Blueprint("me", __name__, url_prefix="/api/me")


def _window(user, start, end) -> dict:
    """Activity of `user` between start (inclusive) and end (exclusive)."""
    def between(col):
        return (col >= start) & (col < end)
    ev = dict(db.session.query(StudyEvent.kind, func.count()).filter(StudyEvent.user_id == user.id, between(StudyEvent.created_at))
              .group_by(StudyEvent.kind).all())
    days = {d for (d,) in db.session.query(func.date(StudyEvent.created_at))
            .filter(StudyEvent.user_id == user.id, between(StudyEvent.created_at)).distinct()}
    attempts = QuizAttempt.query.filter(QuizAttempt.user_id == user.id, between(QuizAttempt.created_at)).all()
    scored = [100 * a.score / a.total for a in attempts if a.total]
    return {
        "active_days": len(days),
        "lessons": LessonProgress.query.filter(LessonProgress.user_id == user.id, between(LessonProgress.completed_at)).count(),
        "quizzes": len(attempts),
        "quiz_average": round(sum(scored) / len(scored)) if scored else None,
        "questions": sum(a.total for a in attempts),
        "exercises": ev.get("exercise", 0),
        "reasoning_ok": ev.get("reasoning_ok", 0),
        "flashcards": ev.get("flashcard", 0),
        "study_minutes": round(sum(a.duration_s for a in attempts) / 60),
        "points": int(db.session.query(func.coalesce(func.sum(PointsLedger.amount), 0))
                      .filter(PointsLedger.user_id == user.id, between(PointsLedger.created_at)).scalar() or 0),
    }


@bp.get("/weekly")
@login_required
def weekly():
    user = current_user()
    try:
        back = max(0, min(int(request.args.get("weeks_ago", 0)), 52))
    except ValueError:
        back = 0
    end = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0) + timedelta(days=1) - timedelta(weeks=back)
    start = end - timedelta(days=7)
    this, prev = _window(user, start, end), _window(user, start - timedelta(days=7), start)

    mastery = _chapter_mastery(user)
    selfcheck = {i.chapter_id: json.loads(i.data_json or "{}").get("level") for i in
                 SciItem.query.filter_by(user_id=user.id, kind="selfcheck").all()}
    chapters = []
    for c in Chapter.query.filter_by(published=True).order_by(Chapter.position).all():
        m = mastery.get(c.id)
        chapters.append({"id": c.id, "title": c.title, "mastery": m["percent"] if m else None,
                         "answered": m["answered"] if m else 0, "self": selfcheck.get(c.id)})
    # À travailler : maîtrise < 60 % (avec au moins 3 questions) ou auto-évaluation « pas compris / fragile ».
    weak = [c for c in chapters if (c["mastery"] is not None and c["answered"] >= 3 and c["mastery"] < 60) or (c["self"] in (1, 2))]
    weak.sort(key=lambda c: (c["mastery"] if c["mastery"] is not None else 100, c["self"] or 5))
    # Écart entre ce que l'élève pense et ce que montrent ses QCM (utile pour la discussion avec le professeur).
    gaps = [c for c in chapters if c["self"] and c["mastery"] is not None and c["answered"] >= 3
            and ((c["self"] >= 3 and c["mastery"] < 50) or (c["self"] <= 2 and c["mastery"] >= 80))]
    return jsonify(start=start.date().isoformat(), end=(end - timedelta(days=1)).date().isoformat(), weeks_ago=back,
                   this_week=this, last_week=prev, chapters=chapters, weak=weak[:6], gaps=gaps[:6],
                   badges=UserBadge.query.filter_by(user_id=user.id).count())


@bp.put("/selfcheck/<int:chapter_id>")
@login_required
def selfcheck(chapter_id):
    """Auto-évaluation d'un chapitre : 1 pas compris · 2 fragile · 3 compris · 4 je sais l'expliquer (0 = effacer)."""
    user = current_user()
    chapter = Chapter.query.filter_by(id=chapter_id, published=True).first_or_404()
    try:
        level = int((request.get_json(silent=True) or {}).get("level"))
    except (TypeError, ValueError):
        return jsonify(error="Niveau invalide."), 400
    if level not in (0, 1, 2, 3, 4):
        return jsonify(error="Niveau invalide."), 400
    item = SciItem.query.filter_by(user_id=user.id, kind="selfcheck", chapter_id=chapter.id).first()
    if level == 0:
        if item:
            db.session.delete(item)
    else:
        if item is None:
            item = SciItem(user_id=user.id, kind="selfcheck", chapter_id=chapter.id, title=chapter.title[:200])
            db.session.add(item)
        item.data_json = json.dumps({"level": level, "at": datetime.now(timezone.utc).isoformat()})
    db.session.commit()
    return jsonify(ok=True, level=level or None)


@bp.get("/export")
@login_required
def export():
    """Mes données d'apprentissage (JSON) : profil, progression, notes, travaux, points. Sans mot de passe ni jeton."""
    user = current_user()
    iso = lambda d: d.isoformat() if d else None   # noqa: E731
    data = {
        "format": "svt-ai-learning-record", "version": 1, "exported_at": datetime.now(timezone.utc).isoformat(),
        "profile": {k: v for k, v in user.to_dict().items() if k in ("username", "full_name", "role", "level", "class_name", "school")},
        "lessons_completed": [{"lesson_id": p.lesson_id, "at": iso(p.completed_at)} for p in LessonProgress.query.filter_by(user_id=user.id)],
        "quizzes": [{"chapter_id": a.chapter_id, "mode": a.mode, "score": a.score, "total": a.total, "at": iso(a.created_at)}
                    for a in QuizAttempt.query.filter_by(user_id=user.id).order_by(QuizAttempt.created_at)],
        "flashcards": [{"term_id": f.term_id, "box": f.box, "reviews": f.reviews} for f in FlashcardState.query.filter_by(user_id=user.id)],
        "notes": [{"title": n.title, "body": n.body, "chapter_id": n.chapter_id} for n in Note.query.filter_by(user_id=user.id)],
        "plan": [{"day": iso(p.day), "kind": p.kind, "title": p.title, "done": p.done} for p in PlanItem.query.filter_by(user_id=user.id)],
        "saved_work": [{"kind": s.kind, "title": s.title, "chapter_id": s.chapter_id, "data": s.data_json if len(s.data_json or "") < 20000 else "(trop volumineux)"}
                       for s in SciItem.query.filter_by(user_id=user.id)],
        "activity": [{"kind": e.kind, "ref_id": e.ref_id, "at": iso(e.created_at)} for e in StudyEvent.query.filter_by(user_id=user.id).order_by(StudyEvent.created_at)],
        "points": [{"amount": p.amount, "kind": p.kind, "ref": p.ref, "at": iso(p.created_at)} for p in PointsLedger.query.filter_by(user_id=user.id)],
        "badges": [{"badge": b.badge, "at": iso(b.earned_at)} for b in UserBadge.query.filter_by(user_id=user.id)],
    }
    audit("me.export", target_label=user.username)
    db.session.commit()
    name = f"svt-ai-mes-donnees-{user.username}-{datetime.now().strftime('%Y%m%d')}.json"
    return Response(json.dumps(data, ensure_ascii=False, indent=1), mimetype="application/json",
                    headers={"Content-Disposition": f'attachment; filename="{name}"', "Cache-Control": "no-store"})
