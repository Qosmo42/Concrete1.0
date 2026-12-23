"""v11 Ilmova: subjects, BAC branches, subject dashboards, subject teachers & discussion spaces.

Public: the catalogue (GET /api/subjects, /api/branches, /api/subjects/<slug>).
Logged in: dashboards with personal progress, choosing one's branch, contacting a subject's
professor (private conversation) and joining the subject's discussion space.
Admin: editing subjects and branches, assigning subjects to professors.
"""
from flask import Blueprint, abort, jsonify, request
from sqlalchemy import func

from ..extensions import db
from ..models import (BacBranch, BacExam, Chapter, ClassMember, Classroom, Exercise, Lesson, LessonProgress, Question,
                      Room, RoomMember, Subject, Unit, User, Video, VideoProgress, split_csv, utcnow)
from ..permissions import can_manage_user, has_permission
from ..security import audit, current_user, limiter, login_required, permission_required
from ..services import subjects as subj

bp = Blueprint("subjects", __name__, url_prefix="/api")

HEX = "0123456789abcdefABCDEF"


def _subject_or_404(slug) -> Subject:
    s = subj.subject(slug)
    if s is None or (not s.active and not has_permission(current_user(), "content.manage_all")):
        abort(404)
    return s


def _branches_for(slug: str) -> list[str]:
    return [b.slug for b in BacBranch.query.filter_by(active=True).order_by(BacBranch.position)
            if slug in split_csv(b.subjects)]


def _counts(s: Subject, branch: str | None) -> dict:
    ids = subj.chapter_ids(s.slug, branch) or []
    lessons = Lesson.query.filter(Lesson.chapter_id.in_(ids or [-1]), Lesson.published.is_(True)).count()
    videos = Video.query.filter_by(status="published", subject_slug=s.slug).count()
    return {"chapter_count": len(ids), "lesson_count": lessons, "video_count": videos,
            "question_count": Question.query.filter(Question.chapter_id.in_(ids or [-1]), Question.published.is_(True)).count(),
            "exercise_count": Exercise.query.filter(Exercise.chapter_id.in_(ids or [-1]), Exercise.published.is_(True)).count()}


def _teachers(slug: str) -> list[User]:
    rows = User.query.filter(User.role == "professor", User.is_active.is_(True), User.password_hash.isnot(None)).all()
    return [u for u in rows if slug in split_csv(u.subject_slugs)]


def _teacher_brief(u: User) -> dict:
    return {"id": u.id, "name": u.full_name or u.username, "username": u.username, "school": u.school,
            "bio": u.bio[:280], "photo_url": u.to_dict()["photo_url"], "subjects": split_csv(u.subject_slugs)}


# --------------------------------------------------------------------------- catalogue
@bp.get("/subjects")
def list_subjects():
    me = current_user()
    branch = subj.effective_branch(me, request.args.get("branch"))
    # ?all=1 (content managers only) also lists switched-off subjects, for the admin editor
    show_all = request.args.get("all") == "1" and me is not None and has_permission(me, "content.manage_all")
    query = Subject.query if show_all else Subject.query.filter_by(active=True)
    rows = query.order_by(Subject.position).all()
    br = subj.branch(branch) if branch else None
    out = []
    for s in rows:
        d = s.to_dict() | {"branches": _branches_for(s.slug)} | _counts(s, branch)
        d["in_my_branch"] = (s.slug in split_csv(br.subjects)) if br else True
        out.append(d)
    return jsonify(subjects=out, branch=branch)


@bp.get("/branches")
def list_branches():
    me = current_user()
    show_all = request.args.get("all") == "1" and me is not None and has_permission(me, "content.manage_all")
    query = BacBranch.query if show_all else BacBranch.query.filter_by(active=True)
    return jsonify(branches=[b.to_dict() for b in query.order_by(BacBranch.position)])


@bp.get("/subjects/<slug>")
def subject_detail(slug):
    s = _subject_or_404(slug)
    branch = subj.effective_branch(current_user(), request.args.get("branch"))
    return jsonify(subject=s.to_dict() | {"branches": _branches_for(s.slug)} | _counts(s, branch), branch=branch)


