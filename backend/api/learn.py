"""Student learning modules: programme, exercises, QCM, flashcards, progress and revisions.

Grading always happens server-side: the quiz endpoint never sends the answers, and
/quiz/submit returns the correction. Anonymous visitors can practise; results, flashcard
boxes and progress are saved only for logged-in users.
"""
import json
import random
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta, timezone

from flask import Blueprint, jsonify, request
from sqlalchemy import func

from ..extensions import db
from ..models import (Chapter, Exercise, FlashcardState, Lesson, LessonProgress, PointsLedger, Question, QuizAttempt,
                      StudyEvent, Term, Unit, lines, utcnow)
from ..security import _csrf_ok, current_user, login_required
from ..services import points
from ..services import subjects as subj

bp = Blueprint("learn", __name__, url_prefix="/api")

LEITNER_DAYS = {1: 1, 2: 2, 3: 4, 4: 8, 5: 16}
MAX_QUIZ = 40
WEAK_THRESHOLD = 60   # % below which a chapter is "à revoir"


def _int(value, default=None):
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


def _aware(dt):
    return dt if dt is None or dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def _scope(default_svt: bool = False):
    """v11: (subject_slug, branch_slug, allowed chapter ids or None). `subject` and `branch` come
    from the query string; the branch defaults to the logged-in student's branch."""
    slug = (request.args.get("subject") or "").strip().lower() or ("svt" if default_svt else None)
    branch = subj.effective_branch(current_user(), (request.args.get("branch") or "").strip().lower() or None)
    ids = subj.chapter_ids(slug, branch) if slug else None
    return slug, branch, (set(ids) if ids is not None else None)


def _event(user, kind, ref_id=None):
    if user:
        db.session.add(StudyEvent(user_id=user.id, kind=kind, ref_id=ref_id))


# --------------------------------------------------------------------------- programme

@bp.get("/programme")
def programme():
    """Units → chapters → lessons, with how many questions/exercises each chapter offers."""
    q_counts = dict(db.session.query(Question.chapter_id, func.count()).filter_by(published=True)
                    .group_by(Question.chapter_id).all())
    e_counts = dict(db.session.query(Exercise.chapter_id, func.count()).filter_by(published=True)
                    .group_by(Exercise.chapter_id).all())
    done = set()
    user = current_user()
    if user:
        done = {lp.lesson_id for lp in LessonProgress.query.filter_by(user_id=user.id)}

    def chapter_dict(c):
        d = c.to_dict(include_lessons=True)
        for lesson in d["lessons"]:
            lesson["completed"] = lesson["id"] in done
        d.update(question_count=q_counts.get(c.id, 0), exercise_count=e_counts.get(c.id, 0))
        return d

    slug, branch, allowed = _scope(default_svt=True)   # v11: no subject = SVT (unchanged behaviour)
    units = Unit.query.filter_by(published=True).order_by(Unit.position).all()
    out = []
    for u in units:
        chapters = [chapter_dict(c) for c in u.chapters if c.published and c.id in allowed]
        if chapters or (subj.subject_of(u) == slug and subj.branch_ok(u.branches, branch)):
            out.append(u.to_dict() | {"chapters": chapters})
    others = Chapter.query.filter_by(published=True, unit_id=None).order_by(Chapter.domain, Chapter.position).all()
    s = subj.subject(slug)
    return jsonify(units=out, other_chapters=[chapter_dict(c) for c in others if c.id in allowed],
                   logged_in=current_user() is not None, subject=s.to_dict() if s else None, branch=branch)


