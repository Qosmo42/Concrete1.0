"""Live classroom: a lesson taught live to a class.

It reuses what already exists instead of duplicating it:
  * the class conversation's WebRTC call carries audio, video and screen sharing;
  * a class whiteboard (SVT Smart Board) is created for the session;
  * attendance comes from the call presence (who was in the call, and for how long).

What this module adds, all checked on the server for every request:
  * a session that a teacher schedules (students are notified, then reminded) or starts now;
  * a waiting room: a student asks to enter, a teacher admits or refuses; while the session runs,
    the call of the class conversation refuses students who were not admitted (see calls.join);
  * teacher controls: admit / admit all, remove, mute one or all, lock the room, allow students'
    microphones and cameras, lower hands, end the session for everybody;
  * raised hands, a session chat with questions for the teacher, and an attendance report (CSV).

Honest limit: media is peer-to-peer, so "mute" asks the student's app to cut the microphone
(the app obeys and keeps the button off while the teacher disallows it); the server never carries
the sound itself and cannot silence a modified client. Removal, on the other hand, is enforced:
a removed student cannot rejoin the call.
"""
from __future__ import annotations

import csv
import io
import json
import time
from datetime import datetime, timedelta, timezone

from flask import Blueprint, Response, abort, current_app, jsonify, request, stream_with_context

from ..extensions import db
from ..models import (Board, BoardPage, CallParticipant, CallSession, CallSignal, ClassMember, Classroom, LiveAttendee,
                      LiveMessage, LiveSession, RoomEvent, User)
from ..security import current_user, limiter, login_required
from ..services import live, notify

bp = Blueprint("live_class", __name__, url_prefix="/api")

DEFAULTS = {"waiting_room": True, "locked": False, "students_mic": True, "students_cam": True,
            "chat": True, "start_muted": True}
STREAM_SECONDS = 50
LATE_MINUTES = 5


def _now():
    return datetime.now(timezone.utc)


def _aware(dt):
    return dt.replace(tzinfo=timezone.utc) if dt is not None and dt.tzinfo is None else dt


def _iso(dt):
    return _aware(dt).isoformat() if dt else None


def _name(u) -> str:
    return (u.full_name or u.username) if u else ""


def settings_of(s: LiveSession) -> dict:
    try:
        raw = json.loads(s.settings_json or "{}")
    except ValueError:
        raw = {}
    return {**DEFAULTS, **{k: bool(v) for k, v in raw.items() if k in DEFAULTS}}


def _membership(class_id: int, user: User) -> ClassMember:
    m = ClassMember.query.filter_by(class_id=class_id, user_id=user.id).first()
    if m is None:
        abort(404)
    return m


def _session(session_id: int, user: User) -> tuple[LiveSession, str]:
    s = db.session.get(LiveSession, session_id)
    if s is None:
        abort(404)
    m = _membership(s.class_id, user)          # not a member: 404, the session does not "exist"
    return s, m.role


def _teacher_only(role: str):
    if role != "teacher":
        abort(403)


def _bump(s: LiveSession):
    s.version = (s.version or 0) + 1


def _students(class_id: int) -> list[int]:
    return [m.user_id for m in ClassMember.query.filter_by(class_id=class_id, role="student")]


def _teachers(class_id: int) -> list[int]:
    return [m.user_id for m in ClassMember.query.filter_by(class_id=class_id, role="teacher")]


def active_session_for_room(room_id: int) -> LiveSession | None:
    """The live session running on this conversation's call, if any (used by calls.join)."""
    c = Classroom.query.filter_by(room_id=room_id).first()
    if c is None:
        return None
    return LiveSession.query.filter_by(class_id=c.id, status="live").order_by(LiveSession.id.desc()).first()


