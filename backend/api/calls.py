"""Group audio/video calls with screen sharing, free and self-hosted.

Media goes directly between browsers (WebRTC "mesh": each participant connects to each other
one). This server only relays the set-up messages (offer, answer, network candidates) and the
list of who is in the call; no audio or video ever passes through it, and nothing is recorded.
A mesh suits small groups: up to MAX_PARTICIPANTS people.

A call belongs to a conversation (direct chat, group or class chat): only its members can join.
"""
import json
import time
from datetime import datetime, timedelta, timezone

from flask import Blueprint, Response, abort, current_app, jsonify, request, stream_with_context
from sqlalchemy import func

from ..extensions import db
from ..models import (Board, CallInvite, CallParticipant, CallSession, CallSignal, Room, RoomEvent, RoomMember, RoomMessage,
                      User)
from ..security import current_user, limiter, login_required
from ..services import live
from ..services import notify

bp = Blueprint("calls", __name__, url_prefix="/api/calls")

MAX_PARTICIPANTS = 8            # default; CALL_MAX_PARTICIPANTS in .env
RING_LIMIT_MEMBERS = 12         # bigger conversations (whole classes) get a notification, not a ringing screen
# A participant whose stream has been gone this long has left. Generous on purpose: phones put
# background tabs to sleep and switch networks, and the media keeps flowing peer-to-peer meanwhile.
STALE = timedelta(seconds=90)
STREAM_SECONDS = 50
MAX_SIGNAL = 64 * 1024


def _now():
    return datetime.now(timezone.utc)


def _aware(dt):
    return dt.replace(tzinfo=timezone.utc) if dt is not None and dt.tzinfo is None else dt


def _room_member(room_id, user):
    if not RoomMember.query.filter_by(room_id=room_id, user_id=user.id).first():
        abort(404)


def _active_call(room_id):
    return CallSession.query.filter_by(room_id=room_id, ended_at=None).order_by(CallSession.id.desc()).first()


def _present(call):
    """Participants still connected; stale ones are marked as left (and the call ended if empty)."""
    now = _now()
    people = CallParticipant.query.filter_by(call_id=call.id, left_at=None).all()
    alive = []
    for p in people:
        if now - _aware(p.last_seen) > STALE:
            p.left_at = now
        else:
            alive.append(p)
    if not alive and call.ended_at is None:
        call.ended_at = now
        db.session.add(RoomEvent(room_id=call.room_id, kind="call"))
        expire_rings(now)
    return alive


def _max() -> int:
    return int(current_app.config.get("CALL_MAX_PARTICIPANTS", MAX_PARTICIPANTS))


def _name(u) -> str:
    return (u.full_name or u.username) if u else ""


def expire_rings(now=None) -> int:
    """Ringing invites whose call ended or that rang too long become 'missed' + a notification."""
    now = now or _now()
    limit = now - timedelta(seconds=int(current_app.config.get("CALL_RING_SECONDS", 45)))
    rows = (CallInvite.query.join(CallSession, CallSession.id == CallInvite.call_id)
            .filter(CallInvite.status == "ringing")
            .filter((CallSession.ended_at.isnot(None)) | (CallInvite.created_at < limit)).all())
    for inv in rows:
        inv.status, inv.responded_at = "missed", now
        call = inv.call
        caller = _name(call.started_by)
        room = call.room
        notify.send([inv.user_id], "call", f"📞 Appel {'vidéo ' if call.kind == 'video' else ''}manqué",
                    f"{caller}" + (f" · {room.title}" if room is not None and room.kind != "direct" and room.title else ""),
                    f"/app/messages/{call.room_id}", data={"room_id": call.room_id, "call_id": call.id},
                    group=f"missed:{call.room_id}", urgency="high")
    return len(rows)


def ice_servers_for(user) -> list:
    servers = ice_servers()
    cfg = current_app.config
    if cfg.get("TURN_URLS") and cfg.get("TURN_SECRET"):
        import base64
        import hashlib
        import hmac
        username = f"{int(time.time()) + int(cfg.get('TURN_TTL_SECONDS', 21600))}:{user.id}"
        cred = base64.b64encode(hmac.new(cfg["TURN_SECRET"].encode(), username.encode(), hashlib.sha1).digest()).decode()
        servers = servers + [{"urls": cfg["TURN_URLS"], "username": username, "credential": cred}]
    return servers


def _people(alive):
    return [{"user_id": p.user_id, "name": (p.user.full_name or p.user.username) if p.user else ""} for p in alive]


