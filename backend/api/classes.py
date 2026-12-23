"""Classes: a professor creates a class, students join with its code.

Inside a class: its own group chat (reuses messaging), announcements, shared resources
(PDF, Word, images, links), assignments (QCM, timed mock exam /20, exercise, task with a file
to hand in) with per-student tracking, and a progress map per chapter for the teacher.

Privacy: only members see a class. Students see their classmates' names, never their marks.
"""
import json
import os
import secrets
import uuid
from datetime import datetime, timedelta, timezone

from flask import Blueprint, abort, current_app, jsonify, request, send_from_directory

from ..extensions import db
from ..models import (ROLE_RANK, Assignment, CallParticipant, CallSession, Chapter, ClassJoinRequest, ClassMember, ClassPost, Classroom, Exercise, Question,
                      QuizAttempt, Room, RoomEvent, RoomMember, RoomMessage, Submission, User)
from ..security import audit, current_user, limiter, login_required
from ..services import live
from ..services import notify
from .messages import DOCX_MIME, _classify

bp = Blueprint("classes", __name__, url_prefix="/api")

MAX_FILE_BYTES = 25 * 1024 * 1024
MAX_STUDENTS = 80
CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"      # no 0/O/1/I/L: easy to dictate in class
GRACE = timedelta(seconds=90)                          # network/clock slack on timed exams


def parse_rubric(raw):
    """[{label, points}] → validated list, or an error message (str)."""
    if raw in (None, "", []):
        return []
    if not isinstance(raw, list) or len(raw) > 12:
        return "Le barème compte 12 critères au maximum."
    out = []
    for c in raw:
        if not isinstance(c, dict):
            return "Barème invalide."
        label = " ".join(str(c.get("label", "")).split())[:120]
        try:
            pts = float(str(c.get("points", "")).replace(",", "."))
        except ValueError:
            return "Chaque critère doit avoir un nombre de points."
        if not label or not 0.25 <= pts <= 100:
            return "Chaque critère a un intitulé et entre 0,25 et 100 points."
        out.append({"label": label, "points": round(pts, 2)})
    return out


def _now():
    return datetime.now(timezone.utc)


def _aware(dt):
    return dt.replace(tzinfo=timezone.utc) if dt is not None and dt.tzinfo is None else dt


def _iso(dt):
    return _aware(dt).isoformat() if dt else None


def _is_staff(user):
    # v13: teaching roles only (professor, admins, or an account given "teaching.dashboard");
    # moderators and content editors do not run classes.
    from ..permissions import has_permission
    return has_permission(user, "teaching.dashboard")


def _new_code():
    while True:
        code = "".join(secrets.choice(CODE_ALPHABET) for _ in range(6))
        if not Classroom.query.filter_by(code=code).first():
            return code


def _member(class_id, user):
    m = ClassMember.query.filter_by(class_id=class_id, user_id=user.id).first()
    if m is None:
        abort(404)
    return m


def _teacher(class_id, user):
    m = _member(class_id, user)
    if m.role != "teacher":
        abort(403)
    return m


def _dir(*parts):
    path = os.path.join(current_app.config["UPLOAD_DIR"], *[str(p) for p in parts])
    os.makedirs(path, exist_ok=True)
    return path


def _save_upload(file, folder):
    """Validate an uploaded file by its bytes; returns (kind, stored, mimetype, size, name) or an error string."""
    data = file.read(MAX_FILE_BYTES + 1)
    if len(data) > MAX_FILE_BYTES:
        return "Fichier trop volumineux (25 Mo maximum)."
    found = _classify(data, file.mimetype or "")
    if found is None:
        return "Format non pris en charge : PDF, Word (.docx), image ou audio."
    kind, ext, mime = found
    stored = f"{uuid.uuid4().hex}.{ext}"
    with open(os.path.join(folder, stored), "wb") as fh:
        fh.write(data)
    return kind, stored, mime, len(data), os.path.basename(file.filename)[:255] or f"fichier.{ext}"


def _send(folder, stored, mime, name):
    resp = send_from_directory(folder, stored, mimetype=mime, download_name=name, max_age=0,
                               as_attachment=request.args.get("download") == "1" or mime == DOCX_MIME)
    resp.headers["X-Content-Type-Options"] = "nosniff"
    resp.headers["Cache-Control"] = "private, max-age=600"
    resp.headers["Content-Security-Policy"] = "default-src 'none'; img-src 'self'; media-src 'self'; sandbox"
    return resp


# --------------------------------------------------------------------------- class chat helpers
def _room_add(room_id, user_id, admin=False):
    if room_id and not RoomMember.query.filter_by(room_id=room_id, user_id=user_id).first():
        db.session.add(RoomMember(room_id=room_id, user_id=user_id, is_admin=admin))
        db.session.add(RoomEvent(room_id=room_id, kind="room", user_id=user_id))