def call_gate(room_id: int, user: User) -> tuple[LiveSession | None, str | None]:
    """Called by calls.join. Returns (session, error). A teacher always gets in; a student gets in
    when admitted (or when the waiting room is off and the room is not locked)."""
    s = active_session_for_room(room_id)
    if s is None:
        return None, None
    m = ClassMember.query.filter_by(class_id=s.class_id, user_id=user.id).first()
    if m is not None and m.role == "teacher":
        return s, None
    a = LiveAttendee.query.filter_by(session_id=s.id, user_id=user.id).first()
    st = settings_of(s)
    if a is not None and a.status == "admitted":
        return s, None
    if a is not None and a.status == "removed":
        return s, "Le professeur vous a retiré de cette classe en direct."
    if st["locked"]:
        return s, "La classe en direct est verrouillée par le professeur."
    if not st["waiting_room"]:
        if a is None:
            a = LiveAttendee(session_id=s.id, user_id=user.id)
            db.session.add(a)
        a.status, a.admitted_at = "admitted", _now()
        _bump(s)
        return s, None
    return s, "Une classe en direct est en cours : demandez à entrer depuis la page de la classe."


def call_attached(s: LiveSession, call: CallSession):
    if s.call_id != call.id:
        s.call_id = call.id
        _bump(s)


def live_payload(s: LiveSession, user: User) -> dict:
    """What the call panel needs to show the class controls."""
    m = ClassMember.query.filter_by(class_id=s.class_id, user_id=user.id).first()
    return {"id": s.id, "title": s.title, "class_id": s.class_id, "board_id": s.board_id,
            "role": "teacher" if m is not None and m.role == "teacher" else "student", "settings": settings_of(s)}


# --------------------------------------------------------------------------- serialisation
def _minutes(s: LiveSession) -> dict[int, dict]:
    """Per user: minutes in the session's call, first join, last leave."""
    out: dict[int, dict] = {}
    if not s.call_id:
        return out
    now = _now()
    for p in CallParticipant.query.filter_by(call_id=s.call_id):
        start = _aware(p.joined_at)
        end = _aware(p.left_at) or min(_aware(p.last_seen) or now, now)
        d = out.setdefault(p.user_id, {"minutes": 0.0, "first": start, "last": end, "online": False})
        d["minutes"] += max(0.0, (end - start).total_seconds() / 60)
        d["first"] = min(d["first"], start)
        d["last"] = max(d["last"], end)
        if p.left_at is None and now - _aware(p.last_seen) < timedelta(seconds=45):
            d["online"] = True
    return out


def _session_dict(s: LiveSession, user: User, role: str, full: bool = False) -> dict:
    out = {"id": s.id, "class_id": s.class_id, "class_name": s.classroom.name if s.classroom else "",
           "room_id": s.classroom.room_id if s.classroom else None, "title": s.title, "description": s.description,
           "status": s.status, "scheduled_at": _iso(s.scheduled_at), "duration_min": s.duration_min,
           "started_at": _iso(s.started_at), "ended_at": _iso(s.ended_at), "board_id": s.board_id,
           "teacher": _name(s.teacher), "settings": settings_of(s), "version": s.version, "role": role}
    mine = LiveAttendee.query.filter_by(session_id=s.id, user_id=user.id).first()
    out["me"] = {"id": user.id, "status": "admitted" if role == "teacher" else (mine.status if mine else None),
                 "hand": bool(mine and mine.hand_at)}
    if not full:
        return out
    pres = _minutes(s)
    rows = LiveAttendee.query.filter_by(session_id=s.id).all()
    people = []
    for a in rows:
        if role != "teacher" and a.status != "admitted":
            continue                                   # students do not see who waits or was removed
        p = pres.get(a.user_id, {})
        people.append({"id": a.user_id, "name": _name(a.user), "status": a.status, "hand": _iso(a.hand_at),
                       "online": bool(p.get("online")), "requested_at": _iso(a.requested_at)})
    for tid in _teachers(s.class_id):
        u = db.session.get(User, tid)
        people.append({"id": tid, "name": _name(u), "status": "teacher", "hand": None,
                       "online": bool(pres.get(tid, {}).get("online")), "requested_at": None})
    people.sort(key=lambda x: (x["status"] != "teacher", x["hand"] is None, x["hand"] or "", x["name"].lower()))
    out["people"] = people
    out["waiting"] = sum(1 for a in rows if a.status == "waiting") if role == "teacher" else None
    out["hands"] = sum(1 for a in rows if a.hand_at and a.status == "admitted")
    msgs = (LiveMessage.query.filter_by(session_id=s.id, deleted=False).order_by(LiveMessage.id.desc()).limit(200).all())
    out["messages"] = [{"id": m.id, "user_id": m.user_id, "name": _name(m.user), "body": m.body, "question": m.question,
                        "answered": m.answered, "at": _iso(m.created_at)} for m in reversed(msgs)]
    return out