@bp.post("/lessons/<int:lesson_id>/complete")
@login_required
def complete_lesson(lesson_id):
    user = current_user()
    lesson = Lesson.query.filter_by(id=lesson_id, published=True).first_or_404()
    done = (request.get_json(silent=True) or {}).get("done", True)
    row = LessonProgress.query.filter_by(user_id=user.id, lesson_id=lesson.id).first()
    earned = None
    if done and not row:
        db.session.add(LessonProgress(user_id=user.id, lesson_id=lesson.id))
        _event(user, "lesson", lesson.id)
        db.session.flush()
        before = points.earned_total(user.id)
        points.award(user, "lesson", f"lesson:{lesson.id}", ref=lesson.title,
                     require_open=(f"open:lesson:{lesson.id}", points.MIN_OPEN["lesson"]))
        earned = points.earned_total(user.id) - before
    elif not done and row:
        db.session.delete(row)
    db.session.commit()
    return jsonify(completed=bool(done), points=earned)


# --------------------------------------------------------------------------- exercises

@bp.get("/exercises")
def exercises():
    query = Exercise.query.filter_by(published=True)
    if (cid := _int(request.args.get("chapter_id"))):
        query = query.filter_by(chapter_id=cid)
    if (kind := request.args.get("kind")) in Exercise.KINDS:
        query = query.filter_by(kind=kind)
    _, _, allowed = _scope()
    if allowed is not None:
        query = query.filter(Exercise.chapter_id.in_(allowed or {-1}))
    rows = query.join(Chapter).order_by(Chapter.position, Exercise.position).all()
    done = []
    if (user := current_user()) is not None:   # v10: which exercises this student marked as done
        done = sorted({r for (r,) in db.session.query(StudyEvent.ref_id)
                       .filter_by(user_id=user.id, kind="exercise").filter(StudyEvent.ref_id.isnot(None))})
    return jsonify(exercises=[e.to_dict(with_correction=False) for e in rows], done_ids=done)


@bp.get("/exercises/<int:exercise_id>")
def exercise_detail(exercise_id):
    ex = Exercise.query.filter_by(id=exercise_id, published=True).first_or_404()
    if (user := current_user()) is not None and points.mark(user, f"open:exercise:{ex.id}"):
        db.session.commit()
    return jsonify(exercise=ex.to_dict(with_correction=True))


@bp.post("/exercises/<int:exercise_id>/done")
@login_required
def exercise_done(exercise_id):
    ex = Exercise.query.filter_by(id=exercise_id, published=True).first_or_404()
    user = current_user()
    _event(user, "exercise", ex.id)
    db.session.flush()
    before = points.earned_total(user.id)
    points.award(user, "exercise", f"exercise:{ex.id}", ref=ex.title,
                 require_open=(f"open:exercise:{ex.id}", points.MIN_OPEN["exercise"]))
    earned = points.earned_total(user.id) - before
    db.session.commit()
    return jsonify(ok=True, points=earned)


# --------------------------------------------------------------------------- QCM

def _weighted_exam(count, allowed=None):
    """BAC simulation: questions drawn across units in proportion to their exam weight."""
    units = Unit.query.filter_by(published=True).order_by(Unit.position).all()
    if allowed is not None:
        units = [u for u in units if any(c.id in allowed for c in u.chapters)]
    total_w = sum(u.exam_weight or 1 for u in units) or 1
    picked = []
    for u in units:
        ids = [q.id for q in Question.query.join(Chapter).filter(Chapter.unit_id == u.id, Question.published.is_(True))
               if allowed is None or q.chapter_id in allowed]
        n = max(1, round(count * (u.exam_weight or 1) / total_w))
        picked += random.sample(ids, min(n, len(ids)))
    random.shuffle(picked)
    return picked[:count]


def _mistake_ids(user):
    """Questions whose LAST answer by this user was wrong."""
    last = {}
    for attempt in QuizAttempt.query.filter_by(user_id=user.id).order_by(QuizAttempt.created_at):
        for d in attempt.details:
            last[d["question_id"]] = d["correct"]
    return [qid for qid, ok in last.items() if not ok]