def ice_servers():
    """Public STUN by default (free). Add a TURN server through CALL_ICE_SERVERS (JSON) when
    some networks block direct connections; nothing is required for calls on the same network."""
    raw = current_app.config.get("CALL_ICE_SERVERS") or ""
    try:
        servers = json.loads(raw) if raw else None
    except ValueError:
        servers = None
    return servers or [{"urls": ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"]}]


@bp.get("/rooms/<int:room_id>")
@login_required
def room_call(room_id):
    me = current_user()
    _room_member(room_id, me)
    call = _active_call(room_id)
    if call is None:
        return jsonify(call=None)
    alive = _present(call)
    db.session.commit()
    if call.ended_at:
        return jsonify(call=None)
    return jsonify(call={"id": call.id, "kind": call.kind, "participants": _people(alive)})


@bp.post("/rooms/<int:room_id>/join")
@login_required
def join(room_id):
    me = current_user()
    _room_member(room_id, me)
    if not limiter.allow(f"calljoin:{me.id}", 20):
        return jsonify(error="Trop d'essais. Patientez une minute."), 429
    from .live_class import call_attached, call_gate, live_payload
    session, refused = call_gate(room_id, me)          # a live class runs on this call: waiting room
    if refused:
        db.session.commit()
        return jsonify(error=refused, live_waiting=True, live_session=session.id), 403
    call = _active_call(room_id)
    alive = _present(call) if call else []
    kind = "audio" if (request.get_json(silent=True) or {}).get("kind") == "audio" else "video"
    if call is None or call.ended_at is not None:
        call = CallSession(room_id=room_id, started_by_id=me.id, kind=kind)
        db.session.add(call)
        db.session.flush()
        alive = []
        room = db.session.get(Room, room_id)
        icon = "📞 Appel" if kind == "audio" else "🎥 Appel vidéo"
        text = (f"🔴 Classe en direct « {session.title} » : entrez depuis la page de la classe." if session is not None
                else f"{icon} démarré : rejoignez-le depuis la conversation.")
        msg = RoomMessage(room_id=room_id, sender_id=me.id, body=text)
        db.session.add(msg)
        db.session.flush()
        room.last_message_at = _now()
        db.session.add(RoomEvent(room_id=room_id, kind="message", message_id=msg.id))
        others_ids = [m.user_id for m in room.members if m.user_id != me.id]
        if session is None and (room.kind == "direct" or len(room.members) <= RING_LIMIT_MEMBERS):
            for uid in others_ids:                         # incoming-call screen for each of them
                db.session.add(CallInvite(call_id=call.id, user_id=uid))
            db.session.add(RoomEvent(room_id=room_id, kind="ring", user_id=me.id))
        name = _name(me)
        # push for those who are away (the others see the ringing screen)
        if session is not None:
            others_ids = []                                # the live class has its own notifications
        notify.send(others_ids, "call", f"{'📞' if kind == 'audio' else '🎥'} {name} vous appelle",
                    room.title if room.kind != "direct" else ("Appel audio" if kind == "audio" else "Appel vidéo"),
                    f"/app/messages/{room_id}?appel=1", data={"room_id": room_id, "call_id": call.id, "kind": kind},
                    group=f"call:{room_id}", urgency="high", ttl=60, actor_id=me.id, offline_only=True)
    others = [p for p in alive if p.user_id != me.id]
    limit = int(current_app.config.get("LIVE_MAX_PARTICIPANTS", 16)) if session is not None else _max()
    if len(others) >= limit:
        return jsonify(error=f"Appel complet ({limit} personnes maximum). Vous pouvez suivre le tableau et le chat de la classe."), 400
    if session is not None:
        call_attached(session, call)
    inv = CallInvite.query.filter_by(call_id=call.id, user_id=me.id).first()
    if inv is not None and inv.status != "accepted":
        inv.status, inv.responded_at = "accepted", _now()
    if me.id != call.started_by_id and call.answered_at is None:
        call.answered_at = _now()
    for p in alive:
        if p.user_id == me.id:              # rejoining from another tab: replace the old presence
            p.left_at = _now()
    db.session.add(CallParticipant(call_id=call.id, user_id=me.id))
    CallSignal.query.filter(CallSignal.created_at < _now() - timedelta(hours=1)).delete()
    CallSignal.query.filter_by(call_id=call.id, to_id=me.id).delete()     # leftovers of an earlier session
    db.session.add(RoomEvent(room_id=room_id, kind="call", user_id=me.id))
    cursor = db.session.query(func.max(CallSignal.id)).scalar() or 0
    db.session.commit()
    live.notify()
    return jsonify(call={"id": call.id, "kind": call.kind, "started_by": call.started_by_id,
                         "participants": _people(others)}, me=me.id, cursor=cursor,
                   ice_servers=ice_servers_for(me), max_participants=limit,
                   live=live_payload(session, me) if session is not None else None,
                   ringing=[{"user_id": i.user_id, "name": _name(db.session.get(User, i.user_id))}
                            for i in CallInvite.query.filter_by(call_id=call.id, status="ringing")])


def _participant(call_id, user):
    p = (CallParticipant.query.filter_by(call_id=call_id, user_id=user.id, left_at=None)
         .order_by(CallParticipant.id.desc()).first())
    if p is None:
        abort(404)
    return p


@bp.post("/<int:call_id>/signal")
@login_required
def signal(call_id):
    me = current_user()
    _participant(call_id, me)
    data = request.get_json(silent=True) or {}
    kind = data.get("kind")
    if kind not in ("offer", "answer", "candidate", "state", "board"):
        return jsonify(error="Signal inconnu."), 400
    if kind == "board":                 # "I opened the call's whiteboard": only a board of this conversation
        call = db.session.get(CallSession, call_id)
        bid = (data.get("payload") or {}).get("id") if isinstance(data.get("payload"), dict) else None
        board = db.session.get(Board, int(bid)) if str(bid or "").isdigit() else None
        if board is None or board.archived or board.room_id != call.room_id:
            return jsonify(error="Tableau introuvable dans cette conversation."), 404
        data["payload"] = {"id": board.id, "title": board.title, "name": me.full_name or me.username}
    payload = json.dumps(data.get("payload"))
    if len(payload) > MAX_SIGNAL:
        return jsonify(error="Signal trop gros."), 400
    to = int(data.get("to") or 0)
    if not CallParticipant.query.filter_by(call_id=call_id, user_id=to, left_at=None).first():
        return jsonify(error="Cette personne a quitté l'appel."), 404
    db.session.add(CallSignal(call_id=call_id, from_id=me.id, to_id=to, kind=kind, payload=payload))
    db.session.commit()
    live.notify()
    return jsonify(ok=True)


@bp.post("/<int:call_id>/leave")
@login_required
def leave(call_id):
    me = current_user()
    call = db.session.get(CallSession, call_id) or abort(404)
    _room_member(call.room_id, me)
    was_in = False
    for p in CallParticipant.query.filter_by(call_id=call_id, user_id=me.id, left_at=None):
        p.left_at = _now()
        was_in = True
    if was_in:
        # Tell the others right away, so they close my video without waiting for a timeout.
        for p in CallParticipant.query.filter(CallParticipant.call_id == call_id, CallParticipant.left_at.is_(None),
                                              CallParticipant.user_id != me.id):
            db.session.add(CallSignal(call_id=call_id, from_id=me.id, to_id=p.user_id, kind="bye", payload="{}"))
    db.session.add(RoomEvent(room_id=call.room_id, kind="call", user_id=me.id))
    _present(call)
    db.session.commit()
    live.notify()
    return jsonify(ok=True)


def _sse(payload, event_id=None):
    head = f"id: {event_id}\n" if event_id else ""
    return f"{head}data: {json.dumps(payload, ensure_ascii=False)}\n\n"


@bp.get("/<int:call_id>/stream")
@login_required
def stream(call_id):
    """Who is in the call (sent whenever it changes) and the set-up messages addressed to me.
    Keeping this stream open is what keeps me 'present' in the call."""
    me_id = current_user().id
    _participant(call_id, current_user())
    after = request.headers.get("Last-Event-ID", type=int) or request.args.get("after", type=int) or 0
    seconds = live.window(request.args.get("seconds", STREAM_SECONDS, type=int), STREAM_SECONDS)

    @stream_with_context
    def generate():
        cursor, seen, last_people = after, live.current(), None
        deadline = time.monotonic() + seconds
        yield f"retry: {live.retry_ms(1000)}\n: open\n\n"
        first = True
        while first or time.monotonic() < deadline:
            first = False
            db.session.rollback()
            call = db.session.get(CallSession, call_id)
            mine = (CallParticipant.query.filter_by(call_id=call_id, user_id=me_id, left_at=None)
                    .order_by(CallParticipant.id.desc()).first())
            if call is None or call.ended_at or mine is None:
                # "left": the call goes on but my presence expired (e.g. a long time in the background):
                # the browser can join again without the user doing anything.
                reason = "left" if call is not None and call.ended_at is None else "ended"
                # last orders first (a teacher ending the class or removing me): the app explains why
                for s in (CallSignal.query.filter(CallSignal.call_id == call_id, CallSignal.to_id == me_id,
                                                  CallSignal.id > cursor, CallSignal.kind == "control").order_by(CallSignal.id)):
                    yield _sse({"type": "signal", "from": s.from_id, "kind": s.kind, "payload": json.loads(s.payload)}, s.id)
                yield _sse({"type": "ended", "reason": reason})
                return
            mine.last_seen = _now()
            alive = _present(call)
            db.session.commit()
            people = sorted(p["user_id"] for p in _people(alive))
            if people != last_people:
                last_people = people
                yield _sse({"type": "participants", "participants": _people([p for p in alive if p.user_id != me_id])})
            for s in (CallSignal.query.filter(CallSignal.call_id == call_id, CallSignal.to_id == me_id,
                                              CallSignal.id > cursor).order_by(CallSignal.id).limit(200)):
                cursor = s.id
                yield _sse({"type": "signal", "from": s.from_id, "kind": s.kind, "payload": json.loads(s.payload)}, s.id)
            db.session.remove()
            seen = live.wait(seen, timeout=min(3.0, max(0.0, deadline - time.monotonic())))

    return Response(generate(), mimetype="text/event-stream",
                    headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


# --------------------------------------------------------------------------- ringing, history (v8)
@bp.get("/incoming")
@login_required
def incoming():
    """Calls ringing for me right now (the app polls this when a 'ring' event arrives)."""
    me = current_user()
    expire_rings()
    db.session.commit()
    rows = (CallInvite.query.filter_by(user_id=me.id, status="ringing")
            .join(CallSession, CallSession.id == CallInvite.call_id).filter(CallSession.ended_at.is_(None)).all())
    out = []
    for inv in rows:
        call = inv.call
        if not RoomMember.query.filter_by(room_id=call.room_id, user_id=me.id).first():
            continue
        room = call.room
        caller = call.started_by
        out.append({"call_id": call.id, "room_id": call.room_id, "kind": call.kind,
                    "caller": {"id": caller.id, "name": _name(caller),
                               "photo_url": caller.to_dict().get("photo_url")} if caller else None,
                    "room_title": room.title if room is not None and room.kind != "direct" else "",
                    "is_group": room is not None and room.kind != "direct",
                    "started_at": call.started_at.isoformat(),
                    "ring_seconds": int(current_app.config.get("CALL_RING_SECONDS", 45))})
    return jsonify(calls=out)


@bp.post("/<int:call_id>/decline")
@login_required
def decline(call_id):
    me = current_user()
    inv = CallInvite.query.filter_by(call_id=call_id, user_id=me.id).first() or abort(404)
    call = inv.call
    if inv.status == "ringing":
        inv.status, inv.responded_at = "declined", _now()
        if call.started_by_id and CallParticipant.query.filter_by(call_id=call_id, user_id=call.started_by_id, left_at=None).first():
            db.session.add(CallSignal(call_id=call_id, from_id=me.id, to_id=call.started_by_id, kind="decline",
                                      payload=json.dumps({"name": _name(me)})))
        db.session.add(RoomEvent(room_id=call.room_id, kind="ring", user_id=me.id))
        db.session.commit()
        live.notify()
    return jsonify(ok=True, status=inv.status)


def _duration(call):
    if call.answered_at and call.ended_at:
        return int((_aware(call.ended_at) - _aware(call.answered_at)).total_seconds())
    return None


@bp.get("/history")
@login_required
def history():
    """My calls: outgoing (started by me), incoming (I was rung, or I joined), with their outcome."""
    me = current_user()
    expire_rings()
    db.session.commit()
    flt = request.args.get("filter", "")
    started = {c.id for c in CallSession.query.filter_by(started_by_id=me.id).with_entities(CallSession.id)}
    invited = {i.call_id: i for i in CallInvite.query.filter_by(user_id=me.id)}
    joined = {p.call_id for p in CallParticipant.query.filter_by(user_id=me.id).with_entities(CallParticipant.call_id)}
    ids = started | set(invited) | joined
    if not ids:
        return jsonify(calls=[], missed=0)
    calls = (CallSession.query.filter(CallSession.id.in_(ids)).order_by(CallSession.started_at.desc()).limit(200).all())
    out, missed = [], 0
    for c in calls:
        mine = c.started_by_id == me.id
        inv = invited.get(c.id)
        if mine:
            status = "answered" if c.answered_at else ("ongoing" if c.ended_at is None else "no_answer")
        elif inv is not None:
            status = {"accepted": "answered", "ringing": "ringing"}.get(inv.status, inv.status)
        else:
            status = "answered"
        if status == "missed":
            missed += 1
        if flt == "missed" and status != "missed":
            continue
        room = c.room
        others = [m.user for m in room.members if m.user_id != me.id and m.user] if room is not None else []
        title = room.title if room is not None and room.kind != "direct" else (_name(others[0]) if others else "Conversation")
        out.append({"id": c.id, "room_id": c.room_id, "title": title, "is_group": room is not None and room.kind != "direct",
                    "kind": c.kind, "direction": "outgoing" if mine else "incoming", "status": status,
                    "started_at": c.started_at.isoformat(), "duration": _duration(c),
                    "participants": len({p.user_id for p in CallParticipant.query.filter_by(call_id=c.id)})})
    return jsonify(calls=out[:100], missed=missed)
