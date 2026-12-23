"""SVT Smart Board: shared whiteboards for lessons, calls and live classes.

Model: a board has pages; a page is the replay of its drawing operations (strokes, shapes, text,
erase, clear, undo). Operations are validated here, stored in order and pushed live to everyone
looking at the board (Server-Sent Events), so all screens converge on the same picture.

Access is checked on every request:
  * the owner and the teachers of the board's class are HOSTS (settings, permissions, pages, clear);
  * members of the board's conversation or class can open it and draw if the host allows it;
  * nobody else can see that it exists (404).
"""
from __future__ import annotations

import io
import json
import os
import re
import threading
import time
import uuid
from datetime import datetime, timezone

from flask import Blueprint, Response, abort, current_app, jsonify, request, send_from_directory, stream_with_context
from sqlalchemy import func

from ..extensions import db
from ..models import Board, BoardOp, BoardPage, ClassMember, Classroom, Room, RoomEvent, RoomMember, User
from ..security import current_user, limiter, login_required
from ..services import live

bp = Blueprint("boards", __name__, url_prefix="/api/boards")

W, H = 1600, 1000                      # board coordinates (16:10); the client scales to its screen
MAX_PAGES = 100
MAX_OPS = 50_000
MAX_POINTS = 4000
MAX_IMPORT_PAGES = 40
MAX_IMPORT_BYTES = 30 * 1024 * 1024
STREAM_SECONDS = 50
HEX = re.compile(r"^#[0-9a-fA-F]{6}$")
TOOLS = ("pen", "highlighter", "eraser")
SHAPES = ("line", "arrow", "rect", "ellipse", "circle", "triangle")
DEFAULTS = {"students_can_draw": True, "locked": False, "drawers": [], "follow": False, "presenter_page": None}

_cursors: dict[int, dict[int, dict]] = {}      # board -> user -> {x, y, page, laser, ts, name}
_cursor_lock = threading.Lock()


def _now():
    return datetime.now(timezone.utc)


# --------------------------------------------------------------------------- access
def _settings(b: Board) -> dict:
    try:
        raw = json.loads(b.settings_json or "{}")
    except ValueError:
        raw = {}
    return {**DEFAULTS, **{k: v for k, v in raw.items() if k in DEFAULTS}}


def role_of(b: Board, user: User) -> str | None:
    if b.owner_id == user.id:
        return "host"
    if b.class_id:
        m = ClassMember.query.filter_by(class_id=b.class_id, user_id=user.id).first()
        if m is not None:
            return "host" if m.role == "teacher" else "member"
    if b.room_id and RoomMember.query.filter_by(room_id=b.room_id, user_id=user.id).first():
        return "member"
    return None


def can_draw(b: Board, user: User, role: str) -> bool:
    if role == "host":
        return True
    s = _settings(b)
    if s["locked"]:
        return False
    return bool(s["students_can_draw"]) or user.id in s["drawers"]


def _board(board_id: int, user: User) -> tuple[Board, str]:
    b = db.session.get(Board, board_id)
    if b is None or b.archived:
        abort(404)
    role = role_of(b, user)
    if role is None:
        abort(404)                       # same answer as "does not exist"
    return b, role


def _page(b: Board, page_id) -> BoardPage:
    p = db.session.get(BoardPage, int(page_id)) if str(page_id or "").isdigit() else None
    if p is None or p.board_id != b.id:
        abort(404)
    return p


def _touch(b: Board, event: bool = True):
    b.updated_at = _now()
    if event and b.room_id:
        db.session.add(RoomEvent(room_id=b.room_id, kind="board", user_id=current_user().id))


def _page_dict(p: BoardPage) -> dict:
    return {"id": p.id, "position": p.position, "background": p.background, "label": p.bg_label,
            "bg_url": f"/api/boards/{p.board_id}/pages/{p.id}/bg?v={p.bg_file[:8]}" if p.bg_file else None}


def _op_dict(o: BoardOp) -> dict:
    return {"id": o.id, "page_id": o.page_id, "user_id": o.user_id, "kind": o.kind, "data": json.loads(o.data_json)}


