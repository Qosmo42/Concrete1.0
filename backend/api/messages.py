"""Messaging between people: student <-> teacher, classmates, and groups.

Who can talk to whom (checked on every write, never trusted from the client):
  * staff (professor, admin) can reach any active account;
  * a student can reach staff, and students of the same class (same class name and school).
A room is readable only by its members: anybody else gets 404, admins included, because
private conversations stay private. Messages arrive live through /api/messages/stream (SSE).
"""
import json
import os
import time
import uuid
import re
import shutil
from datetime import datetime, timedelta, timezone

from flask import Blueprint, Response, current_app, jsonify, request, send_from_directory, stream_with_context
from sqlalchemy import false, func, or_

from ..extensions import db
from ..models import ROLE_RANK, MessageReaction, Notification, Room, RoomEvent, RoomMember, RoomMessage, User
from ..security import current_user, limiter, login_required, rate_limited
from ..services import attachments as att_store
from ..services import live
from ..services.docx_text import is_docx

bp = Blueprint("messages", __name__, url_prefix="/api/messages")

MAX_BODY = 4000
MAX_FILE_BYTES = 15 * 1024 * 1024
MAX_USER_BYTES = 300 * 1024 * 1024
MAX_GROUP_MEMBERS = 80
MESSAGES_PER_MINUTE = 40
STREAM_SECONDS = 50          # the browser reconnects by itself, resuming from the last event id
DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"


def _now():
    return datetime.now(timezone.utc)


def _norm(value: str) -> str:
    return " ".join((value or "").lower().split())


def _is_staff(user: User) -> bool:
    return ROLE_RANK.get(user.role, 0) >= ROLE_RANK["professor"]


def _share_class(a_id: int, b_id: int) -> bool:
    from ..models import ClassMember
    mine = db.session.query(ClassMember.class_id).filter_by(user_id=a_id)
    return db.session.query(ClassMember.id).filter(ClassMember.user_id == b_id,
                                                   ClassMember.class_id.in_(mine)).first() is not None


def can_contact(a: User, b: User) -> bool:
    if a.id == b.id or not a.is_active or not b.is_active or b.password_hash is None:
        return False
    if _is_staff(a) or _is_staff(b):
        return True
    if _share_class(a.id, b.id):
        return True
    # Self-declared profile fields are weak proof: v8 requires the SAME non-empty class AND school
    # (before: an empty school matched any school). Set STUDENT_CONTACT_POLICY=classes to allow only
    # teacher-created classes (joined with the class code).
    if current_app.config.get("STUDENT_CONTACT_POLICY", "profile") == "classes":
        return False
    same_class = _norm(a.class_name) and _norm(a.class_name) == _norm(b.class_name)
    same_school = _norm(a.school) and _norm(a.school) == _norm(b.school)
    return bool(same_class and same_school)


def _membership(room_id: int, user: User) -> RoomMember:
    member = RoomMember.query.filter_by(room_id=room_id, user_id=user.id).first()
    if member is None:
        from flask import abort
        abort(404)
    return member


def _event(room_id: int, kind: str, message_id: int | None = None, user_id: int | None = None) -> None:
    db.session.add(RoomEvent(room_id=room_id, kind=kind, message_id=message_id, user_id=user_id))


def _commit_and_notify() -> None:
    db.session.commit()
    live.notify()


def _user_brief(u: User) -> dict:
    return {"id": u.id, "name": u.full_name or u.username, "username": u.username, "role": u.role,
            "class_name": u.class_name if u.role == "student" else "",
            "photo_url": f"/api/users/{u.id}/photo?v={u.photo_filename[:8]}" if u.photo_filename else None}


def _room_dict(room: Room, me: User) -> dict:
    members = [m for m in room.members if m.user is not None]
    mine = next((m for m in members if m.user_id == me.id), None)
    others = [m.user for m in members if m.user_id != me.id]
    if room.kind == "direct":
        title = (others[0].full_name or others[0].username) if others else "Conversation"
    else:
        title = room.title or "Groupe"
    last = (RoomMessage.query.filter_by(room_id=room.id).order_by(RoomMessage.id.desc()).first())
    unread = (RoomMessage.query.filter(RoomMessage.room_id == room.id, RoomMessage.id > (mine.last_read_id if mine else 0),
                                       RoomMessage.sender_id != me.id, RoomMessage.deleted_at.is_(None)).count())
    preview = None
    if last:
        text = "Message supprimé" if last.deleted_at else (last.body or {"image": "📷 Photo", "audio": "🎤 Audio",
                                                                             "file": f"📎 {last.file_name}"}.get(last.kind, ""))
        who = "Vous" if last.sender_id == me.id else ((last.sender.full_name or last.sender.username) if last.sender else "")
        preview = {"text": text[:140], "sender": who, "created_at": last.created_at.isoformat()}
    prefs = _prefs(mine)
    other = others[0] if room.kind == "direct" and others else None
    return {"id": room.id, "kind": room.kind, "title": title, "is_admin": bool(mine and mine.is_admin),
            "prefs": prefs, "presence": presence(me, other) if other else None,
            "other_username": other.username if other else None,
            "members": [_user_brief(m.user) | {"is_admin": m.is_admin, "last_read_id": m.last_read_id} for m in members],
            "last_message": preview, "unread": unread, "last_read_id": mine.last_read_id if mine else 0,
            "last_message_at": room.last_message_at.isoformat()}


