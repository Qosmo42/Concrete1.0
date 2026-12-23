"""Accounts: login, registration (students), profile, password change/reset, invitations."""
import time
from datetime import datetime, timedelta, timezone

from flask import Blueprint, current_app, g, jsonify, request, session

from ..extensions import db
from ..models import LoginEvent, User, UserSession
from ..permissions import permissions_for
from ..security import (audit, client_ip, current_session_id, current_user, login_required, login_user,
                        logout_current, rate_limited)
from ..services import mailer, modules, notify, passwords, ratelimit, security_events, sessions, tokens, totp
from ..services.validation import (clean_email, clean_massar, clean_profile, clean_username,
                                   password_error)

bp = Blueprint("auth", __name__, url_prefix="/api/auth")

GENERIC_FAIL = "Identifiant ou mot de passe incorrect."


def _json():
    return request.get_json(silent=True) or {}


def _me_payload(user):
    if user is None:
        return {"authenticated": False, "session_expired": bool(g.get("session_expired"))}
    return {"authenticated": True, "user": user.to_dict(private=True), "permissions": permissions_for(user),
            "modules_off": modules.off_for_role(user.role),
            "recovery_codes_left": totp.recovery_left(user.recovery_codes) if user.totp_enabled else None}


def _log_login(user, identifier, success, reason=""):
    db.session.add(LoginEvent(user_id=user.id if user else None, identifier=identifier[:255], success=success,
                              reason=reason, ip=client_ip(),
                              user_agent=(request.user_agent.string or "")[:255]))


@bp.get("/config")
def auth_config():
    return jsonify(registration_open=current_app.config["ALLOW_STUDENT_REGISTRATION"],
                   email_enabled=mailer.configured(),
                   session_idle_minutes=current_app.config["SESSION_IDLE_MINUTES"],
                   realtime_mode=current_app.config["REALTIME_MODE"])


LOCKED_MSG = "Trop de tentatives. Réessayez dans quelques minutes ou réinitialisez votre mot de passe."
MFA_WINDOW = 300          # seconds to type the 2FA code after the password


def _aware(dt):
    return dt.replace(tzinfo=timezone.utc) if dt is not None and dt.tzinfo is None else dt


def _locked(user) -> bool:
    return bool(user.locked_until and _aware(user.locked_until) > datetime.now(timezone.utc))


def _register_failure(user, ident):
    cfg = current_app.config
    user.failed_logins = (user.failed_logins or 0) + 1
    if user.failed_logins % cfg["LOGIN_MAX_FAILURES"] == 0:
        rounds = user.failed_logins // cfg["LOGIN_MAX_FAILURES"]
        minutes = min(cfg["LOGIN_LOCK_MINUTES"] * 2 ** (rounds - 1), 24 * 60)
        user.locked_until = datetime.now(timezone.utc) + timedelta(minutes=minutes)
        security_events.record("login_locked", user, f"{user.failed_logins} échecs, pause {minutes} min")
    else:
        security_events.record("login_failed", user, f"échec n°{user.failed_logins}")


def _finish_login(user, remember: bool, method: str):
    """Password (and 2FA if enabled) are correct: open the session, alert on a new device."""
    device, _ = sessions.device_id()
    known = sessions.is_known_device(user, device)
    first_ever = UserSession.query.filter_by(user_id=user.id).first() is None
    user.failed_logins, user.locked_until = 0, None
    user.last_login_at = datetime.now(timezone.utc)
    if passwords.needs_rehash(user.password_hash) and g.get("plain_password"):
        user.password_hash = passwords.hash_password(g.plain_password)     # transparent upgrade to Argon2id
    _log_login(user, user.username, True, method)
    login_user(user, remember=remember)
    if not known and not first_ever:
        where = f"{sessions.ua_family()} — réseau {security_events.ip_hint(client_ip())}"
        security_events.record("new_device", user, where)
        notify.send([user], "security", "Nouvelle connexion à votre compte",
                    f"{where}. Si ce n'est pas vous, changez votre mot de passe et déconnectez les autres appareils.",
                    "/app/parametres#securite")
        if user.email and user.email_verified_at:
            mailer.send(user.email, "Ilmova — nouvelle connexion",
                        f"Bonjour {user.full_name or user.username},\n\nUne connexion à votre compte vient d'avoir lieu "
                        f"depuis : {where}.\n\nSi c'est vous, rien à faire. Sinon, changez votre mot de passe et "
                        "utilisez « Déconnecter tous les appareils » dans Paramètres → Sécurité.\n\nIlmova")
    db.session.commit()
    return jsonify(_me_payload(user))