def _room_remove(room_id, user_id):
    m = RoomMember.query.filter_by(room_id=room_id, user_id=user_id).first() if room_id else None
    if m:
        db.session.delete(m)
        db.session.add(RoomEvent(room_id=room_id, kind="room", user_id=user_id))


def _announce(classroom, author, text):
    """Drop a short notice in the class chat so everybody is alerted live (badge + notification)."""
    if not classroom.room_id or not db.session.get(Room, classroom.room_id):
        return
    msg = RoomMessage(room_id=classroom.room_id, sender_id=author.id, body=text[:4000])
    db.session.add(msg)
    db.session.flush()
    db.session.get(Room, classroom.room_id).last_message_at = _now()
    member = RoomMember.query.filter_by(room_id=classroom.room_id, user_id=author.id).first()
    if member:
        member.last_read_id = msg.id
    db.session.add(RoomEvent(room_id=classroom.room_id, kind="message", message_id=msg.id))


def _students(classroom) -> list:
    return [m.user_id for m in classroom.members if m.role == "student"]


def _commit():
    db.session.commit()
    live.notify()


# --------------------------------------------------------------------------- serialisers
def _class_dict(c, me_member):
    students = [m for m in c.members if m.role == "student" and m.user]
    teachers = [m for m in c.members if m.role == "teacher" and m.user]
    data = {"id": c.id, "name": c.name, "school": c.school, "level": c.level, "archived": c.archived,
            "teacher": (c.teacher.full_name or c.teacher.username) if c.teacher else "",
            "teachers": [m.user.full_name or m.user.username for m in teachers],
            "students_count": len(students), "my_role": me_member.role, "room_id": c.room_id,
            "subject": c.subject_slug,
            "created_at": _iso(c.created_at)}
    if me_member.role == "teacher":
        data.update(code=c.code, join_open=c.join_open, join_approval=c.join_approval,
                    pending=ClassJoinRequest.query.filter_by(class_id=c.id).count())
    return data


def _post_dict(p):
    return {"id": p.id, "kind": p.kind, "title": p.title, "body": p.body, "link": p.link, "pinned": p.pinned,
            "chapter_id": p.chapter_id, "chapter": p.chapter.title if p.chapter else None,
            "author": (p.author.full_name or p.author.username) if p.author else "",
            "file_name": p.file_name, "size": p.size, "mimetype": p.mimetype,
            "file_url": f"/api/class-posts/{p.id}/file" if p.stored_filename else None,
            "created_at": _iso(p.created_at)}


def _sub_dict(s, with_details=False):
    if s is None:
        return None
    data = {"id": s.id, "status": s.status, "started_at": _iso(s.started_at), "submitted_at": _iso(s.submitted_at),
            "late": s.late, "score": s.score, "total": s.total, "grade": s.grade, "feedback": s.feedback,
            "text": s.text, "file_name": s.file_name,
            "file_url": f"/api/submissions/{s.id}/file" if s.stored_filename else None,
            "student_id": s.student_id,
            "student": (s.student.full_name or s.student.username) if s.student else "",
            "rubric": json.loads(s.rubric_json or "{}"), "graded_at": _iso(s.graded_at)}
    if with_details:
        data["details"] = json.loads(s.details_json or "[]")
    return data


def _assignment_dict(a, me, role):
    data = {"id": a.id, "class_id": a.class_id, "kind": a.kind, "title": a.title, "instructions": a.instructions,
            "chapter_id": a.chapter_id, "chapter": a.chapter.title if a.chapter else None,
            "exercise_id": a.exercise_id, "exercise": a.exercise.title if a.exercise else None,
            "questions": len(a.question_ids), "time_limit_min": a.time_limit_min,
            "due_at": _iso(a.due_at), "closed": a.closed, "created_at": _iso(a.created_at),
            "rubric": a.rubric}
    if role == "teacher":
        students = ClassMember.query.filter_by(class_id=a.class_id, role="student").count()
        done = Submission.query.filter_by(assignment_id=a.id, status="submitted").count()
        data.update(submitted=done, students=students)
    else:
        data["mine"] = _sub_dict(Submission.query.filter_by(assignment_id=a.id, student_id=me.id).first())
    return data


# --------------------------------------------------------------------------- classes
@bp.get("/classes")
@login_required
def my_classes():
    me = current_user()
    rows = (ClassMember.query.filter_by(user_id=me.id).join(Classroom)
            .order_by(Classroom.archived, Classroom.created_at.desc()).all())
    pending = [{"id": r.id, "class_name": db.session.get(Classroom, r.class_id).name, "requested_at": _iso(r.created_at)}
               for r in ClassJoinRequest.query.filter_by(user_id=me.id).order_by(ClassJoinRequest.created_at.desc())]
    return jsonify(classes=[_class_dict(m.classroom, m) for m in rows], can_create=_is_staff(me), pending=pending)