# --------------------------------------------------------------------------- v8: presence & settings
ONLINE_WINDOW = timedelta(minutes=2)
WALLPAPERS = ("default", "dots", "dna", "leaves", "cells", "ocean", "sunset", "plain",
              # v9.1: drawn patterns (static SVG), soft gradients, and the user's own image
              "doodle", "molecules", "topo", "botanic", "aurora", "mint", "dusk", "sand", "custom")
SOUNDS = ("default", "chime", "pop", "bell", "drop", "none")
HEX = re.compile(r"^#[0-9a-fA-F]{6}$")


def _aware(dt):
    return dt.replace(tzinfo=timezone.utc) if dt is not None and dt.tzinfo is None else dt


def _shares_room(a_id: int, b_id: int) -> bool:
    mine = db.session.query(RoomMember.room_id).filter_by(user_id=a_id)
    return db.session.query(RoomMember.id).filter(RoomMember.user_id == b_id, RoomMember.room_id.in_(mine)).first() is not None


def presence(viewer: User, user: User) -> dict:
    """Online / last seen, following the person's privacy choice (everyone | contacts | nobody)."""
    vis = user.last_seen_visibility or "contacts"
    allowed = viewer.id == user.id or vis == "everyone" or (
        vis == "contacts" and (_shares_room(viewer.id, user.id) or can_contact(viewer, user)))
    if not allowed or user.last_seen_at is None:
        return {"online": None, "last_seen": None}
    seen = _aware(user.last_seen_at)
    return {"online": _now() - seen < ONLINE_WINDOW, "last_seen": seen.isoformat()}


def _prefs(m: RoomMember | None) -> dict:
    if m is None:
        return {}
    muted = m.muted_until is not None and _aware(m.muted_until) > _now()
    return {"pinned": m.pinned_at is not None, "archived": m.archived_at is not None, "muted": muted,
            "muted_until": _aware(m.muted_until).isoformat() if muted else None, "notify": m.notify,
            "wallpaper": m.wallpaper, "bubble_color": m.bubble_color, "sound": m.sound,
            "wallpaper_dim": m.wallpaper_dim or 0, "wallpaper_url": _wallpaper_url(m.user)}


def _wallpaper_url(user: User | None) -> str | None:
    """Address of my own wallpaper image; the version suffix busts the browser cache after a change."""
    return f"/api/messages/wallpaper?v={user.chat_wallpaper[:8]}" if user is not None and user.chat_wallpaper else None


@bp.get("/settings")
@login_required
def get_settings():
    me = current_user()
    return jsonify(last_seen_visibility=me.last_seen_visibility, wallpapers=list(WALLPAPERS), sounds=list(SOUNDS),
                   wallpaper_url=_wallpaper_url(me))


# --------------------------------------------------------------------------- v9.1: my chat wallpaper image
@bp.post("/wallpaper")
@login_required
@rate_limited("chat-wallpaper", default=10)
def upload_wallpaper():
    """One personal background image per user (checked and re-encoded as JPEG, like profile covers:
    no EXIF/GPS, no hidden payload). It can then be chosen as `custom` in any conversation."""
    from ..services import profiles, security_events
    me = current_user()
    f = request.files.get("file")
    if not f:
        return jsonify(error="Aucune image reçue."), 400
    name, err = profiles.store_image(f.read(profiles.COVER_MAX + 1), "wallpapers", 1920)
    if err:
        security_events.record("upload_rejected", me, f"wallpaper: {err}", commit=True)
        return jsonify(error=err), 400
    profiles.remove_image("wallpapers", me.chat_wallpaper)
    me.chat_wallpaper = name
    db.session.commit()
    return jsonify(wallpaper_url=_wallpaper_url(me))


@bp.delete("/wallpaper")
@login_required
def delete_wallpaper():
    from ..services import profiles
    me = current_user()
    profiles.remove_image("wallpapers", me.chat_wallpaper)
    me.chat_wallpaper = None
    RoomMember.query.filter_by(user_id=me.id, wallpaper="custom").update({"wallpaper": "default"})
    db.session.commit()
    return jsonify(wallpaper_url=None)