# --------------------------------------------------------------------------- v12: all my virtual classes
@bp.get("/live-sessions")
@login_required
def my_sessions():
    """Every live class of every class I belong to: live now, upcoming, then the last ended ones."""
    me = current_user()
    roles = {m.class_id: m.role for m in ClassMember.query.filter_by(user_id=me.id)}
    if not roles:
        return jsonify(sessions=[], live=[], upcoming=[], past=[])
    rows = (LiveSession.query.filter(LiveSession.class_id.in_(list(roles)), LiveSession.status != "cancelled")
            .order_by(LiveSession.id.desc()).limit(200).all())
    out = []
    for s in rows:
        d = _session_dict(s, me, roles[s.class_id])
        d["class_name"] = s.classroom.name if s.classroom else ""
        d["subject"] = s.classroom.subject_slug if s.classroom else None
        out.append(d)
    live = [d for d in out if d["status"] == "live"]
    upcoming = sorted([d for d in out if d["status"] == "scheduled"], key=lambda d: d.get("scheduled_at") or "9999")
    past = [d for d in out if d["status"] == "ended"][:20]
    return jsonify(sessions=live + upcoming + past, live=live, upcoming=upcoming, past=past)


# --------------------------------------------------------------------------- sessions of a class
@bp.get("/classes/<int:class_id>/live-sessions")
@login_required
def list_sessions(class_id):
    me = current_user()
    m = _membership(class_id, me)
    rows = (LiveSession.query.filter(LiveSession.class_id == class_id, LiveSession.status != "cancelled")
            .order_by(LiveSession.status != "live", LiveSession.status == "ended",
                      LiveSession.scheduled_at.is_(None), LiveSession.scheduled_at, LiveSession.id.desc()).limit(50).all())
    return jsonify(sessions=[_session_dict(s, me, m.role) for s in rows], role=m.role)


def _parse_when(v):
    if not v:
        return None
    try:
        dt = datetime.fromisoformat(str(v).replace("Z", "+00:00"))
    except ValueError:
        abort(400, description="Date invalide.")
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


@bp.post("/classes/<int:class_id>/live-sessions")
@login_required
def create_session(class_id):
    me = current_user()
    m = _membership(class_id, me)
    _teacher_only(m.role)
    c = db.session.get(Classroom, class_id)
    if c is None or c.archived:
        abort(404)
    if not limiter.allow(f"live-new:{me.id}", 10):
        return jsonify(error="Trop de sessions créées d'affilée. Patientez une minute."), 429
    data = request.get_json(silent=True) or {}
    title = " ".join(str(data.get("title") or "").split())[:120] or "Classe en direct"
    when = _parse_when(data.get("scheduled_at"))
    start_now = bool(data.get("start_now")) or when is None
    if when is not None and not start_now and when < _now() - timedelta(minutes=1):
        return jsonify(error="Choisissez une date à venir."), 400
    if start_now and LiveSession.query.filter_by(class_id=class_id, status="live").first():
        return jsonify(error="Une classe en direct est déjà en cours dans cette classe."), 400
    st = {k: bool(data[k]) for k in DEFAULTS if k in data}
    s = LiveSession(class_id=class_id, teacher_id=me.id, title=title,
                    description=str(data.get("description") or "")[:1000].strip(),
                    scheduled_at=None if start_now else when,
                    duration_min=max(10, min(240, int(data.get("duration_min") or 60))),
                    settings_json=json.dumps({**DEFAULTS, **st}))
    db.session.add(s)
    db.session.flush()
    if data.get("board", True):
        b = Board(owner_id=me.id, title=f"Direct · {title}"[:120], class_id=class_id, room_id=c.room_id,
                  settings_json=json.dumps({"students_can_draw": False, "locked": False, "drawers": [],
                                            "follow": True, "presenter_page": None}))
        db.session.add(b)
        db.session.flush()
        db.session.add(BoardPage(board_id=b.id, position=0, background="grid"))
        s.board_id = b.id
    if start_now:
        _start(s, me)
    else:
        local = when.astimezone(_tz())
        notify.send(_students(class_id), "live", f"📅 Classe en direct prévue : {title}",
                    f"{c.name} · {local:%d/%m à %H:%M}", f"/app/classes/{class_id}/direct/{s.id}",
                    data={"session_id": s.id}, group=f"live:{s.id}", actor_id=me.id)
    db.session.commit()
    live.notify()
    return jsonify(session=_session_dict(s, me, "teacher", full=True)), 201


