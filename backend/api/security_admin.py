"""Admin Security dashboard: alerts, abuse attempts, locked accounts, configuration and route audit.

Privacy by design: events hold a truncated IP and a salted hash, never message contents,
passwords, codes or full user agents.
"""
from datetime import datetime, timedelta, timezone

from flask import Blueprint, jsonify, request
from sqlalchemy import func

from ..extensions import db
from ..models import SecurityEvent, User, UserSession
from ..permissions import can_manage_user
from ..security import audit, current_user, permission_required
from ..services import security_audit

bp = Blueprint("security_admin", __name__, url_prefix="/api/admin/security")


def _now():
    return datetime.now(timezone.utc)


@bp.get("/overview")
@permission_required("security.view")
def overview():
    now = _now()
    day, week = now - timedelta(days=1), now - timedelta(days=7)

    def by(col, since):
        return dict(db.session.query(col, func.count()).filter(SecurityEvent.created_at >= since).group_by(col).all())

    top_sources = (db.session.query(SecurityEvent.ip_hash, SecurityEvent.ip_hint, func.count().label("n"))
                   .filter(SecurityEvent.created_at >= day, SecurityEvent.severity != "info", SecurityEvent.ip_hash != "")
                   .group_by(SecurityEvent.ip_hash, SecurityEvent.ip_hint).order_by(func.count().desc()).limit(8).all())
    locked = User.query.filter(User.locked_until.isnot(None), User.locked_until > now).all()
    staff = User.query.filter(User.role.in_(("professor", "admin", "super_admin")), User.is_active.is_(True))
    checks = security_audit.config_checks()
    routes = security_audit.route_inventory()
    return jsonify(
        last_24h={"by_severity": by(SecurityEvent.severity, day), "by_kind": by(SecurityEvent.kind, day)},
        last_7d={"by_severity": by(SecurityEvent.severity, week), "by_kind": by(SecurityEvent.kind, week)},
        unresolved_critical=SecurityEvent.query.filter_by(severity="critical", resolved=False).count(),
        top_sources=[{"ip_hash": h, "ip_hint": hint, "count": n} for h, hint, n in top_sources],
        locked_accounts=[{"id": u.id, "username": u.username, "role": u.role,
                          "locked_until": u.locked_until.isoformat()} for u in locked],
        active_sessions=UserSession.query.filter(UserSession.revoked_at.is_(None), UserSession.expires_at > now).count(),
        staff_total=staff.count(), staff_with_2fa=staff.filter(User.totp_enabled.is_(True)).count(),
        checks=checks, checks_failed=sum(1 for c in checks if not c["ok"] and c["severity"] != "info"),
        routes_total=len(routes), routes_review=sum(1 for r in routes if r["status"] == "review"),
        routes_public=sum(1 for r in routes if r["status"] == "public"),
    )


@bp.get("/events")
@permission_required("security.view")
def events():
    q = SecurityEvent.query
    if (sev := request.args.get("severity")) in SecurityEvent.SEVERITIES:
        q = q.filter_by(severity=sev)
    if (kind := request.args.get("kind", "").strip()):
        q = q.filter(SecurityEvent.kind == kind[:40])
    if request.args.get("unresolved") == "1":
        q = q.filter_by(resolved=False)
    if (ip := request.args.get("ip_hash", "").strip()):
        q = q.filter_by(ip_hash=ip[:16])
    page = max(1, request.args.get("page", 1, type=int) or 1)
    total = q.count()
    rows = q.order_by(SecurityEvent.created_at.desc()).offset((page - 1) * 50).limit(50).all()
    return jsonify(events=[e.to_dict() for e in rows], total=total, page=page, pages=max(1, -(-total // 50)))


@bp.post("/events/<int:event_id>/resolve")
@permission_required("security.manage")
def resolve(event_id):
    e = db.get_or_404(SecurityEvent, event_id)
    e.resolved = True
    audit("security.event_resolved", target_label=f"{e.kind} #{e.id}")
    db.session.commit()
    return jsonify(event=e.to_dict())


@bp.post("/events/resolve-all")
@permission_required("security.manage")
def resolve_all():
    n = SecurityEvent.query.filter_by(resolved=False).update({"resolved": True})
    audit("security.events_resolved", details={"count": n})
    db.session.commit()
    return jsonify(resolved=n)


@bp.post("/users/<int:user_id>/unlock")
@permission_required("security.manage")
def unlock(user_id):
    actor, user = current_user(), db.get_or_404(User, user_id)
    if not can_manage_user(actor, user):
        return jsonify(error="Vous ne pouvez pas gérer ce compte."), 403
    user.locked_until, user.failed_logins = None, 0
    audit("user.unlock", user)
    db.session.commit()
    return jsonify(ok=True)


@bp.get("/routes")
@permission_required("security.view")
def routes():
    return jsonify(routes=security_audit.route_inventory())