@bp.get("/wallpaper")
@login_required
def my_wallpaper():
    """Only the owner's own image: there is no user id in the address, so nobody can read someone else's."""
    from ..services import profiles
    me = current_user()
    if not me.chat_wallpaper:
        return jsonify(error="Image introuvable."), 404
    resp = send_from_directory(profiles.path_of("wallpapers"), me.chat_wallpaper, mimetype="image/jpeg", max_age=0)
    resp.headers["Cache-Control"] = "private, max-age=86400"
    resp.headers["X-Content-Type-Options"] = "nosniff"
    return resp


@bp.put("/settings")
@login_required
def put_settings():
    me = current_user()
    vis = (request.get_json(silent=True) or {}).get("last_seen_visibility")
    if vis not in ("everyone", "contacts", "nobody"):
        return jsonify(error="Choix invalide."), 400
    me.last_seen_visibility = vis
    db.session.commit()
    return jsonify(last_seen_visibility=vis)


@bp.patch("/rooms/<int:room_id>/prefs")
@login_required
def room_prefs(room_id):
    """My own settings for one conversation: pin, archive, mute, notifications, look and sound."""
    me = current_user()
    m = _membership(room_id, me)
    data = request.get_json(silent=True) or {}
    if "pinned" in data:
        if data["pinned"] and RoomMember.query.filter(RoomMember.user_id == me.id, RoomMember.pinned_at.isnot(None),
                                                      RoomMember.id != m.id).count() >= 5:
            return jsonify(error="5 conversations épinglées au maximum."), 400
        m.pinned_at = _now() if data["pinned"] else None
    if "archived" in data:
        m.archived_at = _now() if data["archived"] else None
    if "mute_hours" in data:
        hours = data["mute_hours"]
        if hours in (0, None):
            m.muted_until = None
        elif hours == -1:
            m.muted_until = _now() + timedelta(days=3650)          # "always"
        elif isinstance(hours, (int, float)) and 0 < hours <= 24 * 30:
            m.muted_until = _now() + timedelta(hours=hours)
        else:
            return jsonify(error="Durée invalide."), 400
    if "notify" in data:
        if data["notify"] not in ("all", "none"):
            return jsonify(error="Choix invalide."), 400
        m.notify = data["notify"]
    if "wallpaper" in data:
        if data["wallpaper"] not in WALLPAPERS:
            return jsonify(error="Fond invalide."), 400
        if data["wallpaper"] == "custom" and not me.chat_wallpaper:
            return jsonify(error="Importez d’abord une image."), 400
        m.wallpaper = data["wallpaper"]
    if "wallpaper_dim" in data:
        dim = data["wallpaper_dim"]
        if isinstance(dim, bool) or not isinstance(dim, int) or not 0 <= dim <= 80:
            return jsonify(error="Atténuation invalide (0 à 80)."), 400
        m.wallpaper_dim = dim
    if "bubble_color" in data:
        color = data["bubble_color"] or ""
        if color and not (isinstance(color, str) and HEX.match(color)):
            return jsonify(error="Couleur invalide."), 400
        m.bubble_color = color
    if "sound" in data:
        if data["sound"] not in SOUNDS:
            return jsonify(error="Son invalide."), 400
        m.sound = data["sound"]
    if data.get("apply_all") is True:            # same look in all my conversations (my own settings only)
        RoomMember.query.filter(RoomMember.user_id == me.id, RoomMember.id != m.id).update(
            {"wallpaper": m.wallpaper, "wallpaper_dim": m.wallpaper_dim, "bubble_color": m.bubble_color})
    db.session.commit()
    return jsonify(prefs=_prefs(m))


@bp.get("/search")
@login_required
def search():
    """Search MY conversations only (text of non-deleted messages)."""
    me = current_user()
    q = " ".join(request.args.get("q", "").split())[:100]
    if len(q) < 2:
        return jsonify(results=[])
    room_ids = [r for (r,) in db.session.query(RoomMember.room_id).filter_by(user_id=me.id)]
    if (rid := request.args.get("room_id", type=int)):
        room_ids = [rid] if rid in room_ids else []
    if not room_ids:
        return jsonify(results=[])
    esc = q.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    rows = (RoomMessage.query.filter(RoomMessage.room_id.in_(room_ids), RoomMessage.deleted_at.is_(None),
                                     or_(RoomMessage.body.ilike(f"%{esc}%", escape="\\"),
                                         RoomMessage.file_name.ilike(f"%{esc}%", escape="\\")))
            .order_by(RoomMessage.id.desc()).limit(50).all())
    titles = {}
    out = []
    for m in rows:
        if m.room_id not in titles:
            titles[m.room_id] = _room_dict(db.session.get(Room, m.room_id), me)["title"]
        out.append(m.to_dict() | {"room_title": titles[m.room_id]})
    return jsonify(results=out)


