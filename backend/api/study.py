"""Student study tools: private notebook, revision calendar, today's agenda, BAC archive.

Privacy: notes and plan items are strictly per user. Every query filters on the current
user's id and other users' items answer 404 (not 403), so their existence is not revealed.
"""
import json
from datetime import date, datetime, timedelta, timezone
from urllib.parse import urlparse

from flask import Blueprint, current_app, jsonify, request

from ..extensions import db
from ..models import (BacExam, Chapter, ExamAttempt, FlashcardState, Note, PlanItem, QuizAttempt, StudyPlan, Unit, utcnow)
from ..security import current_user, login_required
from .learn import _chapter_mastery, daily_question_ids

bp = Blueprint("study", __name__, url_prefix="/api")
MAX_NOTE = 50_000
MAX_NOTES = 500


def _json():
    return request.get_json(silent=True) or {}


def _day(value):
    try:
        return date.fromisoformat(str(value))
    except (TypeError, ValueError):
        return None


def _chapter_or_none(value):
    if value in (None, "", 0):
        return None
    chapter = db.session.get(Chapter, int(value)) if str(value).isdigit() else None
    if not chapter:
        raise ValueError("Chapitre introuvable.")
    return chapter.id


# --------------------------------------------------------------------------- notebook
@bp.get("/notes")
@login_required
def list_notes():
    user = current_user()
    query = Note.query.filter_by(user_id=user.id)
    if (cid := request.args.get("chapter_id", type=int)):
        query = query.filter_by(chapter_id=cid)
    elif (slug := request.args.get("subject")):     # v12: one subject's notes + the notes tied to no chapter
        from ..services import subjects as subj
        ids = subj.chapter_ids(slug) or [-1]
        query = query.filter((Note.chapter_id.in_(ids)) | (Note.chapter_id.is_(None)))
    notes = query.order_by(Note.pinned.desc(), Note.updated_at.desc()).all()
    if (q := request.args.get("q", "").strip().lower()):
        notes = [n for n in notes if q in f"{n.title} {n.body}".lower()]
    return jsonify(notes=[n.to_dict() for n in notes])


def _fill_note(note, data):
    if "title" in data:
        note.title = str(data.get("title") or "").strip()[:255]
    if "body" in data:
        body = str(data.get("body") or "")
        if len(body) > MAX_NOTE:
            return "Note trop longue (50 000 caractères maximum)."
        note.body = body
    if "pinned" in data:
        note.pinned = bool(data["pinned"])
    if "chapter_id" in data:
        try:
            note.chapter_id = _chapter_or_none(data["chapter_id"])
        except ValueError as exc:
            return str(exc)
    if not note.title.strip() and not note.body.strip():
        return "La note est vide."
    return None


@bp.post("/notes")
@login_required
def create_note():
    user = current_user()
    if Note.query.filter_by(user_id=user.id).count() >= MAX_NOTES:
        return jsonify(error="Nombre maximum de notes atteint."), 400
    note = Note(user_id=user.id)
    if (err := _fill_note(note, _json())):
        return jsonify(error=err), 400
    db.session.add(note)
    db.session.commit()
    return jsonify(note=note.to_dict()), 201


def _own_note(note_id):
    return Note.query.filter_by(id=note_id, user_id=current_user().id).first_or_404()


@bp.patch("/notes/<int:note_id>")
@login_required
def update_note(note_id):
    note = _own_note(note_id)
    if (err := _fill_note(note, _json())):
        return jsonify(error=err), 400
    db.session.commit()
    return jsonify(note=note.to_dict())


@bp.delete("/notes/<int:note_id>")
@login_required
def delete_note(note_id):
    note = _own_note(note_id)
    db.session.delete(note)
    db.session.commit()
    return jsonify(ok=True)


# --------------------------------------------------------------------------- calendar
def _plan(user):
    plan = StudyPlan.query.filter_by(user_id=user.id).first()
    if not plan:
        plan = StudyPlan(user_id=user.id)
        db.session.add(plan)
        db.session.flush()
    return plan