def _tz():
    from zoneinfo import ZoneInfo
    try:
        return ZoneInfo(current_app.config.get("APP_TIMEZONE") or "Africa/Casablanca")
    except Exception:  # noqa: BLE001 - unknown zone name: UTC
        return timezone.utc


def _start(s: LiveSession, me: User):
    s.status, s.started_at = "live", _now()
    _bump(s)
    c = s.classroom or db.session.get(Classroom, s.class_id)
    notify.send(_students(s.class_id), "live", f"🔴 En direct : {s.title}", f"{c.name} · {_name(me)} vous attend",
                f"/app/classes/{s.class_id}/direct/{s.id}", data={"session_id": s.id}, group=f"live:{s.id}",
                urgency="high", ttl=1800, actor_id=me.id)
    if c.room_id:
        db.session.add(RoomEvent(room_id=c.room_id, kind="call", user_id=me.id))


# --------------------------------------------------------------------------- one session
@bp.get("/live-sessions/<int:session_id>")
@login_required
def get_session(session_id):
    me = current_user()
    s, role = _session(session_id, me)
    return jsonify(session=_session_dict(s, me, role, full=True))


@bp.patch("/live-sessions/<int:session_id>")
@login_required
def update_session(session_id):
    me = current_user()
    s, role = _session(session_id, me)
    _teacher_only(role)
    if s.status in ("ended", "cancelled"):
        return jsonify(error="Cette session est terminée."), 400
    data = request.get_json(silent=True) or {}
    if "title" in data:
        s.title = " ".join(str(data["title"]).split())[:120] or s.title
    if "description" in data:
        s.description = str(data["description"] or "")[:1000].strip()
    if "scheduled_at" in data and s.status == "scheduled":
        s.scheduled_at = _parse_when(data["scheduled_at"]) or s.scheduled_at
    if isinstance(data.get("settings"), dict):
        cur = settings_of(s)
        for k in DEFAULTS:
            if k in data["settings"]:
                cur[k] = bool(data["settings"][k])
        s.settings_json = json.dumps(cur)
        if not cur["waiting_room"]:          # opening the door lets the waiting students in
            for a in LiveAttendee.query.filter_by(session_id=s.id, status="waiting"):
                a.status, a.admitted_at = "admitted", _now()
        if not cur["students_mic"]:
            _control(s, me, "mute", _in_call(s, exclude=_teachers(s.class_id)))
    _bump(s)
    db.session.commit()
    live.notify()
    return jsonify(session=_session_dict(s, me, role, full=True))


@bp.post("/live-sessions/<int:session_id>/start")
@login_required
def start_session(session_id):
    me = current_user()
    s, role = _session(session_id, me)
    _teacher_only(role)
    if s.status != "scheduled":
        return jsonify(error="Cette session n'est pas en attente de démarrage."), 400
    if LiveSession.query.filter(LiveSession.class_id == s.class_id, LiveSession.status == "live").first():
        return jsonify(error="Une classe en direct est déjà en cours dans cette classe."), 400
    _start(s, me)
    db.session.commit()
    live.notify()
    return jsonify(session=_session_dict(s, me, role, full=True))


