"""User management for admins: list, create, edit, block, roles, reset links, delete, audit."""
import os
import uuid

import pymupdf
from flask import Blueprint, current_app, jsonify, request, send_from_directory
from sqlalchemy import func, or_

from ..extensions import db
from ..models import AuditLog, LoginEvent, ROLE_LABELS, User
from ..permissions import can_manage_role, can_manage_user, manageable_roles
from ..security import audit, current_user, permission_required
from ..services import mailer, tokens
from ..services.attachments import sniff
from ..services.validation import (clean_email, clean_list, clean_massar, clean_profile,
                                   clean_username, password_error)

bp = Blueprint("users", __name__)

FORBIDDEN = "Vous ne pouvez pas gérer ce compte (rôle égal ou supérieur au vôtre)."


def _json():
    return request.get_json(silent=True) or {}


def _bad(msg, code=400):
    return jsonify(error=msg), code


def _active_super_admins(exclude_id=None) -> int:
    q = User.query.filter_by(role="super_admin", is_active=True)
    if exclude_id:
        q = q.filter(User.id != exclude_id)
    return q.count()


def _conflict(username, email, massar, exclude_id=None):
    q = User.query.filter(User.id != exclude_id) if exclude_id else User.query
    if username and q.filter(User.username == username).first():
        return "Cet identifiant est déjà utilisé."
    if email and q.filter(User.email == email).first():
        return "Cette adresse email est déjà utilisée."
    if massar and q.filter(User.massar_code == massar).first():
        return "Ce code Massar est déjà associé à un autre compte."
    return None


@bp.get("/api/admin/users/meta")
@permission_required("users.view")
def meta():
    actor = current_user()
    counts = dict(db.session.query(User.role, func.count(User.id)).group_by(User.role).all())
    return jsonify(roles=[{"id": r, "label": l} for r, l in ROLE_LABELS.items()],
                   manageable_roles=manageable_roles(actor), counts=counts,
                   email_enabled=mailer.configured())


@bp.get("/api/admin/users")
@permission_required("users.view")
def list_users():
    q = User.query
    role = request.args.get("role")
    if role in ROLE_LABELS:
        q = q.filter(User.role == role)
    status = request.args.get("status")
    if status == "active":
        q = q.filter(User.is_active.is_(True))
    elif status == "blocked":
        q = q.filter(User.is_active.is_(False))
    if (term := request.args.get("q", "").strip()):
        like = f"%{term}%"
        q = q.filter(or_(User.username.ilike(like), User.full_name.ilike(like), User.email.ilike(like),
                         User.massar_code.ilike(like), User.school.ilike(like), User.class_name.ilike(like)))
    page = max(1, request.args.get("page", 1, type=int))
    per = min(100, max(10, request.args.get("per_page", 25, type=int)))
    total = q.count()
    rows = q.order_by(User.created_at.desc()).offset((page - 1) * per).limit(per).all()
    actor = current_user()
    return jsonify(total=total, page=page, per_page=per,
                   users=[u.to_dict(private=True) | {"can_manage": can_manage_user(actor, u)} for u in rows])


@bp.post("/api/admin/users")
@permission_required("users.manage")
def create_user():
    actor, data = current_user(), _json()
    role = data.get("role", "student")
    if not can_manage_role(actor, role):
        return _bad("Vous ne pouvez pas créer un compte avec ce rôle.", 403)
    username, e1 = clean_username(data.get("username"))
    email, e2 = clean_email(data.get("email"), required=bool(data.get("invite")))
    massar, e3 = clean_massar(data.get("massar_code")) if role == "student" else (None, None)
    full_name = str(data.get("full_name", "")).strip()
    if not full_name:
        return _bad("Le nom complet est obligatoire.")
    for e in (e1, e2, e3):
        if e:
            return _bad(e)
    if (c := _conflict(username, email, massar)):
        return _bad(c, 409)

    user = User(username=username, email=email, massar_code=massar, role=role)
    _apply_profile(user, data)
    invite = bool(data.get("invite"))
    if not invite:
        if (e := password_error(str(data.get("password", "")))):
            return _bad(e)
        user.set_password(data["password"])
    db.session.add(user)
    db.session.flush()
    result = {"user": user.to_dict(private=True)}
    if invite:
        raw = tokens.issue(user, "invite")
        link = tokens.link(raw, "invite")
        sent = mailer.send(email, "Invitation à rejoindre Ilmova",
                           f"Bonjour {full_name},\n\n{actor.full_name or actor.username} vous invite sur Ilmova en tant que "
                           f"{ROLE_LABELS[role].lower()}.\nChoisissez votre mot de passe avec ce lien (valable 7 jours) :\n"
                           f"{link}\n\nIlmova")
        result.update(invite_link=None if sent else link, email_sent=sent)
    audit("user.create", user, details={"role": role, "invite": invite})
    db.session.commit()
    return jsonify(result), 201