@bp.post("/login")
@rate_limited("login", default=10)
def login():
    data = _json()
    ident = str(data.get("username", "")).strip()[:255]
    password = str(data.get("password", ""))[:256]
    remember = bool(data.get("remember"))
    # Per-identifier limit, shared by all workers: slows down password spraying on one account
    # even from many IPs, and behaves the same for unknown usernames (no enumeration).
    if ident and not ratelimit.hit(f"login-id:{sessions.sha(ident.lower())[:32]}", 20, 3600):
        security_events.record("rate_limited", None, "login par identifiant", commit=True)
        return jsonify(error=LOCKED_MSG), 429
    user = User.query.filter((User.username == ident) | (User.email == ident.lower())).first() if ident else None
    if user is None:
        passwords.burn_time(password)
        _log_login(None, ident, False, "unknown_user")
        db.session.commit()
        return jsonify(error=GENERIC_FAIL), 401
    if _locked(user):
        _log_login(user, ident, False, "locked")
        db.session.commit()
        return jsonify(error=LOCKED_MSG), 429
    if not user.check_password(password):
        _log_login(user, ident, False, "bad_credentials")
        _register_failure(user, ident)
        db.session.commit()
        return jsonify(error=GENERIC_FAIL), 401
    if not user.is_active:
        _log_login(user, ident, False, "blocked")
        db.session.commit()
        return jsonify(error="Ce compte est désactivé. Contactez l'administration."), 403
    if user.is_suspended:
        _log_login(user, ident, False, "suspended")
        db.session.commit()
        until = user.suspended_until.strftime("%d/%m/%Y %H:%M")
        return jsonify(error=f"Ce compte est suspendu jusqu'au {until} (UTC). Contactez l'administration."), 403
    g.plain_password = password
    if user.totp_enabled:
        if passwords.needs_rehash(user.password_hash):
            user.password_hash = passwords.hash_password(password)
        session.clear()
        session["mfa_uid"], session["mfa_at"], session["mfa_remember"] = user.id, time.time(), remember
        session["mfa_sv"], session["mfa_tries"] = user.session_version, 0
        db.session.commit()
        return jsonify(authenticated=False, mfa_required=True)
    return _finish_login(user, remember, "password")


@bp.post("/2fa/login")
@rate_limited("mfa", default=10)
def mfa_login():
    """Second step: a 6-digit code from the authenticator app, or a recovery code."""
    uid, started = session.get("mfa_uid"), session.get("mfa_at", 0)
    user = db.session.get(User, uid) if isinstance(uid, int) else None
    if user is None or time.time() - started > MFA_WINDOW or session.get("mfa_sv") != user.session_version \
            or not user.is_active or not user.totp_enabled:
        for k in ("mfa_uid", "mfa_at", "mfa_remember", "mfa_sv", "mfa_tries"):
            session.pop(k, None)
        return jsonify(error="Session de connexion expirée. Saisissez de nouveau votre mot de passe."), 401
    tries = session.get("mfa_tries", 0) + 1
    session["mfa_tries"] = tries
    code = str(_json().get("code", "")).strip()[:20]
    step = totp.verify(user.totp_secret, code, user.totp_last_step or 0)
    if step is not None:
        user.totp_last_step = step
        return _finish_login(user, bool(session.get("mfa_remember")), "password+totp")
    remaining = totp.use_recovery_code(user.recovery_codes, code) if len(code) >= 8 else None
    if remaining is not None:
        user.recovery_codes = remaining
        audit("account.recovery_code_used", user, actor=user)
        return _finish_login(user, bool(session.get("mfa_remember")), "password+recovery")
    security_events.record("mfa_failed", user, f"essai {tries}")
    _register_failure(user, user.username)
    if tries >= 5:
        session.clear()
    db.session.commit()
    return jsonify(error="Code incorrect." if tries < 5 else "Trop d'essais. Recommencez la connexion."), 401


@bp.post("/logout")
def logout():
    logout_current()
    return jsonify(ok=True)


@bp.get("/me")
def me():
    return jsonify(_me_payload(current_user()))