@bp.get("/subjects/<slug>/dashboard")
def subject_dashboard(slug):
    """Everything the subject home page needs, in one call."""
    from .learn import _chapter_mastery
    s = _subject_or_404(slug)
    me = current_user()
    branch = subj.effective_branch(me, request.args.get("branch"))
    ids = subj.chapter_ids(s.slug, branch) or []
    chapters = Chapter.query.filter(Chapter.id.in_(ids or [-1])).order_by(Chapter.position).all()
    units = {u.id: u for u in Unit.query.filter(Unit.id.in_({c.unit_id for c in chapters if c.unit_id} or {-1}))}
    mastery = _chapter_mastery(me) if me else {}
    done = {lp.lesson_id for lp in LessonProgress.query.filter_by(user_id=me.id)} if me else set()
    ch_out = []
    for c in chapters:
        lesson_ids = [l.id for l in c.lessons if l.published]
        ch_out.append({"id": c.id, "title": c.title, "title_ar": c.title_ar, "unit_id": c.unit_id,
                       "unit": units[c.unit_id].title if c.unit_id in units else None,
                       "lessons": len(lesson_ids), "lessons_done": len(done & set(lesson_ids)),
                       "first_lesson_id": lesson_ids[0] if lesson_ids else None,
                       "mastery": mastery.get(c.id)})
    videos = Video.query.filter_by(status="published", subject_slug=s.slug) \
        .order_by(Video.published_at.desc().nullslast(), Video.id.desc()).limit(40).all()
    videos = [v for v in videos if subj.branch_ok(v.branches, branch)][:8]
    prog = {}
    if me:
        prog = {p.video_id: p for p in VideoProgress.query.filter(VideoProgress.user_id == me.id,
                                                                  VideoProgress.video_id.in_([v.id for v in videos] or [-1]))}
    from .videos import video_dict
    exams = BacExam.query.filter_by(published=True, subject_slug=s.slug).filter(BacExam.branch.in_((branch or "", ""))) \
        .order_by(BacExam.year.desc()).limit(6).all() if branch else \
        BacExam.query.filter_by(published=True, subject_slug=s.slug).order_by(BacExam.year.desc()).limit(6).all()
    lessons_total = sum(c["lessons"] for c in ch_out)
    lessons_done = sum(c["lessons_done"] for c in ch_out)
    answered = [m for m in (mastery.get(c.id) for c in chapters) if m]
    weak = sorted((c for c in ch_out if c["mastery"] and c["mastery"]["percent"] < 60), key=lambda c: c["mastery"]["percent"])
    space = Room.query.filter_by(subject_slug=s.slug, kind="group").first()
    return jsonify(
        subject=s.to_dict() | {"branches": _branches_for(s.slug)} | _counts(s, branch),
        branch=branch, branch_has_subject=(not branch or s.slug in split_csv(getattr(subj.branch(branch), "subjects", ""))),
        chapters=ch_out,
        progress={"lessons_done": lessons_done, "lessons_total": lessons_total,
                  "percent": round(100 * lessons_done / lessons_total) if lessons_total else 0,
                  "quiz_answers": sum(m["answered"] for m in answered),
                  "quiz_percent": round(100 * sum(m["correct"] for m in answered) / max(1, sum(m["answered"] for m in answered)))
                  if answered else None} if me else None,
        weak_chapters=weak[:5],
        videos=[video_dict(v, me, progress=prog.get(v.id)) for v in videos] if me else
        [{"id": v.id, "title": v.title, "duration_label": None, "author": v.author} for v in videos],
        bac_exams=[e.to_dict() for e in exams],
        teachers=[_teacher_brief(u) for u in _teachers(s.slug)] if me else [],
        space={"room_id": space.id, "members": len(space.members),
               "joined": bool(me and RoomMember.query.filter_by(room_id=space.id, user_id=me.id).first())} if space else None,
        logged_in=me is not None,
    )


