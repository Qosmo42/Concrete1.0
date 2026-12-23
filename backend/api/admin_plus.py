"""v10.2 admin tools: modules per role, user import (CSV) and bulk actions, lesson history and
scheduled publication. Every route is permission-guarded and every change is audited."""
import csv
import io
import json
import secrets
import string
from datetime import datetime, timezone

from flask import Blueprint, jsonify, request

from ..extensions import db
from ..models import AuditLog, Lesson, LessonRevision, ROLE_LABELS, Setting, User
from ..permissions import can_edit_content, can_manage_role, can_manage_user
from ..security import audit, current_user, permission_required, rate_limited
from ..services import modules
from ..services.validation import clean_email, clean_massar, clean_profile, clean_username, password_error

bp = Blueprint("admin_plus", __name__, url_prefix="/api/admin")

MAX_IMPORT_ROWS = 500
MAX_REVISIONS = 30


def _json():
    return request.get_json(silent=True) or {}


def _bad(msg, code=400):
    return jsonify(error=msg), code


# =========================================================================== modules
@bp.get("/modules")
@permission_required("system.manage")
def get_modules():
    st = modules.state()
    return jsonify(roles=[{"id": r, "label": ROLE_LABELS[r]} for r in modules.ROLES],
                   modules=[{"id": k, "label": m["label"], "desc": m["desc"], "off": st.get(k, [])}
                            for k, m in modules.MODULES.items()])


@bp.put("/modules")
@permission_required("system.manage")
def put_modules():
    before = modules.state()
    data, err = modules.clean(_json().get("off"))
    if err:
        return _bad(err)
    Setting.put(modules.KEY, json.dumps(data))
    audit("modules.update", target_label="modules", details={"from": before, "to": data})
    db.session.commit()
    return get_modules()


# =========================================================================== user import
ALIASES = {
    "username": ("username", "identifiant", "login", "utilisateur"),
    "full_name": ("full_name", "nom", "nom complet", "name", "nom_complet"),
    "role": ("role", "rôle"),
    "email": ("email", "e-mail", "mail", "courriel"),
    "massar_code": ("massar_code", "massar", "code massar"),
    "class_name": ("class_name", "classe", "class"),
    "school": ("school", "établissement", "etablissement", "lycée", "lycee"),
}
ROLE_WORDS = {"student": "student", "eleve": "student", "élève": "student", "etudiant": "student",
              "professor": "professor", "prof": "professor", "professeur": "professor", "enseignant": "professor",
              "admin": "admin", "administrateur": "admin"}


def _temp_password() -> str:
    alphabet = string.ascii_letters + string.digits
    while True:
        core = "".join(secrets.choice(alphabet) for _ in range(10))
        pw = f"Svt-{core}"
        if any(c.isdigit() for c in core) and not password_error(pw):
            return pw


def _parse_csv(raw: str) -> tuple[list[dict], str | None]:
    raw = raw.lstrip("﻿").strip()
    if not raw:
        return [], "Le fichier est vide."
    first = raw.splitlines()[0]
    delim = ";" if first.count(";") >= first.count(",") and ";" in first else ("\t" if "\t" in first else ",")
    reader = csv.reader(io.StringIO(raw), delimiter=delim)
    rows = [r for r in reader if any(c.strip() for c in r)]
    if len(rows) < 2:
        return [], "Ajoutez une ligne d'en-tête puis au moins un compte."
    header = [h.strip().lower() for h in rows[0]]
    index = {}
    for field, names in ALIASES.items():
        for i, h in enumerate(header):
            if h in names:
                index[field] = i
                break
    if "username" not in index or "full_name" not in index:
        return [], "Colonnes obligatoires : « username » (identifiant) et « full_name » (nom)."
    if len(rows) - 1 > MAX_IMPORT_ROWS:
        return [], f"{MAX_IMPORT_ROWS} comptes maximum par import."
    out = []
    for n, r in enumerate(rows[1:], start=2):
        out.append({"line": n, **{f: (r[i].strip() if i < len(r) else "") for f, i in index.items()}})
    return out, None