@bp.post("/classes")
@login_required
def create_class():
    me = current_user()
    if not _is_staff(me):
        return jsonify(error="Seuls les professeurs créent une classe. Les élèves la rejoignent avec un code."), 403
    data = request.get_json(silent=True) or {}
    name = " ".join(str(data.get("name", "")).split())[:80]
    if not name:
        return jsonify(error="Donnez un nom à la classe (ex. 2BAC SVT 1)."), 400
    if Classroom.query.filter_by(teacher_id=me.id, archived=False).count() >= 30:
        return jsonify(error="30 classes actives maximum."), 400
    room = Room(kind="group", title=f"Classe · {name}"[:80], created_by_id=me.id)
    room.members = [RoomMember(user_id=me.id, is_admin=True)]
    db.session.add(room)
    db.session.flush()
    from ..services import subjects as subj
    mine = subj.teacher_subjects(me)
    subject = data.get("subject") if data.get("subject") in subj.SUBJECT_SLUGS else (mine[0] if mine else "svt")
    if not subj.can_teach(me, subject):
        return jsonify(error="Vous ne pouvez créer une classe que dans vos matières."), 403
    c = Classroom(name=name, school=" ".join(str(data.get("school", me.school or "")).split())[:160],
                  level=" ".join(str(data.get("level", "2BAC")).split())[:60] or "2BAC",
                  code=_new_code(), teacher_id=me.id, room_id=room.id, subject_slug=subject)
    c.members = [ClassMember(user_id=me.id, role="teacher")]
    db.session.add(c)
    db.session.add(RoomEvent(room_id=room.id, kind="room", user_id=me.id))
    _commit()
    return jsonify(classroom=_class_dict(c, c.members[0])), 201


@bp.post("/classes/join")
@login_required
def join_class():
    me = current_user()
    if not limiter.allow(f"classjoin:{me.id}", 10):
        return jsonify(error="Trop d'essais. Patientez une minute."), 429
    code = "".join(str((request.get_json(silent=True) or {}).get("code", "")).upper().split())
    c = Classroom.query.filter_by(code=code, archived=False).first()
    if c is None or not c.join_open:
        return jsonify(error="Code inconnu ou inscriptions fermées. Vérifiez le code avec votre professeur."), 404
    existing = ClassMember.query.filter_by(class_id=c.id, user_id=me.id).first()
    if existing:
        return jsonify(classroom=_class_dict(c, existing))
    role = "teacher" if _is_staff(me) else "student"
    if role == "student" and ClassMember.query.filter_by(class_id=c.id, role="student").count() >= MAX_STUDENTS:
        return jsonify(error="Cette classe est complète."), 400
    if role == "student" and c.join_approval:      # v10.1: the teacher approves first; not a member until then
        if not ClassJoinRequest.query.filter_by(class_id=c.id, user_id=me.id).first():
            db.session.add(ClassJoinRequest(class_id=c.id, user_id=me.id))
            if c.teacher_id:
                notify.send([c.teacher_id], "class", f"Demande d'inscription · {c.name}", me.full_name or me.username,
                            f"/app/classes/{c.id}?onglet=membres", data={"class_id": c.id}, group=f"classreq:{c.id}", push=False)
            _commit()
        return jsonify(pending=True, class_name=c.name,
                       message="Demande envoyée : votre professeur doit l'accepter. Vous serez prévenu(e)."), 202
    m = ClassMember(class_id=c.id, user_id=me.id, role=role)
    db.session.add(m)
    _room_add(c.room_id, me.id, admin=role == "teacher")
    if role == "student" and c.teacher_id:
        notify.send([c.teacher_id], "class", f"Nouvel élève dans « {c.name} »", me.full_name or me.username,
                    f"/app/classes/{c.id}", data={"class_id": c.id}, group=f"classjoin:{c.id}", push=False)
    _commit()
    return jsonify(classroom=_class_dict(c, m)), 201


@bp.get("/classes/<int:class_id>")
@login_required
def class_detail(class_id):
    me = current_user()
    m = _member(class_id, me)
    c = db.session.get(Classroom, class_id)
    members = sorted((x for x in c.members if x.user), key=lambda x: (x.role != "teacher", (x.user.full_name or x.user.username).lower()))
    posts = ClassPost.query.filter_by(class_id=class_id).order_by(ClassPost.pinned.desc(), ClassPost.id.desc()).all()
    assignments = Assignment.query.filter_by(class_id=class_id).order_by(Assignment.id.desc()).all()
    return jsonify(
        classroom=_class_dict(c, m),
        members=[{"id": x.user_id, "name": x.user.full_name or x.user.username, "role": x.role,
                  "joined_at": _iso(x.joined_at)} | ({"username": x.user.username, "group": x.group_name} if m.role == "teacher" else {})
                 for x in members],
        posts=[_post_dict(p) for p in posts],
        assignments=[_assignment_dict(a, me, m.role) for a in assignments])


