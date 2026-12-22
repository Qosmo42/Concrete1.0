from __future__ import annotations

from pathlib import Path
from typing import Any
from uuid import uuid4

import httpx
import pytest
from fastapi.testclient import TestClient

from app.core.errors import AppError
from app.main import create_app
from app.models.enums import Classification
from app.services.access import AccessContext, ActorRole
from app.services.digital_avatar_auth import DigitalAvatarTokenManager
from tests.conftest import Identity
from tests.helpers import assert_error, assert_success
from tests.test_usb_license_simulation import _licensed_guard


def _active_profile(
    client: httpx.Client,
    api_prefix: str,
    identity: Identity,
    **overrides: Any,
) -> dict[str, Any]:
    created = assert_success(
        client.post(
            f"{api_prefix}/project-authorizations",
            headers=identity.owner_headers(),
            json={
                "project_id": str(identity.project_a_id),
                "name": "Digital avatar voice card",
                "classification_max": "L2",
                "allowed_object_types": ["key_point"],
                "allowed_person_ids": [],
                "forbidden_topics": [],
                "allowed_provider_policy": "private_only",
                "require_citations": True,
                "require_confirmation": False,
                **overrides,
            },
        ),
        201,
    )
    return assert_success(
        client.post(
            f"{api_prefix}/project-authorizations/{created['id']}/activate",
            headers=identity.owner_headers(),
            json={"expected_version": created["row_version"]},
        )
    )


def _avatar_token(
    client: httpx.Client,
    api_prefix: str,
    identity: Identity,
    profile: dict[str, Any],
) -> tuple[str, str]:
    grant = assert_success(
        client.post(
            f"{api_prefix}/digital-avatar/grants",
            headers=identity.owner_headers(),
            json={
                "project_id": str(identity.project_a_id),
                "authorization_profile_id": profile["id"],
            },
        ),
        201,
    )
    credential = grant["credential"]
    exchanged = assert_success(
        client.post(
            f"{api_prefix}/digital-avatar/tokens/exchange",
            json={"credential": credential},
        )
    )
    return exchanged["token"], credential


def test_avatar_credential_is_one_time_and_token_is_voice_only(
    client: httpx.Client,
    api_prefix: str,
    identity: Identity,
    caplog,
) -> None:
    profile = _active_profile(client, api_prefix, identity)
    token, credential = _avatar_token(client, api_prefix, identity, profile)

    replay = client.post(
        f"{api_prefix}/digital-avatar/tokens/exchange",
        json={"credential": credential},
    )
    assert_error(replay, 401, "DIGITAL_AVATAR_GRANT_INVALID")

    headers = {"Authorization": f"AvatarToken {token}"}
    status = assert_success(
        client.get(f"{api_prefix}/voice-qa/avatar-token", headers=headers)
    )
    assert status["project_id"] == str(identity.project_a_id)
    assert status["authorization_profile_id"] == profile["id"]

    voice_session = assert_success(
        client.post(
            f"{api_prefix}/voice-qa/sessions",
            headers=headers,
            json={
                "project_id": str(identity.project_a_id),
                "authorization_profile_id": profile["id"],
                "external_mode": True,
            },
        ),
        201,
    )
    text_headers = {**headers, "Idempotency-Key": "avatar-text-turn-0001"}
    text_answer = assert_success(
        client.post(
            f"{api_prefix}/voice-qa/sessions/{voice_session['id']}/text-turns",
            headers=text_headers,
            json={
                "question": "不存在敏感正文的测试问题",
                "idempotency_key": "avatar-text-turn-0001",
                "authorization_profile_id": profile["id"],
            },
        ),
        201,
    )
    assert text_answer["turn"]["input_kind"] == "text"
    assert text_answer["turn"]["question_audio_sha256"] is None
    replay = assert_success(
        client.post(
            f"{api_prefix}/voice-qa/sessions/{voice_session['id']}/text-turns",
            headers=text_headers,
            json={
                "question": "不存在敏感正文的测试问题",
                "idempotency_key": "avatar-text-turn-0001",
                "authorization_profile_id": profile["id"],
            },
        ),
        200,
    )
    assert replay["idempotent_replay"] is True
    assert replay["turn"]["id"] == text_answer["turn"]["id"]

    forged_scope = client.post(
        f"{api_prefix}/voice-qa/sessions/{voice_session['id']}/text-turns",
        headers={**headers, "Idempotency-Key": "avatar-text-turn-0002"},
        json={
            "question": "测试问题",
            "idempotency_key": "avatar-text-turn-0002",
            "project_id": str(identity.project_b_id),
        },
    )
    assert forged_scope.status_code == 422

    qa_outside_scope = client.post(
        f"{api_prefix}/qa",
        headers=headers,
        json={"question": "测试问题"},
    )
    assert_error(qa_outside_scope, 403, "DIGITAL_AVATAR_SCOPE_DENIED")

    for path in (
        "/meetings",
        "/people",
        "/analysis-candidates",
        "/backups",
        "/exports",
        "/project-authorizations",
        "/privacy/settings",
    ):
        non_voice = client.get(f"{api_prefix}{path}", headers=headers)
        assert_error(non_voice, 403, "DIGITAL_AVATAR_SCOPE_DENIED")
    assert token not in caplog.text
    assert credential not in caplog.text