def _board_dict(b: Board, me: User, role: str, ops: bool = False) -> dict:
    s = _settings(b)
    out = {"id": b.id, "title": b.title, "role": role, "can_draw": can_draw(b, me, role), "settings": s,
           "owner": (b.owner.full_name or b.owner.username) if b.owner else "", "owner_id": b.owner_id,
           "room_id": b.room_id, "class_id": b.class_id, "updated_at": b.updated_at.isoformat(),
           "class_name": db.session.get(Classroom, b.class_id).name if b.class_id and db.session.get(Classroom, b.class_id) else None,
           "pages": [_page_dict(p) for p in b.pages], "size": {"w": W, "h": H}}
    if ops:
        rows = BoardOp.query.filter_by(board_id=b.id).order_by(BoardOp.id).all()
        out["ops"] = [_op_dict(o) for o in rows]
        out["cursor"] = rows[-1].id if rows else 0
        ids = {o.user_id for o in rows if o.user_id} | {b.owner_id}
        out["people"] = {u.id: u.full_name or u.username for u in User.query.filter(User.id.in_(ids))}
        if role == "host":                      # who can be allowed to draw
            if b.class_id:
                members = [(m.user, m.role) for m in ClassMember.query.filter_by(class_id=b.class_id) if m.user]
            elif b.room_id:
                members = [(m.user, "member") for m in RoomMember.query.filter_by(room_id=b.room_id) if m.user]
            else:
                members = []
            out["members"] = [{"id": u.id, "name": u.full_name or u.username, "role": r} for u, r in members if u.id != me.id]
    return out


# --------------------------------------------------------------------------- op validation
def _num(v, lo=-200.0, hi=float(W) + 200) -> float:
    f = float(v)
    if f != f or f < lo or f > hi:          # NaN or out of the page (+ margin)
        raise ValueError("coordonnée hors du tableau")
    return round(f, 1)


def _color(v, default="#22d3ee") -> str:
    v = str(v or default)
    if not HEX.match(v):
        raise ValueError("couleur invalide")
    return v.lower()


def _size(v, lo=1, hi=120) -> float:
    f = float(v)
    if not lo <= f <= hi:
        raise ValueError("taille invalide")
    return round(f, 1)


def clean_op(kind: str, data: dict, role: str) -> dict:
    if not isinstance(data, dict):
        raise ValueError("opération invalide")
    if kind == "stroke":
        pts = data.get("points")
        if not isinstance(pts, list) or not 1 <= len(pts) <= MAX_POINTS:
            raise ValueError("tracé invalide")
        clean = []
        for p in pts:
            if not isinstance(p, (list, tuple)) or len(p) not in (2, 3):
                raise ValueError("point invalide")
            pt = [_num(p[0]), _num(p[1])]
            if len(p) == 3:
                pt.append(round(min(max(float(p[2]), 0.0), 1.0), 2))
            clean.append(pt)
        tool = data.get("tool", "pen")
        if tool not in TOOLS:
            raise ValueError("outil invalide")
        return {"tool": tool, "color": _color(data.get("color")), "size": _size(data.get("size", 4)), "points": clean}
    if kind == "shape":
        shape = data.get("shape")
        if shape not in SHAPES:
            raise ValueError("forme invalide")
        fill = data.get("fill") or ""
        return {"shape": shape, "x1": _num(data["x1"]), "y1": _num(data["y1"]), "x2": _num(data["x2"]), "y2": _num(data["y2"]),
                "color": _color(data.get("color")), "size": _size(data.get("size", 4)), "fill": _color(fill) if fill else ""}
    if kind == "text":
        text = str(data.get("text", "")).strip()[:1000]
        if not text:
            raise ValueError("texte vide")
        return {"x": _num(data["x"]), "y": _num(data["y"]), "text": text, "color": _color(data.get("color")),
                "size": _size(data.get("size", 28), 8, 160)}
    if kind == "erase":
        ids = [int(i) for i in (data.get("ids") or []) if str(i).isdigit()][:500]
        if not ids:
            raise ValueError("rien à effacer")
        return {"ids": ids}
    if kind == "undo":
        if not str(data.get("target", "")).isdigit():
            raise ValueError("annulation invalide")
        return {"target": int(data["target"])}
    if kind == "clear":
        if role != "host":
            raise PermissionError("Seul l'animateur peut effacer toute la page.")
        return {}
    if kind == "move":
        ids = [int(i) for i in (data.get("ids") or []) if str(i).isdigit()][:500]
        if not ids:
            raise ValueError("rien à déplacer")
        return {"ids": ids, "dx": _num(data.get("dx", 0), -W, W), "dy": _num(data.get("dy", 0), -W, W)}
    raise ValueError("opération inconnue")


