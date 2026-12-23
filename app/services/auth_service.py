"""Authentication & account lifecycle service."""

from __future__ import annotations

from datetime import timedelta
from typing import Any, Dict, Optional

from flask_jwt_extended import create_access_token, create_refresh_token

from app.config import BaseConfig
from app.middleware.authentication import AppError, login_rate_limiter
from app.repositories.repos import Repositories
from app.services.email_service import EmailService
from app.utils.security import (
    ensure_utc,
    generate_secure_token,
    hash_password,
    hash_token,
    safe_user_dict,
    to_object_id,
    utc_now,
    verify_password,
)


class AuthService:
    def __init__(self, config: BaseConfig, repos: Repositories, email_service: EmailService):
        self.config = config
        self.repos = repos
        self.email_service = email_service

    def _issue_auth_token(self, user_id: Any, purpose: str, expires_delta: timedelta) -> str:
        raw_token = generate_secure_token(32)
        now = utc_now()
        # Invalidate older unused tokens for same user + purpose
        self.repos.auth_tokens.update_many(
            {"user_id": user_id, "purpose": purpose, "used": False},
            {"$set": {"used": True, "invalidated_at": now}},
        )
        self.repos.auth_tokens.insert_one(
            {
                "user_id": user_id,
                "purpose": purpose,
                "token_hash": hash_token(raw_token),
                "used": False,
                "created_at": now,
                "expires_at": now + expires_delta,
            }
        )
        return raw_token

    def register(self, data: dict) -> Dict[str, Any]:
        email = str(data["email"]).strip().lower()
        role = str(data["role"]).strip().lower()
        if role not in {"captain", "player", "coach"}:
            raise AppError(
                "Invalid role for public registration. Only captain, player, or coach are permitted.",
                "FORBIDDEN_ROLE",
                403,
            )

        if self.repos.users.find_one({"email": email}):
            raise AppError("An account with this email already exists.", "EMAIL_ALREADY_EXISTS", 409)

        now = utc_now()
        require_verify = bool(self.config.REQUIRE_EMAIL_VERIFICATION)
        user_doc = {
            "full_name": str(data["full_name"]).strip(),
            "email": email,
            "phone": str(data["phone"]).strip(),
            "password_hash": hash_password(data["password"]),
            "role": role,
            "status": "pending" if require_verify else "active",
            "email_verified": False,
            "profile_image_url": None,
            "created_at": now,
            "updated_at": now,
            "last_login_at": None,
        }
        user_id = self.repos.users.insert_one(user_doc)
        user_doc["_id"] = user_id

        verify_token = self._issue_auth_token(
            user_id, "email_verification", timedelta(hours=self.config.VERIFY_TOKEN_EXPIRES_HOURS)
        )
        email_status = self.email_service.send_verification_email(
            email, user_doc["full_name"], verify_token
        )

        result: Dict[str, Any] = {
            "user": safe_user_dict(user_doc),
            "email_verification_required": require_verify,
            "email_delivery": email_status,
        }
        # Expose token ONLY in testing mode so automated tests can verify email flow without SMTP
        if self.config.TESTING:
            result["debug_verification_token"] = verify_token
        return result

    def login(self, email: str, password: str, client_ip: str = "unknown") -> Dict[str, Any]:
        norm_email = str(email).strip().lower()
        rate_key = f"login:{client_ip}:{norm_email}"
        if not login_rate_limiter.check_and_record(
            rate_key,
            self.config.LOGIN_RATE_LIMIT_MAX_ATTEMPTS,
            self.config.LOGIN_RATE_LIMIT_WINDOW_SECONDS,
        ):
            raise AppError(
                "Too many login attempts. Please wait and try again later.",
                "RATE_LIMITED",
                429,
            )

        user = self.repos.users.find_one({"email": norm_email})
        if not user or not verify_password(password, user.get("password_hash", "")):
            raise AppError("Invalid credentials.", "INVALID_CREDENTIALS", 401)

        status = str(user.get("status", "")).lower()
        if status == "pending":
            raise AppError(
                "Account is pending email verification. Please verify your email first.",
                "EMAIL_NOT_VERIFIED",
                403,
            )
        if status != "active":
            raise AppError(
                f"Account is {status or 'inactive'}. Contact an administrator.",
                "ACCOUNT_NOT_ACTIVE",
                403,
            )

        login_rate_limiter.reset(rate_key)
        now = utc_now()
        self.repos.users.update_one({"_id": user["_id"]}, {"$set": {"last_login_at": now}})
        user["last_login_at"] = now

        claims = {"role": user["role"], "email": user["email"]}
        access_token = create_access_token(identity=str(user["_id"]), additional_claims=claims)
        refresh_token = create_refresh_token(identity=str(user["_id"]), additional_claims=claims)
        return {
            "user": safe_user_dict(user),
            "access_token": access_token,
            "refresh_token": refresh_token,
        }

    def refresh_tokens(self, user_id_str: str, old_refresh_jti: str, old_exp: Optional[int] = None) -> Dict[str, Any]:
        uid = to_object_id(user_id_str)
        if uid is None:
            raise AppError("Invalid token identity.", "INVALID_TOKEN", 401)
        user = self.repos.users.find_one({"_id": uid})
        if not user or user.get("status") != "active":
            raise AppError("User account is not active.", "ACCOUNT_NOT_ACTIVE", 403)

        # Rotate refresh token: revoke the old refresh JTI
        self.revoke_token(old_refresh_jti, token_type="refresh", user_id=user_id_str, exp=old_exp)

        claims = {"role": user["role"], "email": user["email"]}
        return {
            "access_token": create_access_token(identity=str(user["_id"]), additional_claims=claims),
            "refresh_token": create_refresh_token(identity=str(user["_id"]), additional_claims=claims),
        }

    def revoke_token(
        self,
        jti: str,
        *,
        token_type: str = "access",
        user_id: Optional[str] = None,
        exp: Optional[int] = None,
    ) -> None:
        if not jti:
            return
        if not self.repos.revoked_tokens.find_one({"jti": jti}):
            self.repos.revoked_tokens.insert_one(
                {
                    "jti": jti,
                    "token_type": token_type,
                    "user_id": user_id,
                    "exp": exp,
                    "revoked_at": utc_now(),
                }
            )

    def verify_email(self, raw_token: str) -> Dict[str, Any]:
        t_hash = hash_token(raw_token)
        rec = self.repos.auth_tokens.find_one({"token_hash": t_hash, "purpose": "email_verification"})
        if not rec or rec.get("used"):
            raise AppError("Invalid or already used verification token.", "INVALID_TOKEN", 400)
        if ensure_utc(rec["expires_at"]) < utc_now():
            raise AppError("Verification token has expired.", "TOKEN_EXPIRED", 400)

        now = utc_now()
        self.repos.auth_tokens.update_one({"_id": rec["_id"]}, {"$set": {"used": True, "used_at": now}})
        user = self.repos.users.find_one({"_id": rec["user_id"]})
        if not user:
            raise AppError("User account not found.", "NOT_FOUND", 404)

        updates: dict[str, Any] = {"email_verified": True, "updated_at": now}
        if user.get("status") == "pending":
            updates["status"] = "active"
        self.repos.users.update_one({"_id": user["_id"]}, {"$set": updates})
        user.update(updates)
        return {"user": safe_user_dict(user)}

    def resend_verification(self, email: str) -> Dict[str, Any]:
        norm_email = str(email).strip().lower()
        user = self.repos.users.find_one({"email": norm_email})
        # Always return generic message to avoid email enumeration
        if not user or user.get("email_verified"):
            return {"message": "If an unverified account exists for that email, a verification link has been processed."}
        token = self._issue_auth_token(
            user["_id"], "email_verification", timedelta(hours=self.config.VERIFY_TOKEN_EXPIRES_HOURS)
        )
        delivery = self.email_service.send_verification_email(norm_email, user.get("full_name", ""), token)
        out: Dict[str, Any] = {"email_delivery": delivery}
        if self.config.TESTING:
            out["debug_verification_token"] = token
        return out

    def forgot_password(self, email: str) -> Dict[str, Any]:
        norm_email = str(email).strip().lower()
        user = self.repos.users.find_one({"email": norm_email})
        if not user:
            return {"message": "If an account exists for that email, a password reset link has been processed."}
        token = self._issue_auth_token(
            user["_id"], "password_reset", timedelta(minutes=self.config.RESET_TOKEN_EXPIRES_MINUTES)
        )
        delivery = self.email_service.send_password_reset_email(norm_email, user.get("full_name", ""), token)
        out: Dict[str, Any] = {"email_delivery": delivery}
        if self.config.TESTING:
            out["debug_reset_token"] = token
        return out

    def reset_password(self, raw_token: str, new_password: str) -> None:
        t_hash = hash_token(raw_token)
        rec = self.repos.auth_tokens.find_one({"token_hash": t_hash, "purpose": "password_reset"})
        if not rec or rec.get("used"):
            raise AppError("Invalid or already used password reset token.", "INVALID_TOKEN", 400)
        if ensure_utc(rec["expires_at"]) < utc_now():
            raise AppError("Password reset token has expired.", "TOKEN_EXPIRED", 400)

        now = utc_now()
        self.repos.auth_tokens.update_one({"_id": rec["_id"]}, {"$set": {"used": True, "used_at": now}})
        self.repos.users.update_one(
            {"_id": rec["user_id"]},
            {"$set": {"password_hash": hash_password(new_password), "updated_at": now}},
        )

    def change_password(self, user_doc: dict, current_password: str, new_password: str) -> None:
        if not verify_password(current_password, user_doc.get("password_hash", "")):
            raise AppError("Current password is incorrect.", "INVALID_CREDENTIALS", 400)
        if current_password == new_password:
            raise AppError("New password must differ from current password.", "SAME_PASSWORD", 400)
        self.repos.users.update_one(
            {"_id": user_doc["_id"]},
            {"$set": {"password_hash": hash_password(new_password), "updated_at": utc_now()}},
        )
