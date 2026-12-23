"""Authentication, authorization guards, CSRF/origin checks, security headers, rate limits, audit.

Layers (all on the server; hiding a button in the UI is never relied on):
  1. Every unsafe /api request (POST/PUT/PATCH/DELETE) must carry the X-SVT-Request header,
     must not come from another site (Origin / Sec-Fetch-Site), and is size-limited.
  2. current_user() trusts a session only if the signed cookie, the user's session_version
     and a live, non-idle `user_session` row for this browser family all agree.
  3. login_required / permission_required / role_required on each view, then object-level
     checks inside the view (membership, ownership) — see tests/test_security.py.
"""
import json
import threading
import time
from collections import defaultdict, deque
from functools import wraps
from urllib.parse import urlsplit

from flask import current_app, g, jsonify, request, session

from .extensions import db
from .models import ROLE_RANK, AuditLog, User
from .permissions import has_permission

CSRF_HEADER = "X-SVT-Request"
UNSAFE = ("POST", "PUT", "PATCH", "DELETE")


def client_ip() -> str:
    return (request.remote_addr or "")[:64]


# --------------------------------------------------------------------------- sessions
def bearer_token() -> str | None:
    """The raw token of an `Authorization: Bearer …` header (mobile apps), if any."""
    header = request.headers.get("Authorization", "")
    if header[:7].lower() == "bearer ":
        return header[7:].strip()[:200] or None
    return None


def _bearer_user(raw: str) -> User | None:
    """v11: token auth for the mobile apps. A Bearer request never falls back to the cookie."""
    import hashlib
    from datetime import datetime, timezone
    from .models import ApiToken
    g.auth_kind = "bearer"
    tok = ApiToken.query.filter_by(token_hash=hashlib.sha256(raw.encode()).hexdigest()).first()
    if tok is None or tok.revoked_at is not None:
        return None
    now = datetime.now(timezone.utc)
    exp = tok.expires_at if tok.expires_at.tzinfo else tok.expires_at.replace(tzinfo=timezone.utc)
    user = db.session.get(User, tok.user_id)
    if exp < now or user is None or not user.is_active or user.is_suspended or user.session_version != tok.session_version:
        return None
    last = tok.last_used_at
    if last is None or (now - (last if last.tzinfo else last.replace(tzinfo=timezone.utc))).total_seconds() > 300:
        tok.last_used_at = now
        user.last_seen_at = now
        db.session.commit()
    g.api_token_id = tok.id
    return user


def current_user() -> User | None:
    """The logged-in user, or None. See module docstring for what is checked."""
    if "user" in g:
        return g.user
    from .services import security_events, sessions
    g.user, g.session_row = None, None
    if (raw := bearer_token()) is not None:
        g.user = _bearer_user(raw)
        return g.user
    uid, version = session.get("uid"), session.get("sv")
    user = db.session.get(User, uid) if isinstance(uid, int) else None
    if user is None:
        if uid is not None:
            session.clear()
        return None
    if not user.is_active or user.is_suspended or user.session_version != version:
        session.clear()
        return None
    row, problem = sessions.validate(user, session.get("sid"))
    if problem:
        if row is not None and problem in ("idle", "expired", "hijack"):
            sessions.revoke(row, problem)
            if problem == "hijack":
                security_events.record("session_hijack_suspected", user,
                                       f"cookie replayed from « {sessions.ua_family()} » (signed in on « {row.ua_family} »)")
            db.session.commit()
        session.clear()
        g.session_expired = problem in ("idle", "expired")
        return None
    g.user, g.session_row = user, row
    return user


def current_session_id() -> int | None:
    current_user()
    row = g.get("session_row")
    return row.id if row is not None else None


def login_user(user: User, remember: bool = False) -> None:
    """Start a new session (new random id: protects against session fixation)."""
    from .services import sessions
    device, _ = sessions.device_id()
    raw, row = sessions.create(user, remember, device)
    db.session.commit()
    session.clear()
    session["uid"] = user.id
    session["sv"] = user.session_version
    session["sid"] = raw
    session.permanent = True
    from datetime import datetime, timezone
    user.last_seen_at = datetime.now(timezone.utc)
    db.session.commit()
    g.user, g.session_row = user, row
    g.device_cookie = device