@bp.post("/<int:message_id>/forward")
@login_required
def forward(message_id):
    """Forward a message (text and/or file) to other conversations I belong to."""
    me = current_user()
    src = db.session.get(RoomMessage, message_id)
    if src is None or src.deleted_at is not None:
        return jsonify(error="Message introuvable."), 404
    _membership(src.room_id, me)
    ids = (request.get_json(silent=True) or {}).get("room_ids") or []
    ids = list(dict.fromkeys(int(i) for i in ids if str(i).isdigit()))[:10]
    if not ids:
        return jsonify(error="Choisissez au moins une conversation."), 400
    if not limiter.allow(f"msg:{me.id}", MESSAGES_PER_MINUTE):
        return jsonify(error="Trop de messages d'affilée. Patientez quelques secondes."), 429
    sent = []
    for rid in ids:
        _membership(rid, me)
        room = db.session.get(Room, rid)
        if room.kind == "direct":
            other = next((m.user for m in room.members if m.user_id != me.id), None)
            if other is None or not can_contact(me, other):
                return jsonify(error="Une des personnes ne peut plus recevoir de messages."), 403
        msg = RoomMessage(room_id=rid, sender_id=me.id, body=src.body, kind=src.kind, forwarded=True,
                          file_name=src.file_name, mimetype=src.mimetype, size=src.size, duration=src.duration)
        if src.stored_filename:
            ext = src.stored_filename.rsplit(".", 1)[-1]
            msg.stored_filename = f"{uuid.uuid4().hex}.{ext}"
            shutil.copyfile(os.path.join(_store_dir(src.room_id), src.stored_filename),
                            os.path.join(_store_dir(rid), msg.stored_filename))
        db.session.add(msg)
        db.session.flush()
        room.last_message_at = _now()
        RoomMember.query.filter_by(room_id=rid, user_id=me.id).first().last_read_id = msg.id
        _event(rid, "message", msg.id)
        sent.append(msg.id)
    _commit_and_notify()
    return jsonify(forwarded=sent), 201


# --------------------------------------------------------------------------- contacts and rooms
@bp.get("/contacts")
@login_required
def contacts():
    me = current_user()
    q = _norm(request.args.get("q", ""))
    query = User.query.filter(User.id != me.id, User.is_active.is_(True), User.password_hash.isnot(None))
    if q:
        like = f"%{q}%"
        query = query.filter(or_(func.lower(User.full_name).like(like), func.lower(User.username).like(like)))
    if not _is_staff(me):
        staff_roles = [r for r, rank in ROLE_RANK.items() if rank >= ROLE_RANK["professor"]]
        from ..models import ClassMember
        my_classes = db.session.query(ClassMember.class_id).filter_by(user_id=me.id)
        classmates = db.session.query(ClassMember.user_id).filter(ClassMember.class_id.in_(my_classes))
        same_class = (func.lower(User.class_name) == _norm(me.class_name)) if _norm(me.class_name) else false()
        query = query.filter(or_(User.role.in_(staff_roles), same_class, User.id.in_(classmates)))
    people = [u for u in query.order_by(User.role.desc(), User.full_name).limit(300) if can_contact(me, u)][:60]
    return jsonify(contacts=[_user_brief(u) for u in people])


@bp.get("/rooms")
@login_required
def rooms():
    me = current_user()
    mine = (Room.query.join(RoomMember).filter(RoomMember.user_id == me.id)
            .order_by(Room.last_message_at.desc()).all())
    data = [_room_dict(r, me) for r in mine]
    return jsonify(rooms=data, unread=sum(r["unread"] for r in data),
                   cursor=db.session.query(func.max(RoomEvent.id)).scalar() or 0)


@bp.get("/unread")
@login_required
def unread():
    me = current_user()
    total = 0
    for m in RoomMember.query.filter_by(user_id=me.id):
        total += RoomMessage.query.filter(RoomMessage.room_id == m.room_id, RoomMessage.id > m.last_read_id,
                                          RoomMessage.sender_id != me.id, RoomMessage.deleted_at.is_(None)).count()
    return jsonify(unread=total)