@bp.patch("/classes/<int:class_id>")
@login_required
def update_class(class_id):
    me = current_user()
    _teacher(class_id, me)
    c = db.session.get(Classroom, class_id)
    data = request.get_json(silent=True) or {}
    if "name" in data:
        name = " ".join(str(data["name"]).split())[:80]
        if not name:
            return jsonify(error="Le nom ne peut pas être vide."), 400
        c.name = name
    for key in ("join_open", "archived", "join_approval"):
        if key in data:
            setattr(c, key, bool(data[key]))
    if data.get("new_code"):
        c.code = _new_code()
    _commit()
    return jsonify(classroom=_class_dict(c, _member(class_id, me)))


@bp.delete("/classes/<int:class_id>/members/<int:user_id>")
@login_required
def remove_class_member(class_id, user_id):
    """A student leaves, or a teacher removes a student. The student's own work is kept."""
    me = current_user()
    mine = _member(class_id, me)
    if user_id != me.id and mine.role != "teacher":
        abort(403)
    target = ClassMember.query.filter_by(class_id=class_id, user_id=user_id).first_or_404()
    c = db.session.get(Classroom, class_id)
    if target.role == "teacher" and ClassMember.query.filter_by(class_id=class_id, role="teacher").count() == 1:
        return jsonify(error="La classe doit garder au moins un professeur. Archivez-la plutôt."), 400
    db.session.delete(target)
    _room_remove(c.room_id, user_id)
    _commit()
    return jsonify(ok=True)


# --------------------------------------------------------------------------- posts & resources
@bp.post("/classes/<int:class_id>/posts")
@login_required
def create_post(class_id):
    me = current_user()
    _teacher(class_id, me)
    c = db.session.get(Classroom, class_id)
    form = request.form if request.files or request.form else (request.get_json(silent=True) or {})
    kind = form.get("kind") if form.get("kind") in ClassPost.KINDS else "announcement"
    title = " ".join(str(form.get("title", "")).split())[:160]
    body = str(form.get("body", "")).strip()[:10000]
    link = str(form.get("link", "")).strip()[:500]
    if link and not link.startswith(("https://", "http://")):
        return jsonify(error="Le lien doit commencer par https://"), 400
    chapter_id = form.get("chapter_id")
    post = ClassPost(class_id=class_id, author_id=me.id, kind=kind, title=title, body=body, link=link,
                     pinned=str(form.get("pinned", "")).lower() in ("1", "true", "on"),
                     chapter_id=int(chapter_id) if str(chapter_id or "").isdigit() and db.session.get(Chapter, int(chapter_id)) else None)
    file = request.files.get("file")
    if file and file.filename:
        saved = _save_upload(file, _dir("classes", class_id))
        if isinstance(saved, str):
            return jsonify(error=saved), 400
        _, post.stored_filename, post.mimetype, post.size, post.file_name = saved
    if not (title or body or post.stored_filename or link):
        return jsonify(error="Publication vide."), 400
    db.session.add(post)
    label = "📢 Annonce" if kind == "announcement" else "📎 Nouvelle ressource"
    _announce(c, me, f"{label} : {title or post.file_name or body[:80]}")
    notify.send(_students(c), "class", f"{label} · {c.name}", title or post.file_name or body[:140],
                f"/app/classes/{c.id}", data={"class_id": c.id}, actor_id=me.id)
    _commit()
    return jsonify(post=_post_dict(post)), 201


@bp.delete("/class-posts/<int:post_id>")
@login_required
def delete_post(post_id):
    me = current_user()
    post = db.session.get(ClassPost, post_id) or abort(404)
    _teacher(post.class_id, me)
    if post.stored_filename:
        path = os.path.join(_dir("classes", post.class_id), post.stored_filename)
        if os.path.isfile(path):
            os.remove(path)
    db.session.delete(post)
    _commit()
    return jsonify(ok=True)


@bp.get("/class-posts/<int:post_id>/file")
@login_required
def post_file(post_id):
    me = current_user()
    post = db.session.get(ClassPost, post_id)
    if post is None or not post.stored_filename:
        abort(404)
    _member(post.class_id, me)
    return _send(_dir("classes", post.class_id), post.stored_filename, post.mimetype, post.file_name)


# --------------------------------------------------------------------------- assignments
def _pick_questions(chapter_id, count, exam):
    query = Question.query.filter_by(published=True)
    if chapter_id:
        query = query.filter_by(chapter_id=chapter_id)
        ids = [q.id for q in query.with_entities(Question.id)]
        import random
        random.shuffle(ids)
        return ids[:count]
    if exam:
        from .learn import _weighted_exam
        return _weighted_exam(count)
    import random
    ids = [q.id for q in query.with_entities(Question.id)]
    random.shuffle(ids)
    return ids[:count]