@bp.post("/live-sessions/<int:session_id>/cancel")
@login_required
def cancel_session(session_id):
    me = current_user()
    s, role = _session(session_id, me)
    _teacher_only(role)
    if s.status != "scheduled":
        return jsonify(error="Seule une session prévue peut être annulée."), 400
    s.status = "cancelled"
    _bump(s)
    notify.send(_students(s.class_id), "live", f"Classe en direct annulée : {s.title}", s.classroom.name if s.classroom else "",
                f"/app/classes/{s.class_id}", group=f"live:{s.id}", actor_id=me.id)
    db.session.commit()
    live.notify()
    return jsonify(ok=True)


def _in_call(s: LiveSession, exclude=()) -> list[int]:
    if not s.call_id:
        return []
    ids = {p.user_id for p in CallParticipant.query.filter_by(call_id=s.call_id, left_at=None)}
    return sorted(ids - set(exclude))


def _control(s: LiveSession, me: User, action: str, user_ids, extra: dict | None = None):
    """Server-made call signal (clients cannot send 'control' themselves)."""
    if not s.call_id:
        return
    for uid in user_ids:
        db.session.add(CallSignal(call_id=s.call_id, from_id=me.id, to_id=uid, kind="control",
                                  payload=json.dumps({"action": action, "session_id": s.id, **(extra or {})})))


def _kick_from_call(s: LiveSession, me: User, uid: int, reason: str):
    if not s.call_id:
        return
    _control(s, me, reason, [uid])
    for p in CallParticipant.query.filter_by(call_id=s.call_id, user_id=uid, left_at=None):
        p.left_at = _now()
    for other in _in_call(s, exclude=[uid]):            # the others drop the removed student's video
        db.session.add(CallSignal(call_id=s.call_id, from_id=uid, to_id=other, kind="bye", payload="{}"))


@bp.post("/live-sessions/<int:session_id>/end")
@login_required
def end_session(session_id):
    me = current_user()
    s, role = _session(session_id, me)
    _teacher_only(role)
    if s.status != "live":
        return jsonify(error="Cette session n'est pas en cours."), 400
    s.status, s.ended_at = "ended", _now()
    for a in LiveAttendee.query.filter_by(session_id=s.id):
        a.hand_at = None
        if a.status == "waiting":
            a.status = "refused"
    if s.call_id:
        call = db.session.get(CallSession, s.call_id)
        _control(s, me, "end", _in_call(s, exclude=[me.id]))
        for p in CallParticipant.query.filter_by(call_id=s.call_id, left_at=None):
            p.left_at = _now()
        if call is not None and call.ended_at is None:
            call.ended_at = _now()
            db.session.add(RoomEvent(room_id=call.room_id, kind="call", user_id=me.id))
    _live_points(s)
    _bump(s)
    db.session.commit()
    live.notify()
    return jsonify(session=_session_dict(s, me, role, full=True))


LIVE_POINTS_MIN = 10


def _live_points(s: LiveSession):
    """SVT Points: students who really stayed 10 minutes or more in the class call (server-side times)."""
    from ..services import points
    db.session.flush()
    for uid, p in _minutes(s).items():
        if p["minutes"] >= LIVE_POINTS_MIN and (u := db.session.get(User, uid)) is not None:
            points.award(u, "live_class", f"live:{s.id}", ref=s.title)


