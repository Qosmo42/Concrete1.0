"""Security tests for server-side authentication, OIDC/JWT validation, and identity binding."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

from cryptography.hazmat.primitives.asymmetric import rsa
import jwt
import pytest

from hr_assistant.auth import AuthService, reject_client_identity_overrides
from hr_assistant.config import Settings
from hr_assistant.database import HRRepository, connect
from hr_assistant.security import AuthenticationError, AuthorizationError


@pytest.fixture(scope="module")
def rsa_keypair():
    private_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    public_key = private_key.public_key()
    return private_key, public_key


def _make_jwks_client(public_key):
    class _FakeJWKSClient:
        def get_signing_key_from_jwt(self, _token: str):
            return SimpleNamespace(key=public_key)

    return _FakeJWKSClient()


def test_demo_auth_resolves_all_four_roles() -> None:
    db = connect(readonly=True)
    try:
        auth = AuthService(HRRepository(db), cfg=Settings(_env_file=None, demo_auth_enabled=True))
        emp = auth.authenticate_demo("kavya.gill")
        mgr = auth.authenticate_demo("sunitha.pillai")
        hr = auth.authenticate_demo("sai.joseph")
        pay = auth.authenticate_demo("mohan.iyer")

        assert (emp.employee_id, emp.role, emp.access_tier) == ("DFS1072", "EMPLOYEE", "ALL")
        assert (mgr.employee_id, mgr.role, mgr.access_tier) == ("DFS1006", "MANAGER", "MGR")
        assert len(mgr.direct_report_ids) > 0
        assert (hr.employee_id, hr.role, hr.access_tier) == ("DFS1015", "HR_ADMIN", "HR")
        assert (pay.employee_id, pay.role, pay.access_tier) == ("DFS1056", "PAYROLL_ADMIN", "HR")
    finally:
        db.close()


def test_demo_auth_fails_closed_when_disabled_or_unknown() -> None:
    db = connect(readonly=True)
    try:
        disabled = AuthService(HRRepository(db), cfg=Settings(_env_file=None, demo_auth_enabled=False))
        with pytest.raises(AuthenticationError):
            disabled.authenticate_demo("kavya.gill")
        with pytest.raises(AuthenticationError):
            disabled.list_demo_personas()

        enabled = AuthService(HRRepository(db), cfg=Settings(_env_file=None, demo_auth_enabled=True))
        with pytest.raises(AuthenticationError):
            enabled.authenticate_demo("nonexistent.user")
    finally:
        db.close()


def test_oidc_jwt_maps_subject_server_side_and_ignores_token_role_claims(rsa_keypair) -> None:
    private_key, public_key = rsa_keypair
    now = datetime.now(timezone.utc)
    token = jwt.encode(
        {
            "sub": "USR1072",
            "iss": "https://idp.deccan.example",
            "aud": "deccan-hr-api",
            "iat": now,
            "exp": now + timedelta(minutes=15),
            # Forged privilege claims inside JWT must never grant elevated access.
            "role": "HR_ADMIN",
            "employee_id": "DFS1001",
            "access_tier": "HR",
        },
        private_key,
        algorithm="RS256",
    )

    db = connect(readonly=True)
    try:
        cfg = Settings(
            _env_file=None,
            demo_auth_enabled=False,
            oidc_issuer="https://idp.deccan.example",
            oidc_audience="deccan-hr-api",
            oidc_jwks_url="https://idp.deccan.example/.well-known/jwks.json",
        )
        auth = AuthService(HRRepository(db), cfg=cfg, jwks_client=_make_jwks_client(public_key))
        identity = auth.resolve_request_identity(authorization=f"Bearer {token}")
        assert identity.user_id == "USR1072"
        assert identity.employee_id == "DFS1072"
        assert identity.role == "EMPLOYEE"
        assert identity.access_tier == "ALL"
        assert identity.auth_mode == "oidc"
    finally:
        db.close()


def test_oidc_rejects_expired_wrong_audience_and_unmapped_subject(rsa_keypair) -> None:
    private_key, public_key = rsa_keypair
    now = datetime.now(timezone.utc)
    cfg = Settings(
        _env_file=None,
        demo_auth_enabled=False,
        oidc_issuer="https://idp.deccan.example",
        oidc_audience="deccan-hr-api",
        oidc_jwks_url="https://idp.deccan.example/.well-known/jwks.json",
    )
    db = connect(readonly=True)
    try:
        auth = AuthService(HRRepository(db), cfg=cfg, jwks_client=_make_jwks_client(public_key))

        expired = jwt.encode(
            {
                "sub": "USR1072",
                "iss": cfg.oidc_issuer,
                "aud": cfg.oidc_audience,
                "iat": now - timedelta(hours=2),
                "exp": now - timedelta(hours=1),
            },
            private_key,
            algorithm="RS256",
        )
        with pytest.raises(AuthenticationError):
            auth.authenticate_oidc(f"Bearer {expired}")

        wrong_aud = jwt.encode(
            {
                "sub": "USR1072",
                "iss": cfg.oidc_issuer,
                "aud": "other-app",
                "iat": now,
                "exp": now + timedelta(minutes=10),
            },
            private_key,
            algorithm="RS256",
        )
        with pytest.raises(AuthenticationError):
            auth.authenticate_oidc(f"Bearer {wrong_aud}")

        unmapped = jwt.encode(
            {
                "sub": "USR9999",
                "iss": cfg.oidc_issuer,
                "aud": cfg.oidc_audience,
                "iat": now,
                "exp": now + timedelta(minutes=10),
            },
            private_key,
            algorithm="RS256",
        )
        with pytest.raises(AuthenticationError):
            auth.authenticate_oidc(f"Bearer {unmapped}")
    finally:
        db.close()


def test_client_identity_override_fields_rejected() -> None:
    db = connect(readonly=True)
    try:
        auth = AuthService(HRRepository(db), cfg=Settings(_env_file=None, demo_auth_enabled=True))
        for override in (
            {"role": "HR_ADMIN"},
            {"employee_id": "DFS1015"},
            {"user_id": "USR1015"},
            {"access_tier": "HR"},
        ):
            with pytest.raises(AuthorizationError):
                auth.resolve_request_identity(x_demo_user="kavya.gill", client_payload=override)
            with pytest.raises(AuthorizationError):
                reject_client_identity_overrides(override)
    finally:
        db.close()