@bp.post("/rooms")
@login_required
def create_room():
    me = current_user()
    data = request.get_json(silent=True) or {}
    if not limiter.allow(f"msgroom:{me.id}", 20):
        return jsonify(error="Trop de conversations créées. Patientez une minute."), 429
    if data.get("kind") == "group":
        title = " ".join(str(data.get("title", "")).split())[:80]
        if not title:
            return jsonify(error="Donnez un nom au groupe."), 400
        ids = {int(i) for i in data.get("member_ids", []) if str(i).isdigit()} - {me.id}
        people = User.query.filter(User.id.in_(ids)).all() if ids else []
        if not people:
            return jsonify(error="Ajoutez au moins un membre."), 400
        if len(people) + 1 > MAX_GROUP_MEMBERS:
            return jsonify(error=f"{MAX_GROUP_MEMBERS} membres maximum."), 400
        if any(not can_contact(me, u) for u in people) or len(people) != len(ids):
            return jsonify(error="Vous ne pouvez ajouter que vos camarades de classe et vos professeurs."), 403
        room = Room(kind="group", title=title, created_by_id=me.id)
        room.members = [RoomMember(user_id=me.id, is_admin=True)] + [RoomMember(user_id=u.id) for u in people]
        db.session.add(room)
        db.session.flush()
        for u in [me, *people]:
            _event(room.id, "room", user_id=u.id)
        _commit_and_notify()
        return jsonify(room=_room_dict(room, me)), 201

    other = db.session.get(User, int(data.get("user_id") or 0))
    if other is None or not can_contact(me, other):
        return jsonify(error="Vous ne pouvez pas écrire à cette personne."), 403
    key = f"{min(me.id, other.id)}:{max(me.id, other.id)}"
    room = Room.query.filter_by(direct_key=key).first()
    if room is None:
        room = Room(kind="direct", direct_key=key, created_by_id=me.id)
        room.members = [RoomMember(user_id=me.id), RoomMember(user_id=other.id)]
        db.session.add(room)
        db.session.flush()
        _event(room.id, "room", user_id=me.id)
        _commit_and_notify()
    return jsonify(room=_room_dict(room, me)), 200


@bp.get("/rooms/<int:room_id>")
@login_required
def room_detail(room_id):
    me = current_user()
    _membership(room_id, me)
    return jsonify(room=_room_dict(db.session.get(Room, room_id), me))


@bp.patch("/rooms/<int:room_id>")
@login_required
def rename_room(room_id):
    me = current_user()
    member = _membership(room_id, me)
    room = db.session.get(Room, room_id)
    if room.kind != "group" or not member.is_admin:
        return jsonify(error="Seul un administrateur du groupe peut le renommer."), 403
    title = " ".join(str((request.get_json(silent=True) or {}).get("title", "")).split())[:80]
    if not title:
        return jsonify(error="Donnez un nom au groupe."), 400
    room.title = title
    _event(room.id, "room")
    _commit_and_notify()
    return jsonify(room=_room_dict(room, me))


@bp.post("/rooms/<int:room_id>/members")
@login_required
def add_members(room_id):
    me = current_user()
    member = _membership(room_id, me)
    room = db.session.get(Room, room_id)
    if room.kind != "group" or not member.is_admin:
        return jsonify(error="Seul un administrateur du groupe peut ajouter des membres."), 403
    present = {m.user_id for m in room.members}
    ids = {int(i) for i in (request.get_json(silent=True) or {}).get("user_ids", []) if str(i).isdigit()} - present
    people = User.query.filter(User.id.in_(ids)).all() if ids else []
    if not people or len(people) != len(ids) or any(not can_contact(me, u) for u in people):
        return jsonify(error="Vous ne pouvez ajouter que vos camarades de classe et vos professeurs."), 403
    if len(present) + len(people) > MAX_GROUP_MEMBERS:
        return jsonify(error=f"{MAX_GROUP_MEMBERS} membres maximum."), 400
    for u in people:
        db.session.add(RoomMember(room_id=room.id, user_id=u.id))
        _event(room.id, "room", user_id=u.id)
    _commit_and_notify()
    return jsonify(room=_room_dict(room, me))


@bp.delete("/rooms/<int:room_id>/members/<int:user_id>")
@login_required
def remove_member(room_id, user_id):
    """Leave a group (yourself), or remove someone (group admin). Messages stay in the group."""
    me = current_user()
    member = _membership(room_id, me)
    room = db.session.get(Room, room_id)
    if room.kind != "group":
        return jsonify(error="On ne quitte pas une conversation privée."), 400
    if user_id != me.id and not member.is_admin:
        return jsonify(error="Seul un administrateur du groupe peut retirer un membre."), 403
    target = RoomMember.query.filter_by(room_id=room_id, user_id=user_id).first_or_404()
    db.session.delete(target)
    db.session.flush()
    remaining = RoomMember.query.filter_by(room_id=room_id).all()
    if remaining and not any(m.is_admin for m in remaining):
        remaining[0].is_admin = True          # a group always keeps an administrator
    _event(room.id, "room", user_id=user_id)
    _commit_and_notify()
    return jsonify(ok=True)


# --------------------------------------------------------------------------- messages
@bp.get("/rooms/<int:room_id>/messages")
@login_required
def list_messages(room_id):
    me = current_user()
    _membership(room_id, me)
    limit = min(request.args.get("limit", 50, type=int), 100)
    query = RoomMessage.query.filter_by(room_id=room_id)
    if (before := request.args.get("before", type=int)):
        query = query.filter(RoomMessage.id < before)
    rows = query.order_by(RoomMessage.id.desc()).limit(limit + 1).all()
    return jsonify(messages=[m.to_dict() for m in reversed(rows[:limit])], has_more=len(rows) > limit)