@bp.get("/quiz")
def quiz():
    mode = request.args.get("mode", "practice")
    count = min(max(_int(request.args.get("count"), 10), 1), MAX_QUIZ)
    base = Question.query.filter_by(published=True)
    slug, _, allowed = _scope()
    if allowed is not None:
        base = base.filter(Question.chapter_id.in_(allowed or {-1}))
    if mode == "daily" and allowed is None:
        ids = daily_question_ids()
    elif mode == "exam" and not request.args.get("chapter_id") and (slug in (None, "svt")):
        ids = _weighted_exam(count, allowed)
    elif mode == "review":
        user = current_user()
        if not user:
            return jsonify(error="Connecte-toi pour réviser tes erreurs."), 401
        ids = _mistake_ids(user)
        if allowed is not None:
            ids = [i for i in ids if (q := db.session.get(Question, i)) and q.chapter_id in allowed]
        random.shuffle(ids)
        ids = ids[:count]
    else:
        if (cid := _int(request.args.get("chapter_id"))):
            base = base.filter_by(chapter_id=cid)
        elif (uid := _int(request.args.get("unit_id"))):
            base = base.join(Chapter).filter(Chapter.unit_id == uid)
        ids = [q.id for q in base.with_entities(Question.id)]
        random.shuffle(ids)
        ids = ids[:count]
    questions = [db.session.get(Question, i) for i in ids]
    questions = [q for q in questions if q and q.published]
    return jsonify(mode=mode, questions=[q.to_dict(reveal=False) for q in questions],
                   time_limit_s=len(questions) * 60 if mode == "exam" else None)


@bp.post("/quiz/submit")
def quiz_submit():
    user = current_user()
    if user and not _csrf_ok():
        return jsonify(error="En-tête de requête manquant."), 403
    data = request.get_json(silent=True) or {}
    answers = data.get("answers") or []
    if not isinstance(answers, list) or not answers or len(answers) > MAX_QUIZ:
        return jsonify(error="Aucune réponse à corriger."), 400
    results, score = [], 0
    for item in answers:
        q = db.session.get(Question, _int((item or {}).get("question_id"), 0))
        if not q or not q.published:
            continue
        chosen = sorted({c for c in (item.get("chosen") or []) if isinstance(c, int)})
        correct = chosen == q.answer
        score += correct
        results.append(q.to_dict(reveal=True) | {"chosen": chosen, "correct": correct})
    if not results:
        return jsonify(error="Questions introuvables."), 400
    saved = None
    if user:
        mode = data.get("mode") if data.get("mode") in ("practice", "exam", "review", "daily") else "practice"
        chapter_ids = {r["chapter_id"] for r in results}
        attempt = QuizAttempt(user_id=user.id, mode=mode, score=score, total=len(results),
                              chapter_id=chapter_ids.pop() if len(chapter_ids) == 1 else None,
                              duration_s=max(0, min(_int(data.get("duration_s"), 0), 6 * 3600)),
                              details_json=json.dumps([{"question_id": r["id"], "chosen": r["chosen"],
                                                        "correct": r["correct"]} for r in results]))
        db.session.add(attempt)
        _event(user, "quiz")
        db.session.flush()
        earned = _quiz_points(user, mode, results, score)
        db.session.commit()
        saved = attempt.id
    return jsonify(score=score, total=len(results), percent=round(100 * score / len(results)),
                   results=results, saved_attempt_id=saved, points=earned if user else None)


def _quiz_points(user, mode, results, score):
    """First answer to a question pays if right; passing / exam / daily challenge pay once a day."""
    from datetime import date as _date
    total, before = len(results), points.earned_total(user.id)
    for r in results:
        first = points.mark(user, f"answered:q:{r['id']}")
        if first and r["correct"]:
            points.award(user, "quiz_question", f"q:{r['id']}", ref=r.get("prompt", "")[:120], _badges=False)
    pct = 100 * score / total if total else 0
    today = _date.today().isoformat()
    if mode == "exam" and total >= 10 and pct >= 50:
        points.award(user, "exam", f"exam:{today}", ref=f"{score}/{total}")
    elif mode == "daily" and sorted(r["id"] for r in results) == sorted(daily_question_ids()):
        points.award(user, "daily_challenge", f"daily:{today}", ref=f"{score}/{total}")
    elif total >= 5 and pct >= 70:
        n = PointsLedger.query.filter(PointsLedger.user_id == user.id, PointsLedger.key.like(f"quiz_pass:{today}:%")).count()
        points.award(user, "quiz_pass", f"quiz_pass:{today}:{n + 1}", ref=f"{score}/{total}")
    points.check_badges(user)
    return points.earned_total(user.id) - before        # everything this answer earned (day, badges included)


