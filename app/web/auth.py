"""Household passcode → signed 30-day cookie. 5 bad attempts per 15 minutes per IP."""
from __future__ import annotations

import time

from fastapi import APIRouter, Form, Request
from fastapi.responses import HTMLResponse, RedirectResponse
from itsdangerous import BadSignature, TimestampSigner

COOKIE = "ia_session"
MAX_AGE = 30 * 24 * 3600
ATTEMPTS, WINDOW = 5, 15 * 60
router = APIRouter()


def _signer(request: Request) -> TimestampSigner:
    return TimestampSigner(request.app.state.settings.cookie_secret or "dev-only-secret")


def is_authed(request: Request) -> bool:
    raw = request.cookies.get(COOKIE)
    if not raw:
        return False
    try:
        return _signer(request).unsign(raw, max_age=MAX_AGE) == b"ok"
    except BadSignature:
        return False


def _attempts(request: Request) -> dict[str, list[float]]:
    # Per-app (not module-global) so separate app instances never share lockouts.
    state = request.app.state
    if not hasattr(state, "login_attempts"):
        state.login_attempts = {}
    return state.login_attempts


def _locked(request: Request, ip: str) -> bool:
    attempts = _attempts(request)
    now = time.time()
    attempts[ip] = [t for t in attempts.get(ip, []) if now - t < WINDOW]
    return len(attempts[ip]) >= ATTEMPTS


@router.get("/login", response_class=HTMLResponse)
def login_form(request: Request):
    from .main import render
    return render(request, "login.html", error=None)


@router.post("/login")
def login(request: Request, passcode: str = Form("")):
    from .main import render
    ip = request.client.host if request.client else "?"
    if _locked(request, ip):
        return render(request, "login.html", error="Too many attempts. Try again in 15 minutes.", status_code=429)
    settings = request.app.state.settings
    if not settings.passcode_hash or not settings.verify_passcode(passcode, settings.passcode_hash):
        _attempts(request).setdefault(ip, []).append(time.time())
        return render(request, "login.html", error="Wrong passcode.", status_code=401)
    resp = RedirectResponse("/", status_code=303)
    resp.set_cookie(COOKIE, _signer(request).sign("ok").decode(), max_age=MAX_AGE, httponly=True, samesite="lax", secure=not settings.debug)
    return resp


@router.post("/logout")
def logout():
    resp = RedirectResponse("/login", status_code=303)
    resp.delete_cookie(COOKIE)
    return resp