@bp.post("/register")
@rate_limited("register", default=5)
def register():
    if not current_app.config["ALLOW_STUDENT_REGISTRATION"]:
        return jsonify(error="Les inscriptions sont fermées. Demandez un compte à l'administration."), 403
    data = _json()
    username, err = clean_username(data.get("username"))
    email, err2 = clean_email(data.get("email"))
    massar, err3 = clean_massar(data.get("massar_code"))
    pw_err = password_error(str(data.get("password", "")))
    full_name = str(data.get("full_name", "")).strip()
    if not full_name:
        return jsonify(error="Le nom complet est obligatoire."), 400
    for e in (err, err2, err3, pw_err):
        if e:
            return jsonify(error=e), 400
    if data.get("massar_password"):
        # Defensive: never accept anything that looks like a Massar password.
        return jsonify(error="Ne saisissez jamais votre mot de passe Massar sur Ilmova."), 400
    conflict = _conflict(username, email, massar)
    if conflict:
        return jsonify(error=conflict), 409
    user = User(username=username, email=email, massar_code=massar, role="student",
                last_login_at=datetime.now(timezone.utc))
    for k, v in clean_profile(data).items():
        if k in ("full_name", "school", "level", "class_name"):
            setattr(user, k, v)
    from ..services import subjects as subj        # v11: the BAC branch chosen at sign-up (optional)
    if str(data.get("branch") or "") in subj.BRANCH_SLUGS:
        user.branch = data["branch"]
    user.set_password(data["password"])
    db.session.add(user)
    db.session.flush()
    audit("account.register", user, actor=user)
    db.session.commit()
    _send_verification(user)
    login_user(user, remember=bool(data.get("remember", True)))
    return jsonify(_me_payload(user)), 201


def _send_verification(user) -> bool:
    if not user.email or user.email_verified_at or not mailer.configured():
        return False
    raw = tokens.issue(user, "verify")
    db.session.commit()
    return mailer.send(user.email, "Ilmova — confirmez votre adresse email",
                       f"Bonjour {user.full_name or user.username},\n\nConfirmez votre adresse en ouvrant ce lien "
                       f"(valable 3 jours) :\n{tokens.link(raw, 'verify')}\n\nIlmova")


def _conflict(username, email, massar, exclude_id=None):
    q = User.query
    if exclude_id:
        q = q.filter(User.id != exclude_id)
    if username and q.filter(User.username == username).first():
        return "Cet identifiant est déjà utilisé."
    if email and q.filter(User.email == email).first():
        return "Cette adresse email est déjà utilisée."
    if massar and q.filter(User.massar_code == massar).first():
        return "Ce code Massar est déjà associé à un compte. Contactez l'administration si c'est le vôtre."
    return None


@bp.patch("/profile")
@login_required
def update_profile():
    user = current_user()
    data = _json()
    allowed = {"full_name", "school", "class_name", "level"} if user.role == "student" else \
              {"full_name", "school", "subject", "bio", "contact_email", "phone"}
    changes = {k: v for k, v in clean_profile(data).items() if k in allowed}
    if "full_name" in changes and not changes["full_name"]:
        return jsonify(error="Le nom complet est obligatoire."), 400
    if "email" in data:
        email, err = clean_email(data["email"])
        if err:
            return jsonify(error=err), 400
        if (c := _conflict(None, email, None, exclude_id=user.id)):
            return jsonify(error=c), 409
        if email != user.email:
            changes["email"] = email
            user.email_verified_at = None
    if "massar_code" in data and user.role == "student":
        massar, err = clean_massar(data["massar_code"])
        if err:
            return jsonify(error=err), 400
        if (c := _conflict(None, None, massar, exclude_id=user.id)):
            return jsonify(error=c), 409
        changes["massar_code"] = massar
    for k, v in changes.items():
        setattr(user, k, v)
    audit("account.profile_update", user, details=sorted(changes))
    db.session.commit()
    if "email" in changes:
        _send_verification(user)
    return jsonify(_me_payload(user))


@bp.post("/password")
@login_required
@rate_limited("pwchange", default=6)
def change_password():
    user = current_user()
    data = _json()
    if not user.check_password(str(data.get("current_password", ""))):
        return jsonify(error="Mot de passe actuel incorrect."), 400
    if (e := password_error(str(data.get("new_password", "")))):
        return jsonify(error=e), 400
    remember = bool(g.get("session_row") and g.session_row.remember)
    user.set_password(data["new_password"])
    user.session_version += 1          # logs out every other device
    sessions.revoke_all(user.id, "password_change")
    audit("account.password_change", user)
    security_events.record("password_changed", user)
    notify.send([user], "security", "Mot de passe modifié", "Les autres appareils ont été déconnectés.",
                "/app/parametres#securite", push=False)
    db.session.commit()
    login_user(user, remember=remember)
    return jsonify(ok=True)