def _store_dir(room_id: int) -> str:
    path = os.path.join(current_app.config["UPLOAD_DIR"], "messages", str(room_id))
    os.makedirs(path, exist_ok=True)
    return path


def _classify(data: bytes, declared: str) -> tuple[str, str, str] | None:
    """(kind, extension, mimetype) from the file's own bytes; None if not allowed. Never trusts
    the browser's type alone: SVG/HTML and other active content are refused."""
    head = data[:16]
    sniffed = att_store.sniff(head)
    if sniffed == "pdf":
        return "file", "pdf", "application/pdf"
    if sniffed in ("png", "jpeg", "webp"):
        return "image", sniffed, f"image/{sniffed}"
    if head[:6] in (b"GIF87a", b"GIF89a"):
        return "image", "gif", "image/gif"
    if head[:4] == b"\x1a\x45\xdf\xa3":
        return "audio", "webm", "audio/webm"
    if head[:4] == b"OggS":
        return "audio", "ogg", "audio/ogg"
    if head[:3] == b"ID3" or head[:2] in (b"\xff\xfb", b"\xff\xf3", b"\xff\xf2"):
        return "audio", "mp3", "audio/mpeg"
    if head[:4] == b"RIFF" and head[8:12] == b"WAVE":
        return "audio", "wav", "audio/wav"
    if head[4:8] == b"ftyp" and declared.startswith("audio/"):
        return "audio", "m4a", "audio/mp4"
    if is_docx(data):
        return "file", "docx", DOCX_MIME
    return None


@bp.post("/rooms/<int:room_id>/messages")
@login_required
def send_message(room_id):
    me = current_user()
    _membership(room_id, me)
    room = db.session.get(Room, room_id)
    if room.kind == "direct":
        other = next((m.user for m in room.members if m.user_id != me.id), None)
        if other is None or not can_contact(me, other):
            return jsonify(error="Cette personne ne peut plus recevoir de messages."), 403
    if not limiter.allow(f"msg:{me.id}", MESSAGES_PER_MINUTE):
        return jsonify(error="Trop de messages d'affilée. Patientez quelques secondes."), 429

    file = request.files.get("file")
    form = request.form if file or request.form else (request.get_json(silent=True) or {})
    body = str(form.get("body", "")).strip()[:MAX_BODY]
    reply_to = form.get("reply_to_id")
    reply_id = int(reply_to) if str(reply_to or "").isdigit() else None
    if reply_id and not RoomMessage.query.filter_by(id=reply_id, room_id=room_id).first():
        reply_id = None
    msg = RoomMessage(room_id=room_id, sender_id=me.id, body=body, reply_to_id=reply_id)

    if file and file.filename:
        data = file.read(MAX_FILE_BYTES + 1)
        if len(data) > MAX_FILE_BYTES:
            return jsonify(error="Fichier trop volumineux (15 Mo maximum)."), 400
        found = _classify(data, file.mimetype or "")
        if found is None:
            return jsonify(error="Format non pris en charge : image, audio, PDF ou Word (.docx)."), 400
        used = db.session.query(func.coalesce(func.sum(RoomMessage.size), 0)).filter(
            RoomMessage.sender_id == me.id, RoomMessage.deleted_at.is_(None)).scalar()
        if used + len(data) > MAX_USER_BYTES:
            return jsonify(error="Espace d'envoi plein : supprimez d'anciens fichiers envoyés."), 400
        kind, ext, mime = found
        stored = f"{uuid.uuid4().hex}.{ext}"
        with open(os.path.join(_store_dir(room_id), stored), "wb") as fh:
            fh.write(data)
        msg.kind, msg.stored_filename, msg.mimetype, msg.size = kind, stored, mime, len(data)
        msg.file_name = os.path.basename(file.filename)[:255] or f"fichier.{ext}"
        duration = form.get("duration")
        try:
            msg.duration = round(min(max(float(duration), 0), 3600), 1) if duration not in (None, "") else None
        except ValueError:
            msg.duration = None
    elif not body:
        return jsonify(error="Message vide."), 400

    db.session.add(msg)
    db.session.flush()
    room.last_message_at = _now()
    mine = RoomMember.query.filter_by(room_id=room_id, user_id=me.id).first()
    mine.last_read_id = msg.id
    _event(room_id, "message", msg.id)
    _notify_members(room, me, msg)
    _commit_and_notify()
    return jsonify(message=msg.to_dict()), 201