def test_avatar_token_binds_sessions_and_dies_with_authorization_card(
    client: httpx.Client,
    api_prefix: str,
    identity: Identity,
) -> None:
    profile = _active_profile(client, api_prefix, identity)
    token, _ = _avatar_token(client, api_prefix, identity, profile)
    headers = {"Authorization": f"AvatarToken {token}"}

    created = assert_success(
        client.post(
            f"{api_prefix}/voice-qa/sessions",
            headers=headers,
            json={
                "project_id": str(identity.project_a_id),
                "authorization_profile_id": profile["id"],
                "external_mode": True,
                "classification_max": "L2",
                "provider_policy": "private_only",
            },
        ),
        201,
    )
    assert_success(
        client.get(f"{api_prefix}/voice-qa/sessions/{created['id']}", headers=headers)
    )

    owner_session = assert_success(
        client.post(
            f"{api_prefix}/voice-qa/sessions",
            headers=identity.owner_headers(),
            json={"project_id": str(identity.project_a_id), "classification_max": "L1"},
        ),
        201,
    )
    outside = client.get(
        f"{api_prefix}/voice-qa/sessions/{owner_session['id']}", headers=headers
    )
    assert_error(outside, 404, "DIGITAL_AVATAR_SESSION_SCOPE_DENIED")

    deactivated = client.post(
        f"{api_prefix}/project-authorizations/{profile['id']}/deactivate",
        headers=identity.owner_headers(),
        json={"expected_version": profile["row_version"]},
    )
    assert deactivated.status_code == 200, deactivated.text
    inactive = client.get(f"{api_prefix}/voice-qa/avatar-token", headers=headers)
    assert_error(inactive, 409, "AUTHORIZATION_PROFILE_INACTIVE")
    invalidated = client.get(f"{api_prefix}/voice-qa/avatar-token", headers=headers)
    assert_error(invalidated, 401, "DIGITAL_AVATAR_TOKEN_INVALID")


def test_avatar_token_cannot_create_a_different_scope(
    client: httpx.Client,
    api_prefix: str,
    identity: Identity,
) -> None:
    profile = _active_profile(client, api_prefix, identity)
    token, _ = _avatar_token(client, api_prefix, identity, profile)
    denied = client.post(
        f"{api_prefix}/voice-qa/sessions",
        headers={"Authorization": f"AvatarToken {token}"},
        json={
            "project_id": str(identity.project_b_id),
            "authorization_profile_id": profile["id"],
            "external_mode": True,
            "classification_max": "L2",
            "provider_policy": "private_only",
        },
    )
    assert_error(denied, 403, "DIGITAL_AVATAR_SCOPE_DENIED")


