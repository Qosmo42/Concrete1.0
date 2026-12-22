"""Adapter for staging apps with Starlette AuthenticationMiddleware."""

from fastapi import FastAPI, HTTPException, Request

from .routes import create_router


def require_volunteer(request: Request) -> str:
    """Check host-issued scopes. Never accept a participant name in a JSON payload."""
    user = request.scope.get("user")
    auth = request.scope.get("auth")
    if not user or not user.is_authenticated or not auth or "keyprint:trial" not in auth.scopes:
        raise HTTPException(403, "Volunteer account required.")
    # The host should supply a stable, opaque ID rather than a name or email address.
    try:
        return user.identity
    except (AttributeError, NotImplementedError):
        raise HTTPException(403, "Study ID required.") from None


def install(app: FastAPI, *, origin: str) -> None:
    app.include_router(create_router(origin=origin, participant=require_volunteer))