@bp.get("/plan")
@login_required
def get_plan():
    user = current_user()
    start = _day(request.args.get("from")) or date.today() - timedelta(days=date.today().weekday())
    end = _day(request.args.get("to")) or start + timedelta(days=6)
    if end < start or (end - start).days > 62:
        return jsonify(error="Période invalide."), 400
    plan = StudyPlan.query.filter_by(user_id=user.id).first()
    items = (PlanItem.query.filter_by(user_id=user.id).filter(PlanItem.day >= start, PlanItem.day <= end)
             .order_by(PlanItem.day, PlanItem.id).all())
    return jsonify(items=[i.to_dict() for i in items], bac_date=plan.bac_date.isoformat() if plan and plan.bac_date else None,
                   days_per_week=plan.days_per_week if plan else 5, start=start.isoformat(), end=end.isoformat())


@bp.put("/plan/settings")
@login_required
def plan_settings():
    data = _json()
    plan = _plan(current_user())
    if "bac_date" in data:
        bac = _day(data["bac_date"]) if data["bac_date"] else None
        if data["bac_date"] and (not bac or bac <= date.today() or bac > date.today() + timedelta(days=400)):
            return jsonify(error="Date du BAC invalide (dans le futur, moins de 400 jours)."), 400
        plan.bac_date = bac
    if "days_per_week" in data:
        plan.days_per_week = min(7, max(1, int(data.get("days_per_week") or 5)))
    db.session.commit()
    return jsonify(bac_date=plan.bac_date.isoformat() if plan.bac_date else None, days_per_week=plan.days_per_week)


def _fill_item(item, data):
    if "day" in data:
        if not (d := _day(data["day"])):
            return "Date invalide."
        item.day = d
    if "kind" in data:
        if data["kind"] not in PlanItem.KINDS:
            return "Type de tâche invalide."
        item.kind = data["kind"]
    if "title" in data:
        item.title = str(data.get("title") or "").strip()[:255]
    if "done" in data:
        item.done = bool(data["done"])
    if "chapter_id" in data:
        try:
            item.chapter_id = _chapter_or_none(data["chapter_id"])
        except ValueError as exc:
            return str(exc)
    if not item.title and not item.chapter_id:
        return "Indiquez un chapitre ou un intitulé."
    return None


@bp.post("/plan/items")
@login_required
def create_item():
    item = PlanItem(user_id=current_user().id, day=date.today())
    if (err := _fill_item(item, _json())):
        return jsonify(error=err), 400
    db.session.add(item)
    db.session.commit()
    return jsonify(item=item.to_dict()), 201


@bp.patch("/plan/items/<int:item_id>")
@login_required
def update_item(item_id):
    item = PlanItem.query.filter_by(id=item_id, user_id=current_user().id).first_or_404()
    if (err := _fill_item(item, _json())):
        return jsonify(error=err), 400
    db.session.commit()
    return jsonify(item=item.to_dict())


@bp.delete("/plan/items/<int:item_id>")
@login_required
def delete_item(item_id):
    item = PlanItem.query.filter_by(id=item_id, user_id=current_user().id).first_or_404()
    db.session.delete(item)
    db.session.commit()
    return jsonify(ok=True)


def chapter_priorities(user, subjects_wanted=None):
    """Programme chapters ordered by (unit exam weight per chapter) × (how much work is left),
    where work left comes from the student's own quiz results. A study order, not a prediction.
    v12: only the chapters of the student's subjects (their branch's, or the ones asked for)."""
    from ..services import subjects as subj
    from ..models import Subject
    branch = user.branch or None
    br = subj.branch(branch) if branch else None
    slugs = [s.slug for s in Subject.query.filter_by(active=True)]
    if br:
        slugs = [x for x in slugs if x in br.subjects.split(",")]
    if subjects_wanted:
        slugs = [x for x in slugs if x in subjects_wanted] or slugs
    allowed = set()
    for slug in slugs:
        allowed |= set(subj.chapter_ids(slug, branch) or [])
    if not slugs:                       # no subject catalogue yet (pre-v11 database): whole programme, as before
        allowed = None
    mastery = _chapter_mastery(user)
    rows = []
    for unit in Unit.query.filter_by(published=True).order_by(Unit.position):
        chapters = [c for c in unit.chapters if c.published and (allowed is None or c.id in allowed)]
        for c in chapters:
            share = (unit.exam_weight or 10) / max(1, len(chapters))
            m = mastery.get(c.id)
            need = 1.2 if m is None else 1.5 - m["percent"] / 100
            rows.append((share * need, c))
    return [c for _, c in sorted(rows, key=lambda r: -r[0])]


