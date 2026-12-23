"""Backend Role-Based Access Control (RBAC) decorators."""

from __future__ import annotations

from functools import wraps
from typing import Callable

from flask_jwt_extended import get_jwt, verify_jwt_in_request

from app.middleware.authentication import get_current_user_doc
from app.utils.responses import error_response


def roles_required(*allowed_roles: str) -> Callable:
    """
    Verify valid JWT, confirm user account is active in MongoDB, and enforce
    that the authoritative DB role (never just frontend claims) is allowed.
    """
    normalized = {r.lower() for r in allowed_roles}

    def decorator(fn: Callable) -> Callable:
        @wraps(fn)
        def wrapper(*args, **kwargs):
            verify_jwt_in_request()
            user = get_current_user_doc()
            if not user:
                return error_response("User account not found.", "UNAUTHORIZED", 401)
            status = str(user.get("status", "")).lower()
            if status != "active":
                return error_response(
                    f"Account is {status or 'inactive'}. Access denied.",
                    "ACCOUNT_NOT_ACTIVE",
                    403,
                )
            role = str(user.get("role", "")).lower()
            if normalized and role not in normalized:
                return error_response(
                    "You do not have permission to perform this action.",
                    "FORBIDDEN",
                    403,
                )
            # Guard against tampered role claims mismatched with DB
            token_role = str(get_jwt().get("role", "")).lower()
            if token_role and token_role != role:
                return error_response(
                    "Session role is outdated. Please log in again.",
                    "ROLE_MISMATCH",
                    401,
                )
            return fn(*args, **kwargs)

        return wrapper

    return decorator


def active_user_required(fn: Callable) -> Callable:
    return roles_required("captain", "player", "coach", "admin")(fn)


def captain_required(fn: Callable) -> Callable:
    return roles_required("captain")(fn)


def admin_required(fn: Callable) -> Callable:
    return roles_required("admin")(fn)


def mobile_user_required(fn: Callable) -> Callable:
    return roles_required("captain", "player", "coach")(fn)