def _check_rows(rows, actor):
    seen_u, seen_e, seen_m = set(), set(), set()
    checked = []
    for row in rows:
        errs = []
        role = ROLE_WORDS.get((row.get("role") or "student").strip().lower())
        if not role:
            errs.append(f"Rôle inconnu « {row.get('role')} ».")
            role = "student"
        elif not can_manage_role(actor, role):
            errs.append("Vous ne pouvez pas créer ce rôle.")
        username, e = clean_username(row.get("username"))
        errs += [e] if e else []
        email, e = clean_email(row.get("email"))
        errs += [e] if e else []
        massar, e = clean_massar(row.get("massar_code")) if role == "student" else (None, None)
        errs += [e] if e else []
        if not row.get("full_name"):
            errs.append("Nom manquant.")
        status = "error" if errs else "ok"
        if not errs:
            if username.lower() in seen_u or (email and email in seen_e) or (massar and massar in seen_m):
                status, errs = "error", ["En double dans le fichier."]
            elif User.query.filter(db.func.lower(User.username) == username.lower()).first() \
                    or (email and User.query.filter_by(email=email).first()) \
                    or (massar and User.query.filter_by(massar_code=massar).first()):
                status, errs = "exists", ["Un compte existe déjà (identifiant, e-mail ou Massar) : il ne sera pas modifié."]
        seen_u.add(username.lower())
        if email:
            seen_e.add(email)
        if massar:
            seen_m.add(massar)
        checked.append({"line": row["line"], "username": username, "full_name": row.get("full_name", "")[:160],
                        "role": role, "email": email, "massar_code": massar,
                        "class_name": row.get("class_name", ""), "school": row.get("school", ""),
                        "status": status, "errors": errs})
    return checked


@bp.post("/users/import")
@permission_required("users.manage")
@rate_limited("users_import", default=10)
def import_users():
    """dry_run=true → preview only. Otherwise creates the 'ok' rows; existing accounts are never touched.
    Temporary passwords are returned ONCE (never stored in clear) so the admin can hand them out."""
    actor, data = current_user(), _json()
    raw = str(data.get("csv", ""))
    if len(raw) > 2_000_000:
        return _bad("Fichier trop volumineux (2 Mo maximum).")
    rows, err = _parse_csv(raw)
    if err:
        return _bad(err)
    checked = _check_rows(rows, actor)
    summary = {s: sum(1 for r in checked if r["status"] == s) for s in ("ok", "exists", "error")}
    if data.get("dry_run", True):
        return jsonify(rows=checked, summary=summary)
    created = []
    for r in checked:
        if r["status"] != "ok":
            continue
        user = User(username=r["username"], email=r["email"], massar_code=r["massar_code"], role=r["role"])
        for k, v in clean_profile({"full_name": r["full_name"], "class_name": r["class_name"], "school": r["school"]}).items():
            setattr(user, k, v)
        pw = _temp_password()
        user.set_password(pw)
        db.session.add(user)
        created.append({"username": user.username, "full_name": user.full_name, "role": user.role,
                        "class_name": user.class_name, "password": pw})
    audit("user.import", target_label=f"{len(created)} compte(s)",
          details={"created": len(created), "skipped": summary["exists"] + summary["error"]})
    db.session.commit()
    return jsonify(created=created, summary=summary, rows=checked), 201


@bp.post("/users/bulk")
@permission_required("users.manage")
def bulk_users():
    actor, data = current_user(), _json()
    action = data.get("action")
    if action not in ("block", "unblock", "logout"):
        return _bad("Action inconnue.")
    ids = [int(i) for i in data.get("ids", []) if str(i).isdigit()][:500]
    done, skipped = [], []
    for user in User.query.filter(User.id.in_(ids)).all():
        if not can_manage_user(actor, user):
            skipped.append(user.username)
            continue
        if action == "block" and user.role == "super_admin":
            others = User.query.filter(User.role == "super_admin", User.is_active.is_(True), User.id != user.id).count()
            if others == 0:
                skipped.append(user.username)
                continue
        if action in ("block", "unblock"):
            target = action == "unblock"
            if user.is_active == target:
                continue
            user.is_active = target
        user.session_version += 1
        done.append(user.username)
    audit(f"user.bulk_{action}", target_label=f"{len(done)} compte(s)", details={"users": done[:100], "skipped": skipped[:100]})
    db.session.commit()
    return jsonify(done=len(done), skipped=skipped)


# =========================================================================== lesson history
def snapshot(lesson: Lesson, user, reason="edit") -> None:
    """Store the lesson's CURRENT text (call before changing it). Keeps the last MAX_REVISIONS."""
    data = {f: getattr(lesson, f) for f in LessonRevision.FIELDS}
    last = LessonRevision.query.filter_by(lesson_id=lesson.id).order_by(LessonRevision.id.desc()).first()
    if last and json.loads(last.data_json) == data:
        return
    db.session.add(LessonRevision(lesson_id=lesson.id, user_id=user.id if user else None, reason=reason,
                                  data_json=json.dumps(data, ensure_ascii=False)))
    db.session.flush()
    old = [r.id for r in LessonRevision.query.filter_by(lesson_id=lesson.id).order_by(LessonRevision.id.desc())
           .offset(MAX_REVISIONS).all()]
    if old:
        LessonRevision.query.filter(LessonRevision.id.in_(old)).delete(synchronize_session=False)