@bp.post("/classes/<int:class_id>/assignments")
@login_required
def create_assignment(class_id):
    me = current_user()
    _teacher(class_id, me)
    c = db.session.get(Classroom, class_id)
    data = request.get_json(silent=True) or {}
    kind = data.get("kind") if data.get("kind") in Assignment.KINDS else "qcm"
    title = " ".join(str(data.get("title", "")).split())[:160]
    if not title:
        return jsonify(error="Donnez un titre au devoir."), 400
    a = Assignment(class_id=class_id, teacher_id=me.id, kind=kind, title=title,
                   instructions=str(data.get("instructions", "")).strip()[:10000])
    cid = data.get("chapter_id")
    if str(cid or "").isdigit():
        if not Chapter.query.filter_by(id=int(cid), published=True).first():
            return jsonify(error="Chapitre introuvable."), 400
        a.chapter_id = int(cid)
    if kind in ("qcm", "exam"):
        count = min(max(int(data.get("count") or 10), 1), 40)
        ids = _pick_questions(a.chapter_id, count, kind == "exam")
        if not ids:
            return jsonify(error="Pas assez de questions publiées pour ce choix."), 400
        a.question_ids_json = json.dumps(ids)
        if kind == "exam":
            a.time_limit_min = min(max(int(data.get("time_limit_min") or max(len(ids), 10)), 5), 240)
    if kind == "exercise":
        ex = Exercise.query.filter_by(id=int(data.get("exercise_id") or 0), published=True).first()
        if ex is None:
            return jsonify(error="Choisissez un exercice."), 400
        a.exercise_id, a.chapter_id = ex.id, ex.chapter_id
    if data.get("due_at"):
        try:
            a.due_at = _aware(datetime.fromisoformat(str(data["due_at"]).replace("Z", "+00:00")))
        except ValueError:
            return jsonify(error="Date limite invalide."), 400
    if "rubric" in data:
        rubric = parse_rubric(data["rubric"])
        if isinstance(rubric, str):
            return jsonify(error=rubric), 400
        a.rubric_json = json.dumps(rubric, ensure_ascii=False)
    db.session.add(a)
    due = f" · à rendre le {a.due_at.astimezone(timezone(timedelta(hours=1))):%d/%m à %Hh%M}" if a.due_at else ""
    _announce(c, me, f"📝 Nouveau devoir : {title}{due}")
    db.session.flush()
    notify.send(_students(c), "assignment", f"📝 Nouveau devoir · {c.name}", f"{title}{due}",
                f"/app/devoirs/{a.id}", data={"assignment_id": a.id}, actor_id=me.id)
    _commit()
    return jsonify(assignment=_assignment_dict(a, me, "teacher")), 201


def _assignment_for(assignment_id, me):
    a = db.session.get(Assignment, assignment_id) or abort(404)
    return a, _member(a.class_id, me)


@bp.patch("/assignments/<int:assignment_id>")
@login_required
def update_assignment(assignment_id):
    me = current_user()
    a, m = _assignment_for(assignment_id, me)
    if m.role != "teacher":
        abort(403)
    data = request.get_json(silent=True) or {}
    if "closed" in data:
        a.closed = bool(data["closed"])
    if "rubric" in data:
        rubric = parse_rubric(data["rubric"])
        if isinstance(rubric, str):
            return jsonify(error=rubric), 400
        a.rubric_json = json.dumps(rubric, ensure_ascii=False)
    if "due_at" in data:
        a.due_at = _aware(datetime.fromisoformat(str(data["due_at"]).replace("Z", "+00:00"))) if data["due_at"] else None
    _commit()
    return jsonify(assignment=_assignment_dict(a, me, "teacher"))


@bp.delete("/assignments/<int:assignment_id>")
@login_required
def delete_assignment(assignment_id):
    """Only while nobody has started it: students' work is never deleted (close it instead)."""
    me = current_user()
    a, m = _assignment_for(assignment_id, me)
    if m.role != "teacher":
        abort(403)
    if Submission.query.filter_by(assignment_id=a.id).count():
        return jsonify(error="Des élèves ont déjà commencé : fermez le devoir au lieu de le supprimer."), 400
    db.session.delete(a)
    _commit()
    return jsonify(ok=True)