@bp.post("/forgot")
@rate_limited("forgot", default=4)
def forgot():
    """Always answers the same way, so it cannot be used to discover which emails exist."""
    email, _ = clean_email(_json().get("email"))
    user = User.query.filter_by(email=email).first() if email else None
    if user and user.is_active and mailer.configured():
        raw = tokens.issue(user, "reset")
        audit("account.reset_requested", user, actor=user)
        db.session.commit()
        mailer.send(user.email, "Ilmova — réinitialisation du mot de passe",
                    f"Bonjour {user.full_name or user.username},\n\nPour choisir un nouveau mot de passe, ouvrez ce lien "
                    f"(valable 1 heure) :\n{tokens.link(raw, 'reset')}\n\nSi vous n'êtes pas à l'origine de cette "
                    "demande, ignorez ce message.\n\nIlmova")
    return jsonify(ok=True, email_enabled=mailer.configured(),
                   message="Si un compte correspond à cette adresse, un email a été envoyé."
                   if mailer.configured() else
                   "L'envoi d'emails n'est pas configuré sur ce serveur : demandez un lien de réinitialisation "
                   "à votre professeur ou à l'administration.")


@bp.post("/reset")
@rate_limited("reset", default=8)
def reset_password():
    data = _json()
    if (e := password_error(str(data.get("password", "")))):
        return jsonify(error=e), 400
    tok = tokens.consume(str(data.get("token", "")))
    if tok is None:
        return jsonify(error="Lien invalide ou expiré. Demandez-en un nouveau."), 400
    user = db.session.get(User, tok.user_id)
    if user is None or not user.is_active:
        return jsonify(error="Ce compte est désactivé."), 403
    user.set_password(data["password"])
    user.session_version += 1
    user.failed_logins, user.locked_until = 0, None
    if user.email and tok.purpose in ("reset", "invite"):
        user.email_verified_at = user.email_verified_at or datetime.now(timezone.utc)   # the link proved it
    sessions.revoke_all(user.id, "password_reset")
    audit("account.invite_accepted" if tok.purpose == "invite" else "account.password_reset", user, actor=user)
    security_events.record("password_reset", user)
    db.session.commit()
    if user.totp_enabled:   # a reset link alone must not bypass 2FA
        return jsonify(authenticated=False, password_reset=True, mfa_required_next_login=True)
    login_user(user)
    return jsonify(_me_payload(user))


# --------------------------------------------------------------------------- email verification
@bp.post("/verify-email")
@rate_limited("verify", default=10)
def verify_email():
    tok = tokens.consume(str(_json().get("token", "")), purposes=("verify",))
    if tok is None:
        return jsonify(error="Lien invalide ou expiré."), 400
    user = db.session.get(User, tok.user_id)
    if user is None or not user.is_active:
        return jsonify(error="Ce compte est désactivé."), 403
    user.email_verified_at = datetime.now(timezone.utc)
    security_events.record("email_verified", user)
    db.session.commit()
    return jsonify(ok=True)


@bp.post("/verify-email/resend")
@login_required
@rate_limited("verify-resend", default=3, window=600)
def resend_verification():
    user = current_user()
    if not user.email:
        return jsonify(error="Ajoutez d'abord une adresse email à votre profil."), 400
    if user.email_verified_at:
        return jsonify(ok=True, already=True)
    if not mailer.configured():
        return jsonify(error="L'envoi d'emails n'est pas configuré sur ce serveur."), 503
    return jsonify(ok=_send_verification(user))


# --------------------------------------------------------------------------- devices / sessions
@bp.get("/sessions")
@login_required
def list_sessions():
    user, cur = current_user(), current_session_id()
    now = datetime.now(timezone.utc)
    rows = (UserSession.query.filter(UserSession.user_id == user.id, UserSession.revoked_at.is_(None))
            .order_by(UserSession.last_seen_at.desc()).all())
    live = [r for r in rows if _aware(r.expires_at) > now and now - _aware(r.last_seen_at) <= sessions.idle_limit(user, r.remember)]
    return jsonify(sessions=[sessions.to_dict(r, cur) for r in live])


@bp.delete("/sessions/<int:session_id>")
@login_required
def revoke_session(session_id):
    user = current_user()
    row = UserSession.query.filter_by(id=session_id, user_id=user.id).first()   # only YOUR sessions
    if row is None:
        return jsonify(error="Session introuvable."), 404
    sessions.revoke(row, "user_revoked")
    security_events.record("session_revoked", user, row.ua_family)
    db.session.commit()
    if row.id == current_session_id():
        session.clear()
    return jsonify(ok=True)