DAILY_SIZE = 5


def daily_question_ids(day: date | None = None) -> list[int]:
    """Today's challenge: the same 5 published questions for every student, drawn from the
    whole programme with a seed equal to the date (so it changes every day, without storage)."""
    day = day or date.today()
    ids = sorted(i for (i,) in db.session.query(Question.id).filter_by(published=True))
    return random.Random(day.toordinal()).sample(ids, min(DAILY_SIZE, len(ids)))


# --------------------------------------------------------------------------- flashcards (Leitner)

def _card(term, state=None):
    return {"term_id": term.id, "front": term.term_fr, "front_ar": term.term_ar,
            "back": term.definition, "simple": term.simple_explanation, "origin": term.origin,
            "verified": term.verified, "lesson": term.lesson.title if term.lesson else None,
            "box": state.box if state else 0,
            "due_at": state.due_at.isoformat() if state else None}


@bp.get("/flashcards")
def flashcards():
    query = Term.query.filter_by(published=True).filter(Term.definition != "")
    if (cid := _int(request.args.get("chapter_id"))):
        query = query.join(Lesson, Term.lesson_id == Lesson.id).filter(Lesson.chapter_id == cid)
    elif (allowed := _scope()[2]) is not None:
        query = query.join(Lesson, Term.lesson_id == Lesson.id).filter(Lesson.chapter_id.in_(allowed or {-1}))
    terms = query.all()
    user = current_user()
    limit = min(_int(request.args.get("limit"), 20), 50)
    if not user:
        random.shuffle(terms)
        return jsonify(cards=[_card(t) for t in terms[:limit]], due=len(terms), saved=False)
    states = {s.term_id: s for s in FlashcardState.query.filter_by(user_id=user.id)}
    now = utcnow()
    due = [t for t in terms if t.id not in states or _aware(states[t.id].due_at) <= now]
    # Known-but-due cards first (lowest box), then new cards.
    due.sort(key=lambda t: (t.id not in states, states[t.id].box if t.id in states else 0, random.random()))
    boxes = Counter(states[t.id].box for t in terms if t.id in states)
    return jsonify(cards=[_card(t, states.get(t.id)) for t in due[:limit]], due=len(due), total=len(terms),
                   boxes={str(b): boxes.get(b, 0) for b in range(1, 6)}, new=sum(t.id not in states for t in terms),
                   saved=True)


@bp.post("/flashcards/<int:term_id>/review")
@login_required
def flashcard_review(term_id):
    user = current_user()
    term = Term.query.filter_by(id=term_id, published=True).first_or_404()
    known = bool((request.get_json(silent=True) or {}).get("known"))
    state = FlashcardState.query.filter_by(user_id=user.id, term_id=term.id).first()
    if not state:
        state = FlashcardState(user_id=user.id, term_id=term.id, box=1, reviews=0, lapses=0)
        db.session.add(state)
    state.reviews = (state.reviews or 0) + 1
    if known:
        state.box = min((state.box or 1) + 1, 5)
    else:
        state.box = 1
        state.lapses = (state.lapses or 0) + 1
    state.due_at = utcnow() + timedelta(days=LEITNER_DAYS[state.box])
    _event(user, "flashcard", term.id)
    db.session.flush()
    from datetime import date as _date
    points.award(user, "flashcard", f"fc:{term.id}:{_date.today().isoformat()}", ref=term.term_fr, _badges=False)
    db.session.commit()
    return jsonify(box=state.box, due_at=state.due_at.isoformat())