@bp.get("/assignments/<int:assignment_id>")
@login_required
def assignment_detail(assignment_id):
    me = current_user()
    a, m = _assignment_for(assignment_id, me)
    data = _assignment_dict(a, me, m.role)
    data["class_name"] = db.session.get(Classroom, a.class_id).name
    if m.role == "teacher":
        subs = {s.student_id: s for s in Submission.query.filter_by(assignment_id=a.id)}
        students = (ClassMember.query.filter_by(class_id=a.class_id, role="student").all())
        data["roster"] = [{"student_id": x.user_id, "student": x.user.full_name or x.user.username, "group": x.group_name,
                           "submission": _sub_dict(subs.get(x.user_id))} for x in students if x.user]
        data["roster"].sort(key=lambda r: r["student"].lower())
        if a.question_ids:
            data["paper"] = [q.to_dict(reveal=True) for q in Question.query.filter(Question.id.in_(a.question_ids))]
        return jsonify(assignment=data)
    sub = Submission.query.filter_by(assignment_id=a.id, student_id=me.id).first()
    if a.question_ids and sub is not None:
        order = {qid: i for i, qid in enumerate(a.question_ids)}
        qs = sorted(Question.query.filter(Question.id.in_(a.question_ids)), key=lambda q: order[q.id])
        reveal = sub.status == "submitted"
        data["paper"] = [q.to_dict(reveal=reveal) for q in qs]
        if reveal:
            data["mine"] = _sub_dict(sub, with_details=True)
    if a.time_limit_min and sub is not None and sub.status == "started":
        data["ends_at"] = _iso(_aware(sub.started_at) + timedelta(minutes=a.time_limit_min))
    return jsonify(assignment=data)


@bp.post("/assignments/<int:assignment_id>/start")
@login_required
def start_assignment(assignment_id):
    me = current_user()
    a, m = _assignment_for(assignment_id, me)
    if m.role != "student":
        return jsonify(error="Réservé aux élèves de la classe."), 403
    sub = Submission.query.filter_by(assignment_id=a.id, student_id=me.id).first()
    if sub is None:
        if a.closed:
            return jsonify(error="Ce devoir est fermé."), 400
        sub = Submission(assignment_id=a.id, student_id=me.id)
        db.session.add(sub)
        db.session.commit()
    return assignment_detail(assignment_id)


@bp.post("/assignments/<int:assignment_id>/submit")
@login_required
def submit_assignment(assignment_id):
    me = current_user()
    a, m = _assignment_for(assignment_id, me)
    if m.role != "student":
        return jsonify(error="Réservé aux élèves de la classe."), 403
    sub = Submission.query.filter_by(assignment_id=a.id, student_id=me.id).first()
    if sub is None:
        sub = Submission(assignment_id=a.id, student_id=me.id)
        db.session.add(sub)
        db.session.flush()
    if sub.status == "submitted":
        return jsonify(error="Déjà rendu."), 400
    if sub.status == "returned" and a.question_ids:      # a QCM is never re-taken, only free answers
        return jsonify(error="Ce devoir ne peut pas être refait."), 400
    if a.closed:
        return jsonify(error="Ce devoir est fermé."), 400
    now = _now()
    late = bool(a.due_at and now > _aware(a.due_at) + GRACE)
    if a.question_ids:
        data = request.get_json(silent=True) or {}
        given = {int(x.get("question_id")): sorted({c for c in (x.get("chosen") or []) if isinstance(c, int)})
                 for x in (data.get("answers") or []) if isinstance(x, dict) and str(x.get("question_id", "")).isdigit()}
        over_time = bool(a.time_limit_min and now > _aware(sub.started_at) + timedelta(minutes=a.time_limit_min) + GRACE)
        details, score = [], 0
        for q in Question.query.filter(Question.id.in_(a.question_ids)):
            chosen = [] if over_time else given.get(q.id, [])     # past the timer: answers are not counted
            ok = chosen == q.answer
            score += ok
            details.append({"question_id": q.id, "chosen": chosen, "correct": ok})
        sub.score, sub.total, sub.details_json = score, len(details), json.dumps(details)
        sub.grade = round(20 * score / len(details), 2) if details else None
        late = late or over_time
        # also feeds the student's own progress, like any QCM
        db.session.add(QuizAttempt(user_id=me.id, mode="exam" if a.kind == "exam" else "practice", score=score,
                                   total=len(details), chapter_id=a.chapter_id,
                                   duration_s=int((now - _aware(sub.started_at)).total_seconds()),
                                   details_json=sub.details_json))
    else:
        sub.text = str(request.form.get("text", "")).strip()[:20000]
        file = request.files.get("file")
        if file and file.filename:
            saved = _save_upload(file, _dir("submissions", a.id))
            if isinstance(saved, str):
                return jsonify(error=saved), 400
            _, sub.stored_filename, sub.mimetype, sub.size, sub.file_name = saved
        if not sub.text and not sub.stored_filename and a.kind == "task":
            return jsonify(error="Ajoutez une réponse ou un fichier."), 400
    sub.status, sub.submitted_at, sub.late = "submitted", now, late
    if not late:                                         # SVT Points: on time, once per assignment
        from ..services import points
        points.award(me, "assignment", f"assignment:{a.id}", ref=a.title)
    notify.send([a.teacher_id], "assignment", f"Copie rendue · {a.title}",
                f"{me.full_name or me.username}{' (en retard)' if late else ''}", f"/app/devoirs/{a.id}",
                data={"assignment_id": a.id}, group=f"subs:{a.id}", push=False, actor_id=me.id)
    db.session.commit()
    return assignment_detail(assignment_id)