def changes_text(lesson: Lesson, data: dict) -> bool:
    for f in LessonRevision.FIELDS:
        if f in data:
            new = data[f]
            if isinstance(new, list):
                new = "\n".join(map(str, new))
            if f == "chapter_id":
                new = int(new) if new else None
            if (new if new is not None else "") != (getattr(lesson, f) if getattr(lesson, f) is not None else ""):
                return True
    return False


def _rev_dict(r: LessonRevision, full=False):
    d = {"id": r.id, "reason": r.reason, "created_at": r.created_at.isoformat(),
         "by": (r.user.full_name or r.user.username) if r.user else "—"}
    data = json.loads(r.data_json)
    d["title"] = data.get("title", "")
    d["chars"] = len(data.get("content") or "")
    if full:
        d["data"] = data
    return d


def _editable(lesson_id):
    lesson = db.get_or_404(Lesson, lesson_id)
    if not can_edit_content(current_user(), lesson):
        return None, _bad("Vous ne pouvez pas modifier cette leçon.", 403)
    return lesson, None


@bp.get("/lessons/<int:lesson_id>/revisions")
@permission_required("content.manage_own")
def list_revisions(lesson_id):
    lesson, denied = _editable(lesson_id)
    if denied:
        return denied
    rows = LessonRevision.query.filter_by(lesson_id=lesson.id).order_by(LessonRevision.id.desc()).all()
    return jsonify(revisions=[_rev_dict(r) for r in rows],
                   current={f: getattr(lesson, f) for f in LessonRevision.FIELDS})


@bp.get("/lessons/<int:lesson_id>/revisions/<int:rev_id>")
@permission_required("content.manage_own")
def get_revision(lesson_id, rev_id):
    lesson, denied = _editable(lesson_id)
    if denied:
        return denied
    r = LessonRevision.query.filter_by(id=rev_id, lesson_id=lesson.id).first_or_404()
    return jsonify(revision=_rev_dict(r, full=True))


@bp.post("/lessons/<int:lesson_id>/revisions/<int:rev_id>/restore")
@permission_required("content.manage_own")
def restore_revision(lesson_id, rev_id):
    from ..services import retrieval
    lesson, denied = _editable(lesson_id)
    if denied:
        return denied
    r = LessonRevision.query.filter_by(id=rev_id, lesson_id=lesson.id).first_or_404()
    me = current_user()
    snapshot(lesson, me, reason="restore")
    for f, v in json.loads(r.data_json).items():
        if f in LessonRevision.FIELDS:
            setattr(lesson, f, v)
    # Restored text must be checked again by a human, like any edit.
    lesson.verified = False
    lesson.verified_by_id = None
    if lesson.origin != "ai_draft":
        lesson.published = False
    retrieval.index_lesson(lesson)
    audit("lesson.restore", lesson, details={"revision": r.id})
    db.session.commit()
    return jsonify(lesson=lesson.to_dict())


# =========================================================================== scheduled publication
def parse_publish_at(value):
    """'' / None → None. Otherwise an ISO date in the future (naive values are read as UTC)."""
    if value in (None, ""):
        return None, None
    try:
        dt = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None, "Date de publication invalide."
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    if dt <= datetime.now(timezone.utc):
        return None, "La date de publication programmée doit être dans le futur."
    return dt, None


def publish_due(now=None) -> int:
    """Publish lessons whose publish_at has passed. Staff lessons must be verified first: an
    unverified one stays waiting (the admin list shows it) — nothing is published unchecked."""
    now = now or datetime.now(timezone.utc)
    n = 0
    for lesson in Lesson.query.filter(Lesson.publish_at.isnot(None), Lesson.publish_at <= now).all():
        if lesson.verified or lesson.origin == "ai_draft":
            lesson.published = True
            lesson.publish_at = None
            db.session.add(AuditLog(actor_id=None, actor_label="système", action="lesson.publish_scheduled",
                                    target_type="lesson", target_id=lesson.id, target_label=lesson.title, ip=""))
            n += 1
    if n:
        db.session.commit()
    return n