def test_avatar_token_tamper_expiry_and_profile_version_change_are_rejected(
    client: httpx.Client,
    api_prefix: str,
    identity: Identity,
) -> None:
    profile = _active_profile(client, api_prefix, identity)
    token, _ = _avatar_token(client, api_prefix, identity, profile)

    tampered = client.get(
        f"{api_prefix}/voice-qa/avatar-token",
        headers={"Authorization": f"AvatarToken {token}x"},
    )
    assert_error(tampered, 401, "DIGITAL_AVATAR_TOKEN_INVALID")

    updated = assert_success(
        client.patch(
            f"{api_prefix}/project-authorizations/{profile['id']}",
            headers=identity.owner_headers(),
            json={
                "expected_version": profile["row_version"],
                "name": "Updated digital avatar voice card",
            },
        )
    )
    assert updated["row_version"] != profile["row_version"]
    changed = client.get(
        f"{api_prefix}/voice-qa/avatar-token",
        headers={"Authorization": f"AvatarToken {token}"},
    )
    assert_error(changed, 409, "AUTHORIZATION_VERSION_CHANGED")

    manager = DigitalAvatarTokenManager()
    context = AccessContext(
        vault_id=identity.vault_id,
        actor_id=identity.owner_id,
        actor_role=ActorRole.OWNER,
        project_id=identity.project_a_id,
        classification_ceiling=Classification.L3,
        request_id="avatar-expiry-test",
    )
    credential, _ = manager.issue_grant(
        context=context,
        project_id=identity.project_a_id,
        authorization_profile_id=uuid4(),
        authorization_profile_version=1,
        classification_ceiling=Classification.L2,
        ttl_seconds=60,
    )
    expired_token, _ = manager.exchange(credential, ttl_seconds=0)
    with pytest.raises(AppError) as expired:
        manager.authenticate(expired_token)
    assert expired.value.code == "DIGITAL_AVATAR_TOKEN_EXPIRED"


def test_runtime_token_refresh_rotates_token_and_preserves_voice_session_scope(
    client: httpx.Client,
    api_prefix: str,
    identity: Identity,
) -> None:
    profile = _active_profile(client, api_prefix, identity)
    runtime_id = uuid4()
    grant = assert_success(
        client.post(
            f"{api_prefix}/digital-avatar/grants",
            headers=identity.owner_headers(),
            json={
                "project_id": str(identity.project_a_id),
                "authorization_profile_id": profile["id"],
                "runtime_id": str(runtime_id),
            },
        ),
        201,
    )
    assert grant["runtime_id"] == str(runtime_id)
    assert grant["authorization_profile_version"] == profile["row_version"]
    issued = assert_success(
        client.post(
            f"{api_prefix}/digital-avatar/tokens/exchange",
            json={"credential": grant["credential"]},
        )
    )
    old_token = issued["token"]
    old_headers = {"Authorization": f"AvatarToken {old_token}"}
    first_status = assert_success(
        client.get(f"{api_prefix}/voice-qa/avatar-token", headers=old_headers)
    )
    second_status = assert_success(
        client.get(f"{api_prefix}/voice-qa/avatar-token", headers=old_headers)
    )
    assert first_status["runtime_id"] == second_status["runtime_id"] == str(runtime_id)
    assert first_status["issued_at"] == second_status["issued_at"]
    voice_session = assert_success(
        client.post(
            f"{api_prefix}/voice-qa/sessions",
            headers=old_headers,
            json={
                "project_id": str(identity.project_a_id),
                "authorization_profile_id": profile["id"],
                "external_mode": True,
            },
        ),
        201,
    )

    refreshed = assert_success(
        client.post(
            f"{api_prefix}/digital-avatar/runtime/{runtime_id}/refresh",
            headers=identity.owner_headers(),
            json={
                "project_id": str(identity.project_a_id),
                "authorization_profile_id": profile["id"],
                "authorization_profile_version": profile["row_version"],
            },
        )
    )
    old_rejected = client.get(
        f"{api_prefix}/voice-qa/avatar-token",
        headers=old_headers,
    )
    assert_error(old_rejected, 401, "DIGITAL_AVATAR_TOKEN_INVALID")
    replacement = assert_success(
        client.post(
            f"{api_prefix}/digital-avatar/tokens/exchange",
            json={"credential": refreshed["credential"]},
        )
    )
    assert replacement["token"] != old_token
    new_headers = {"Authorization": f"AvatarToken {replacement['token']}"}
    assert_success(
        client.get(
            f"{api_prefix}/voice-qa/sessions/{voice_session['id']}",
            headers=new_headers,
        )
    )

    deactivated = assert_success(
        client.post(
            f"{api_prefix}/project-authorizations/{profile['id']}/deactivate",
            headers=identity.owner_headers(),
            json={"expected_version": profile["row_version"]},
        )
    )
    assert deactivated["status"] == "inactive"
    denied_refresh = client.post(
        f"{api_prefix}/digital-avatar/runtime/{runtime_id}/refresh",
        headers=identity.owner_headers(),
        json={
            "project_id": str(identity.project_a_id),
            "authorization_profile_id": profile["id"],
            "authorization_profile_version": profile["row_version"],
        },
    )
    assert_error(denied_refresh, 409, "AUTHORIZATION_PROFILE_INACTIVE")


