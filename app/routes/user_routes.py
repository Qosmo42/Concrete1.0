"""User profile routes under /api/v1/users."""

from __future__ import annotations

from flask import Blueprint, current_app, request

from app.middleware.authentication import AppError, get_current_user_doc
from app.middleware.authorization import active_user_required
from app.utils.responses import error_response, success_response
from app.utils.validators import UpdateProfileSchema, validate_payload

user_bp = Blueprint("users", __name__, url_prefix="/users")


@user_bp.route("/profile", methods=["GET"])
@active_user_required
def get_profile():
    user = get_current_user_doc()
    if not user:
        raise AppError("User not found.", "NOT_FOUND", 404)
    profile = current_app.config["SERVICES"]["users"].get_profile(user)
    return success_response("Profile retrieved.", {"user": profile})


@user_bp.route("/profile", methods=["PUT"])
@active_user_required
def update_profile():
    payload = request.get_json(silent=True)
    if isinstance(payload, dict) and ("role" in payload or "status" in payload):
        return error_response(
            "Role and account status cannot be modified through profile update.",
            "FORBIDDEN_FIELD",
            403,
        )
    data, errors = validate_payload(UpdateProfileSchema(), payload)
    if errors:
        return error_response("Validation failed.", "VALIDATION_ERROR", 400, errors)

    user = get_current_user_doc()
    if not user:
        raise AppError("User not found.", "NOT_FOUND", 404)
    updated = current_app.config["SERVICES"]["users"].update_profile(user, data)
    return success_response("Profile updated.", {"user": updated})


@user_bp.route("/deactivate", methods=["POST"])
@active_user_required
def deactivate_account():
    user = get_current_user_doc()
    if not user:
        raise AppError("User not found.", "NOT_FOUND", 404)
    result = current_app.config["SERVICES"]["users"].deactivate_account(user)
    return success_response("Account deactivated.", result)