# --------------------------------------------------------------------------- boards
@bp.get("")
@login_required
def list_boards():
    me = current_user()
    classes = [m.class_id for m in ClassMember.query.filter_by(user_id=me.id)]
    rooms = [m.room_id for m in RoomMember.query.filter_by(user_id=me.id)]
    q = Board.query.filter(Board.archived.is_(False)).filter(
        (Board.owner_id == me.id) | (Board.class_id.in_(classes or [-1])) | (Board.room_id.in_(rooms or [-1])))
    rows = q.order_by(Board.updated_at.desc()).limit(200).all()
    teaching = [{"id": c.id, "name": c.name} for c in Classroom.query.join(ClassMember, ClassMember.class_id == Classroom.id)
                .filter(ClassMember.user_id == me.id, ClassMember.role == "teacher", Classroom.archived.is_(False))]
    return jsonify(boards=[{**_board_dict(b, me, role_of(b, me)), "pages": len(b.pages)} for b in rows], teaching=teaching, me=me.id)


@bp.post("")
@login_required
def create_board():
    me = current_user()
    if not limiter.allow(f"board-new:{me.id}", 20):
        return jsonify(error="Trop de tableaux créés d'affilée. Patientez une minute."), 429
    data = request.get_json(silent=True) or {}
    title = " ".join(str(data.get("title") or "Tableau").split())[:120] or "Tableau"
    b = Board(owner_id=me.id, title=title)
    if str(data.get("class_id") or "").isdigit():
        m = ClassMember.query.filter_by(class_id=int(data["class_id"]), user_id=me.id, role="teacher").first()
        if m is None:
            return jsonify(error="Seul un professeur de cette classe peut y créer un tableau."), 403
        b.class_id = m.class_id
        b.settings_json = json.dumps({**DEFAULTS, "students_can_draw": False})
    if str(data.get("room_id") or "").isdigit():
        if not RoomMember.query.filter_by(room_id=int(data["room_id"]), user_id=me.id).first():
            abort(404)
        b.room_id = int(data["room_id"])
    db.session.add(b)
    db.session.flush()
    db.session.add(BoardPage(board_id=b.id, position=0, background=data.get("background") if data.get("background") in BoardPage.BACKGROUNDS else "blank"))
    _touch(b)
    db.session.commit()
    live.notify()
    return jsonify(board=_board_dict(b, me, "host", ops=True)), 201


@bp.get("/<int:board_id>")
@login_required
def get_board(board_id):
    me = current_user()
    b, role = _board(board_id, me)
    return jsonify(board=_board_dict(b, me, role, ops=True))


@bp.patch("/<int:board_id>")
@login_required
def update_board(board_id):
    me = current_user()
    b, role = _board(board_id, me)
    if role != "host":
        abort(403)
    data = request.get_json(silent=True) or {}
    if "title" in data:
        b.title = " ".join(str(data["title"]).split())[:120] or b.title
    if isinstance(data.get("settings"), dict):
        s = _settings(b)
        new = data["settings"]
        for k in ("students_can_draw", "locked", "follow"):
            if k in new:
                s[k] = bool(new[k])
        if isinstance(new.get("drawers"), list):
            s["drawers"] = sorted({int(i) for i in new["drawers"] if str(i).isdigit()})[:200]
        if "presenter_page" in new:
            s["presenter_page"] = _page(b, new["presenter_page"]).id if new["presenter_page"] else None
        b.settings_json = json.dumps(s)
    _touch(b, event=False)
    db.session.commit()
    live.notify()
    return jsonify(board=_board_dict(b, me, role))


@bp.delete("/<int:board_id>")
@login_required
def delete_board(board_id):
    me = current_user()
    b, role = _board(board_id, me)
    if b.owner_id != me.id:
        abort(403)
    folder = _dir(b.id)
    db.session.delete(b)
    db.session.commit()
    import shutil
    shutil.rmtree(folder, ignore_errors=True)
    return jsonify(ok=True)


