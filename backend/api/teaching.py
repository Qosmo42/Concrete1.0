"""v10.1 — Espace professeur : demandes d'inscription, ajout d'élèves en lot, groupes, export de la classe,
duplication et relance des devoirs, boîte de correction unifiée.

Every route checks that the caller is a TEACHER MEMBER of the class concerned (same rule as classes.py).
"""
import csv
import io
from datetime import datetime

from flask import Blueprint, Response, abort, jsonify, request

from ..extensions import db
from ..models import Assignment, ClassJoinRequest, ClassMember, Classroom, Submission, User
from ..security import audit, current_user, limiter, login_required
from ..services import notify
from .classes import MAX_STUDENTS, _assignment_dict, _commit, _iso, _room_add, _sub_dict, _teacher

bp = Blueprint("teaching", __name__, url_prefix="/api")


def _safe_cell(value) -> str:
    """CSV injection guard: a cell starting with = + - @ is shown as text by spreadsheets."""
    text = str(value if value is not None else "")
    return f"'{text}" if text[:1] in ("=", "+", "-", "@", "\t", "\r") else text


def _add_student(c: Classroom, user: User) -> bool:
    if ClassMember.query.filter_by(class_id=c.id, user_id=user.id).first():
        return False
    db.session.add(ClassMember(class_id=c.id, user_id=user.id, role="student"))
    _room_add(c.room_id, user.id)
    ClassJoinRequest.query.filter_by(class_id=c.id, user_id=user.id).delete()
    return True


# --------------------------------------------------------------------------- inscriptions
@bp.get("/classes/<int:class_id>/requests")
@login_required
def join_requests(class_id):
    _teacher(class_id, current_user())
    rows = ClassJoinRequest.query.filter_by(class_id=class_id).order_by(ClassJoinRequest.created_at).all()
    return jsonify(requests=[{"id": r.id, "user_id": r.user_id, "name": r.user.full_name or r.user.username,
                              "username": r.user.username, "class_name": r.user.class_name or "",
                              "requested_at": _iso(r.created_at)} for r in rows if r.user])


@bp.post("/classes/<int:class_id>/requests/<int:request_id>/<action>")
@login_required
def answer_request(class_id, request_id, action):
    me = current_user()
    _teacher(class_id, me)
    if action not in ("approve", "reject"):
        abort(404)
    r = ClassJoinRequest.query.filter_by(id=request_id, class_id=class_id).first_or_404()
    c = db.session.get(Classroom, class_id)
    user = r.user
    db.session.delete(r)
    db.session.flush()
    if action == "approve":
        if ClassMember.query.filter_by(class_id=c.id, role="student").count() >= MAX_STUDENTS:
            return jsonify(error="La classe est complète."), 400
        _add_student(c, user)
        notify.send([user.id], "class", f"✅ Bienvenue dans « {c.name} »", "Votre professeur a accepté votre demande.",
                    f"/app/classes/{c.id}", data={"class_id": c.id}, actor_id=me.id)
    else:
        notify.send([user.id], "class", f"Demande refusée · {c.name}", "Vérifiez le code avec votre professeur.",
                    "/app/classes", data={"class_id": c.id}, actor_id=me.id, push=False)
    _commit()
    return jsonify(ok=True)