@bp.post("/logout-all")
@login_required
def logout_all():
    """Log out every device, this one included (also invalidates any stolen cookie)."""
    user = current_user()
    user.session_version += 1
    n = sessions.revoke_all(user.id, "logout_all")
    audit("account.logout_all", user, details={"sessions": n})
    security_events.record("logout_all", user, f"{n} session(s)")
    db.session.commit()
    session.clear()
    return jsonify(ok=True, revoked=n)


# --------------------------------------------------------------------------- 2FA (TOTP)
def _require_password(user, data):
    if not user.check_password(str(data.get("password", ""))[:256]):
        return jsonify(error="Mot de passe incorrect."), 400
    return None


@bp.post("/2fa/setup")
@login_required
@rate_limited("mfa-setup", default=6)
def mfa_setup():
    """Step 1: a new secret (not active yet). The page shows it as a QR code + text key."""
    user = current_user()
    if (bad := _require_password(user, _json())):
        return bad
    if user.totp_enabled:
        return jsonify(error="La double authentification est déjà activée."), 409
    user.totp_secret = totp.new_secret()
    user.totp_last_step = 0
    db.session.commit()
    return jsonify(secret=user.totp_secret, uri=totp.provisioning_uri(user.totp_secret, user.username))


@bp.post("/2fa/enable")
@login_required
@rate_limited("mfa-enable", default=8)
def mfa_enable():
    """Step 2: prove the app works with one code. Returns recovery codes ONCE."""
    user = current_user()
    if user.totp_enabled or not user.totp_secret:
        return jsonify(error="Commencez par « Configurer »."), 400
    step = totp.verify(user.totp_secret, str(_json().get("code", "")), 0)
    if step is None:
        return jsonify(error="Code incorrect. Vérifiez l'heure de votre téléphone."), 400
    codes, stored = totp.new_recovery_codes()
    user.totp_enabled, user.totp_last_step, user.recovery_codes = True, step, stored
    user.session_version += 1
    sessions.revoke_all(user.id, "mfa_enabled", except_id=current_session_id())
    audit("account.2fa_enabled", user)
    security_events.record("mfa_enabled", user)
    notify.send([user], "security", "Double authentification activée", "Gardez vos codes de secours en lieu sûr.",
                "/app/parametres#securite", push=False)
    db.session.commit()
    session["sv"] = user.session_version
    return jsonify(ok=True, recovery_codes=codes)


@bp.post("/2fa/disable")
@login_required
@rate_limited("mfa-disable", default=6)
def mfa_disable():
    user = current_user()
    data = _json()
    if (bad := _require_password(user, data)):
        return bad
    code = str(data.get("code", ""))
    ok = totp.verify(user.totp_secret, code, user.totp_last_step or 0) is not None or \
        totp.use_recovery_code(user.recovery_codes, code) is not None
    if not user.totp_enabled or not ok:
        return jsonify(error="Code incorrect."), 400
    user.totp_enabled, user.totp_secret, user.recovery_codes = False, None, ""
    audit("account.2fa_disabled", user)
    security_events.record("mfa_disabled", user)
    notify.send([user], "security", "Double authentification désactivée",
                "Si ce n'est pas vous, changez votre mot de passe tout de suite.", "/app/parametres#securite")
    db.session.commit()
    return jsonify(ok=True)


@bp.post("/2fa/recovery-codes")
@login_required
@rate_limited("mfa-codes", default=4)
def mfa_new_codes():
    user = current_user()
    if (bad := _require_password(user, _json())):
        return bad
    if not user.totp_enabled:
        return jsonify(error="La double authentification n'est pas activée."), 400
    codes, user.recovery_codes = totp.new_recovery_codes()
    audit("account.2fa_codes_regenerated", user)
    db.session.commit()
    return jsonify(recovery_codes=codes)


# --------------------------------------------------------------------------- v11: Bearer tokens (mobile apps)
TOKEN_DAYS = 60


