"""Authentication routes under /api/v1/auth."""

from __future__ import annotations

from flask import Blueprint, current_app, request
from flask_jwt_extended import get_jwt, get_jwt_identity, jwt_required

from app.middleware.authentication import AppError, get_current_user_doc
from app.middleware.authorization import active_user_required
from app.utils.responses import error_response, success_response
from app.utils.security import safe_user_dict
from app.utils.validators import (
    ChangePasswordSchema,
    ForgotPasswordSchema,
    LoginSchema,
    RegisterSchema,
    ResendVerificationSchema,
    ResetPasswordSchema,
    VerifyEmailSchema,
    validate_payload,
)

auth_bp = Blueprint("auth", __name__, url_prefix="/auth")


@auth_bp.route("/register", methods=["POST"])
def register():
    payload = request.get_json(silent=True)
    # Explicitly reject role="admin" with clear 403 before schema check
    if isinstance(payload, dict) and str(payload.get("role", "")).strip().lower() == "admin":
        return error_response(
            "Admin accounts cannot be created via public registration.",
            "FORBIDDEN_ROLE",
            403,
        )
    data, errors = validate_payload(RegisterSchema(), payload)
    if errors:
        return error_response("Validation failed.", "VALIDATION_ERROR", 400, errors)

    result = current_app.config["SERVICES"]["auth"].register(data)
    return success_response("Registration successful.", result, status_code=201)


@auth_bp.route("/login", methods=["POST"])
def login():
    data, errors = validate_payload(LoginSchema(), request.get_json(silent=True))
    if errors:
        return error_response("Validation failed.", "VALIDATION_ERROR", 400, errors)

    client_ip = request.headers.get("X-Forwarded-For", request.remote_addr or "unknown").split(",")[0].strip()
    result = current_app.config["SERVICES"]["auth"].login(data["email"], data["password"], client_ip)
    return success_response("Login successful.", result, status_code=200)


@auth_bp.route("/refresh", methods=["POST"])
@jwt_required(refresh=True)
def refresh():
    claims = get_jwt()
    user_id = get_jwt_identity()
    tokens = current_app.config["SERVICES"]["auth"].refresh_tokens(
        user_id, claims.get("jti", ""), claims.get("exp")
    )
    return success_response("Token refreshed.", tokens, status_code=200)


@auth_bp.route("/logout", methods=["POST"])
@jwt_required()
def logout():
    claims = get_jwt()
    current_app.config["SERVICES"]["auth"].revoke_token(
        claims.get("jti", ""),
        token_type=claims.get("type", "access"),
        user_id=get_jwt_identity(),
        exp=claims.get("exp"),
    )
    return success_response("Logout successful. Token revoked.", {}, status_code=200)


@auth_bp.route("/verify-email", methods=["POST"])
def verify_email():
    data, errors = validate_payload(VerifyEmailSchema(), request.get_json(silent=True))
    if errors:
        return error_response("Validation failed.", "VALIDATION_ERROR", 400, errors)

    result = current_app.config["SERVICES"]["auth"].verify_email(data["token"])
    return success_response("Email verified successfully.", result, status_code=200)


@auth_bp.route("/resend-verification", methods=["POST"])
def resend_verification():
    data, errors = validate_payload(ResendVerificationSchema(), request.get_json(silent=True))
    if errors:
        return error_response("Validation failed.", "VALIDATION_ERROR", 400, errors)

    result = current_app.config["SERVICES"]["auth"].resend_verification(data["email"])
    return success_response("Verification email processed.", result, status_code=200)


@auth_bp.route("/forgot-password", methods=["POST"])
def forgot_password():
    data, errors = validate_payload(ForgotPasswordSchema(), request.get_json(silent=True))
    if errors:
        return error_response("Validation failed.", "VALIDATION_ERROR", 400, errors)

    result = current_app.config["SERVICES"]["auth"].forgot_password(data["email"])
    return success_response("Password reset request processed.", result, status_code=200)


@auth_bp.route("/reset-password", methods=["POST"])
def reset_password():
    data, errors = validate_payload(ResetPasswordSchema(), request.get_json(silent=True))
    if errors:
        return error_response("Validation failed.", "VALIDATION_ERROR", 400, errors)

    current_app.config["SERVICES"]["auth"].reset_password(data["token"], data["new_password"])
    return success_response("Password reset successful.", {}, status_code=200)


@auth_bp.route("/change-password", methods=["POST"])
@active_user_required
def change_password():
    data, errors = validate_payload(ChangePasswordSchema(), request.get_json(silent=True))
    if errors:
        return error_response("Validation failed.", "VALIDATION_ERROR", 400, errors)

    user = get_current_user_doc()
    if not user:
        raise AppError("User not found.", "NOT_FOUND", 404)
    current_app.config["SERVICES"]["auth"].change_password(
        user, data["current_password"], data["new_password"]
    )
    return success_response("Password changed successfully.", {}, status_code=200)


@auth_bp.route("/me", methods=["GET"])
@active_user_required
def me():
    user = get_current_user_doc()
    if not user:
        raise AppError("User not found.", "NOT_FOUND", 404)
    return success_response("Current user retrieved.", {"user": safe_user_dict(user)}, status_code=200)