@bp.post("/submissions/<int:submission_id>/grade")
@login_required
def grade_submission(submission_id):
    me = current_user()
    sub = db.session.get(Submission, submission_id) or abort(404)
    _teacher(sub.assignment.class_id, me)
    data = request.get_json(silent=True) or {}
    before = {"grade": sub.grade, "status": sub.status}
    rubric = sub.assignment.rubric
    if rubric and isinstance(data.get("rubric"), dict):   # v10.1: marks per criterion → grade /20
        scores = {}
        for k, v in data["rubric"].items():
            if not str(k).isdigit() or int(k) >= len(rubric) or v in (None, ""):
                continue
            try:
                val = float(str(v).replace(",", "."))
            except ValueError:
                return jsonify(error="Point invalide dans le barème."), 400
            if not 0 <= val <= rubric[int(k)]["points"]:
                return jsonify(error=f"« {rubric[int(k)]['label']} » est sur {rubric[int(k)]['points']:g}."), 400
            scores[str(int(k))] = val
        sub.rubric_json = json.dumps(scores)
        if len(scores) == len(rubric):
            total = sum(c["points"] for c in rubric)
            sub.grade = round(20 * sum(scores.values()) / total, 2)
    elif data.get("grade") not in (None, ""):
        try:
            grade = float(str(data["grade"]).replace(",", "."))
        except ValueError:
            return jsonify(error="Note invalide."), 400
        if not 0 <= grade <= 20:
            return jsonify(error="La note est sur 20."), 400
        sub.grade = round(grade, 2)
    sub.feedback = str(data.get("feedback", sub.feedback)).strip()[:5000]
    if data.get("return_for_revision"):                   # v10.1: back to the student, who can hand in again
        if sub.assignment.question_ids:
            return jsonify(error="Un QCM ne peut pas être renvoyé pour correction."), 400
        sub.status = "returned"
        notify.send([sub.student_id], "assignment", f"↩ À reprendre · {sub.assignment.title}",
                    sub.feedback[:140] or "Le professeur vous demande de compléter votre travail.",
                    f"/app/devoirs/{sub.assignment_id}", data={"assignment_id": sub.assignment_id},
                    group=f"returned:{sub.id}", actor_id=me.id)
    if sub.grade is not None or sub.feedback:
        sub.graded_at = _now()
    if before["grade"] != sub.grade or before["status"] != sub.status:   # grade history (journal d'audit)
        audit("submission.grade", target_label=f"{sub.assignment.title} · {sub.student.username if sub.student else sub.student_id}",
              details={"assignment_id": sub.assignment_id, "student_id": sub.student_id, "from": before,
                       "to": {"grade": sub.grade, "status": sub.status}})
    if (sub.grade is not None or sub.feedback) and not data.get("return_for_revision"):
        notify.send([sub.student_id], "assignment", f"✅ Devoir corrigé · {sub.assignment.title}",
                    f"Note : {sub.grade:g}/20" if sub.grade is not None else "Le professeur a laissé un commentaire.",
                    f"/app/devoirs/{sub.assignment_id}", data={"assignment_id": sub.assignment_id},
                    group=f"graded:{sub.id}", actor_id=me.id)
    db.session.commit()
    return jsonify(submission=_sub_dict(sub))


@bp.get("/submissions/<int:submission_id>/file")
@login_required
def submission_file(submission_id):
    me = current_user()
    sub = db.session.get(Submission, submission_id)
    if sub is None or not sub.stored_filename:
        abort(404)
    m = _member(sub.assignment.class_id, me)
    if m.role != "teacher" and sub.student_id != me.id:
        abort(404)
    return _send(_dir("submissions", sub.assignment_id), sub.stored_filename, sub.mimetype, sub.file_name)


@bp.get("/assignments/mine")
@login_required
def my_assignments():
    """Every open assignment of the student's classes, soonest due first (used on Home/Today)."""
    me = current_user()
    class_ids = [m.class_id for m in ClassMember.query.filter_by(user_id=me.id, role="student")]
    rows = (Assignment.query.filter(Assignment.class_id.in_(class_ids), Assignment.closed.is_(False)).all()
            if class_ids else [])
    out = []
    for a in rows:
        d = _assignment_dict(a, me, "student")
        d["class_name"] = db.session.get(Classroom, a.class_id).name
        out.append(d)
    far = "9999"
    out.sort(key=lambda d: ((d["mine"] or {}).get("status") == "submitted", d["due_at"] or far))
    return jsonify(assignments=out)