@bp.post("/<int:board_id>/duplicate")
@login_required
def duplicate(board_id):
    """Keep my own copy (e.g. a student saving the lesson board), drawn as it is now."""
    me = current_user()
    b, _ = _board(board_id, me)
    copy = Board(owner_id=me.id, title=f"{b.title} (copie)"[:120])
    db.session.add(copy)
    db.session.flush()
    import shutil
    mapping = {}
    for p in b.pages:
        np = BoardPage(board_id=copy.id, position=p.position, background=p.background, bg_label=p.bg_label)
        if p.bg_file and os.path.exists(os.path.join(_dir(b.id), p.bg_file)):
            np.bg_file = f"{uuid.uuid4().hex}{os.path.splitext(p.bg_file)[1]}"
            os.makedirs(_dir(copy.id), exist_ok=True)
            shutil.copyfile(os.path.join(_dir(b.id), p.bg_file), os.path.join(_dir(copy.id), np.bg_file))
        db.session.add(np)
        db.session.flush()
        for o in BoardOp.query.filter_by(page_id=p.id).order_by(BoardOp.id):
            n = BoardOp(board_id=copy.id, page_id=np.id, user_id=o.user_id, kind=o.kind, data_json=o.data_json)
            db.session.add(n)
            db.session.flush()
            mapping[o.id] = n
    for n in mapping.values():              # erase / undo / move refer to op ids: point them at the copies
        d = json.loads(n.data_json)
        if "ids" in d:
            d["ids"] = [mapping[i].id for i in d["ids"] if i in mapping]
        if "target" in d:
            d["target"] = mapping[d["target"]].id if d["target"] in mapping else 0
        n.data_json = json.dumps(d)
    db.session.commit()
    return jsonify(board={"id": copy.id, "title": copy.title}), 201


# --------------------------------------------------------------------------- pages
@bp.post("/<int:board_id>/pages")
@login_required
def add_page(board_id):
    me = current_user()
    b, role = _board(board_id, me)
    if not can_draw(b, me, role):
        abort(403)
    if len(b.pages) >= MAX_PAGES:
        return jsonify(error=f"{MAX_PAGES} pages maximum."), 400
    data = request.get_json(silent=True) or {}
    after = data.get("after")
    pos = (_page(b, after).position + 1) if after else len(b.pages)
    for p in b.pages:
        if p.position >= pos:
            p.position += 1
    page = BoardPage(board_id=b.id, position=pos,
                     background=data.get("background") if data.get("background") in BoardPage.BACKGROUNDS else "blank")
    db.session.add(page)
    _touch(b)
    db.session.commit()
    live.notify()
    return jsonify(page=_page_dict(page), pages=[_page_dict(p) for p in b.pages]), 201


@bp.patch("/<int:board_id>/pages/<int:page_id>")
@login_required
def update_page(board_id, page_id):
    me = current_user()
    b, role = _board(board_id, me)
    if not can_draw(b, me, role):
        abort(403)
    p = _page(b, page_id)
    data = request.get_json(silent=True) or {}
    if data.get("background") in BoardPage.BACKGROUNDS:
        p.background = data["background"]
    _touch(b)
    db.session.commit()
    live.notify()
    return jsonify(page=_page_dict(p))


@bp.delete("/<int:board_id>/pages/<int:page_id>")
@login_required
def delete_page(board_id, page_id):
    me = current_user()
    b, role = _board(board_id, me)
    if role != "host":
        abort(403)
    if len(b.pages) <= 1:
        return jsonify(error="Un tableau garde au moins une page."), 400
    p = _page(b, page_id)
    if p.bg_file:
        try:
            os.remove(os.path.join(_dir(b.id), p.bg_file))
        except OSError:
            pass
    db.session.delete(p)
    db.session.flush()
    for i, q in enumerate(sorted((x for x in b.pages if x.id != page_id), key=lambda x: x.position)):
        q.position = i
    _touch(b)
    db.session.commit()
    live.notify()
    return jsonify(pages=[_page_dict(x) for x in b.pages if x.id != page_id])


def _dir(board_id: int) -> str:
    return os.path.join(current_app.config["UPLOAD_DIR"], "boards", str(board_id))


@bp.get("/<int:board_id>/pages/<int:page_id>/bg")
@login_required
def page_background(board_id, page_id):
    me = current_user()
    b, _ = _board(board_id, me)
    p = _page(b, page_id)
    if not p.bg_file:
        abort(404)
    resp = send_from_directory(_dir(b.id), p.bg_file, max_age=0, conditional=True)
    resp.headers["Cache-Control"] = "private, max-age=86400"
    resp.headers["X-Content-Type-Options"] = "nosniff"
    return resp