# --------------------------------------------------------------------------- the student's branch
@bp.patch("/me/branch")
@login_required
def set_my_branch():
    me = current_user()
    value = str((request.get_json(silent=True) or {}).get("branch") or "").strip().lower()
    if value and subj.branch(value) is None:
        return jsonify(error="Filière inconnue."), 400
    me.branch = value
    db.session.commit()
    return jsonify(branch=me.branch, user=me.to_dict(private=True))


# --------------------------------------------------------------------------- teachers & discussion
@bp.get("/subjects/<slug>/teachers")
@login_required
def subject_teachers(slug):
    s = _subject_or_404(slug)
    return jsonify(teachers=[_teacher_brief(u) for u in _teachers(s.slug)])


@bp.post("/subjects/<slug>/contact")
@login_required
def contact_teacher(slug):
    """Open (or reuse) the private conversation between the student and a professor of the subject."""
    from .messages import _commit_and_notify, _event, _room_dict, can_contact
    s = _subject_or_404(slug)
    me = current_user()
    tid = (request.get_json(silent=True) or {}).get("teacher_id")
    teachers = _teachers(s.slug)
    teacher = next((t for t in teachers if str(t.id) == str(tid)), None) if tid else (teachers[0] if len(teachers) == 1 else None)
    if teacher is None:
        return jsonify(error="Choisissez un professeur de cette matière."), 400
    if not can_contact(me, teacher):
        return jsonify(error="Vous ne pouvez pas écrire à cette personne."), 403
    key = f"{min(me.id, teacher.id)}:{max(me.id, teacher.id)}"
    room = Room.query.filter_by(direct_key=key).first()
    if room is None:
        if not limiter.allow(f"msgroom:{me.id}", 20):
            return jsonify(error="Trop de conversations créées. Patientez une minute."), 429
        room = Room(kind="direct", direct_key=key, created_by_id=me.id)
        room.members = [RoomMember(user_id=me.id), RoomMember(user_id=teacher.id)]
        db.session.add(room)
        db.session.flush()
        _event(room.id, "room", user_id=me.id)
        _commit_and_notify()
    return jsonify(room=_room_dict(room, me), teacher=_teacher_brief(teacher))


@bp.post("/subjects/<slug>/space")
@login_required
def join_space(slug):
    """The subject's open discussion space: one group conversation per subject. Any member can
    read and write; the subject's professors and the admins moderate it (group admins)."""
    from .messages import _commit_and_notify, _event, _room_dict
    s = _subject_or_404(slug)
    me = current_user()
    room = Room.query.filter_by(subject_slug=s.slug, kind="group").first()
    if room is None:
        room = Room(kind="group", title=f"Espace {s.short or s.name} · Ilmova"[:80], created_by_id=me.id,
                    subject_slug=s.slug)
        db.session.add(room)
        db.session.flush()
    member = RoomMember.query.filter_by(room_id=room.id, user_id=me.id).first()
    if member is None:
        moderator = has_permission(me, "content.manage_all") or s.slug in split_csv(me.subject_slugs)
        db.session.add(RoomMember(room_id=room.id, user_id=me.id, is_admin=bool(moderator)))
        db.session.flush()
        _event(room.id, "room", user_id=me.id)
        _commit_and_notify()
    return jsonify(room=_room_dict(room, me))


@bp.post("/subjects/<slug>/space/leave")
@login_required
def leave_space(slug):
    s = _subject_or_404(slug)
    room = Room.query.filter_by(subject_slug=s.slug, kind="group").first()
    if room:
        RoomMember.query.filter_by(room_id=room.id, user_id=current_user().id).delete()
        db.session.commit()
    return jsonify(ok=True)