@bp.post("/plan/generate")
@login_required
def generate_plan():
    """Fill the empty study days between today and the BAC date. Never touches existing items."""
    user = current_user()
    plan = _plan(user)
    if not plan.bac_date or plan.bac_date <= date.today():
        return jsonify(error="Indiquez d'abord la date de votre BAC."), 400
    taken = {d for (d,) in db.session.query(PlanItem.day).filter(PlanItem.user_id == user.id, PlanItem.day >= date.today())}
    wanted = (request.get_json(silent=True) or {}).get("subjects")
    order = chapter_priorities(user, wanted if isinstance(wanted, list) else None)
    if not order:
        return jsonify(error="Aucun chapitre publié."), 400
    days, d = [], date.today()
    while d < plan.bac_date:
        if d.weekday() < plan.days_per_week and d not in taken:
            days.append(d)
        d += timedelta(days=1)
    final_week = [x for x in days if (plan.bac_date - x).days <= 7]
    study = [x for x in days if x not in final_week]
    created = 0
    tasks = []
    for c in order:                                  # first pass: learn, then practise each chapter
        tasks.append([("cours", c, "Revoir le cours"), ("fiche", c, "Fiche de révision")])
        tasks.append([("qcm", c, "QCM du chapitre"), ("exercice", c, "Un exercice corrigé")])
    i = 0
    for x in study:
        if i < len(tasks):
            group = tasks[i]
        else:                                        # then keep cycling with practice on weakest chapters
            c = order[(i - len(tasks)) % len(order)]
            group = [("qcm", c, "QCM de révision"), ("flashcards", None, "Flashcards du jour")]
        for kind, c, title in group:
            db.session.add(PlanItem(user_id=user.id, day=x, kind=kind, chapter_id=c.id if c else None, title=title, auto=True))
            created += 1
        i += 1
    for x in final_week:
        db.session.add(PlanItem(user_id=user.id, day=x, kind="qcm", title="Examen blanc chronométré (mode examen)", auto=True))
        created += 1
    db.session.commit()
    return jsonify(created=created, days=len(days))


# --------------------------------------------------------------------------- today
@bp.get("/today")
@login_required
def today():
    user = current_user()
    t = date.today()
    items = PlanItem.query.filter_by(user_id=user.id, day=t).order_by(PlanItem.id).all()
    overdue = PlanItem.query.filter(PlanItem.user_id == user.id, PlanItem.day < t, PlanItem.done.is_(False)).count()
    due_cards = FlashcardState.query.filter(FlashcardState.user_id == user.id, FlashcardState.due_at <= utcnow()).count()
    start = datetime.combine(t, datetime.min.time(), tzinfo=timezone.utc)
    daily = (QuizAttempt.query.filter(QuizAttempt.user_id == user.id, QuizAttempt.mode == "daily",
                                      QuizAttempt.created_at >= start).order_by(QuizAttempt.created_at).first())
    days = {a.created_at.date() for a in QuizAttempt.query.filter_by(user_id=user.id, mode="daily")}
    streak, d = 0, t if t in days else t - timedelta(days=1)
    while d in days:
        streak += 1
        d -= timedelta(days=1)
    plan = StudyPlan.query.filter_by(user_id=user.id).first()
    return jsonify(items=[i.to_dict() for i in items], overdue=overdue, due_flashcards=due_cards,
                   daily={"done": bool(daily), "score": daily.score if daily else None,
                          "total": daily.total if daily else len(daily_question_ids(t)), "streak": streak},
                   bac_days_left=(plan.bac_date - t).days if plan and plan.bac_date else None)


# --------------------------------------------------------------------------- BAC archive
def official_domain_ok(url: str) -> bool:
    host = (urlparse(url).hostname or "").lower()
    return urlparse(url).scheme == "https" and any(
        host == d or host.endswith("." + d) for d in current_app.config.get("BAC_OFFICIAL_DOMAINS", []))