# --------------------------------------------------------------------------- waiting room
@bp.post("/live-sessions/<int:session_id>/request")
@login_required
def request_entry(session_id):
    """A student asks to enter. Teachers are always in."""
    me = current_user()
    s, role = _session(session_id, me)
    if role == "teacher":
        return jsonify(status="admitted", session=_session_dict(s, me, role, full=True))
    if s.status != "live":
        return jsonify(error="La classe en direct n'a pas commencé." if s.status == "scheduled" else "Cette session est terminée."), 400
    if not limiter.allow(f"live-req:{me.id}", 30):
        return jsonify(error="Trop d'essais. Patientez une minute."), 429
    st = settings_of(s)
    a = LiveAttendee.query.filter_by(session_id=s.id, user_id=me.id).first()
    if a is not None and a.status == "removed":
        return jsonify(error="Le professeur vous a retiré de cette classe en direct."), 403
    if st["locked"] and (a is None or a.status != "admitted"):
        return jsonify(error="La classe en direct est verrouillée par le professeur."), 403
    if a is None:
        a = LiveAttendee(session_id=s.id, user_id=me.id)
        db.session.add(a)
    if a.status != "admitted":
        a.requested_at = _now()
        if st["waiting_room"]:
            a.status = "waiting"
            notify.send(_teachers(s.class_id), "live", f"🚪 {_name(me)} attend d'entrer", s.title,
                        f"/app/classes/{s.class_id}/direct/{s.id}", group=f"live-wait:{s.id}", actor_id=me.id,
                        push=False)
        else:
            a.status, a.admitted_at = "admitted", _now()
    _bump(s)
    db.session.commit()
    live.notify()
    return jsonify(status=a.status, session=_session_dict(s, me, role, full=True))


@bp.post("/live-sessions/<int:session_id>/admit")
@login_required
def admit(session_id):
    me = current_user()
    s, role = _session(session_id, me)
    _teacher_only(role)
    data = request.get_json(silent=True) or {}
    q = LiveAttendee.query.filter_by(session_id=s.id)
    if data.get("all"):
        rows = q.filter_by(status="waiting").all()
    else:
        ids = [int(i) for i in (data.get("user_ids") or []) if str(i).isdigit()]
        rows = q.filter(LiveAttendee.user_id.in_(ids or [-1])).all()
    decision = "refused" if data.get("refuse") else "admitted"
    for a in rows:
        if a.status in ("waiting", "refused", "removed") or decision == "refused":
            a.status = decision
            a.admitted_at = _now() if decision == "admitted" else a.admitted_at
        if decision == "admitted":
            notify.send([a.user_id], "live", "✅ Vous êtes admis", s.title, f"/app/classes/{s.class_id}/direct/{s.id}",
                        group=f"live:{s.id}", actor_id=me.id, offline_only=True)
    _bump(s)
    db.session.commit()
    live.notify()
    return jsonify(session=_session_dict(s, me, role, full=True))


@bp.post("/live-sessions/<int:session_id>/remove")
@login_required
def remove(session_id):
    me = current_user()
    s, role = _session(session_id, me)
    _teacher_only(role)
    uid = (request.get_json(silent=True) or {}).get("user_id")
    a = LiveAttendee.query.filter_by(session_id=s.id, user_id=int(uid)).first() if str(uid or "").isdigit() else None
    if a is None:
        abort(404)
    a.status, a.hand_at = "removed", None
    _kick_from_call(s, me, a.user_id, "kick")
    _bump(s)
    db.session.commit()
    live.notify()
    return jsonify(session=_session_dict(s, me, role, full=True))


# --------------------------------------------------------------------------- in class
@bp.post("/live-sessions/<int:session_id>/hand")
@login_required
def hand(session_id):
    me = current_user()
    s, role = _session(session_id, me)
    if s.status != "live":
        return jsonify(error="La classe en direct n'est pas en cours."), 400
    data = request.get_json(silent=True) or {}
    if role == "teacher":                          # teacher: lower one hand, or all
        q = LiveAttendee.query.filter_by(session_id=s.id)
        if not data.get("all"):
            q = q.filter_by(user_id=int(data.get("user_id") or 0))
        for a in q:
            a.hand_at = None
    else:
        a = LiveAttendee.query.filter_by(session_id=s.id, user_id=me.id, status="admitted").first()
        if a is None:
            abort(403)
        up = bool(data.get("up"))
        if up and a.hand_at is None:
            a.hand_at, a.hands = _now(), (a.hands or 0) + 1
        elif not up:
            a.hand_at = None
    _bump(s)
    db.session.commit()
    live.notify()
    return jsonify(session=_session_dict(s, me, role, full=True))


