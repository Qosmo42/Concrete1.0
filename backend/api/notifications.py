"""Notification centre, preferences and Web Push subscriptions (each user sees only their own).

Admins can also broadcast an announcement (kind "system") to everybody, a role or a class.
"""
from datetime import datetime, timedelta, timezone

from flask import Blueprint, jsonify, request

from ..extensions import db
from ..models import ClassMember, Classroom, Notification, PushSubscription, ScheduledNotification, User
from ..security import audit, current_session_id, current_user, login_required, permission_required, rate_limited
from ..services import live
from ..services import notify
from ..services import scheduler
from ..services.sessions import ua_family

bp = Blueprint("notifications", __name__, url_prefix="/api/notifications")
PAGE = 30


def _now():
    return datetime.now(timezone.utc)


def _mine(nid: int) -> Notification:
    row = db.session.get(Notification, nid)
    if row is None or row.user_id != current_user().id:   # someone else's: same answer as missing
        from flask import abort
        abort(404)
    return row


def _unread(uid: int) -> int:
    return Notification.query.filter_by(user_id=uid).filter(Notification.read_at.is_(None)).count()


@bp.get("")
@login_required
def list_notifications():
    me = current_user()
    q = Notification.query.filter_by(user_id=me.id)
    if request.args.get("unread") == "1":
        q = q.filter(Notification.read_at.is_(None))
    kind = request.args.get("kind", "")
    if kind:
        if kind not in notify.KINDS:
            return jsonify(error="Type inconnu."), 400
        q = q.filter_by(kind=kind)
    before = request.args.get("before", type=int)
    if before:
        q = q.filter(Notification.id < before)
    rows = q.order_by(Notification.created_at.desc(), Notification.id.desc()).limit(PAGE + 1).all()
    return jsonify(items=[r.to_dict() for r in rows[:PAGE]], has_more=len(rows) > PAGE, unread=_unread(me.id))


@bp.get("/unread")
@login_required
def unread():
    return jsonify(unread=_unread(current_user().id))


@bp.post("/<int:nid>/read")
@login_required
def read_one(nid):
    row = _mine(nid)
    if row.read_at is None:
        row.read_at = _now()
        db.session.commit()
        live.notify()
    return jsonify(ok=True, unread=_unread(row.user_id))


@bp.post("/read-all")
@login_required
def read_all():
    me = current_user()
    kind = (request.get_json(silent=True) or {}).get("kind")
    q = Notification.query.filter_by(user_id=me.id).filter(Notification.read_at.is_(None))
    if kind:
        if kind not in notify.KINDS:
            return jsonify(error="Type inconnu."), 400
        q = q.filter_by(kind=kind)
    n = q.update({"read_at": _now()}, synchronize_session=False)
    db.session.commit()
    live.notify()
    return jsonify(ok=True, marked=n, unread=_unread(me.id))


@bp.delete("/<int:nid>")
@login_required
def delete_one(nid):
    row = _mine(nid)
    db.session.delete(row)
    db.session.commit()
    return jsonify(ok=True)


@bp.delete("")
@login_required
def clear_read():
    me = current_user()
    n = (Notification.query.filter_by(user_id=me.id).filter(Notification.read_at.isnot(None))
         .delete(synchronize_session=False))
    db.session.commit()
    return jsonify(ok=True, deleted=n)


# --------------------------------------------------------------------------- preferences
def _prefs_payload(user):
    return {"prefs": notify.prefs(user),
            "kinds": [{"id": k, "label": v["label"], "locked": v["locked"]} for k, v in notify.KINDS.items()]}


@bp.get("/prefs")
@login_required
def get_prefs():
    return jsonify(_prefs_payload(current_user()))


@bp.put("/prefs")
@login_required
def put_prefs():
    me = current_user()
    try:
        notify.save_prefs(me, request.get_json(silent=True) or {})
    except ValueError as e:
        return jsonify(error=str(e)), 400
    db.session.commit()
    return jsonify(_prefs_payload(me))


# --------------------------------------------------------------------------- Web Push
@bp.get("/push/config")
@login_required
def push_config():
    if not notify.push_available():
        return jsonify(enabled=False, public_key="")
    _, public = notify.vapid()
    return jsonify(enabled=bool(public), public_key=public)