# --------------------------------------------------------------------------- teacher overview
@bp.get("/teacher/subjects")
@permission_required("teaching.dashboard")
def teacher_subjects():
    """A professor's subjects with what they published in each (content they own)."""
    me = current_user()
    mine = subj.teacher_subjects(me) or ([s.slug for s in Subject.query.order_by(Subject.position)]
                                         if has_permission(me, "content.manage_all") else ["svt"])
    out = []
    for slug in mine:
        s = subj.subject(slug)
        if s is None:
            continue
        ids = subj.chapter_ids(slug) or []
        out.append(s.to_dict() | {
            "my_lessons": Lesson.query.filter(Lesson.created_by_id == me.id, Lesson.chapter_id.in_(ids or [-1])).count(),
            "my_exercises": Exercise.query.filter(Exercise.created_by_id == me.id, Exercise.chapter_id.in_(ids or [-1])).count(),
            "my_questions": Question.query.filter(Question.created_by_id == me.id, Question.chapter_id.in_(ids or [-1])).count(),
            "my_videos": Video.query.filter_by(created_by_id=me.id, subject_slug=slug).count(),
            "my_classes": Classroom.query.join(ClassMember, ClassMember.class_id == Classroom.id)
            .filter(ClassMember.user_id == me.id, ClassMember.role == "teacher", Classroom.subject_slug == slug,
                    Classroom.archived.is_(False)).count(),
            "to_review": Lesson.query.filter(Lesson.chapter_id.in_(ids or [-1]), Lesson.verified.is_(False),
                                             Lesson.origin == "ai_draft").count(),
        })
    return jsonify(subjects=out, restricted=bool(subj.teacher_subjects(me)))


# --------------------------------------------------------------------------- administration
@bp.patch("/admin/subjects/<slug>")
@permission_required("content.manage_all")
def admin_update_subject(slug):
    s = subj.subject(slug) or abort(404)
    data = request.get_json(silent=True) or {}
    for field, limit in (("name", 80), ("name_ar", 80), ("short", 12), ("tagline", 200), ("icon", 20)):
        if field in data:
            value = " ".join(str(data[field] or "").split())[:limit]
            if field == "name" and not value:
                return jsonify(error="Le nom est obligatoire."), 400
            setattr(s, field, value)
    if "color" in data:
        c = str(data["color"] or "")
        if len(c) != 7 or c[0] != "#" or any(ch not in HEX for ch in c[1:]):
            return jsonify(error="Couleur au format #rrggbb."), 400
        s.color = c
    if "active" in data:
        s.active = bool(data["active"])
    if "position" in data and str(data["position"]).isdigit():
        s.position = int(data["position"])
    audit("subject.update", s, s.name)
    db.session.commit()
    return jsonify(subject=s.to_dict())


@bp.patch("/admin/branches/<slug>")
@permission_required("content.manage_all")
def admin_update_branch(slug):
    b = subj.branch(slug) or abort(404)
    data = request.get_json(silent=True) or {}
    for field, limit in (("name", 120), ("name_ar", 120), ("track", 40)):
        if field in data:
            setattr(b, field, " ".join(str(data[field] or "").split())[:limit] or getattr(b, field))
    if "subjects" in data:
        tags = data["subjects"] if isinstance(data["subjects"], list) else split_csv(str(data["subjects"]))
        b.subjects = ",".join(t for t in tags if t in subj.SUBJECT_SLUGS)
    if "active" in data:
        b.active = bool(data["active"])
    audit("branch.update", b, b.name)
    db.session.commit()
    return jsonify(branch=b.to_dict())


@bp.put("/admin/users/<int:user_id>/subjects")
@permission_required("users.manage")
def admin_set_user_subjects(user_id):
    """Which subjects a professor teaches (limits what they can publish and moderate)."""
    me = current_user()
    user = db.get_or_404(User, user_id)
    if user.id != me.id and not can_manage_user(me, user):
        abort(403)
    data = request.get_json(silent=True) or {}
    tags = data.get("subjects") if isinstance(data.get("subjects"), list) else split_csv(str(data.get("subjects") or ""))
    user.subject_slugs = ",".join(dict.fromkeys(t for t in tags if t in subj.SUBJECT_SLUGS))
    if "branch" in data:
        value = str(data.get("branch") or "")
        user.branch = value if value in subj.BRANCH_SLUGS else ""
    audit("user.subjects", user, user.username, {"subjects": user.subject_slugs})
    db.session.commit()
    return jsonify(user=user.to_dict(private=True))