@bp.post("/classes/<int:class_id>/members/add")
@login_required
def add_members(class_id):
    """Add EXISTING student accounts by username or e-mail (one per line, or a pasted CSV column)."""
    me = current_user()
    _teacher(class_id, me)
    if not limiter.allow(f"classadd:{me.id}", 10):
        return jsonify(error="Trop d'ajouts d'affilée. Patientez une minute."), 429
    raw = (request.get_json(silent=True) or {}).get("names", "")
    names = []
    for line in str(raw).replace(";", "\n").replace(",", "\n").splitlines():
        n = line.strip().strip('"').strip()
        if n and n.lower() not in {x.lower() for x in names} and n.lower() not in ("username", "identifiant", "email"):
            names.append(n[:120])
    if not names:
        return jsonify(error="Collez au moins un identifiant."), 400
    if len(names) > 200:
        return jsonify(error="200 élèves maximum par ajout."), 400
    c = db.session.get(Classroom, class_id)
    report = {"added": [], "already": [], "unknown": [], "not_student": []}
    added_ids = []
    room_left = MAX_STUDENTS - ClassMember.query.filter_by(class_id=c.id, role="student").count()
    for n in names:
        u = User.query.filter(db.func.lower(User.username) == n.lower()).first() or \
            User.query.filter(db.func.lower(User.email) == n.lower()).first()
        if u is None:
            report["unknown"].append(n)
        elif u.role != "student":
            report["not_student"].append(n)
        elif room_left <= 0:
            report.setdefault("full", []).append(n)
        elif _add_student(c, u):
            report["added"].append(u.full_name or u.username)
            added_ids.append(u.id)
            room_left -= 1
        else:
            report["already"].append(u.full_name or u.username)
    if added_ids:
        notify.send(added_ids,
                    "class", f"Vous avez été ajouté(e) à « {c.name} »", "Retrouvez votre classe dans « Mes classes ».",
                    f"/app/classes/{c.id}", data={"class_id": c.id}, actor_id=me.id, push=False)
    audit("class.members_add", target_label=c.name, details={k: len(v) for k, v in report.items()})
    _commit()
    return jsonify(report=report)


@bp.patch("/classes/<int:class_id>/members/<int:user_id>")
@login_required
def set_group(class_id, user_id):
    _teacher(class_id, current_user())
    m = ClassMember.query.filter_by(class_id=class_id, user_id=user_id, role="student").first_or_404()
    m.group_name = " ".join(str((request.get_json(silent=True) or {}).get("group", "")).split())[:40]
    _commit()
    return jsonify(ok=True, group=m.group_name)


@bp.get("/classes/<int:class_id>/export")
@login_required
def export_class(class_id):
    """Liste de classe (CSV, séparateur ;) : nom, identifiant, groupe, devoirs rendus, moyenne des notes."""
    me = current_user()
    _teacher(class_id, me)
    c = db.session.get(Classroom, class_id)
    assignments = [a.id for a in Assignment.query.filter_by(class_id=class_id)]
    buf = io.StringIO()
    buf.write("﻿")                          # Excel opens UTF-8 correctly
    w = csv.writer(buf, delimiter=";")
    w.writerow(["Nom", "Identifiant", "Groupe", "Inscrit le", "Devoirs rendus", f"sur {len(assignments)}", "En retard", "Moyenne /20"])
    for m in sorted((x for x in c.members if x.role == "student" and x.user), key=lambda x: (x.group_name, (x.user.full_name or x.user.username).lower())):
        subs = Submission.query.filter(Submission.student_id == m.user_id, Submission.assignment_id.in_(assignments or [-1]),
                                       Submission.status == "submitted").all()
        grades = [s.grade for s in subs if s.grade is not None]
        w.writerow([_safe_cell(m.user.full_name or ""), _safe_cell(m.user.username), _safe_cell(m.group_name),
                    m.joined_at.date().isoformat() if m.joined_at else "", len(subs), len(assignments),
                    sum(1 for s in subs if s.late), f"{sum(grades) / len(grades):.2f}".replace(".", ",") if grades else ""])
    audit("class.export", target_label=c.name)
    db.session.commit()
    name = f"classe-{c.code}-{datetime.now():%Y%m%d}.csv"
    return Response(buf.getvalue(), mimetype="text/csv; charset=utf-8",
                    headers={"Content-Disposition": f'attachment; filename="{name}"', "Cache-Control": "no-store"})