@bp.get("/bac-exams")
def bac_exams():
    query = BacExam.query.filter_by(published=True)
    if (year := request.args.get("year", type=int)):
        query = query.filter_by(year=year)
    if request.args.get("official") == "1":
        query = query.filter_by(official=True)
    if (slug := request.args.get("subject")):          # v11
        query = query.filter_by(subject_slug=slug)
    if (br := request.args.get("branch")):
        query = query.filter(BacExam.branch.in_((br, "")))
    if (kind := request.args.get("exam_type")) in BacExam.EXAM_TYPES:     # v12
        query = query.filter_by(exam_type=kind)
    if (sess := request.args.get("session")) in BacExam.SESSIONS:
        query = query.filter_by(session=sess)
    exams = query.order_by(BacExam.year.desc(), BacExam.session).all()
    if (cid := request.args.get("chapter_id", type=int)):
        exams = [e for e in exams if cid in e.chapter_ids()]
    years_q = db.session.query(BacExam.year).filter_by(published=True)
    if slug:
        years_q = years_q.filter_by(subject_slug=slug)
    years = sorted({y for (y,) in years_q}, reverse=True)
    me = current_user()
    mine = {}
    if me is not None and exams:
        for a in ExamAttempt.query.filter(ExamAttempt.user_id == me.id, ExamAttempt.exam_id.in_([e.id for e in exams])):
            best = mine.get(a.exam_id)
            if best is None or (a.status == "submitted" and (best["status"] != "submitted" or (a.score or 0) > (best["score"] or 0))):
                mine[a.exam_id] = {"status": a.status, "score": a.score, "max_score": a.max_score, "attempt_id": a.id}
    return jsonify(exams=[e.to_dict() | {"my_attempt": mine.get(e.id)} for e in exams], years=years,
                   exam_types=list(BacExam.EXAM_TYPES), sessions=list(BacExam.SESSIONS),
                   official_domains=current_app.config.get("BAC_OFFICIAL_DOMAINS", []))


# --------------------------------------------------------------------------- v12 exam room
def _attempt_or_404(attempt_id):
    me = current_user()
    a = db.session.get(ExamAttempt, attempt_id)
    if a is None or a.user_id != me.id:          # attempts are private to the student
        return None, (jsonify(error="Copie introuvable."), 404)
    return a, None


def _clean_answers(raw, exam) -> dict:
    if not isinstance(raw, dict):
        return {}
    n = max(1, len(exam.parts()))
    out = {}
    for k, v in raw.items():
        if str(k).isdigit() and int(k) < n:
            out[str(int(k))] = str(v or "")[:20000]
    return out


@bp.get("/bac-exams/<int:exam_id>")
def bac_exam_detail(exam_id):
    exam = BacExam.query.filter_by(id=exam_id, published=True).first()
    if exam is None:
        return jsonify(error="Sujet introuvable."), 404
    me = current_user()
    attempts = [a.to_dict(with_answers=False) for a in
                ExamAttempt.query.filter_by(user_id=me.id, exam_id=exam.id).order_by(ExamAttempt.id.desc())] if me else []
    return jsonify(exam=exam.to_dict(), attempts=attempts)


@bp.post("/bac-exams/<int:exam_id>/attempts")
@login_required
def start_attempt(exam_id):
    """Start the exam (or resume the attempt in progress)."""
    me = current_user()
    exam = BacExam.query.filter_by(id=exam_id, published=True).first()
    if exam is None:
        return jsonify(error="Sujet introuvable."), 404
    from ..models import ExamPaper
    has_paper = ExamPaper.query.filter_by(bac_exam_id=exam.id, status="published").first() is not None   # v13
    if not has_paper and (exam.subject_document is None or not exam.subject_document.published
                          or exam.subject_document.status != "ready"):
        return jsonify(error="Le sujet de cet examen n'est pas hébergé sur Ilmova : consultez la source indiquée."), 400
    a = ExamAttempt.query.filter_by(user_id=me.id, exam_id=exam.id, status="in_progress").first()
    created = a is None
    if created:
        a = ExamAttempt(user_id=me.id, exam_id=exam.id,
                        max_score=sum(p["points"] or 0 for p in exam.parts()) or 20.0)
        db.session.add(a)
        db.session.commit()
    return jsonify(attempt=a.to_dict(), exam=exam.to_dict()), 201 if created else 200