def _notify_members(room: Room, me: User, msg: RoomMessage) -> None:
    """Bell row + Web Push for members who are away, unless they muted this conversation."""
    from ..services import notify
    now = _now()
    targets = [m.user for m in room.members if m.user_id != me.id and m.user and m.notify != "none"
               and not (m.muted_until is not None and _aware(m.muted_until) > now)]
    if not targets:
        return
    name = me.full_name or me.username
    what = msg.body or {"image": "📷 Photo", "audio": "🎤 Message vocal"}.get(msg.kind, f"📎 {msg.file_name or 'Fichier'}")
    if room.kind == "direct":
        title, body = name, what[:200]
    else:
        title, body = room.title or "Groupe", f"{name} : {what}"[:200]
    notify.send(targets, "message", title, body, f"/app/messages/{room.id}", data={"room_id": room.id},
                group=f"room:{room.id}", offline_only=True, actor_id=me.id)


def _own_or_moderated(message_id: int, me: User, moderate: bool) -> RoomMessage:
    msg = db.session.get(RoomMessage, message_id)
    if msg is None:
        from flask import abort
        abort(404)
    member = _membership(msg.room_id, me)
    if msg.sender_id != me.id and not (moderate and member.is_admin and msg.room.kind == "group"):
        from flask import abort
        abort(403)
    return msg



@bp.patch("/<int:message_id>")
@login_required
def edit_message(message_id):
    me = current_user()
    msg = _own_or_moderated(message_id, me, moderate=False)
    if msg.deleted_at:
        return jsonify(error="Ce message a été supprimé."), 400
    body = str((request.get_json(silent=True) or {}).get("body", "")).strip()[:MAX_BODY]
    if not body and msg.kind == "text":
        return jsonify(error="Message vide : supprimez-le plutôt."), 400
    if body != msg.body:
        msg.body = body
        msg.edited_at = _now()
        _event(msg.room_id, "edit", msg.id)
        _commit_and_notify()
    return jsonify(message=msg.to_dict())


@bp.delete("/<int:message_id>")
@login_required
def delete_message(message_id):
    """Your own message, or any message of a group you administer. The text is cleared and the
    attached file removed from disk; a "message supprimé" marker keeps the thread readable."""
    me = current_user()
    msg = _own_or_moderated(message_id, me, moderate=True)
    if msg.deleted_at is None:
        if msg.stored_filename:
            path = os.path.join(_store_dir(msg.room_id), msg.stored_filename)
            if os.path.isfile(path):
                os.remove(path)
        msg.body, msg.deleted_at, msg.deleted_by_id = "", _now(), me.id
        _event(msg.room_id, "delete", msg.id)
        _commit_and_notify()
    return jsonify(message=msg.to_dict())


REACTIONS = ("👍", "❤️", "😂", "😮", "😢", "🙏", "✅")


@bp.post("/<int:message_id>/react")
@login_required
def react(message_id):
    """Add, change or remove (same emoji again) my reaction to a message of one of my rooms."""
    me = current_user()
    msg = db.session.get(RoomMessage, message_id)
    if msg is None or msg.deleted_at:
        return jsonify(error="Ressource introuvable."), 404
    _membership(msg.room_id, me)
    emoji = str((request.get_json(silent=True) or {}).get("emoji", ""))
    if emoji not in REACTIONS:
        return jsonify(error="Réaction inconnue."), 400
    if not limiter.allow(f"react:{me.id}", 60):
        return jsonify(error="Trop de réactions. Patientez une minute."), 429
    mine = MessageReaction.query.filter_by(message_id=msg.id, user_id=me.id).first()
    if mine and mine.emoji == emoji:
        db.session.delete(mine)
    elif mine:
        mine.emoji = emoji
    else:
        db.session.add(MessageReaction(message_id=msg.id, user_id=me.id, emoji=emoji))
    _event(msg.room_id, "react", msg.id, user_id=me.id)
    _commit_and_notify()
    return jsonify(message=msg.to_dict())


@bp.post("/rooms/<int:room_id>/typing")
@login_required
def typing(room_id):
    """'X est en train d'écrire…' for the other members. At most one signal every 3 seconds."""
    me = current_user()
    _membership(room_id, me)
    if limiter.allow(f"typing:{me.id}:{room_id}", 1, window=3):
        _event(room_id, "typing", user_id=me.id)
        _commit_and_notify()
    return jsonify(ok=True)


@bp.get("/<int:message_id>/file")
@login_required
def message_file(message_id):
    me = current_user()
    msg = db.session.get(RoomMessage, message_id)
    if msg is None or msg.deleted_at or not msg.stored_filename:
        return jsonify(error="Ressource introuvable."), 404
    _membership(msg.room_id, me)
    resp = send_from_directory(_store_dir(msg.room_id), msg.stored_filename, mimetype=msg.mimetype,
                               as_attachment=request.args.get("download") == "1" or msg.mimetype == DOCX_MIME,
                               download_name=msg.file_name, max_age=0, conditional=True)
    resp.headers["X-Content-Type-Options"] = "nosniff"
    resp.headers["Cache-Control"] = "private, max-age=3600"
    resp.headers["Content-Security-Policy"] = "default-src 'none'; img-src 'self'; media-src 'self'; sandbox"
    return resp