@bp.post("/token")
@rate_limited("login", default=10)
def issue_token():
    """Same checks as /login (lockout, blocked accounts, 2FA), but returns a Bearer token instead
    of a cookie. With 2FA on, send `code` (authenticator or recovery code) in the same request."""
    import hashlib
    import secrets
    from ..models import ApiToken
    data = _json()
    ident = str(data.get("username", "")).strip()[:255]
    password = str(data.get("password", ""))[:256]
    device = " ".join(str(data.get("device_name") or "Application mobile").split())[:80]
    if ident and not ratelimit.hit(f"login-id:{sessions.sha(ident.lower())[:32]}", 20, 3600):
        return jsonify(error=LOCKED_MSG), 429
    user = User.query.filter((User.username == ident) | (User.email == ident.lower())).first() if ident else None
    if user is None:
        passwords.burn_time(password)
        _log_login(None, ident, False, "unknown_user")
        db.session.commit()
        return jsonify(error=GENERIC_FAIL), 401
    if _locked(user):
        _log_login(user, ident, False, "locked")
        db.session.commit()
        return jsonify(error=LOCKED_MSG), 429
    if not user.check_password(password):
        _log_login(user, ident, False, "bad_credentials")
        _register_failure(user, ident)
        db.session.commit()
        return jsonify(error=GENERIC_FAIL), 401
    if not user.is_active:
        _log_login(user, ident, False, "blocked")
        db.session.commit()
        return jsonify(error="Ce compte est désactivé. Contactez l'administration."), 403
    if user.is_suspended:
        _log_login(user, ident, False, "suspended")
        db.session.commit()
        until = user.suspended_until.strftime("%d/%m/%Y %H:%M")
        return jsonify(error=f"Ce compte est suspendu jusqu'au {until} (UTC). Contactez l'administration."), 403
    method = "token"
    if user.totp_enabled:
        code = str(data.get("code", "")).strip()[:20]
        if not code:
            return jsonify(error="Code de double authentification requis.", mfa_required=True), 401
        step = totp.verify(user.totp_secret, code, user.totp_last_step or 0)
        if step is not None:
            user.totp_last_step = step
        elif len(code) >= 8 and (remaining := totp.use_recovery_code(user.recovery_codes, code)) is not None:
            user.recovery_codes = remaining
        else:
            security_events.record("mfa_failed", user, "token")
            _register_failure(user, user.username)
            db.session.commit()
            return jsonify(error="Code incorrect.", mfa_required=True), 401
        method = "token+totp"
    user.failed_logins, user.locked_until = 0, None
    user.last_login_at = datetime.now(timezone.utc)
    if passwords.needs_rehash(user.password_hash):
        user.password_hash = passwords.hash_password(password)
    _log_login(user, user.username, True, method)
    raw = "ilm_" + secrets.token_urlsafe(32)
    expires = datetime.now(timezone.utc) + timedelta(days=TOKEN_DAYS)
    # At most 10 live tokens per account: the oldest is revoked first.
    live = ApiToken.query.filter_by(user_id=user.id, revoked_at=None).order_by(ApiToken.created_at).all()
    for old in live[:max(0, len(live) - 9)]:
        old.revoked_at = datetime.now(timezone.utc)
    tok = ApiToken(user_id=user.id, token_hash=hashlib.sha256(raw.encode()).hexdigest(), device_name=device,
                   session_version=user.session_version, expires_at=expires)
    db.session.add(tok)
    audit("account.token_issued", user, user.username, {"device": device}, actor=user)
    db.session.commit()
    g.user = user
    return jsonify(token=raw, token_type="Bearer", expires_at=expires.isoformat(), **_me_payload(user)), 201


@bp.delete("/token")
@login_required
def revoke_current_token():
    from ..models import ApiToken
    tid = g.get("api_token_id")
    if tid is None:
        return jsonify(error="Cette requête n'utilise pas de jeton."), 400
    tok = db.session.get(ApiToken, tid)
    tok.revoked_at = datetime.now(timezone.utc)
    db.session.commit()
    return jsonify(ok=True)


@bp.get("/tokens")
@login_required
def list_tokens():
    from ..models import ApiToken
    me = current_user()
    rows = ApiToken.query.filter_by(user_id=me.id, revoked_at=None).order_by(ApiToken.created_at.desc()).all()
    now = datetime.now(timezone.utc)
    rows = [t for t in rows if _aware(t.expires_at) > now and t.session_version == me.session_version]
    return jsonify(tokens=[t.to_dict(g.get("api_token_id")) for t in rows])


@bp.delete("/tokens/<int:token_id>")
@login_required
def revoke_token(token_id):
    from ..models import ApiToken
    me = current_user()
    tok = ApiToken.query.filter_by(id=token_id, user_id=me.id).first_or_404()
    tok.revoked_at = datetime.now(timezone.utc)
    audit("account.token_revoked", me, me.username, {"device": tok.device_name}, actor=me)
    db.session.commit()
    return jsonify(ok=True)