@bp.post("/<int:board_id>/import")
@login_required
def import_file(board_id):
    """PDF → one page per PDF page; image → one page; Word (.docx) → its text laid out on pages
    (the Word layout itself is not kept: honest plain-text import)."""
    import pymupdf
    from ..services import attachments as att_store
    from ..services.docx_text import extract_docx, is_docx

    me = current_user()
    b, role = _board(board_id, me)
    if not can_draw(b, me, role):
        abort(403)
    if not limiter.allow(f"board-import:{me.id}", 10):
        return jsonify(error="Trop d'imports d'affilée. Patientez une minute."), 429
    f = request.files.get("file")
    if f is None or not f.filename:
        return jsonify(error="Choisissez un fichier."), 400
    data = f.read(MAX_IMPORT_BYTES + 1)
    if len(data) > MAX_IMPORT_BYTES:
        return jsonify(error="Fichier trop volumineux (30 Mo maximum)."), 400
    kind = att_store.sniff(data[:16])
    name = os.path.basename(f.filename)[:120]
    room = MAX_PAGES - len(b.pages)
    if room <= 0:
        return jsonify(error=f"{MAX_PAGES} pages maximum."), 400
    images: list[bytes] = []
    try:
        if kind == "pdf":
            doc = pymupdf.open(stream=data, filetype="pdf")
            if doc.needs_pass:
                return jsonify(error="PDF protégé par mot de passe."), 400
            for i, page in enumerate(doc):
                if i >= min(MAX_IMPORT_PAGES, room):
                    break
                zoom = 1600 / max(page.rect.width, 1)
                images.append(page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), alpha=False).tobytes("jpeg", jpg_quality=85))
        elif kind in ("png", "jpeg", "webp") or data[:6] in (b"GIF87a", b"GIF89a"):
            pix = pymupdf.Pixmap(data)
            if pix.alpha:
                pix = pymupdf.Pixmap(pix, 0)
            if pix.width > 2400:
                pix = pymupdf.Pixmap(pix, 2400, int(pix.height * 2400 / pix.width))
            images.append(pix.tobytes("jpeg", jpg_quality=88))       # re-encoded: no active content, no EXIF
        elif is_docx(data):
            text = extract_docx(data, max_chars=60_000)
            doc = pymupdf.open()
            chunks = [text[i:i + 2200] for i in range(0, len(text), 2200)] or [""]
            for chunk in chunks[:min(MAX_IMPORT_PAGES, room)]:
                page = doc.new_page(width=800, height=500)
                page.insert_textbox(pymupdf.Rect(30, 25, 770, 480), chunk, fontsize=11)
                images.append(page.get_pixmap(matrix=pymupdf.Matrix(2, 2), alpha=False).tobytes("jpeg", jpg_quality=88))
        else:
            return jsonify(error="Format accepté : PDF, image (PNG, JPEG, WebP, GIF) ou Word (.docx)."), 400
    except Exception:  # noqa: BLE001 - damaged file
        return jsonify(error="Fichier illisible ou endommagé."), 400
    os.makedirs(_dir(b.id), exist_ok=True)
    created = []
    start = len(b.pages)
    for i, img in enumerate(images):
        fname = f"{uuid.uuid4().hex}.jpg"
        with open(os.path.join(_dir(b.id), fname), "wb") as fh:
            fh.write(img)
        page = BoardPage(board_id=b.id, position=start + i, background="blank", bg_file=fname,
                         bg_label=f"{name} · {i + 1}" if len(images) > 1 else name)
        db.session.add(page)
        created.append(page)
    _touch(b)
    db.session.commit()
    live.notify()
    return jsonify(pages=[_page_dict(p) for p in b.pages], created=[p.id for p in created]), 201


# --------------------------------------------------------------------------- drawing
@bp.post("/<int:board_id>/ops")
@login_required
def add_ops(board_id):
    me = current_user()
    b, role = _board(board_id, me)
    if not can_draw(b, me, role):
        return jsonify(error="L'animateur n'a pas ouvert le tableau à l'écriture."), 403
    if not limiter.allow(f"board-ops:{me.id}", 600):
        return jsonify(error="Trop d'opérations d'affilée."), 429
    data = request.get_json(silent=True) or {}
    page = _page(b, data.get("page_id"))
    items = data.get("ops")
    if not isinstance(items, list) or not 1 <= len(items) <= 100:
        return jsonify(error="Lot d'opérations invalide."), 400
    total = db.session.query(func.count(BoardOp.id)).filter_by(board_id=b.id).scalar() or 0
    if total + len(items) > MAX_OPS:
        return jsonify(error="Tableau plein : dupliquez-le ou ajoutez un nouveau tableau."), 400
    saved = []
    for it in items:
        if not isinstance(it, dict):
            return jsonify(error="Opération invalide."), 400
        kind = it.get("kind")
        try:
            clean = clean_op(kind, it.get("data") or {}, role)
        except PermissionError as e:
            return jsonify(error=str(e)), 403
        except (ValueError, KeyError, TypeError) as e:
            return jsonify(error=f"Opération refusée : {e}"), 400
        if kind == "undo":
            target = db.session.get(BoardOp, clean["target"])
            if target is None or target.board_id != b.id or (target.user_id != me.id and role != "host"):
                return jsonify(error="Vous ne pouvez annuler que vos propres actions."), 403
        if kind in ("erase", "move"):
            owned = {o.id for o in BoardOp.query.filter(BoardOp.id.in_(clean["ids"]), BoardOp.page_id == page.id)}
            clean["ids"] = [i for i in clean["ids"] if i in owned]
        op = BoardOp(board_id=b.id, page_id=page.id, user_id=me.id, kind=kind, data_json=json.dumps(clean))
        db.session.add(op)
        saved.append((it.get("cid"), op))
    db.session.flush()
    b.updated_at = _now()
    db.session.commit()
    live.notify()
    return jsonify(ops=[{"cid": cid, **_op_dict(op)} for cid, op in saved]), 201