def _apply_profile(user, data):
    for k, v in clean_profile(data).items():
        setattr(user, k, v)
    if "assigned_modules" in data:
        user.assigned_modules = clean_list(data["assigned_modules"])
    if "assigned_classes" in data:
        user.assigned_classes = clean_list(data["assigned_classes"])


@bp.get("/api/admin/users/<int:user_id>")
@permission_required("users.view")
def get_user(user_id):
    user = db.get_or_404(User, user_id)
    logins = LoginEvent.query.filter_by(user_id=user.id).order_by(LoginEvent.created_at.desc()).limit(30).all()
    by = AuditLog.query.filter_by(actor_id=user.id).order_by(AuditLog.created_at.desc()).limit(30).all()
    on = AuditLog.query.filter_by(target_type="user", target_id=user.id).order_by(AuditLog.created_at.desc()).limit(30).all()
    return jsonify(user=user.to_dict(private=True) | {"can_manage": can_manage_user(current_user(), user)},
                   logins=[e.to_dict() for e in logins], activity=[a.to_dict() for a in by],
                   history=[a.to_dict() for a in on])


@bp.patch("/api/admin/users/<int:user_id>")
@permission_required("users.manage")
def update_user(user_id):
    actor, user, data = current_user(), db.get_or_404(User, user_id), _json()
    if not can_manage_user(actor, user):
        return _bad(FORBIDDEN, 403)
    changes = {}
    if "role" in data and data["role"] != user.role:
        if not can_manage_role(actor, data["role"]):
            return _bad("Vous ne pouvez pas attribuer ce rôle.", 403)
        if user.role == "super_admin" and _active_super_admins(exclude_id=user.id) == 0:
            return _bad("Impossible : c'est le dernier super administrateur actif.")
        changes["role"] = [user.role, data["role"]]
        user.role = data["role"]
        user.session_version += 1   # new permissions apply at next login
    if "is_active" in data and bool(data["is_active"]) != user.is_active:
        if not data["is_active"] and user.role == "super_admin" and _active_super_admins(exclude_id=user.id) == 0:
            return _bad("Impossible : c'est le dernier super administrateur actif.")
        user.is_active = bool(data["is_active"])
        user.session_version += 1
        changes["is_active"] = user.is_active
    if "username" in data:
        username, e = clean_username(data["username"])
        if e:
            return _bad(e)
        if (c := _conflict(username, None, None, exclude_id=user.id)):
            return _bad(c, 409)
        user.username = username
    if "email" in data:
        email, e = clean_email(data["email"])
        if e:
            return _bad(e)
        if (c := _conflict(None, email, None, exclude_id=user.id)):
            return _bad(c, 409)
        user.email = email
    if "massar_code" in data:
        massar, e = clean_massar(data["massar_code"])
        if e:
            return _bad(e)
        if (c := _conflict(None, None, massar, exclude_id=user.id)):
            return _bad(c, 409)
        user.massar_code = massar
    _apply_profile(user, data)
    fields = sorted(k for k in data if k not in ("role", "is_active"))
    action = "user.block" if changes.get("is_active") is False else \
             "user.unblock" if changes.get("is_active") is True else \
             "user.role_change" if "role" in changes else "user.update"
    audit(action, user, details={**changes, "fields": fields} if fields else changes)
    db.session.commit()
    return jsonify(user=user.to_dict(private=True) | {"can_manage": True})


@bp.post("/api/admin/users/<int:user_id>/reset-link")
@permission_required("users.manage")
def reset_link(user_id):
    """Generate a one-time password link. Emailed if SMTP works, otherwise shown to the admin
    to hand over in person. The admin never sees or sets the user's new password."""
    actor, user = current_user(), db.get_or_404(User, user_id)
    if not can_manage_user(actor, user):
        return _bad(FORBIDDEN, 403)
    purpose = "invite" if user.password_hash is None else "reset"
    raw = tokens.issue(user, purpose)
    link = tokens.link(raw, purpose)
    sent = bool(user.email) and mailer.send(
        user.email, "Ilmova — définir votre mot de passe",
        f"Bonjour {user.full_name or user.username},\n\nOuvrez ce lien pour choisir votre mot de passe :\n{link}\n\nIlmova")
    audit("user.reset_link", user, details={"emailed": sent})
    db.session.commit()
    return jsonify(email_sent=sent, link=None if sent else link,
                   expires="7 jours" if purpose == "invite" else "1 heure")


