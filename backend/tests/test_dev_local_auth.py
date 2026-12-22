from __future__ import annotations

import asyncio
import logging
from datetime import UTC, datetime, timedelta

import sqlalchemy as sa
from fastapi.testclient import TestClient

from app.main import create_app
from app.models.dev_auth import DevSession, DevUser
from app.services.dev_auth import PASSWORD_HASHER, hash_password


def _seed_user(app, username: str = "local.owner", password: str = "ValidLocalPassword!42") -> str:
    async def seed() -> str:
        async with app.state.database.transaction() as session:
            user = DevUser(
                username=username,
                password_hash=hash_password(password),
                role="owner",
                enabled=True,
            )
            session.add(user)
            await session.flush()
            return str(user.id)

    return asyncio.run(seed())


def test_dev_local_login_session_logout_and_real_identity(settings, identity) -> None:
    settings.dev_vault_id = identity.vault_id
    settings.dev_project_id = identity.project_a_id
    settings.dev_auth_require_session = True
    app = create_app(settings=settings)
    with TestClient(app) as client:
        user_id = _seed_user(app)
        rejected = client.get("/api/v1/meetings")
        assert rejected.status_code == 401

        login = client.post(
            "/api/v1/dev-auth/login",
            json={"username": "local.owner", "password": "ValidLocalPassword!42"},
        )
        assert login.status_code == 200
        assert login.json()["data"]["user_id"] == user_id
        assert "knowledge_dev_session" in client.cookies

        session = client.get("/api/v1/dev-auth/session")
        assert session.status_code == 200
        meetings = client.get("/api/v1/meetings")
        assert meetings.status_code == 200

        logout = client.post("/api/v1/dev-auth/logout")
        assert logout.status_code == 200
        assert client.get("/api/v1/meetings").status_code == 401


def test_explicit_dev_session_header_overrides_stale_cookie(settings, identity) -> None:
    settings.dev_vault_id = identity.vault_id
    settings.dev_project_id = identity.project_a_id
    settings.dev_auth_require_session = True
    app = create_app(settings=settings)
    with TestClient(app) as client:
        _seed_user(app)
        login = client.post(
            "/api/v1/dev-auth/login",
            json={"username": "local.owner", "password": "ValidLocalPassword!42"},
        )
        assert login.status_code == 200
        valid_token = client.cookies["knowledge_dev_session"]

        client.cookies.set("knowledge_dev_session", "stale-session-token")
        response = client.get(
            "/api/v1/dashboard",
            headers={"Authorization": f"DevSession {valid_token}"},
        )

        assert response.status_code == 200


def test_dev_auth_failure_is_uniform_and_temporarily_locks(settings, identity) -> None:
    settings.dev_vault_id = identity.vault_id
    settings.dev_auth_max_failed_attempts = 2
    app = create_app(settings=settings)
    with TestClient(app) as client:
        _seed_user(app)
        messages = []
        for username in ("unknown.owner", "local.owner", "local.owner"):
            response = client.post(
                "/api/v1/dev-auth/login",
                json={"username": username, "password": "WrongPassword!42"},
            )
            assert response.status_code == 401
            assert response.json()["error"]["code"] == "DEV_AUTH_FAILED"
            messages.append(response.json()["error"]["message"])
        assert len(set(messages)) == 1
        locked = client.post(
            "/api/v1/dev-auth/login",
            json={"username": "local.owner", "password": "ValidLocalPassword!42"},
        )
        assert locked.status_code == 401
        assert locked.json()["error"]["code"] == "DEV_AUTH_FAILED"


def test_dev_login_fails_closed_when_vault_identity_is_missing(settings) -> None:
    settings.dev_vault_id = None
    app = create_app(settings=settings)
    with TestClient(app) as client:
        response = client.post(
            "/api/v1/dev-auth/login",
            json={"username": "local.owner", "password": "ValidLocalPassword!42"},
        )

    assert response.status_code == 503
    assert response.json()["error"]["code"] == "DEV_AUTH_CONFIGURATION_INVALID"


def test_formal_runtime_does_not_register_dev_auth(settings) -> None:
    settings.runtime_mode = "usb_license"
    settings.environment = "production"
    settings.secret_provider = "windows"
    app = create_app(settings=settings)
    paths = {route.path for route in app.routes if hasattr(route, "path")}
    assert not any(path.startswith("/api/v1/dev-auth") for path in paths)