def logout_current() -> None:
    from .services import sessions
    user = current_user()
    row = g.get("session_row")
    if user is not None and row is not None:
        sessions.revoke(row, "logout")
        db.session.commit()
    session.clear()
    g.user, g.session_row = None, None


# --------------------------------------------------------------------------- guards
def _csrf_ok() -> bool:
    # Kept for views that check it themselves; the global before_request hook enforces it too.
    # A Bearer token is never sent automatically by a browser, so it needs no CSRF header (v11).
    return request.method not in UNSAFE or request.headers.get(CSRF_HEADER) == "1" or bearer_token() is not None


def _denied(message: str, status: int, kind: str | None = None):
    if kind:
        _record_throttled(kind, f"{request.method} {request.path}")
    return jsonify(error=message), status


def login_required(view):
    @wraps(view)
    def wrapper(*args, **kwargs):
        if current_user() is None:
            msg = "Session expirée. Reconnectez-vous." if g.get("session_expired") else "Connexion requise."
            return jsonify(error=msg, session_expired=bool(g.get("session_expired"))), 401
        if not _csrf_ok():
            return _denied("En-tête de requête manquant.", 403, "csrf_blocked")
        return view(*args, **kwargs)
    wrapper.auth_guard = "login"
    return wrapper


def permission_required(perm: str):
    def decorator(view):
        @wraps(view)
        def wrapper(*args, **kwargs):
            user = current_user()
            if user is None:
                return jsonify(error="Connexion requise."), 401
            if not has_permission(user, perm):
                kind = "admin_action_denied" if user.role == "student" else "forbidden"
                return _denied("Vous n'avez pas l'autorisation d'effectuer cette action.", 403, kind)
            if not _csrf_ok():
                return _denied("En-tête de requête manquant.", 403, "csrf_blocked")
            return view(*args, **kwargs)
        wrapper.required_permission = perm
        wrapper.auth_guard = f"permission:{perm}"
        return wrapper
    return decorator


def role_required(min_role: str):
    """Minimum role (student < professor < admin < super_admin), checked on the server."""
    def decorator(view):
        @wraps(view)
        def wrapper(*args, **kwargs):
            user = current_user()
            if user is None:
                return jsonify(error="Connexion requise."), 401
            if user.rank < ROLE_RANK[min_role]:
                kind = "admin_action_denied" if user.role == "student" and ROLE_RANK[min_role] >= 2 else "forbidden"
                return _denied("Vous n'avez pas l'autorisation d'effectuer cette action.", 403, kind)
            return view(*args, **kwargs)
        wrapper.required_role = min_role
        wrapper.auth_guard = f"role:{min_role}"
        return wrapper
    return decorator


def audit(action: str, target=None, target_label: str = "", details=None, actor: User | None = None) -> None:
    """Record a sensitive action. Caller commits (so the log and the change succeed or fail together)."""
    actor = actor or current_user()
    db.session.add(AuditLog(
        actor_id=actor.id if actor else None,
        actor_label=f"{actor.username} ({actor.role})" if actor else "système",
        action=action,
        target_type=type(target).__name__.lower() if target is not None else "",
        target_id=getattr(target, "id", None),
        target_label=target_label or getattr(target, "username", None) or getattr(target, "title", "") or "",
        details=json.dumps(details, ensure_ascii=False, default=str) if details else "",
        ip=client_ip(),
    ))


# --------------------------------------------------------------------------- rate limiting
class RateLimiter:
    """In-memory sliding window, per process. Used for high-volume, low-stakes limits
    (typing indicator, messages per minute). Sensitive limits use services.ratelimit (DB)."""

    def __init__(self):
        self._hits: dict[str, deque] = defaultdict(deque)
        self._lock = threading.Lock()

    def allow(self, key: str, limit: int, window: float = 60.0) -> bool:
        now = time.monotonic()
        with self._lock:
            hits = self._hits[key]
            while hits and now - hits[0] > window:
                hits.popleft()
            if len(hits) >= limit:
                return False
            hits.append(now)
            return True


limiter = RateLimiter()
_event_throttle = RateLimiter()