@bp.post("/push/subscribe")
@login_required
@rate_limited("push-sub", "PUSH_SUBSCRIBE_PER_HOUR", 30, 3600)
def subscribe():
    me = current_user()
    if not notify.push_available():
        return jsonify(error="Les notifications push ne sont pas activées sur ce serveur."), 503
    data = request.get_json(silent=True) or {}
    endpoint = str(data.get("endpoint", ""))[:800]
    keys = data.get("keys") if isinstance(data.get("keys"), dict) else {}
    p256dh, auth = str(keys.get("p256dh", ""))[:200], str(keys.get("auth", ""))[:60]
    if not endpoint or len(p256dh) < 40 or len(auth) < 8:
        return jsonify(error="Abonnement push incomplet."), 400
    if not notify.endpoint_allowed(endpoint):
        return jsonify(error="Service de notification non reconnu."), 400
    row = PushSubscription.query.filter_by(endpoint=endpoint).first()
    if row is None:
        row = PushSubscription(endpoint=endpoint, user_id=me.id, p256dh=p256dh, auth=auth)
        db.session.add(row)
    # same browser, maybe another account now: it belongs to whoever is signed in on it
    row.user_id, row.p256dh, row.auth = me.id, p256dh, auth
    row.session_id, row.ua_family, row.failures = current_session_id(), ua_family(), 0
    db.session.flush()
    extra = (PushSubscription.query.filter_by(user_id=me.id)
             .order_by(PushSubscription.created_at.desc()).offset(notify.MAX_SUBSCRIPTIONS).all())
    for old in extra:
        db.session.delete(old)
    db.session.commit()
    return jsonify(ok=True, id=row.id), 201


@bp.post("/push/unsubscribe")
@login_required
def unsubscribe():
    me = current_user()
    endpoint = str((request.get_json(silent=True) or {}).get("endpoint", ""))[:800]
    n = PushSubscription.query.filter_by(user_id=me.id, endpoint=endpoint).delete(synchronize_session=False)
    db.session.commit()
    return jsonify(ok=True, removed=n)


@bp.get("/push/devices")
@login_required
def devices():
    me = current_user()
    rows = PushSubscription.query.filter_by(user_id=me.id).order_by(PushSubscription.created_at.desc()).all()
    sid = current_session_id()
    return jsonify(devices=[{"id": r.id, "device": r.ua_family or "Navigateur", "current": r.session_id == sid,
                             "created_at": r.created_at.isoformat(),
                             "last_ok_at": r.last_ok_at.isoformat() if r.last_ok_at else None} for r in rows])


@bp.delete("/push/devices/<int:sub_id>")
@login_required
def delete_device(sub_id):
    me = current_user()
    n = PushSubscription.query.filter_by(id=sub_id, user_id=me.id).delete(synchronize_session=False)
    db.session.commit()
    if not n:
        return jsonify(error="Ressource introuvable."), 404
    return jsonify(ok=True)


@bp.post("/push/test")
@login_required
@rate_limited("push-test", "PUSH_TEST_PER_HOUR", 10, 3600)
def push_test():
    me = current_user()
    result = notify.push_to_user(me.id, {"title": "Ilmova", "body": "Les notifications fonctionnent sur cet appareil ✅",
                                         "url": "/app/notifications", "kind": "system", "tag": "test"}, ttl=120, wait=True)
    return jsonify(result)


# --------------------------------------------------------------------------- admin broadcast
AUDIENCES = ("all", "students", "staff")


@bp.get("/broadcast")
@permission_required("notifications.broadcast")
def broadcast_info():
    """Audiences (classes with their size) and the latest announcements sent."""
    from ..models import AuditLog
    classes = (Classroom.query.filter_by(archived=False).order_by(Classroom.name).limit(300).all())
    history = (AuditLog.query.filter_by(action="notification.broadcast").order_by(AuditLog.id.desc()).limit(10).all())
    import json as _json
    return jsonify(
        classes=[{"id": c.id, "name": c.name, "school": c.school,
                  "students": sum(1 for m in c.members if m.role == "student")} for c in classes],
        counts={"all": User.query.filter(User.is_active.is_(True)).count(),
                "students": User.query.filter(User.is_active.is_(True), User.role == "student").count(),
                "staff": User.query.filter(User.is_active.is_(True), User.role != "student").count()},
        history=[{"at": h.created_at.isoformat(), "by": h.actor_label, "audience": h.target_label,
                  **(_json.loads(h.details) if h.details else {})} for h in history])


@bp.post("/broadcast")
@permission_required("notifications.broadcast")
@rate_limited("broadcast", "BROADCAST_PER_HOUR", 10, 3600)
def broadcast():
    me = current_user()
    data = request.get_json(silent=True) or {}
    title = str(data.get("title", "")).strip()[:160]
    body = str(data.get("body", "")).strip()[:500]
    link = str(data.get("link", "")).strip()[:300]
    audience = str(data.get("audience", "all"))
    if len(title) < 3:
        return jsonify(error="Titre trop court."), 400
    if link and not link.startswith("/"):
        return jsonify(error="Le lien doit être une page du site (commence par /)."), 400
    q = User.query.filter(User.is_active.is_(True))
    if audience == "students":
        q = q.filter(User.role == "student")
    elif audience == "staff":
        q = q.filter(User.role != "student")
    elif audience.startswith("class:") and audience[6:].isdigit():
        cls = db.session.get(Classroom, int(audience[6:]))
        if cls is None:
            return jsonify(error="Classe introuvable."), 404
        q = q.join(ClassMember, ClassMember.user_id == User.id).filter(ClassMember.class_id == cls.id)
    elif audience not in AUDIENCES:
        return jsonify(error="Public invalide."), 400
    users = q.all()
    notify.send(users, "system", title, body, link, data={"from": me.full_name or me.username}, actor_id=me.id)
    db.session.commit()
    live.notify()
    audit("notification.broadcast", target_label=audience, details={"title": title, "recipients": len(users)})
    db.session.commit()
    return jsonify(ok=True, recipients=len([u for u in users if u.id != me.id]))


