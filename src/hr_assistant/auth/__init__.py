"""Authentication and server-side identity resolution exports."""

from hr_assistant.auth.service import AuthService, create_auth_service, reject_client_identity_overrides

__all__ = [
    "AuthService",
    "create_auth_service",
    "reject_client_identity_overrides",
]