def _record_throttled(kind: str, details: str = "", user=None) -> None:
    """Record at most one event of a kind per IP per minute (an attack must not flood the log)."""
    from .services import security_events
    if _event_throttle.allow(f"{kind}:{client_ip()}", 1, 60):
        u = user if user is not None else g.get("user")
        security_events.record(kind, u, details, commit=True)


def rate_limited(bucket: str, config_key: str | None = None, default: int = 10, window: float = 60.0):
    """Per-IP limit shared by all worker processes (stored in the database)."""
    def decorator(view):
        @wraps(view)
        def wrapper(*args, **kwargs):
            from .services import ratelimit
            limit = current_app.config.get(config_key, default) if config_key else default
            if not ratelimit.hit(f"{bucket}:{client_ip()}", limit, window):
                _record_throttled("rate_limited", bucket)
                resp = jsonify(error="Trop de requêtes. Patientez une minute avant de réessayer.")
                resp.headers["Retry-After"] = str(int(window))
                return resp, 429
            return view(*args, **kwargs)
        wrapper.rate_bucket = bucket
        return wrapper
    return decorator


# --------------------------------------------------------------------------- app-wide hooks
def _allowed_origins() -> set[str]:
    own = f"{request.scheme}://{request.host}".lower()
    extra = {o.strip().rstrip("/").lower() for o in current_app.config.get("CORS_ALLOWED_ORIGINS", []) if o.strip()}
    base = urlsplit(current_app.config.get("APP_BASE_URL", ""))
    if base.scheme and base.netloc:
        extra.add(f"{base.scheme}://{base.netloc}".lower())
    return {own} | extra


def csp_header() -> str:
    c = current_app.config
    frames = " ".join(c.get("CSP_FRAME_SOURCES", []))
    imgs = " ".join(c.get("CSP_IMG_SOURCES", []))
    connect = " ".join(c.get("CSP_CONNECT_SOURCES", []))
    return ("default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; "
            f"img-src 'self' data: blob: {imgs}; media-src 'self' blob:; font-src 'self' data:; "
            f"connect-src 'self' {connect}; frame-src 'self' {frames}; worker-src 'self' blob:; "
            "manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'")


def install(app) -> None:
    @app.before_request
    def _request_guard():
        if not request.path.startswith("/api/") or request.method not in UNSAFE:
            return None
        if request.headers.get("Sec-Fetch-Site") == "cross-site":
            return _denied("Requête d'un autre site refusée.", 403, "origin_blocked")
        origin = request.headers.get("Origin")
        if origin and origin.rstrip("/").lower() not in _allowed_origins():
            return _denied("Origine non autorisée.", 403, "origin_blocked")
        # v11: the mobile token endpoint answers in the body only (never sets a cookie), so a forged
        # cross-site request would gain nothing: it does not need the header.
        token_login = request.path == "/api/auth/token" and request.method == "POST"
        if request.headers.get(CSRF_HEADER) != "1" and bearer_token() is None and not token_login:
            return _denied("En-tête de requête manquant.", 403, "csrf_blocked")
        return None

    @app.after_request
    def _security_headers(resp):
        h = resp.headers
        h.setdefault("X-Content-Type-Options", "nosniff")
        h.setdefault("X-Frame-Options", "SAMEORIGIN")   # same-origin only: the admin appearance preview frames the site
        h.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        h.setdefault("Cross-Origin-Opener-Policy", "same-origin")
        h.setdefault("Permissions-Policy", "camera=(self), microphone=(self), display-capture=(self), "
                                           "geolocation=(), payment=(), usb=(), interest-cohort=()")
        if "Content-Security-Policy" not in h:
            h["Content-Security-Policy"] = csp_header()
        if current_app.config.get("SESSION_COOKIE_SECURE"):
            h.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
        if request.path.startswith("/api/") and "Cache-Control" not in h:
            h["Cache-Control"] = "no-store"
        if (device := g.get("device_cookie")):
            from .services.sessions import DEVICE_COOKIE
            resp.set_cookie(DEVICE_COOKIE, device, max_age=400 * 86400, httponly=True,
                            secure=current_app.config.get("SESSION_COOKIE_SECURE", False), samesite="Lax")
        if resp.status_code == 403 and request.path.startswith("/api/") and g.get("user") is not None:
            _record_throttled("forbidden", f"{request.method} {request.path}")
        return resp
