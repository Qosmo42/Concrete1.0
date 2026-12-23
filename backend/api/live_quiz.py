"""Live class quiz (Kahoot-style) and printable test generator for teachers.

Live quiz: the teacher opens a quiz for one class, students join from the class page, everybody
gets the same question at the same time. A correct answer earns 500 points plus up to 500 for
speed. After each question the teacher reveals the answer and the top 10. Answers are graded
on the server; the correct choice is never sent before the reveal.

Test generator: picks published QCM questions and exercises from chosen chapters, with their
answers, so a teacher can print a test and its answer key.
"""
import json
import random
import time
from datetime import datetime, timedelta, timezone

from flask import Blueprint, Response, abort, jsonify, request, stream_with_context

from ..extensions import db
from ..models import (ROLE_RANK, Chapter, ClassMember, Classroom, Exercise, LiveAnswer, LiveQuiz, Question,
                      QuizAttempt, User)
from ..security import current_user, login_required
from ..services import live
from ..services import notify
from .classes import _announce

bp = Blueprint("live_quiz", __name__, url_prefix="/api")

GRACE = timedelta(seconds=2)
STREAM_SECONDS = 50


def _now():
    return datetime.now(timezone.utc)


def _aware(dt):
    return dt.replace(tzinfo=timezone.utc) if dt is not None and dt.tzinfo is None else dt


def _member(class_id, user):
    m = ClassMember.query.filter_by(class_id=class_id, user_id=user.id).first()
    if m is None:
        abort(404)
    return m


def _scores(quiz):
    totals = {}
    for a in LiveAnswer.query.filter_by(quiz_id=quiz.id):
        totals[a.student_id] = totals.get(a.student_id, 0) + a.points
    return totals


def _state(quiz, me, role):
    ids = quiz.question_ids
    students = ClassMember.query.filter_by(class_id=quiz.class_id, role="student").count()
    data = {"id": quiz.id, "class_id": quiz.class_id, "title": quiz.title, "state": quiz.state, "index": quiz.index,
            "total": len(ids), "seconds": quiz.seconds, "students": students, "role": role}
    if quiz.state in ("question", "reveal") and 0 <= quiz.index < len(ids):
        q = db.session.get(Question, ids[quiz.index])
        reveal = quiz.state == "reveal"
        data["question"] = q.to_dict(reveal=reveal or role == "teacher") if q else None
        data["ends_at"] = (_aware(quiz.question_started_at) + timedelta(seconds=quiz.seconds)).isoformat()
        answers = LiveAnswer.query.filter_by(quiz_id=quiz.id, question_id=ids[quiz.index]).all()
        data["answered"] = len(answers)
        mine = next((a for a in answers if a.student_id == me.id), None)
        data["my_answer"] = {"chosen": json.loads(mine.chosen_json), **({"correct": mine.correct, "points": mine.points} if reveal else {})} if mine else None
        if reveal or role == "teacher":
            counts = [0] * len(q.choices) if q else []
            for a in answers:
                for c in json.loads(a.chosen_json):
                    if 0 <= c < len(counts):
                        counts[c] += 1
            data["distribution"] = counts if (reveal or role == "teacher") else None
    if quiz.state in ("reveal", "finished") or role == "teacher":
        totals = _scores(quiz)
        names = {u.id: u.full_name or u.username for u in User.query.filter(User.id.in_(list(totals) or [0]))}
        board = sorted(totals.items(), key=lambda kv: -kv[1])
        data["leaderboard"] = [{"name": names.get(uid, "?"), "points": pts, "me": uid == me.id} for uid, pts in board[:10]]
        if me.id in totals:
            data["my_points"] = totals[me.id]
            data["my_rank"] = [uid for uid, _ in board].index(me.id) + 1
    return data