# --------------------------------------------------------------------------- v12 universal dashboard
@bp.get("/me/dashboard")
@login_required
def my_dashboard():
    """Everything the home page shows, from real rows only (empty lists when there is nothing).
    One call for the website and the Android app."""
    from datetime import date, datetime, timedelta, timezone
    from ..models import (Assignment, ClassPost, Document, LiveSession, Notification, PlanItem, QuizAttempt,
                          RoomMessage, StudyEvent, StudyPlan, Submission)
    from .learn import _chapter_mastery
    from .messages import _room_dict
    me = current_user()
    now = utcnow()
    branch = me.branch or None
    br = subj.branch(branch) if branch else None
    active = [s for s in Subject.query.filter_by(active=True).order_by(Subject.position)]
    mine = [s for s in active if not br or s.slug in split_csv(br.subjects)]
    mastery = _chapter_mastery(me)
    done_ids = {p.lesson_id for p in LessonProgress.query.filter_by(user_id=me.id)}
    subjects_out, weak, next_lessons = [], [], []
    for s in mine:
        ids = subj.chapter_ids(s.slug, branch) or []
        lessons = Lesson.query.filter(Lesson.chapter_id.in_(ids or [-1]), Lesson.published.is_(True)) \
            .order_by(Lesson.chapter_id, Lesson.id).all()
        answered = [mastery[c] for c in ids if c in mastery]
        n_ans = sum(m["answered"] for m in answered)
        subjects_out.append(s.to_dict() | {
            "lessons_total": len(lessons), "lessons_done": sum(1 for l in lessons if l.id in done_ids),
            "percent": round(100 * sum(1 for l in lessons if l.id in done_ids) / len(lessons)) if lessons else 0,
            "quiz_answers": n_ans,
            "quiz_percent": round(100 * sum(m["correct"] for m in answered) / n_ans) if n_ans else None})
        nxt = next((l for l in lessons if l.id not in done_ids), None)
        if nxt:
            next_lessons.append({"subject": s.slug, "lesson_id": nxt.id, "title": nxt.title,
                                 "chapter": nxt.chapter.title if nxt.chapter else None})
        for cid in ids:
            m = mastery.get(cid)
            if m and m["answered"] >= 3 and m["percent"] < 60:
                ch = db.session.get(Chapter, cid)
                weak.append({"subject": s.slug, "chapter_id": cid, "title": ch.title if ch else "", "percent": m["percent"]})
    weak.sort(key=lambda w: w["percent"])

    # recently opened lessons (study events), newest first, no duplicates
    recent, seen = [], set()
    for e in StudyEvent.query.filter_by(user_id=me.id, kind="lesson").order_by(StudyEvent.id.desc()).limit(40):
        if e.ref_id in seen or len(recent) >= 6:
            continue
        seen.add(e.ref_id)
        l = db.session.get(Lesson, e.ref_id) if e.ref_id else None
        if l and l.published:
            recent.append({"lesson_id": l.id, "title": l.title, "chapter": l.chapter.title if l.chapter else None,
                           "subject": subj.subject_of(l), "at": e.created_at.isoformat()})

    # classes: assignments, announcements, live sessions
    memberships = ClassMember.query.filter_by(user_id=me.id).all()
    class_ids = [m.class_id for m in memberships]
    student_classes = [m.class_id for m in memberships if m.role == "student"]
    assignments = []
    if student_classes:
        for a in Assignment.query.filter(Assignment.class_id.in_(student_classes), Assignment.closed.is_(False)).all():
            sub = Submission.query.filter_by(assignment_id=a.id, student_id=me.id).first()
            if sub is not None and sub.status == "submitted":
                continue
            c = db.session.get(Classroom, a.class_id)
            assignments.append({"id": a.id, "title": a.title, "kind": a.kind, "class_id": a.class_id,
                                "class_name": c.name if c else "", "subject": c.subject_slug if c else None,
                                "due_at": a.due_at.isoformat() if a.due_at else None})
        assignments.sort(key=lambda a: a["due_at"] or "9999")
    announcements = []
    if class_ids:
        for p in ClassPost.query.filter(ClassPost.class_id.in_(class_ids), ClassPost.kind == "announcement") \
                .order_by(ClassPost.pinned.desc(), ClassPost.id.desc()).limit(5):
            c = db.session.get(Classroom, p.class_id)
            announcements.append({"id": p.id, "class_id": p.class_id, "class_name": c.name if c else "",
                                  "title": p.title, "body": p.body[:300],
                                  "author": (p.author.full_name or p.author.username) if p.author else None,
                                  "at": p.created_at.isoformat()})
    live = []
    if class_ids:
        for s in LiveSession.query.filter(LiveSession.class_id.in_(class_ids), LiveSession.status.in_(("scheduled", "live"))) \
                .order_by(LiveSession.status != "live", LiveSession.scheduled_at).limit(5):
            c = db.session.get(Classroom, s.class_id)
            live.append({"id": s.id, "class_id": s.class_id, "class_name": c.name if c else "", "title": s.title,
                         "status": s.status, "scheduled_at": s.scheduled_at.isoformat() if s.scheduled_at else None,
                         "subject": c.subject_slug if c else None})

    # conversations with the latest message first
    rooms = []
    for m in RoomMember.query.filter_by(user_id=me.id).all():
        last = RoomMessage.query.filter_by(room_id=m.room_id).order_by(RoomMessage.id.desc()).first()
        if last is not None:
            rooms.append((last.id, m.room))
    rooms.sort(key=lambda r: -r[0])
    conversations = []
    for _, room in rooms[:4]:
        d = _room_dict(room, me)
        conversations.append({k: d.get(k) for k in ("id", "kind", "title", "unread", "last_message", "last_message_at", "presence", "other_username")})

    t = date.today()
    plan = StudyPlan.query.filter_by(user_id=me.id).first()
    today_items = [i.to_dict() for i in PlanItem.query.filter_by(user_id=me.id, day=t).order_by(PlanItem.id)]
    week_ago = now - timedelta(days=7)
    month_ago = now - timedelta(days=30)
    quizzes = QuizAttempt.query.filter(QuizAttempt.user_id == me.id, QuizAttempt.created_at >= month_ago).all()
    slugs = [s.slug for s in mine]
    resources = {
        "videos": [{"id": v.id, "title": v.title, "subject": v.subject_slug}
                   for v in Video.query.filter(Video.status == "published", Video.subject_slug.in_(slugs or ["-"]))
                   .order_by(Video.published_at.desc().nullslast(), Video.id.desc()).limit(4)],
        "documents": [{"id": d.id, "title": d.title, "subject": d.subject_slug or "svt"}
                      for d in Document.query.filter(Document.published.is_(True), Document.status == "ready",
                                                     Document.subject_slug.in_(slugs or ["-"]))
                      .order_by(Document.created_at.desc()).limit(4)],
        "exams": [{"id": e.id, "title": e.title, "year": e.year, "subject": e.subject_slug}
                  for e in BacExam.query.filter(BacExam.published.is_(True), BacExam.subject_slug.in_(slugs or ["-"]))
                  .filter(BacExam.branch.in_((branch or "", ""))).order_by(BacExam.id.desc()).limit(4)],
    }
    return jsonify(
        user={"id": me.id, "name": me.full_name or me.username, "role": me.role},
        branch=br.to_dict() if br else None,
        subjects=subjects_out,
        recent_lessons=recent,
        next_lessons=next_lessons,
        weak_chapters=weak[:6],
        assignments=assignments[:6],
        announcements=announcements,
        live_sessions=live,
        conversations=conversations,
        unread_notifications=Notification.query.filter_by(user_id=me.id).filter(Notification.read_at.is_(None)).count(),
        plan={"today": today_items,
              "overdue": PlanItem.query.filter(PlanItem.user_id == me.id, PlanItem.day < t, PlanItem.done.is_(False)).count(),
              "bac_days_left": (plan.bac_date - t).days if plan and plan.bac_date else None},
        stats={"study_actions_7d": StudyEvent.query.filter(StudyEvent.user_id == me.id, StudyEvent.created_at >= week_ago).count(),
               "quizzes_30d": len(quizzes),
               "quiz_percent_30d": round(100 * sum(q.score for q in quizzes) / sum(q.total for q in quizzes))
               if quizzes and sum(q.total for q in quizzes) else None,
               "lessons_done": len(done_ids)},
        resources=resources,
    )