# --------------------------------------------------------------------------- progress & revisions

def _chapter_mastery(user):
    """Per chapter: share of correct answers over the user's LAST answer to each question."""
    last = {}
    for attempt in QuizAttempt.query.filter_by(user_id=user.id).order_by(QuizAttempt.created_at):
        for d in attempt.details:
            last[d["question_id"]] = d["correct"]
    by_chapter = defaultdict(lambda: [0, 0])
    if last:
        for q in Question.query.filter(Question.id.in_(list(last))):
            by_chapter[q.chapter_id][1] += 1
            by_chapter[q.chapter_id][0] += int(last[q.id])
    return {cid: {"correct": c, "answered": n, "percent": round(100 * c / n)} for cid, (c, n) in by_chapter.items()}


def _streak(days: set[date]) -> tuple[int, int]:
    today = date.today()
    current, d = 0, today
    if d not in days:
        d = today - timedelta(days=1)          # still counts if you studied yesterday
    while d in days:
        current += 1
        d -= timedelta(days=1)
    best, run, prev = 0, 0, None
    for day in sorted(days):
        run = run + 1 if prev and day - prev == timedelta(days=1) else 1
        best, prev = max(best, run), day
    return current, best


BADGES = [
    ("first_lesson", "Première leçon terminée", lambda s: s["lessons_done"] >= 1),
    ("ten_lessons", "10 leçons terminées", lambda s: s["lessons_done"] >= 10),
    ("first_quiz", "Premier QCM", lambda s: s["attempts"] >= 1),
    ("perfect", "Un QCM à 100 %", lambda s: s["perfect"] >= 1),
    ("streak3", "3 jours d'affilée", lambda s: s["best_streak"] >= 3),
    ("streak7", "7 jours d'affilée", lambda s: s["best_streak"] >= 7),
    ("cards50", "50 révisions de flashcards", lambda s: s["card_reviews"] >= 50),
    ("bac_sim", "Simulation BAC terminée", lambda s: s["exams"] >= 1),
]


@bp.get("/progress")
@login_required
def progress():
    user = current_user()
    attempts = QuizAttempt.query.filter_by(user_id=user.id).order_by(QuizAttempt.created_at.desc()).all()
    lessons_done = LessonProgress.query.filter_by(user_id=user.id).count()
    lessons_total = Lesson.query.filter_by(published=True).count()
    events = StudyEvent.query.filter_by(user_id=user.id).all()
    days = {_aware(e.created_at).date() for e in events}
    current, best = _streak(days)
    since = date.today() - timedelta(days=29)
    per_day = Counter(_aware(e.created_at).date() for e in events if _aware(e.created_at).date() >= since)
    activity = [{"date": (since + timedelta(days=i)).isoformat(), "count": per_day.get(since + timedelta(days=i), 0)}
                for i in range(30)]
    mastery = _chapter_mastery(user)
    chapters = []
    _, _, allowed = _scope()
    for c in Chapter.query.filter_by(published=True).order_by(Chapter.position).all():
        if allowed is not None and c.id not in allowed:
            continue
        lesson_ids = [lesson.id for lesson in c.lessons if lesson.published]
        done = LessonProgress.query.filter(LessonProgress.user_id == user.id,
                                           LessonProgress.lesson_id.in_(lesson_ids)).count() if lesson_ids else 0
        chapters.append({"id": c.id, "title": c.title, "unit_id": c.unit_id, "lessons_total": len(lesson_ids),
                         "lessons_done": done, "mastery": mastery.get(c.id)})
    cards = FlashcardState.query.filter_by(user_id=user.id).all()
    stats = {"lessons_done": lessons_done, "attempts": len(attempts),
             "perfect": sum(a.total and a.score == a.total for a in attempts),
             "best_streak": best, "card_reviews": sum(c.reviews for c in cards),
             "exams": sum(a.mode == "exam" and a.chapter_id is None for a in attempts)}
    avg = round(sum(100 * a.score / a.total for a in attempts if a.total) / len(attempts)) if attempts else None
    return jsonify(
        lessons_done=lessons_done, lessons_total=lessons_total, attempts=len(attempts), average=avg,
        streak=current, best_streak=best, activity=activity, chapters=chapters,
        recent=[a.to_dict() for a in attempts[:10]],
        scores=[a.to_dict() for a in reversed(attempts[:20])],
        flashcards={"studied": len(cards), "mastered": sum(c.box >= 4 for c in cards),
                    "reviews": stats["card_reviews"]},
        badges=[{"id": b, "label": label, "earned": bool(test(stats))} for b, label, test in BADGES],
    )