@bp.post("/classes/<int:class_id>/live-quiz")
@login_required
def create_live_quiz(class_id):
    me = current_user()
    if _member(class_id, me).role != "teacher":
        abort(403)
    data = request.get_json(silent=True) or {}
    query = Question.query.filter_by(published=True)
    cid = data.get("chapter_id")
    if str(cid or "").isdigit():
        query = query.filter_by(chapter_id=int(cid))
    ids = [q.id for q in query.with_entities(Question.id)]
    random.shuffle(ids)
    ids = ids[:min(max(int(data.get("count") or 10), 1), 30)]
    if not ids:
        return jsonify(error="Pas de questions publiées pour ce choix."), 400
    for old in LiveQuiz.query.filter(LiveQuiz.class_id == class_id, LiveQuiz.state != "finished"):
        old.state, old.finished_at = "finished", _now()
    title = " ".join(str(data.get("title") or "Quiz en direct").split())[:160]
    quiz = LiveQuiz(class_id=class_id, teacher_id=me.id, title=title, question_ids_json=json.dumps(ids),
                    seconds=min(max(int(data.get("seconds") or 20), 5), 120))
    db.session.add(quiz)
    db.session.flush()
    c = db.session.get(Classroom, class_id)
    _announce(c, me, f"🎮 Quiz en direct : « {title} ». Rejoignez-le depuis la page de la classe !")
    notify.send([m.user_id for m in c.members if m.role == "student"], "live", f"🎮 Quiz en direct · {c.name}",
                title, f"/app/classes/{class_id}", data={"class_id": class_id, "quiz_id": quiz.id},
                urgency="high", ttl=600, actor_id=me.id)
    db.session.commit()
    live.notify()
    return jsonify(quiz=_state(quiz, me, "teacher")), 201


@bp.get("/classes/<int:class_id>/live-quiz/active")
@login_required
def active_live_quiz(class_id):
    me = current_user()
    m = _member(class_id, me)
    quiz = (LiveQuiz.query.filter(LiveQuiz.class_id == class_id, LiveQuiz.state != "finished")
            .order_by(LiveQuiz.id.desc()).first())
    return jsonify(quiz=_state(quiz, me, m.role) if quiz else None)


def _quiz_for(quiz_id, me):
    quiz = db.session.get(LiveQuiz, quiz_id) or abort(404)
    return quiz, _member(quiz.class_id, me)


@bp.get("/live-quiz/<int:quiz_id>")
@login_required
def live_quiz_state(quiz_id):
    me = current_user()
    quiz, m = _quiz_for(quiz_id, me)
    return jsonify(quiz=_state(quiz, me, m.role))


@bp.post("/live-quiz/<int:quiz_id>/control")
@login_required
def control(quiz_id):
    me = current_user()
    quiz, m = _quiz_for(quiz_id, me)
    if m.role != "teacher":
        abort(403)
    action = (request.get_json(silent=True) or {}).get("action")
    if quiz.state == "finished":
        return jsonify(error="Ce quiz est terminé."), 400
    if action == "reveal" and quiz.state == "question":
        quiz.state = "reveal"
    elif action in ("start", "next") and quiz.state in ("lobby", "reveal"):
        if quiz.index + 1 >= len(quiz.question_ids):
            quiz.state, quiz.finished_at = "finished", _now()
        else:
            quiz.index += 1
            quiz.state, quiz.question_started_at = "question", _now()
    elif action == "finish":
        quiz.state, quiz.finished_at = "finished", _now()
    else:
        return jsonify(error="Action impossible maintenant."), 400
    if quiz.state == "finished":
        _save_attempts(quiz)
    db.session.commit()
    live.notify()
    return jsonify(quiz=_state(quiz, me, "teacher"))


def _save_attempts(quiz):
    """Each student's answers also count in their own progress, like any QCM."""
    by_student = {}
    for a in LiveAnswer.query.filter_by(quiz_id=quiz.id):
        by_student.setdefault(a.student_id, []).append(a)
    for sid, answers in by_student.items():
        details = [{"question_id": a.question_id, "chosen": json.loads(a.chosen_json), "correct": a.correct} for a in answers]
        db.session.add(QuizAttempt(user_id=sid, mode="practice", score=sum(a.correct for a in answers), total=len(answers),
                                   details_json=json.dumps(details)))