@bp.post("/live-sessions/<int:session_id>/mute")
@login_required
def mute(session_id):
    """Ask students' apps to cut their microphone (one student, or everybody)."""
    me = current_user()
    s, role = _session(session_id, me)
    _teacher_only(role)
    data = request.get_json(silent=True) or {}
    targets = _in_call(s, exclude=_teachers(s.class_id))
    if not data.get("all"):
        uid = int(data.get("user_id") or 0)
        targets = [t for t in targets if t == uid]
    _control(s, me, "mute", targets)
    db.session.commit()
    live.notify()
    return jsonify(ok=True, muted=len(targets))


@bp.post("/live-sessions/<int:session_id>/messages")
@login_required
def post_message(session_id):
    me = current_user()
    s, role = _session(session_id, me)
    if s.status != "live":
        return jsonify(error="La classe en direct n'est pas en cours."), 400
    if role != "teacher":
        a = LiveAttendee.query.filter_by(session_id=s.id, user_id=me.id, status="admitted").first()
        if a is None:
            abort(403)
        if not settings_of(s)["chat"]:
            return jsonify(error="Le professeur a fermé le chat."), 403
    if not limiter.allow(f"live-msg:{me.id}", 20):
        return jsonify(error="Doucement : trop de messages d'affilée."), 429
    data = request.get_json(silent=True) or {}
    body = str(data.get("body") or "").strip()[:1000]
    if not body:
        return jsonify(error="Message vide."), 400
    db.session.add(LiveMessage(session_id=s.id, user_id=me.id, body=body, question=bool(data.get("question")) and role != "teacher"))
    _bump(s)
    db.session.commit()
    live.notify()
    return jsonify(session=_session_dict(s, me, role, full=True)), 201


@bp.patch("/live-sessions/<int:session_id>/messages/<int:message_id>")
@login_required
def moderate_message(session_id, message_id):
    me = current_user()
    s, role = _session(session_id, me)
    m = db.session.get(LiveMessage, message_id)
    if m is None or m.session_id != s.id:
        abort(404)
    data = request.get_json(silent=True) or {}
    if data.get("delete"):
        if role != "teacher" and m.user_id != me.id:
            abort(403)
        m.deleted = True
    if "answered" in data:
        _teacher_only(role)
        m.answered = bool(data["answered"])
    _bump(s)
    db.session.commit()
    live.notify()
    return jsonify(session=_session_dict(s, me, role, full=True))


# --------------------------------------------------------------------------- live updates
def _sse(payload: dict) -> str:
    return f"data: {json.dumps(payload, ensure_ascii=False)}\n\n"