# --------------------------------------------------------------------------- devoirs
@bp.post("/assignments/<int:assignment_id>/duplicate")
@login_required
def duplicate_assignment(assignment_id):
    """Copy an assignment (same questions, rubric, instructions) into this class or another class I teach."""
    me = current_user()
    a = db.session.get(Assignment, assignment_id) or abort(404)
    _teacher(a.class_id, me)
    target = int((request.get_json(silent=True) or {}).get("class_id") or a.class_id)
    _teacher(target, me)
    copy = Assignment(class_id=target, teacher_id=me.id, kind=a.kind, title=f"{a.title} (copie)"[:160] if target == a.class_id else a.title,
                      instructions=a.instructions, chapter_id=a.chapter_id, exercise_id=a.exercise_id,
                      question_ids_json=a.question_ids_json, time_limit_min=a.time_limit_min, rubric_json=a.rubric_json,
                      closed=True)                 # closed until the teacher sets a date and opens it
    db.session.add(copy)
    _commit()
    return jsonify(assignment=_assignment_dict(copy, me, "teacher")), 201


@bp.post("/assignments/<int:assignment_id>/remind")
@login_required
def remind(assignment_id):
    """Relancer les élèves qui n'ont pas encore rendu (ou seulement ceux qu'on coche)."""
    me = current_user()
    a = db.session.get(Assignment, assignment_id) or abort(404)
    _teacher(a.class_id, me)
    if not limiter.allow(f"remind:{a.id}", 3):
        return jsonify(error="Relance déjà envoyée il y a peu. Réessayez dans une minute."), 429
    wanted = {int(i) for i in (request.get_json(silent=True) or {}).get("student_ids") or [] if str(i).isdigit()}
    done = {s.student_id for s in Submission.query.filter_by(assignment_id=a.id, status="submitted")}
    students = [m.user_id for m in ClassMember.query.filter_by(class_id=a.class_id, role="student")]
    targets = [u for u in students if u not in done and (not wanted or u in wanted)]
    if targets:
        due = f" avant le {a.due_at:%d/%m}" if a.due_at else ""
        notify.send(targets, "assignment", f"⏰ Rappel · {a.title}", f"Pensez à rendre ce devoir{due}.",
                    f"/app/devoirs/{a.id}", data={"assignment_id": a.id}, actor_id=me.id)
    _commit()
    return jsonify(sent=len(targets))


# --------------------------------------------------------------------------- boîte de correction
@bp.get("/teacher/inbox")
@login_required
def inbox():
    """Copies rendues à corriger dans toutes mes classes (les QCM sont notés automatiquement)."""
    me = current_user()
    class_ids = [m.class_id for m in ClassMember.query.filter_by(user_id=me.id, role="teacher")]
    if not class_ids:
        return jsonify(items=[], counts={"to_grade": 0, "graded": 0, "returned": 0}, classes=[])
    classes = {c.id: c.name for c in Classroom.query.filter(Classroom.id.in_(class_ids))}
    rows = (Submission.query.join(Assignment, Submission.assignment_id == Assignment.id)
            .filter(Assignment.class_id.in_(class_ids), Assignment.kind.in_(("task", "exercise")),
                    Submission.status.in_(("submitted", "returned")))
            .order_by(Submission.submitted_at).all())
    state = request.args.get("state", "to_grade")
    groups = {(m.class_id, m.user_id): m.group_name for m in ClassMember.query.filter(ClassMember.class_id.in_(class_ids))}

    def st(s):
        return "returned" if s.status == "returned" else "graded" if s.graded_at or s.grade is not None else "to_grade"
    counts = {"to_grade": 0, "graded": 0, "returned": 0}
    items = []
    for s in rows:
        counts[st(s)] += 1
        if st(s) == state:
            a = s.assignment
            items.append(_sub_dict(s) | {"state": st(s), "assignment_id": a.id, "assignment": a.title, "kind": a.kind,
                                         "class_id": a.class_id, "class_name": classes.get(a.class_id, ""),
                                         "group": groups.get((a.class_id, s.student_id), ""), "rubric_def": a.rubric,
                                         "instructions": a.instructions})
    return jsonify(items=items[:300], counts=counts, classes=[{"id": k, "name": v} for k, v in classes.items()])