@bp.post("/api/admin/users/<int:user_id>/logout-everywhere")
@permission_required("users.manage")
def logout_everywhere(user_id):
    actor, user = current_user(), db.get_or_404(User, user_id)
    if not can_manage_user(actor, user):
        return _bad(FORBIDDEN, 403)
    user.session_version += 1
    audit("user.force_logout", user)
    db.session.commit()
    return jsonify(ok=True)


@bp.delete("/api/admin/users/<int:user_id>")
@permission_required("users.manage")
def delete_user(user_id):
    actor, user = current_user(), db.get_or_404(User, user_id)
    if not can_manage_user(actor, user):
        return _bad(FORBIDDEN, 403)
    if _json().get("confirm") != user.username:
        return _bad("Confirmation requise : saisissez l'identifiant exact du compte.")
    if user.role == "super_admin" and _active_super_admins(exclude_id=user.id) == 0:
        return _bad("Impossible : c'est le dernier super administrateur actif.")
    audit("user.delete", user, target_label=f"{user.username} ({user.role})")
    _remove_photo(user)
    _remove_personal_images(user)
    db.session.delete(user)     # content they created stays (created_by -> NULL)
    db.session.commit()
    return jsonify(ok=True)


def _remove_personal_images(user):
    """v9.1: private pictures (chat wallpaper, AI images) leave with the account."""
    from ..models import GeneratedImage
    from ..services import profiles
    profiles.remove_image("wallpapers", user.chat_wallpaper)
    for img in GeneratedImage.query.filter_by(user_id=user.id).all():
        profiles.remove_image("ai_images", img.file)
        db.session.delete(img)


# ---- professor photo ---------------------------------------------------------------
def _photo_dir():
    path = os.path.join(current_app.config["UPLOAD_DIR"], "photos")
    os.makedirs(path, exist_ok=True)
    return path


def _remove_photo(user):
    if user.photo_filename:
        try:
            os.remove(os.path.join(_photo_dir(), user.photo_filename))
        except OSError:
            pass
        user.photo_filename = None


@bp.post("/api/admin/users/<int:user_id>/photo")
@permission_required("users.manage")
def upload_photo(user_id):
    actor, user = current_user(), db.get_or_404(User, user_id)
    if not can_manage_user(actor, user):
        return _bad(FORBIDDEN, 403)
    f = request.files.get("file")
    data = f.read(3 * 1024 * 1024 + 1) if f else b""
    kind = sniff(data[:16])
    if kind not in ("png", "jpeg", "webp") or len(data) > 3 * 1024 * 1024:
        return _bad("Photo invalide : JPG, PNG ou WEBP, 3 Mo maximum.")
    try:
        with pymupdf.open(stream=data, filetype=kind) as doc:   # re-encode: strips EXIF/GPS
            page = doc[0]
            zoom = min(1.0, 512 / max(page.rect.width, page.rect.height, 1))
            jpeg = page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), alpha=False).tobytes("jpeg", jpg_quality=85)
    except Exception:
        return _bad("Impossible de lire cette image.")
    _remove_photo(user)
    user.photo_filename = f"{uuid.uuid4().hex}.jpg"
    with open(os.path.join(_photo_dir(), user.photo_filename), "wb") as fh:
        fh.write(jpeg)
    audit("user.photo_update", user)
    db.session.commit()
    return jsonify(user=user.to_dict(private=True))


@bp.get("/api/users/<int:user_id>/photo")
def photo(user_id):
    """Staff photos are public (professor directory). A student's photo is only served to
    signed-in members allowed to see that student's profile (v8)."""
    from ..services.profiles import can_view
    user = db.session.get(User, user_id)
    if not user or not user.photo_filename or not user.is_active:
        return _bad("Photo introuvable.", 404)
    if user.role == "student" and not can_view(current_user(), user):
        return _bad("Photo introuvable.", 404)
    resp = send_from_directory(_photo_dir(), user.photo_filename, max_age=3600)
    if user.role == "student":
        resp.headers["Cache-Control"] = "private, max-age=3600"
    return resp


# ---- audit log -------------------------------------------------------------------
@bp.get("/api/admin/audit")
@permission_required("audit.view")
def audit_log():
    q = AuditLog.query
    if (action := request.args.get("action")):
        q = q.filter(AuditLog.action.like(f"{action}%"))
    if (term := request.args.get("q", "").strip()):
        like = f"%{term}%"
        q = q.filter(or_(AuditLog.actor_label.ilike(like), AuditLog.target_label.ilike(like)))
    page = max(1, request.args.get("page", 1, type=int))
    total = q.count()
    rows = q.order_by(AuditLog.created_at.desc()).offset((page - 1) * 50).limit(50).all()
    return jsonify(total=total, page=page, entries=[r.to_dict() for r in rows])