def test_argon2id_hashes_use_unique_salts_and_never_store_plaintext(settings) -> None:
    password = "AnotherValidPassword!42"
    first = hash_password(password)
    second = hash_password(password)
    assert first.startswith("$argon2id$")
    assert second.startswith("$argon2id$")
    assert first != second
    assert password not in first
    assert PASSWORD_HASHER.verify(first, password)
    assert not PASSWORD_HASHER.check_needs_rehash(first)


def test_weak_dev_password_is_rejected() -> None:
    import pytest

    with pytest.raises(ValueError, match="12-256"):
        hash_password("too-short")


def test_login_logs_never_contain_password(settings, identity, caplog) -> None:
    password = "NeverLogThisPassword!42"
    settings.dev_vault_id = identity.vault_id
    app = create_app(settings=settings)
    with TestClient(app) as client, caplog.at_level(logging.DEBUG):
        _seed_user(app, password=password)
        response = client.post(
            "/api/v1/dev-auth/login",
            json={"username": "local.owner", "password": password},
        )
        assert response.status_code == 200
    assert password not in caplog.text


def test_expired_dev_session_is_rejected_and_raw_token_is_never_stored(
    settings,
    identity,
) -> None:
    settings.dev_vault_id = identity.vault_id
    settings.dev_project_id = identity.project_a_id
    settings.dev_auth_require_session = True
    app = create_app(settings=settings)
    with TestClient(app) as client:
        _seed_user(app)
        login = client.post(
            "/api/v1/dev-auth/login",
            json={"username": "local.owner", "password": "ValidLocalPassword!42"},
        )
        assert login.status_code == 200
        raw_token = client.cookies["knowledge_dev_session"]

        async def expire_and_read_hash() -> str:
            async with app.state.database.transaction() as session:
                record = await session.scalar(
                    sa.select(DevSession).where(DevSession.revoked_at.is_(None))
                )
                assert record is not None
                record.expires_at = datetime.now(UTC) - timedelta(seconds=1)
                return record.token_hash

        stored_hash = asyncio.run(expire_and_read_hash())
        assert stored_hash != raw_token
        assert raw_token not in stored_hash
        expired = client.get(
            "/api/v1/dev-auth/session",
            headers={"Authorization": f"DevSession {raw_token}"},
        )
        assert expired.status_code == 401
        assert expired.json()["error"]["code"] == "UNAUTHORIZED"


def test_service_restart_revokes_previously_issued_dev_session(settings, identity) -> None:
    settings.dev_vault_id = identity.vault_id
    settings.dev_project_id = identity.project_a_id
    settings.dev_auth_require_session = True
    first_app = create_app(settings=settings)
    with TestClient(first_app) as first_client:
        _seed_user(first_app)
        login = first_client.post(
            "/api/v1/dev-auth/login",
            json={"username": "local.owner", "password": "ValidLocalPassword!42"},
        )
        assert login.status_code == 200
        old_token = first_client.cookies["knowledge_dev_session"]
        assert first_client.get("/api/v1/dev-auth/session").status_code == 200

    restarted_app = create_app(settings=settings)
    with TestClient(restarted_app) as restarted_client:
        rejected = restarted_client.get(
            "/api/v1/dev-auth/session",
            headers={"Authorization": f"DevSession {old_token}"},
        )
        assert rejected.status_code == 401
        assert rejected.json()["error"]["code"] == "UNAUTHORIZED"


def test_session_token_is_not_written_to_logs(settings, identity, caplog) -> None:
    settings.dev_vault_id = identity.vault_id
    settings.dev_project_id = identity.project_a_id
    settings.dev_auth_require_session = True
    app = create_app(settings=settings)
    with TestClient(app) as client, caplog.at_level(logging.DEBUG):
        _seed_user(app)
        login = client.post(
            "/api/v1/dev-auth/login",
            json={"username": "local.owner", "password": "ValidLocalPassword!42"},
        )
        assert login.status_code == 200
        token = client.cookies["knowledge_dev_session"]
        assert client.get(
            "/api/v1/dev-auth/session",
            headers={"Authorization": f"DevSession {token}"},
        ).status_code == 200
    assert token not in caplog.text
