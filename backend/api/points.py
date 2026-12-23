"""SVT Points API: my points, badges, rankings, rewards shop, and admin adjustments.
Nothing here lets a client add points to itself: awards happen in the learning endpoints."""
from __future__ import annotations

import uuid

from flask import Blueprint, abort, jsonify, request

from ..extensions import db
from ..models import ClassMember, Classroom, PointsLedger, User, UserBadge
from ..permissions import can_manage_user, has_permission
from ..security import audit, current_user, limiter, login_required
from ..services import notify, points, profile_catalog

bp = Blueprint("points", __name__, url_prefix="/api")


def _history_row(r: PointsLedger) -> dict:
    label = points.RULES.get(r.kind, (0, {"reward": "Récompense achetée", "admin": "Ajustement par l’administration"}.get(r.kind, r.kind)))[1]
    return {"id": r.id, "amount": r.amount, "kind": r.kind, "label": label, "ref": r.ref, "at": r.created_at.isoformat()}


@bp.get("/points/me")
@login_required
def me():
    u = current_user()
    earned = points.earned_total(u.id)
    today, _ = points._earned_today(u.id)
    have = {b.badge: b.earned_at for b in UserBadge.query.filter_by(user_id=u.id)}
    prog = points.badge_progress(u) if u.role == "student" else {}
    badges = [{"id": bid, "name": name, "description": desc, "icon": icon, "earned": bid in have,
               "earned_at": have[bid].isoformat() if bid in have else None, **prog.get(bid, {"value": 0, "goal": 1})}
              for bid, (name, desc, icon) in points.BADGES.items()]
    history = PointsLedger.query.filter_by(user_id=u.id).order_by(PointsLedger.id.desc()).limit(60).all()
    return jsonify(eligible=points.eligible(u), balance=points.balance(u.id), earned=earned, today=today,
                   daily_cap=points.DAILY_CAP, level=points.level_of(earned), badges=badges,
                   history=[_history_row(r) for r in history], hidden=bool(u.leaderboard_hidden),
                   rules=[{"kind": k, "points": v[0], "label": v[1], "per_day": v[2]} for k, v in points.RULES.items()])


@bp.post("/points/settings")
@login_required
def settings():
    u = current_user()
    data = request.get_json(silent=True) or {}
    if "leaderboard_hidden" in data:
        u.leaderboard_hidden = bool(data["leaderboard_hidden"])
    db.session.commit()
    return jsonify(hidden=bool(u.leaderboard_hidden))


@bp.get("/points/leaderboard")
@login_required
def leaderboard():
    u = current_user()
    period = request.args.get("period", "week")
    if period not in points.PERIODS:
        period = "week"
    class_id = request.args.get("class_id", type=int)
    teacher = False
    if class_id:
        m = ClassMember.query.filter_by(class_id=class_id, user_id=u.id).first()
        if m is None:
            abort(404)
        teacher = m.role == "teacher"
    rows = points.ranking(period, class_id=class_id, viewer=u, include_hidden=teacher)
    classes = [{"id": c.id, "name": c.name} for c in Classroom.query.join(ClassMember, ClassMember.class_id == Classroom.id)
               .filter(ClassMember.user_id == u.id, Classroom.archived.is_(False))]
    return jsonify(period=period, class_id=class_id, rows=rows, classes=classes, hidden=bool(u.leaderboard_hidden))


@bp.get("/points/rewards")
@login_required
def rewards():
    u = current_user()
    cat = profile_catalog.catalog(points.owned(u))
    items = {k: [i for i in cat[k] if i.get("cost")] for k in ("themes", "frames", "backgrounds", "decorations")}
    return jsonify(balance=points.balance(u.id), items=items, eligible=points.eligible(u))


@bp.post("/points/rewards")
@login_required
def buy():
    u = current_user()
    if not limiter.allow(f"buy:{u.id}", 20):
        return jsonify(error="Trop d'achats d'affilée."), 429
    data = request.get_json(silent=True) or {}
    ok, err = points.buy(u, str(data.get("kind") or ""), str(data.get("item") or ""))
    if not ok:
        return jsonify(error=err), 400
    db.session.commit()
    return jsonify(ok=True, balance=points.balance(u.id))


# --------------------------------------------------------------------------- administration
@bp.get("/admin/points")
@login_required
def admin_list():
    me = current_user()
    if not has_permission(me, "users.manage"):
        abort(403)
    q = (request.args.get("q") or "").strip()[:60]
    users = User.query.filter(User.role == "student")
    if q:
        like = f"%{q}%"
        users = users.filter((User.username.ilike(like)) | (User.full_name.ilike(like)))
    rows = users.order_by(User.full_name).limit(100).all()
    out = []
    for u in rows:
        out.append({"id": u.id, "name": u.full_name or u.username, "username": u.username, "balance": points.balance(u.id),
                    "earned": points.earned_total(u.id), "badges": UserBadge.query.filter_by(user_id=u.id).count(),
                    "hidden": bool(u.leaderboard_hidden)})
    recent = (PointsLedger.query.filter(PointsLedger.kind == "admin").order_by(PointsLedger.id.desc()).limit(30).all())
    return jsonify(users=out, adjustments=[{**_history_row(r), "user": (db.session.get(User, r.user_id).username if db.session.get(User, r.user_id) else "")} for r in recent])


@bp.post("/admin/points/adjust")
@login_required
def admin_adjust():
    """Correct a mistake or cancel cheated points. Always audited, with a reason, bounded."""
    me = current_user()
    if not has_permission(me, "users.manage"):
        abort(403)
    data = request.get_json(silent=True) or {}
    target = db.session.get(User, int(data.get("user_id") or 0)) if str(data.get("user_id") or "").isdigit() else None
    if target is None or not can_manage_user(me, target):
        abort(404)
    try:
        amount = int(data.get("amount"))
    except (TypeError, ValueError):
        return jsonify(error="Montant invalide."), 400
    reason = " ".join(str(data.get("reason") or "").split())[:200]
    if not amount or abs(amount) > 5000:
        return jsonify(error="Montant entre -5000 et 5000 (non nul)."), 400
    if len(reason) < 5:
        return jsonify(error="Indiquez la raison (5 caractères minimum)."), 400
    db.session.add(PointsLedger(user_id=target.id, amount=amount, kind="admin", key=f"admin:{uuid.uuid4().hex}", ref=reason))
    audit("points.adjust", target, details={"amount": amount, "reason": reason})
    notify.send([target.id], "points", f"{'+' if amount > 0 else ''}{amount} points (administration)", reason, "/app/points",
                actor_id=me.id)
    db.session.commit()
    return jsonify(ok=True, balance=points.balance(target.id))