@bp.get("/exam-attempts")
@login_required
def my_attempts():
    """My exam history and statistics (optionally for one subject)."""
    me = current_user()
    q = ExamAttempt.query.filter_by(user_id=me.id).join(BacExam, BacExam.id == ExamAttempt.exam_id)
    if (slug := request.args.get("subject")):
        q = q.filter(BacExam.subject_slug == slug)
    rows = q.order_by(ExamAttempt.id.desc()).limit(100).all()
    done = [a for a in rows if a.status == "submitted"]
    scored = [a for a in done if a.score is not None and a.max_score]
    by_subject = {}
    for a in scored:
        s = by_subject.setdefault(a.exam.subject_slug, {"count": 0, "percent_sum": 0})
        s["count"] += 1
        s["percent_sum"] += 100 * a.score / a.max_score
    return jsonify(attempts=[a.to_dict(with_answers=False) for a in rows],
                   stats={"submitted": len(done), "scored": len(scored),
                          "average_percent": round(sum(100 * a.score / a.max_score for a in scored) / len(scored)) if scored else None,
                          "total_minutes": round(sum(a.duration_s for a in done) / 60),
                          "by_subject": {k: {"count": v["count"], "average_percent": round(v["percent_sum"] / v["count"])}
                                         for k, v in by_subject.items()}})


@bp.get("/exam-attempts/<int:attempt_id>")
@login_required
def get_attempt(attempt_id):
    a, err = _attempt_or_404(attempt_id)
    if err:
        return err
    exam = a.exam.to_dict()
    if a.status != "submitted":          # the correction is revealed in the exam room only after submitting
        exam["correction"] = None
        exam["correction_document_id"] = None
    return jsonify(attempt=a.to_dict(), exam=exam)


@bp.patch("/exam-attempts/<int:attempt_id>")
@login_required
def save_attempt(attempt_id):
    """Autosave of the answers (and of the elapsed time) while the exam is in progress."""
    a, err = _attempt_or_404(attempt_id)
    if err:
        return err
    data = request.get_json(silent=True) or {}
    if a.status == "submitted":
        return jsonify(error="Copie déjà rendue."), 400
    if "answers" in data:
        a.answers_json = json.dumps(_clean_answers(data["answers"], a.exam), ensure_ascii=False)
    if str(data.get("duration_s", "")).isdigit():
        a.duration_s = min(int(data["duration_s"]), 12 * 3600)
    db.session.commit()
    return jsonify(attempt=a.to_dict(with_answers=False))


@bp.post("/exam-attempts/<int:attempt_id>/submit")
@login_required
def submit_attempt(attempt_id):
    a, err = _attempt_or_404(attempt_id)
    if err:
        return err
    if a.status == "submitted":
        return jsonify(error="Copie déjà rendue."), 400
    data = request.get_json(silent=True) or {}
    if "answers" in data:
        a.answers_json = json.dumps(_clean_answers(data["answers"], a.exam), ensure_ascii=False)
    if str(data.get("duration_s", "")).isdigit():
        a.duration_s = min(int(data["duration_s"]), 12 * 3600)
    a.status = "submitted"
    a.submitted_at = utcnow()
    db.session.commit()
    return jsonify(attempt=a.to_dict(), exam=a.exam.to_dict())


@bp.post("/exam-attempts/<int:attempt_id>/score")
@login_required
def score_attempt(attempt_id):
    """Self-assessment with the official correction (score out of max_score)."""
    a, err = _attempt_or_404(attempt_id)
    if err:
        return err
    if a.status != "submitted":
        return jsonify(error="Rendez d'abord votre copie."), 400
    data = request.get_json(silent=True) or {}
    try:
        mx = float(data.get("max_score") or a.max_score or 20)
        sc = float(data.get("score"))
    except (TypeError, ValueError):
        return jsonify(error="Note invalide."), 400
    if not (0 < mx <= 200 and 0 <= sc <= mx):
        return jsonify(error="La note doit être entre 0 et le barème."), 400
    a.score, a.max_score = round(sc, 2), round(mx, 2)
    db.session.commit()
    return jsonify(attempt=a.to_dict(with_answers=False))