@bp.get("/live-sessions/<int:session_id>/stream")
@login_required
def stream(session_id):
    me = current_user()
    _session(session_id, me)
    me_id = me.id
    seconds = live.window(request.args.get("seconds", STREAM_SECONDS, type=int), STREAM_SECONDS)

    @stream_with_context
    def generate():
        seen, version, presence = live.current(), None, None
        deadline = time.monotonic() + seconds
        yield f"retry: {live.retry_ms(1500)}\n: open\n\n"
        first = True
        while first or time.monotonic() < deadline:
            first = False
            db.session.rollback()
            user = db.session.get(User, me_id)
            s = db.session.get(LiveSession, session_id)
            m = ClassMember.query.filter_by(class_id=s.class_id, user_id=me_id).first() if s else None
            if s is None or m is None:
                yield _sse({"type": "gone"})
                return
            online = tuple(_in_call(s))
            if s.version != version or online != presence:
                version, presence = s.version, online
                yield _sse({"type": "session", "session": _session_dict(s, user, m.role, full=True)})
            db.session.remove()
            seen = live.wait(seen, timeout=min(3.0, max(0.0, deadline - time.monotonic())))

    return Response(generate(), mimetype="text/event-stream", headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


# --------------------------------------------------------------------------- attendance report
def _report(s: LiveSession) -> list[dict]:
    pres = _minutes(s)
    att = {a.user_id: a for a in LiveAttendee.query.filter_by(session_id=s.id)}
    start = _aware(s.started_at)
    rows = []
    for uid in _students(s.class_id):
        u = db.session.get(User, uid)
        p = pres.get(uid)
        a = att.get(uid)
        late = bool(p and start and p["first"] - start > timedelta(minutes=LATE_MINUTES))
        status = "absent"
        if p:
            status = "retard" if late else "présent"
        if a is not None and a.status == "removed":
            status = "retiré"
        rows.append({"id": uid, "name": _name(u), "status": status, "minutes": round(p["minutes"], 1) if p else 0,
                     "first": _iso(p["first"]) if p else None, "last": _iso(p["last"]) if p else None,
                     "hands": a.hands if a else 0,
                     "messages": LiveMessage.query.filter_by(session_id=s.id, user_id=uid, deleted=False).count()})
    rows.sort(key=lambda r: r["name"].lower())
    return rows


@bp.get("/live-sessions/<int:session_id>/report")
@login_required
def report(session_id):
    me = current_user()
    s, role = _session(session_id, me)
    _teacher_only(role)
    rows = _report(s)
    if request.args.get("format") == "csv":
        buf = io.StringIO()
        w = csv.writer(buf, delimiter=";")
        w.writerow(["Élève", "Statut", "Minutes", "Arrivée", "Départ", "Mains levées", "Messages"])
        tz = _tz()

        def local(v):
            return datetime.fromisoformat(v).astimezone(tz).strftime("%d/%m/%Y %H:%M") if v else ""
        for r in rows:
            # neutralise spreadsheet formulas in names typed by users
            name = ("'" + r["name"]) if r["name"][:1] in ("=", "+", "-", "@") else r["name"]
            w.writerow([name, r["status"], str(r["minutes"]).replace(".", ","), local(r["first"]), local(r["last"]), r["hands"], r["messages"]])
        data = "﻿" + buf.getvalue()
        fname = f"presence-classe-direct-{s.id}.csv"
        return Response(data, mimetype="text/csv; charset=utf-8", headers={"Content-Disposition": f'attachment; filename="{fname}"'})
    summary = {"present": sum(r["status"] in ("présent", "retard") for r in rows), "late": sum(r["status"] == "retard" for r in rows),
               "absent": sum(r["status"] == "absent" for r in rows), "total": len(rows)}
    return jsonify(session=_session_dict(s, me, role), rows=rows, summary=summary)


# --------------------------------------------------------------------------- reminders (scheduler)
def run_live_reminders(now: datetime) -> int:
    """10 minutes before a scheduled session: remind the students and the teacher (once)."""
    from ..services.scheduler import _claim
    soon = now + timedelta(minutes=10)
    n = 0
    for s in LiveSession.query.filter(LiveSession.status == "scheduled", LiveSession.scheduled_at.isnot(None),
                                      LiveSession.scheduled_at <= soon, LiveSession.scheduled_at > now - timedelta(hours=2)):
        if not _claim(f"live:{s.id}:{_aware(s.scheduled_at).isoformat()}"):
            continue
        local = _aware(s.scheduled_at).astimezone(_tz())
        name = s.classroom.name if s.classroom else ""
        notify.send(_students(s.class_id), "live", f"⏰ Classe en direct à {local:%H:%M} : {s.title}", name,
                    f"/app/classes/{s.class_id}/direct/{s.id}", group=f"live:{s.id}", urgency="high")
        notify.send(_teachers(s.class_id), "live", f"⏰ Votre classe en direct commence à {local:%H:%M}", s.title,
                    f"/app/classes/{s.class_id}/direct/{s.id}", group=f"live:{s.id}")
        n += 1
    return n