@bp.post("/live-quiz/<int:quiz_id>/answer")
@login_required
def answer(quiz_id):
    me = current_user()
    quiz, m = _quiz_for(quiz_id, me)
    if m.role != "student":
        return jsonify(error="Réservé aux élèves."), 403
    if quiz.state != "question":
        return jsonify(error="Trop tard pour cette question."), 400
    started = _aware(quiz.question_started_at)
    now = _now()
    if now > started + timedelta(seconds=quiz.seconds) + GRACE:
        return jsonify(error="Temps écoulé."), 400
    qid = quiz.question_ids[quiz.index]
    if LiveAnswer.query.filter_by(quiz_id=quiz.id, question_id=qid, student_id=me.id).first():
        return jsonify(error="Déjà répondu."), 400
    q = db.session.get(Question, qid)
    chosen = sorted({c for c in ((request.get_json(silent=True) or {}).get("chosen") or []) if isinstance(c, int)})
    correct = chosen == q.answer
    left = max(0.0, 1 - (now - started).total_seconds() / quiz.seconds)
    points = int(500 + 500 * left) if correct else 0
    db.session.add(LiveAnswer(quiz_id=quiz.id, question_id=qid, student_id=me.id, chosen_json=json.dumps(chosen),
                              correct=correct, points=points))
    db.session.commit()
    live.notify()
    return jsonify(ok=True)


@bp.get("/live-quiz/<int:quiz_id>/stream")
@login_required
def stream(quiz_id):
    me_id = current_user().id
    _quiz_for(quiz_id, current_user())
    seconds = live.window(request.args.get("seconds", STREAM_SECONDS, type=int), STREAM_SECONDS)

    @stream_with_context
    def generate():
        last, seen = None, live.current()
        deadline = time.monotonic() + seconds
        yield f"retry: {live.retry_ms(1000)}\n: open\n\n"
        first = True
        while first or time.monotonic() < deadline:
            first = False
            db.session.rollback()
            me = db.session.get(User, me_id)
            quiz = db.session.get(LiveQuiz, quiz_id)
            m = ClassMember.query.filter_by(class_id=quiz.class_id, user_id=me_id).first() if quiz else None
            if quiz is None or m is None:
                return
            payload = json.dumps(_state(quiz, me, m.role), ensure_ascii=False)
            if payload != last:
                last = payload
                yield f"data: {payload}\n\n"
            if quiz.state == "finished":
                return
            db.session.remove()
            seen = live.wait(seen, timeout=min(2.0, max(0.0, deadline - time.monotonic())))

    return Response(generate(), mimetype="text/event-stream", headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


# --------------------------------------------------------------------------- printable tests
@bp.post("/controle/generate")
@login_required
def generate_test():
    me = current_user()
    from ..permissions import has_permission
    if not has_permission(me, "teaching.dashboard"):
        abort(403)
    data = request.get_json(silent=True) or {}
    chapter_ids = [int(c) for c in data.get("chapter_ids", []) if str(c).isdigit()]
    if not chapter_ids:
        return jsonify(error="Choisissez au moins un chapitre."), 400
    n_q = min(max(int(data.get("questions") or 0), 0), 40)
    n_e = min(max(int(data.get("exercises") or 0), 0), 6)
    diff = data.get("difficulty")
    qq = Question.query.filter(Question.published.is_(True), Question.chapter_id.in_(chapter_ids))
    eq = Exercise.query.filter(Exercise.published.is_(True), Exercise.chapter_id.in_(chapter_ids))
    if str(diff or "").isdigit():
        qq = qq.filter(Question.difficulty == int(diff))
        eq = eq.filter(Exercise.difficulty == int(diff))
    questions = qq.all()
    exercises = eq.all()
    rnd = random.Random(data.get("seed"))
    rnd.shuffle(questions)
    rnd.shuffle(exercises)
    chapters = Chapter.query.filter(Chapter.id.in_(chapter_ids)).all()
    return jsonify(chapters=[c.title for c in chapters],
                   questions=[q.to_dict(reveal=True) for q in questions[:n_q]],
                   exercises=[e.to_dict(with_correction=True) for e in exercises[:n_e]],
                   available={"questions": len(questions), "exercises": len(exercises)})
