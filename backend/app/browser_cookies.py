"""Strict browser-cookie policy for the future administrator boundary.

This module only writes cookie headers. It does not authenticate users or
create sessions; callers must invoke it only after the corresponding trusted
server-side operation has succeeded.
"""
from fastapi import Response


ADMIN_SESSION_COOKIE = "__Host-mitma_admin_session"
OIDC_BINDING_COOKIE = "__Host-mitma_oidc_binding"
ADMIN_SESSION_MAX_AGE = 8 * 60 * 60
OIDC_BINDING_MAX_AGE = 10 * 60


def _set_host_cookie(
    response: Response,
    *,
    name: str,
    value: str,
    max_age: int,
) -> None:
    if not isinstance(value, str) or not value or len(value) > 512:
        raise ValueError("Cookie value is invalid.")
    if isinstance(max_age, bool) or not isinstance(max_age, int) or max_age <= 0:
        raise ValueError("Cookie lifetime must be a positive integer.")
    response.set_cookie(
        key=name,
        value=value,
        max_age=max_age,
        path="/",
        secure=True,
        httponly=True,
        samesite="lax",
        # No Domain attribute: required by the __Host- prefix.
    )


def set_admin_session_cookie(response: Response, bearer_token: str) -> None:
    """Set the opaque server-side session secret as a host-only cookie."""
    _set_host_cookie(
        response,
        name=ADMIN_SESSION_COOKIE,
        value=bearer_token,
        max_age=ADMIN_SESSION_MAX_AGE,
    )


def set_oidc_binding_cookie(response: Response, binding_token: str) -> None:
    """Set the short-lived browser-binding token as a host-only cookie."""
    _set_host_cookie(
        response,
        name=OIDC_BINDING_COOKIE,
        value=binding_token,
        max_age=OIDC_BINDING_MAX_AGE,
    )


def clear_admin_session_cookie(response: Response) -> None:
    """Expire the administrator cookie on logout or session invalidation."""
    response.delete_cookie(
        key=ADMIN_SESSION_COOKIE,
        path="/",
        secure=True,
        httponly=True,
        samesite="lax",
    )


def clear_oidc_binding_cookie(response: Response) -> None:
    """Expire the temporary OIDC browser-binding cookie."""
    response.delete_cookie(
        key=OIDC_BINDING_COOKIE,
        path="/",
        secure=True,
        httponly=True,
        samesite="lax",
    )