# --------------------------------------------------------------------------- teachers & admins write
def _staff_only(me):
    if me.role == "student" and not scheduler.is_admin_sender(me):
        from flask import abort
        abort(403)


@bp.get("/recipients")
@login_required
def recipients():
    """Who I may notify: my classes and their students (teacher), anyone (admin)."""
    me = current_user()
    _staff_only(me)
    admin = scheduler.is_admin_sender(me)
    q = " ".join(str(request.args.get("q", "")).split())[:60]
    if admin:
        classes = Classroom.query.filter_by(archived=False).order_by(Classroom.name).limit(300).all()
        users = User.query.filter(User.is_active.is_(True), User.id != me.id)
    else:
        mine = scheduler.teacher_class_ids(me) or [-1]
        classes = Classroom.query.filter(Classroom.id.in_(mine)).order_by(Classroom.name).all()
        ids = {m.user_id for m in ClassMember.query.filter(ClassMember.class_id.in_(mine), ClassMember.role == "student")}
        users = User.query.filter(User.id.in_(ids or {-1}), User.is_active.is_(True))
    if q:
        like = f"%{q.replace('%', '').replace('_', '')}%"
        users = users.filter((User.username.ilike(like)) | (User.full_name.ilike(like)))
    users = users.order_by(User.full_name).limit(30).all()
    return jsonify(admin=admin,
                   classes=[{"id": c.id, "name": c.name, "students": sum(1 for m in c.members if m.role == "student")} for c in classes],
                   users=[{"id": u.id, "name": u.full_name or u.username, "username": u.username, "role": u.role,
                           "class_name": u.class_name or ""} for u in users])


@bp.post("/send")
@login_required
@rate_limited("notif-send", "NOTIFY_SEND_PER_HOUR", 30, 3600)
def send_notification():
    """Teacher/admin notification to a class, a person (or, admin only, everyone), now or later."""
    me = current_user()
    _staff_only(me)
    data = request.get_json(silent=True) or {}
    title = " ".join(str(data.get("title", "")).split())[:160]
    body = str(data.get("body", "")).strip()[:500]
    link = str(data.get("link", "")).strip()[:300]
    audience = str(data.get("audience", ""))[:40]
    if len(title) < 3:
        return jsonify(error="Titre trop court."), 400
    if link and not link.startswith("/"):
        return jsonify(error="Le lien doit être une page du site (commence par /)."), 400
    try:
        users, label, kind = scheduler.resolve_audience(me, audience)
    except PermissionError as e:
        return jsonify(error=str(e)), 403
    except LookupError as e:
        return jsonify(error=str(e)), 404
    except ValueError as e:
        return jsonify(error=str(e)), 400
    send_at = _now()
    if data.get("send_at"):
        try:
            send_at = datetime.fromisoformat(str(data["send_at"]).replace("Z", "+00:00"))
        except ValueError:
            return jsonify(error="Date d'envoi invalide."), 400
        send_at = send_at if send_at.tzinfo else send_at.replace(tzinfo=notify._tz())
        if send_at < _now() - timedelta(minutes=5) or send_at > _now() + timedelta(days=90):
            return jsonify(error="Choisissez une date dans les 90 prochains jours."), 400
    row = ScheduledNotification(author_id=me.id, audience=audience, audience_label=label[:160], kind=kind,
                                title=title, body=body, link=link, send_at=send_at)
    db.session.add(row)
    db.session.flush()
    later = send_at > _now() + timedelta(seconds=30)
    if not later:
        row.sent_at = _now()
        row.recipients = scheduler.deliver(row)
    audit("notification.send", target_label=label[:80],
          details={"title": title, "audience": audience, "scheduled": later, "recipients": row.recipients})
    db.session.commit()
    live.notify()
    return jsonify(ok=True, scheduled=later, item=row.to_dict()), 201


@bp.get("/scheduled")
@login_required
def scheduled_list():
    me = current_user()
    _staff_only(me)
    q = ScheduledNotification.query
    if not (scheduler.is_admin_sender(me) and request.args.get("all") == "1"):
        q = q.filter_by(author_id=me.id)
    rows = q.order_by(ScheduledNotification.send_at.desc()).limit(50).all()
    return jsonify(items=[r.to_dict() for r in rows])


@bp.delete("/scheduled/<int:sid>")
@login_required
def scheduled_cancel(sid):
    me = current_user()
    row = db.session.get(ScheduledNotification, sid)
    if row is None or (row.author_id != me.id and not scheduler.is_admin_sender(me)):
        return jsonify(error="Ressource introuvable."), 404
    if row.sent_at:
        return jsonify(error="Déjà envoyée."), 400
    row.cancelled_at = _now()
    db.session.commit()
    return jsonify(ok=True, item=row.to_dict())
