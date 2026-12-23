"""Profiles (v8): public profile pages, customisation, profile picture and cover image."""
import json

from flask import Blueprint, jsonify, request, send_from_directory

from ..extensions import db
from ..models import User
from ..security import audit, current_user, login_required, rate_limited
from ..services import profile_catalog, profiles, security_events

bp = Blueprint("profiles", __name__, url_prefix="/api")


def _bad(msg, code=400):
    return jsonify(error=msg), code


@bp.get("/profile/catalog")
@login_required
def catalog():
    """Free items + premium ones (price, owned). Staff are not in the points game: all open to them."""
    from ..services import points
    me = current_user()
    owned = ({k: set(v) for k, v in profile_catalog.PREMIUM.items()} if me.role != "student" else points.owned(me))
    return jsonify(profile_catalog.catalog(owned) | {"balance": points.balance(me.id) if me.role == "student" else None})


@bp.get("/profile/me")
@login_required
def my_profile():
    me = current_user()
    return jsonify(profile=profiles.view(me, me))


@bp.patch("/profile/customization")
@login_required
@rate_limited("profile-custom", default=30)
def customize():
    me = current_user()
    data = request.get_json(silent=True) or {}
    if not isinstance(data, dict):
        return _bad("Données invalides.")
    if "visibility" in data:
        if data["visibility"] not in profile_catalog.VISIBILITY:
            return _bad("Visibilité invalide.")
        me.profile_visibility = data["visibility"]
    if "bio" in data:
        me.bio = " ".join(str(data["bio"] or "").split(" "))[:400].strip()
    current = profile_catalog.load(me.profile_json)
    merged = {**current, **{k: v for k, v in data.items() if k in profile_catalog.DEFAULTS}}
    try:
        from ..services.points import unlocked_items       # phase 9 premium items
        allowed = unlocked_items(me)
    except ImportError:
        allowed = None
    clean, err = profile_catalog.clean(merged, strict=True, allowed=allowed)
    if err:
        return _bad(err)
    me.profile_json = json.dumps(clean)
    db.session.commit()
    return jsonify(profile=profiles.view(me, me))


def _upload(kind: str, attr: str, max_side: int):
    me = current_user()
    f = request.files.get("file")
    if not f:
        return _bad("Aucune image reçue.")
    data = f.read(profiles.COVER_MAX + 1)
    name, err = profiles.store_image(data, kind, max_side)
    if err:
        security_events.record("upload_rejected", me, f"{kind}: {err}", commit=True)
        return _bad(err)
    profiles.remove_image(kind, getattr(me, attr))
    setattr(me, attr, name)
    audit(f"account.{kind[:-1]}_update", me)
    db.session.commit()
    return jsonify(profile=profiles.view(me, me))


@bp.post("/profile/photo")
@login_required
@rate_limited("profile-img", default=10)
def upload_photo():
    return _upload("photos", "photo_filename", 512)


@bp.post("/profile/cover")
@login_required
@rate_limited("profile-img", default=10)
def upload_cover():
    return _upload("covers", "cover_filename", 1600)


@bp.delete("/profile/photo")
@login_required
def delete_photo():
    me = current_user()
    profiles.remove_image("photos", me.photo_filename)
    me.photo_filename = None
    db.session.commit()
    return jsonify(profile=profiles.view(me, me))


@bp.delete("/profile/cover")
@login_required
def delete_cover():
    me = current_user()
    profiles.remove_image("covers", me.cover_filename)
    me.cover_filename = None
    db.session.commit()
    return jsonify(profile=profiles.view(me, me))


@bp.get("/profiles/<username>")
@login_required
def profile_page(username):
    me = current_user()
    user = User.query.filter_by(username=str(username)[:80]).first()
    if user is None or not profiles.can_view(me, user):
        return _bad("Profil introuvable ou privé.", 404)          # same answer: no account discovery
    return jsonify(profile=profiles.view(me, user))


@bp.get("/users/<int:user_id>/cover")
@login_required
def cover(user_id):
    user = db.session.get(User, user_id)
    if not user or not user.cover_filename or not profiles.can_view(current_user(), user):
        return _bad("Image introuvable.", 404)
    resp = send_from_directory(profiles.path_of("covers"), user.cover_filename, mimetype="image/jpeg", max_age=86400)
    resp.headers["Cache-Control"] = "private, max-age=86400"
    return resp