@bp.get("/revisions")
@login_required
def revisions():
    user = current_user()
    mastery = _chapter_mastery(user)
    weak = []
    _, _, allowed = _scope()
    for cid, m in mastery.items():
        chapter = db.session.get(Chapter, cid)
        if allowed is not None and cid not in allowed:
            continue
        if chapter and chapter.published and m["percent"] < WEAK_THRESHOLD:
            weak.append({"id": cid, "title": chapter.title, **m})
    weak.sort(key=lambda w: w["percent"])
    mistakes = [db.session.get(Question, qid) for qid in _mistake_ids(user)]
    mistakes = [q.to_dict(reveal=True) for q in mistakes if q and q.published
                and (allowed is None or q.chapter_id in allowed)]
    now = utcnow()
    due_cards = sum(_aware(s.due_at) <= now for s in FlashcardState.query.filter_by(user_id=user.id))
    done_ids = {lp.lesson_id for lp in LessonProgress.query.filter_by(user_id=user.id)}
    next_lessons = [lesson.to_dict(brief=True) | {"chapter": lesson.chapter.title if lesson.chapter else None}
                    for lesson in Lesson.query.filter_by(published=True).join(Chapter).order_by(Chapter.position, Lesson.position)
                    if lesson.id not in done_ids and (allowed is None or lesson.chapter_id in allowed)][:5]
    return jsonify(weak_chapters=weak, mistakes=mistakes[:30], mistake_count=len(mistakes),
                   due_flashcards=due_cards, next_lessons=next_lessons, threshold=WEAK_THRESHOLD)


# --------------------------------------------------------------------------- chapter hub & resource map

def _chapter_counts(chapter):
    from ..models import Document
    lesson_ids = [lesson.id for lesson in chapter.lessons if lesson.published]
    return {
        "lessons": len(lesson_ids),
        "questions": Question.query.filter_by(chapter_id=chapter.id, published=True).count(),
        "exercises": Exercise.query.filter_by(chapter_id=chapter.id, published=True).count(),
        "terms": Term.query.filter(Term.published.is_(True), Term.lesson_id.in_(lesson_ids)).count() if lesson_ids else 0,
        "documents": Document.query.filter(Document.published.is_(True), Document.status == "ready",
                                           Document.lesson_id.in_(lesson_ids)).count() if lesson_ids else 0,
    }


def _missing(counts, visuals):
    labels = {"lessons": "cours", "questions": "QCM", "exercises": "exercices", "terms": "vocabulaire",
              "documents": "documents PDF", "models": "modèle 3D", "animations": "animation",
              "diagrams": "schéma interactif", "labs": "laboratoire virtuel"}
    gaps = [labels[k] for k, v in counts.items() if not v]
    gaps += [labels[k] for k, v in visuals.items() if not v]
    return gaps


