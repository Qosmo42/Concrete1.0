"""Server-side authentication and identity binding service."""

from __future__ import annotations

from collections.abc import Mapping
import sqlite3
from typing import Any

import jwt

from hr_assistant.config import Settings, settings as default_settings
from hr_assistant.database.repository import HRRepository
from hr_assistant.security.identity import AuthenticationError, AuthorizationError, Identity


_PROTECTED_IDENTITY_FIELDS = frozenset({"role", "employee_id", "user_id", "access_tier"})


def reject_client_identity_overrides(payload: Mapping[str, Any] | None) -> None:
    """Reject any attempt to supply role, employee_id, user_id, or access_tier in request data."""
    if not payload:
        return
    present = _PROTECTED_IDENTITY_FIELDS & {str(k).lower() for k in payload.keys()}
    if present:
        raise AuthorizationError(
            "Client-supplied identity or role overrides are rejected"
        )


class AuthService:
    """Resolves trusted server-side Identity via demo auth or OIDC/JWT."""

    def __init__(
        self,
        repo: HRRepository,
        cfg: Settings | None = None,
        jwks_client: Any | None = None,
    ) -> None:
        self.repo = repo
        self.cfg = cfg or default_settings
        self._jwks_client = jwks_client

    def authenticate_demo(self, username: str) -> Identity:
        if not self.cfg.demo_auth_enabled:
            raise AuthenticationError("Demo authentication is disabled")
        cleaned = username.strip()
        if not cleaned:
            raise AuthenticationError("Demo username is required")
        identity = self.repo.identity_by_username(cleaned, auth_mode="demo")
        if identity is None:
            raise AuthenticationError("Unknown or inactive demo identity")
        return identity

    def list_demo_personas(self) -> list[dict[str, str]]:
        if not self.cfg.demo_auth_enabled:
            raise AuthenticationError("Demo authentication is disabled")
        return self.repo.list_demo_personas()

    def authenticate_oidc(self, authorization_header: str) -> Identity:
        scheme, _, token = authorization_header.partition(" ")
        if scheme.lower() != "bearer" or not token.strip():
            raise AuthenticationError("Invalid bearer authentication header")
        if not (self.cfg.oidc_issuer and self.cfg.oidc_audience and self.cfg.oidc_jwks_url):
            raise AuthenticationError("OIDC authentication is not configured")
        try:
            jwks_client = self._jwks_client or jwt.PyJWKClient(self.cfg.oidc_jwks_url)
            signing_key = jwks_client.get_signing_key_from_jwt(token.strip()).key
            claims = jwt.decode(
                token.strip(),
                signing_key,
                algorithms=["RS256", "ES256"],
                issuer=self.cfg.oidc_issuer,
                audience=self.cfg.oidc_audience,
                options={"require": ["exp", "iat", "sub", "iss", "aud"]},
            )
        except Exception as exc:
            raise AuthenticationError("Invalid authentication token") from exc

        subject = str(claims.get("sub", "")).strip()
        if not subject:
            raise AuthenticationError("Token subject claim is missing")
        # Role, employee_id, and access_tier are resolved solely from SQLite;
        # token claims cannot assign or elevate application permissions.
        identity = self.repo.identity_by_subject(subject, auth_mode="oidc")
        if identity is None:
            raise AuthenticationError("Authenticated subject is not mapped to an active HR user")
        return identity

    def resolve_request_identity(
        self,
        *,
        x_demo_user: str | None = None,
        authorization: str | None = None,
        client_payload: Mapping[str, Any] | None = None,
    ) -> Identity:
        """Resolve Identity server-side and reject client identity/role override attempts."""
        reject_client_identity_overrides(client_payload)
        if authorization:
            return self.authenticate_oidc(authorization)
        if x_demo_user:
            return self.authenticate_demo(x_demo_user)
        raise AuthenticationError("Valid authentication credentials are required")


def create_auth_service(
    db: sqlite3.Connection,
    cfg: Settings | None = None,
    jwks_client: Any | None = None,
) -> AuthService:
    return AuthService(HRRepository(db), cfg=cfg, jwks_client=jwks_client)