@bp.post("/<int:board_id>/cursor")
@login_required
def cursor(board_id):
    """Live pointer / laser of each participant. Kept in memory only (a few seconds)."""
    me = current_user()
    b, _ = _board(board_id, me)
    data = request.get_json(silent=True) or {}
    try:
        entry = {"x": _num(data.get("x", 0)), "y": _num(data.get("y", 0)), "page": int(data.get("page") or 0),
                 "laser": bool(data.get("laser")), "ts": time.time(), "name": me.full_name or me.username}
    except (ValueError, TypeError):
        return jsonify(error="Position invalide."), 400
    with _cursor_lock:
        _cursors.setdefault(b.id, {})[me.id] = entry
    live.notify()
    return jsonify(ok=True)


def _sse(payload: dict, event_id=None) -> str:
    head = f"id: {event_id}\n" if event_id is not None else ""
    return f"{head}data: {json.dumps(payload, ensure_ascii=False)}\n\n"


@bp.get("/<int:board_id>/stream")
@login_required
def stream(board_id):
    me = current_user()
    b, _ = _board(board_id, me)
    me_id = me.id
    after = request.headers.get("Last-Event-ID", type=int) or request.args.get("after", type=int) or 0
    seconds = live.window(request.args.get("seconds", STREAM_SECONDS, type=int), STREAM_SECONDS)
    stamp = b.updated_at

    @stream_with_context
    def generate():
        cursor_id, seen, meta_at, sent_cursors = after, live.current(), stamp, 0.0
        deadline = time.monotonic() + seconds
        yield f"retry: {live.retry_ms(1000)}\n: open\n\n"
        first = True
        while first or time.monotonic() < deadline:
            first = False
            db.session.rollback()
            board = db.session.get(Board, board_id)
            user = db.session.get(User, me_id)
            if board is None or board.archived or user is None or role_of(board, user) is None:
                yield _sse({"type": "gone"})
                return
            ops = BoardOp.query.filter(BoardOp.board_id == board_id, BoardOp.id > cursor_id).order_by(BoardOp.id).limit(500).all()
            if ops:
                cursor_id = ops[-1].id
                yield _sse({"type": "ops", "ops": [_op_dict(o) for o in ops]}, cursor_id)
            if board.updated_at and meta_at and board.updated_at > meta_at:
                meta_at = board.updated_at
                role = role_of(board, user)
                yield _sse({"type": "meta", "board": _board_dict(board, user, role)}, cursor_id)
            now = time.time()
            with _cursor_lock:
                cur = {uid: c for uid, c in _cursors.get(board_id, {}).items() if uid != me_id and now - c["ts"] < 6}
            if cur and now - sent_cursors > 0.15:
                sent_cursors = now
                yield _sse({"type": "cursors", "cursors": cur})
            db.session.remove()
            seen = live.wait(seen, timeout=min(1.0, max(0.0, deadline - time.monotonic())))

    return Response(generate(), mimetype="text/event-stream", headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


# --------------------------------------------------------------------------- conversation / call board
@bp.get("/room/<int:room_id>")
@login_required
def room_board(room_id):
    me = current_user()
    if not RoomMember.query.filter_by(room_id=room_id, user_id=me.id).first():
        abort(404)
    b = Board.query.filter_by(room_id=room_id, archived=False).order_by(Board.updated_at.desc()).first()
    return jsonify(board={"id": b.id, "title": b.title, "updated_at": b.updated_at.isoformat()} if b else None)