# --------------------------------------------------------------------------- class progress
@bp.get("/classes/<int:class_id>/progress")
@login_required
def class_progress(class_id):
    """Teacher only: mastery per student and chapter (last answer to each question), plus
    assignment completion and grades. Students never see other students' results."""
    me = current_user()
    _teacher(class_id, me)
    from .learn import _chapter_mastery
    # v12: only the chapters of the class's subject (an SVT class never shows maths chapters, and back)
    from ..services import subjects as subj
    klass = db.session.get(Classroom, class_id)
    ids = subj.chapter_ids(klass.subject_slug if klass else "svt") or [-1]
    chapters = Chapter.query.filter(Chapter.published.is_(True), Chapter.id.in_(ids)) \
        .order_by(Chapter.unit_id, Chapter.position).all()
    students = [m.user for m in ClassMember.query.filter_by(class_id=class_id, role="student") if m.user]
    assignments = Assignment.query.filter_by(class_id=class_id).order_by(Assignment.id).all()
    rows = []
    for s in sorted(students, key=lambda u: (u.full_name or u.username).lower()):
        mastery = _chapter_mastery(s)
        subs = {x.assignment_id: x for x in Submission.query.filter_by(student_id=s.id).filter(
            Submission.assignment_id.in_([a.id for a in assignments] or [0]))}
        grades = [subs[a.id].grade for a in assignments if a.id in subs and subs[a.id].grade is not None]
        rows.append({"student_id": s.id, "student": s.full_name or s.username,
                     "mastery": {str(cid): v for cid, v in mastery.items()},
                     "done": sum(1 for a in assignments if a.id in subs and subs[a.id].status == "submitted"),
                     "average": round(sum(grades) / len(grades), 2) if grades else None})
    averages = {}
    for ch in chapters:
        vals = [r["mastery"][str(ch.id)]["percent"] for r in rows if str(ch.id) in r["mastery"]]
        averages[str(ch.id)] = round(sum(vals) / len(vals)) if vals else None
    return jsonify(chapters=[{"id": c.id, "title": c.title, "unit_id": c.unit_id} for c in chapters],
                   students=rows, chapter_average=averages, assignments=len(assignments))


@bp.get("/classes/<int:class_id>/attendance")
@login_required
def class_attendance(class_id):
    """Teacher only: who attended the last class calls, and for how long (from call presence)."""
    me = current_user()
    _teacher(class_id, me)
    c = db.session.get(Classroom, class_id) or abort(404)
    students = sorted((m.user for m in ClassMember.query.filter_by(class_id=class_id, role="student") if m.user),
                      key=lambda u: (u.full_name or u.username).lower())
    calls = (CallSession.query.filter_by(room_id=c.room_id).order_by(CallSession.id.desc()).limit(12).all()
             if c.room_id else [])
    now = datetime.now(timezone.utc)
    out = []
    for call in reversed(calls):
        minutes: dict[int, float] = {}
        for p in CallParticipant.query.filter_by(call_id=call.id):
            end = _aware(p.left_at) or min(_aware(p.last_seen) or now, now)
            minutes[p.user_id] = minutes.get(p.user_id, 0) + max(0.0, (end - _aware(p.joined_at)).total_seconds() / 60)
        out.append({"id": call.id, "started_at": _aware(call.started_at).isoformat() if call.started_at else None,
                    "live": call.ended_at is None,
                    "minutes": {str(s.id): round(minutes[s.id], 1) for s in students if s.id in minutes}})
    return jsonify(students=[{"id": s.id, "name": s.full_name or s.username} for s in students], calls=out)


@bp.get("/classes/<int:class_id>/missed")
@login_required
def class_missed(class_id):
    """Teacher only: the QCM questions of this class's homework that students missed most,
    to know what to explain again in class."""
    me = current_user()
    _teacher(class_id, me)
    ids = [a.id for a in Assignment.query.filter_by(class_id=class_id)]
    stats: dict[int, list[int]] = {}
    for sub in Submission.query.filter(Submission.assignment_id.in_(ids or [0]), Submission.status == "submitted"):
        for d in json.loads(sub.details_json or "[]"):
            if isinstance(d, dict) and isinstance(d.get("question_id"), int):
                s = stats.setdefault(d["question_id"], [0, 0])
                s[0] += 0 if d.get("correct") else 1
                s[1] += 1
    rows = []
    for q in Question.query.filter(Question.id.in_(list(stats) or [0])):
        wrong, total = stats[q.id]
        if wrong:
            rows.append({"question_id": q.id, "prompt": q.prompt, "chapter": q.chapter.title if getattr(q, "chapter", None) else None,
                         "wrong": wrong, "answers": total, "percent_wrong": round(100 * wrong / total),
                         "choices": q.choices, "answer": q.answer, "explanation": q.explanation})
    rows.sort(key=lambda r: (-r["percent_wrong"], -r["answers"]))
    return jsonify(questions=rows[:15])