@bp.get("/chapters/<int:chapter_id>")
def chapter_hub(chapter_id):
    from ..resources import external_courses_for, resources_for
    chapter = Chapter.query.filter_by(id=chapter_id, published=True).first_or_404()
    user = current_user()
    done = {lp.lesson_id for lp in LessonProgress.query.filter_by(user_id=user.id)} if user else set()
    lessons = [lesson.to_dict(brief=True) | {"completed": lesson.id in done, "summary": lesson.summary}
               for lesson in chapter.lessons if lesson.published]
    counts = _chapter_counts(chapter)
    visuals = resources_for(chapter.slug)
    mastery = _chapter_mastery(user).get(chapter.id) if user else None
    kinds = {}
    for (kind,) in db.session.query(Exercise.kind).filter_by(chapter_id=chapter.id, published=True):
        kinds[kind] = kinds.get(kind, 0) + 1
    return jsonify(chapter=chapter.to_dict(), unit=chapter.unit.to_dict() if chapter.unit else None,
                   lessons=lessons, counts=counts, visuals=visuals, missing=_missing(counts, visuals),
                   mastery=mastery, exercise_kinds=kinds,
                   external_courses=external_courses_for(chapter.slug))


@bp.get("/chapters/<int:chapter_id>/fiche")
def revision_sheet(chapter_id):
    """A printable revision sheet built only from the chapter's published content: key points
    and common mistakes of each lesson, vocabulary, exercises to practise, and (when signed in)
    the student's mastery and the questions they last got wrong."""
    chapter = Chapter.query.filter_by(id=chapter_id, published=True).first_or_404()
    lessons = [lesson for lesson in chapter.lessons if lesson.published]
    lesson_ids = [lesson.id for lesson in lessons]
    terms = (Term.query.filter(Term.published.is_(True), Term.lesson_id.in_(lesson_ids)).order_by(Term.term_fr).all()
             if lesson_ids else [])
    exercises = Exercise.query.filter_by(chapter_id=chapter.id, published=True).order_by(Exercise.position).all()
    user = current_user()
    weak = []
    if user:
        last = {}
        for attempt in QuizAttempt.query.filter_by(user_id=user.id).order_by(QuizAttempt.created_at):
            for d in attempt.details:
                last[d["question_id"]] = d["correct"]
        wrong = [qid for qid, ok in last.items() if not ok]
        if wrong:
            weak = [{"id": q.id, "prompt": q.prompt} for q in
                    Question.query.filter(Question.id.in_(wrong), Question.chapter_id == chapter.id,
                                          Question.published.is_(True))]
    origins = {lesson.origin for lesson in lessons} | {t.origin for t in terms} | {e.origin for e in exercises}
    unverified = any(not x.verified for x in [*lessons, *terms, *exercises])
    return jsonify(
        chapter=chapter.to_dict(), unit=chapter.unit.to_dict() if chapter.unit else None,
        lessons=[{"id": lesson.id, "title": lesson.title, "summary": lesson.summary,
                  "key_points": lines(lesson.key_points), "common_mistakes": lines(lesson.common_mistakes),
                  "origin": lesson.origin, "verified": lesson.verified} for lesson in lessons],
        terms=[{"id": t.id, "term_fr": t.term_fr, "term_ar": t.term_ar, "definition": t.definition}
               for t in terms],
        exercises=[{"id": e.id, "title": e.title, "kind": e.kind, "difficulty": e.difficulty,
                    "duration_min": e.duration_min} for e in exercises],
        mastery=_chapter_mastery(user).get(chapter.id) if user else None, weak_questions=weak,
        ai_content="ai_draft" in origins, unverified=unverified)


@bp.get("/resource-map")
def resource_map():
    from ..resources import resources_for
    rows = []
    query = Chapter.query.filter_by(published=True)
    slug, _branch, ids = _scope(default_svt=False)          # v12: ?subject=&branch=
    if ids is not None:
        query = query.filter(Chapter.id.in_(ids or [-1]))
    for c in query.order_by(Chapter.position).all():
        counts = _chapter_counts(c)
        visuals = resources_for(c.slug)
        rows.append({"id": c.id, "title": c.title, "unit_id": c.unit_id, "counts": counts,
                     "visuals": {k: len(v) for k, v in visuals.items()}, "missing": _missing(counts, visuals)})
    return jsonify(chapters=rows)