def test_expired_runtime_token_can_refresh_once_within_controlled_grace() -> None:
    manager = DigitalAvatarTokenManager()
    context = AccessContext(
        vault_id=uuid4(),
        actor_id=uuid4(),
        actor_role=ActorRole.OWNER,
        project_id=uuid4(),
        classification_ceiling=Classification.L3,
        request_id="avatar-expired-refresh",
    )
    runtime_id = uuid4()
    profile_id = uuid4()
    credential, _ = manager.issue_grant(
        context=context,
        project_id=context.project_id,
        authorization_profile_id=profile_id,
        authorization_profile_version=3,
        classification_ceiling=Classification.L2,
        ttl_seconds=60,
        runtime_id=runtime_id,
        refresh_grace_seconds=120,
    )
    expired_token, claims = manager.exchange(credential, ttl_seconds=60)
    voice_session_id = uuid4()
    manager.bind_voice_session(claims, voice_session_id)
    claims.expires_at_monotonic = 0
    with pytest.raises(AppError) as expired:
        manager.authenticate(expired_token)
    assert expired.value.code == "DIGITAL_AVATAR_TOKEN_EXPIRED"

    refresh_credential, _, _ = manager.issue_refresh_grant(
        runtime_id=runtime_id,
        context=context,
        project_id=context.project_id,
        authorization_profile_id=profile_id,
        authorization_profile_version=3,
        ttl_seconds=60,
    )
    with pytest.raises(AppError) as old:
        manager.authenticate(expired_token)
    assert old.value.code == "DIGITAL_AVATAR_TOKEN_INVALID"
    replacement, replacement_claims = manager.exchange(
        refresh_credential,
        ttl_seconds=60,
    )
    assert manager.authenticate(replacement) is replacement_claims
    manager.require_voice_session(replacement_claims, voice_session_id)
    with pytest.raises(AppError) as replay:
        manager.exchange(refresh_credential, ttl_seconds=60)
    assert replay.value.code == "DIGITAL_AVATAR_GRANT_INVALID"


def test_usb_removal_invalidates_avatar_token_even_after_original_usb_returns(
    tmp_path: Path,
) -> None:
    guard, probe, _, settings = _licensed_guard(tmp_path)
    licensed_devices = list(probe.devices)
    settings.auto_create_schema = True
    app = create_app(
        settings=settings,
        portable_guard=guard,
    )
    project_id = uuid4()
    with TestClient(app) as client:
        issued = assert_success(client.post("/api/v1/boot-sessions"))
        client_session = assert_success(
            client.post(
                "/api/v1/boot-sessions/exchange",
                json={
                    "component": "client",
                    "credential": issued["client_credential"],
                },
            )
        )["session_token"]
        boot_headers = {"X-Boot-Session": client_session}
        created = assert_success(
            client.post(
                "/api/v1/project-authorizations",
                headers=boot_headers,
                json={
                    "project_id": str(project_id),
                    "name": "USB avatar voice card",
                    "classification_max": "L2",
                    "allowed_object_types": ["key_point"],
                    "allowed_person_ids": [],
                    "forbidden_topics": [],
                    "allowed_provider_policy": "private_only",
                    "require_citations": True,
                    "require_confirmation": False,
                },
            ),
            201,
        )
        profile = assert_success(
            client.post(
                f"/api/v1/project-authorizations/{created['id']}/activate",
                headers=boot_headers,
                json={"expected_version": created["row_version"]},
            )
        )
        grant = assert_success(
            client.post(
                "/api/v1/digital-avatar/grants",
                headers=boot_headers,
                json={
                    "project_id": str(project_id),
                    "authorization_profile_id": profile["id"],
                },
            ),
            201,
        )
        token = assert_success(
            client.post(
                "/api/v1/digital-avatar/tokens/exchange",
                json={"credential": grant["credential"]},
            )
        )["token"]
        avatar_headers = {"Authorization": f"AvatarToken {token}"}
        assert client.get(
            "/api/v1/voice-qa/avatar-token", headers=avatar_headers
        ).status_code == 200

        probe.devices = []
        removed = client.get(
            "/api/v1/voice-qa/avatar-token", headers=avatar_headers
        )
        assert_error(removed, 503, "USB_NOT_FOUND")

        probe.devices = licensed_devices
        invalidated = client.get(
            "/api/v1/voice-qa/avatar-token", headers=avatar_headers
        )
        assert_error(invalidated, 401, "DIGITAL_AVATAR_TOKEN_INVALID")