@bp.post("/rooms/<int:room_id>/read")
@login_required
def mark_read(room_id):
    me = current_user()
    member = _membership(room_id, me)
    last = (request.get_json(silent=True) or {}).get("last_id")
    newest = db.session.query(func.max(RoomMessage.id)).filter_by(room_id=room_id).scalar() or 0
    target = min(int(last), newest) if str(last or "").isdigit() else newest
    if target > member.last_read_id:
        member.last_read_id = target
        _event(room_id, "read", target, user_id=me.id)
        if target >= newest:
            from ..services import notify
            notify.mark_group_read(me.id, f"room:{room_id}")
        _commit_and_notify()
    return jsonify(last_read_id=member.last_read_id)


# --------------------------------------------------------------------------- live stream
def _sse(event_id: int, payload: dict) -> str:
    return f"id: {event_id}\ndata: {json.dumps(payload, ensure_ascii=False)}\n\n"


@bp.get("/stream")
@login_required
def stream():
    """Server-Sent Events: one connection per open tab. Sends every change in the user's rooms
    (new, edited, deleted messages; read receipts; room changes) as soon as it is committed."""
    me_id = current_user().id
    # The event id carries two cursors, "<room event>.<notification>", so one connection per tab
    # delivers both chat events and notifications, and nothing is lost on reconnect.
    raw = request.headers.get("Last-Event-ID") or request.args.get("after") or ""
    parts = raw.split(".") if raw else []
    after = int(parts[0]) if parts and parts[0].isdigit() else None
    n_after = int(parts[1]) if len(parts) > 1 and parts[1].isdigit() else None
    if after is None:
        after = db.session.query(func.max(RoomEvent.id)).scalar() or 0
    if n_after is None:
        n_after = db.session.query(func.max(Notification.id)).filter_by(user_id=me_id).scalar() or 0
    seconds = live.window(request.args.get("seconds", STREAM_SECONDS, type=int), STREAM_SECONDS)

    @stream_with_context
    def generate():
        cursor, n_cursor = after, n_after
        n_since = _now()
        seen = live.current()
        deadline = time.monotonic() + seconds
        last_beat = time.monotonic()
        yield f"retry: {live.retry_ms(1500)}\n: open\n\n"
        first = True
        while first or time.monotonic() < deadline:
            first = False
            db.session.rollback()                     # fresh snapshot of the database
            me = db.session.get(User, me_id)
            if me is None or not me.is_active:
                return
            if me.last_seen_at is None or _now() - _aware(me.last_seen_at) > timedelta(seconds=60):
                me.last_seen_at = _now()            # an open tab counts as "online"
                db.session.commit()
            room_ids = [r for (r,) in db.session.query(RoomMember.room_id).filter_by(user_id=me_id)]
            cond = RoomEvent.room_id.in_(room_ids) if room_ids else false()
            events = (RoomEvent.query.filter(RoomEvent.id > cursor)
                      .filter(or_(cond, (RoomEvent.kind == "room") & (RoomEvent.user_id == me_id)))
                      .order_by(RoomEvent.id).limit(200).all())
            if events:
                cursor = events[-1].id
            for e in events:
                payload = {"type": e.kind, "room_id": e.room_id, "user_id": e.user_id, "message_id": e.message_id}
                if e.kind in ("message", "edit", "delete", "react") and e.message_id:
                    msg = db.session.get(RoomMessage, e.message_id)
                    if msg is not None:
                        payload["message"] = msg.to_dict()
                yield _sse(f"{e.id}.{n_cursor}", payload)
            # notifications: new rows, and grouped rows that were bumped (their id is unchanged,
            # so they are re-sent when their created_at moves past the last time we looked)
            notes = (Notification.query.filter(Notification.user_id == me_id)
                     .filter(or_(Notification.id > n_cursor, Notification.created_at > n_since))
                     .order_by(Notification.id).limit(50).all())
            n_since = _now()
            if notes:
                n_cursor = max(n_cursor, notes[-1].id)
                unread = Notification.query.filter_by(user_id=me_id).filter(Notification.read_at.is_(None)).count()
                for n in notes:
                    if n.read_at is None:
                        yield _sse(f"{cursor}.{n_cursor}", {"type": "notification", "notification": n.to_dict(), "unread": unread})
            events = events or notes
            if not events and time.monotonic() - last_beat > 15:
                last_beat = time.monotonic()
                yield ": ping\n\n"
            db.session.remove()
            seen = live.wait(seen, timeout=min(1.0, max(0.0, deadline - time.monotonic())))

    return Response(generate(), mimetype="text/event-stream",
                    headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})
