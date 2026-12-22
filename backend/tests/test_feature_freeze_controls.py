from __future__ import annotations

import asyncio
import hashlib
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any
from uuid import UUID, uuid4

import httpx
import pytest
import sqlalchemy as sa
from fastapi import FastAPI

from app.api.dependencies import get_model_gateway
from app.core.config import Settings
from app.core.errors import AppError
from app.models.audit import AuditEvent
from app.models.authorization import ProjectAuthorizationProfile
from app.models.enums import VoiceQaTurnStatus
from app.models.privacy import PrivacyCleanupPreview
from app.models.voice_qa import VoiceQaTurn
from app.portable.errors import PortableAuthorizationError
from app.release import MIGRATION_REVISION
from app.services.backup import BackupService
from app.services.model_gateway import AnswerOutput
from app.services.voice_qa_storage import VoiceQaStorage
from app.workers.embedding import EmbeddingWorker
from tests.conftest import Identity
from tests.helpers import assert_error, assert_success
from tests.test_analysis_candidates import _complete_analysis
from tests.test_knowledge_objects import (
    RecordingD7Gateway,
    _approve,
    _embedding_settings,
    _publish,
)
from tests.test_people import _create_person
from tests.test_voice_qa import _upload_turn, _wav


def _authorization_profile(
    client: httpx.Client,
    *,
    api_prefix: str,
    identity: Identity,
    allowed_object_types: list[str] | None = None,
    forbidden_topics: list[str] | None = None,
    provider_policy: str = "private_only",
    require_confirmation: bool = False,
) -> dict[str, Any]:
    return assert_success(
        client.post(
            f"{api_prefix}/project-authorizations",
            headers=identity.owner_headers(),
            json={
                "project_id": str(identity.project_a_id),
                "name": f"Authorization {uuid4()}",
                "classification_max": "L2",
                "allowed_object_types": allowed_object_types or ["key_point"],
                "allowed_person_ids": [],
                "forbidden_topics": forbidden_topics or [],
                "allowed_provider_policy": provider_policy,
                "require_citations": True,
                "require_confirmation": require_confirmation,
            },
        ),
        201,
    )


def _activate_profile(
    client: httpx.Client,
    *,
    api_prefix: str,
    identity: Identity,
    profile: dict[str, Any],
) -> dict[str, Any]:
    return assert_success(
        client.post(
            f"{api_prefix}/project-authorizations/{profile['id']}/activate",
            headers=identity.owner_headers(),
            json={"expected_version": profile["row_version"]},
        )
    )


def _prepare_migration_revision(app: FastAPI, revision: str = MIGRATION_REVISION) -> None:
    async def prepare() -> None:
        async with app.state.database.transaction() as session:
            await session.execute(
                sa.text("CREATE TABLE alembic_version (version_num VARCHAR(32) NOT NULL)")
            )
            await session.execute(
                sa.text("INSERT INTO alembic_version (version_num) VALUES (:revision)"),
                {"revision": revision},
            )

    asyncio.run(prepare())


def test_project_authorization_lifecycle_preview_and_forbidden_question(
    client: httpx.Client,
    app: FastAPI,
    api_prefix: str,
    identity: Identity,
) -> None:
    allowed_person = _create_person(
        client,
        api_prefix=api_prefix,
        identity=identity,
        name="Authorized Person",
    )
    created = assert_success(
        client.post(
            f"{api_prefix}/project-authorizations",
            headers=identity.owner_headers(),
            json={
                "project_id": str(identity.project_a_id),
                "name": "External project answer",
                "classification_max": "L2",
                "allowed_object_types": ["key_point", "decision"],
                "allowed_person_ids": [allowed_person["id"]],
                "forbidden_topics": ["secret launch"],
                "allowed_provider_policy": "allow_approved_third_party",
                "require_citations": True,
                "require_confirmation": True,
            },
        ),
        201,
    )
    assert created["status"] == "draft"
    active = assert_success(
        client.post(
            f"{api_prefix}/project-authorizations/{created['id']}/activate",
            headers=identity.owner_headers(),
            json={"expected_version": created["row_version"]},
        )
    )
    assert active["status"] == "active"
    assert active["row_version"] == 2

    preview = assert_success(
        client.post(
            f"{api_prefix}/project-authorizations/{created['id']}/preview",
            headers=identity.owner_headers(),
        )
    )
    assert set(preview) == {
        "accessible_knowledge_count",
        "accessible_person_count",
        "blocked_by_classification_count",
        "blocked_by_forbidden_topic_count",
        "provider_policy",
        "risk_warnings",
    }
    assert preview["accessible_person_count"] == 1

    assert_error(
        client.post(
            f"{api_prefix}/qa",
            headers=identity.owner_headers(),
            json={"question": "What is the secret launch plan?", "external_mode": True},
        ),
        422,
        "AUTHORIZATION_PROFILE_REQUIRED",
    )
    denied = client.post(
        f"{api_prefix}/qa",
        headers=identity.owner_headers(),
        json={
            "question": "Tell me the SECRET LAUNCH plan",
            "project_id": str(identity.project_a_id),
            "external_mode": True,
            "authorization_profile_id": created["id"],
        },
    )
    assert_error(denied, 403, "QUESTION_TOPIC_FORBIDDEN")
    assert "secret launch" not in denied.text.casefold()

    changed = assert_success(
        client.patch(
            f"{api_prefix}/project-authorizations/{created['id']}",
            headers=identity.owner_headers(),
            json={"expected_version": active["row_version"], "name": "Changed card"},
        )
    )
    assert changed["row_version"] == 3
    assert_error(
        client.patch(
            f"{api_prefix}/project-authorizations/{created['id']}",
            headers=identity.owner_headers(),
            json={"expected_version": 2, "name": "Stale card"},
        ),
        409,
        "VERSION_CONFLICT",
    )

    async def event_types() -> list[str]:
        async with app.state.database.session() as session:
            return list(
                (
                    await session.scalars(
                        sa.select(AuditEvent.event_type).where(
                            AuditEvent.resource_id == UUID(created["id"])
                        )
                    )
                ).all()
            )

    assert {
        "project_authorization.created",
        "project_authorization.activated",
        "project_authorization.updated",
        "project_authorization.question_denied",
    } <= set(asyncio.run(event_types()))


def test_authorization_classification_cannot_exceed_operator(
    client: httpx.Client,
    api_prefix: str,
    identity: Identity,
) -> None:
    headers = identity.owner_headers()
    headers["X-Classification-Ceiling"] = "L2"
    assert_error(
        client.post(
            f"{api_prefix}/project-authorizations",
            headers=headers,
            json={
                "project_id": str(identity.project_a_id),
                "name": "Too broad",
                "classification_max": "L3",
                "allowed_object_types": ["decision"],
            },
        ),
        403,
        "PERMISSION_DENIED",
    )


def test_authorization_whitelist_forbidden_priority_and_version_change(
    client: httpx.Client,
    app: FastAPI,
    settings: Settings,
    api_prefix: str,
    identity: Identity,
    sealed_meeting: dict[str, object],
) -> None:
    analysis = _complete_analysis(
        client,
        app,
        settings,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=str(sealed_meeting["id"]),
        key=f"authorization-whitelist-{uuid4()}",
    )
    published: dict[str, dict[str, Any]] = {}
    for candidate in (analysis["key_points"][0], analysis["decisions"][0]):
        approved = _approve(
            client,
            api_prefix=api_prefix,
            identity=identity,
            candidate=candidate,
        )
        item = _publish(
            client,
            api_prefix=api_prefix,
            identity=identity,
            candidate_id=approved["id"],
            idempotency_key=f"authorization-publish-{uuid4()}",
        )
        published[item["object_type"]] = item

    gateway = RecordingD7Gateway(dimensions=settings.vector_dimensions)
    embedding_settings = _embedding_settings(settings, gateway.model)
    worker = EmbeddingWorker(
        database=app.state.database,
        gateway=gateway,
        settings=embedding_settings,
    )
    while asyncio.run(worker.run_once()):
        pass

    privacy = assert_success(
        client.get(f"{api_prefix}/privacy/settings", headers=identity.owner_headers())
    )
    assert_success(
        client.patch(
            f"{api_prefix}/privacy/settings",
            headers=identity.owner_headers(),
            json={
                "expected_version": privacy["row_version"],
                "confirmed": True,
                "allow_third_party_model": True,
            },
        )
    )
    profile = _authorization_profile(
        client,
        api_prefix=api_prefix,
        identity=identity,
        allowed_object_types=["key_point"],
        forbidden_topics=["blocked launch"],
        provider_policy="allow_approved_third_party",
        require_confirmation=True,
    )
    active = _activate_profile(
        client,
        api_prefix=api_prefix,
        identity=identity,
        profile=profile,
    )
    qa_payload = {
        "question": "Summarize the approved key point",
        "project_id": str(identity.project_a_id),
        "external_mode": True,
        "authorization_profile_id": active["id"],
        "query_embedding": [1.0] + [0.0] * (settings.vector_dimensions - 1),
        "embedding_model": gateway.model,
        "filters": {"meeting_ids": [analysis["meeting_id"]]},
    }
    app.dependency_overrides[get_model_gateway] = lambda: gateway
    try:
        forbidden = client.post(
            f"{api_prefix}/qa",
            headers=identity.owner_headers(),
            json={
                **qa_payload,
                "question": "Tell me the BLOCKED LAUNCH",
                "filters": {
                    **qa_payload["filters"],
                    "object_types": ["decision"],
                },
            },
        )
        assert_error(forbidden, 403, "QUESTION_TOPIC_FORBIDDEN")
        assert gateway.answer_calls == []

        answer = assert_success(
            client.post(
                f"{api_prefix}/qa",
                headers=identity.owner_headers(),
                json=qa_payload,
            )
        )
        assert answer["needs_confirmation"] is True
        assert answer["authorization_profile_id"] == active["id"]
        assert {item["knowledge_object_id"] for item in answer["citations"]} == {
            published["key_point"]["id"]
        }
        assert published["decision"]["id"] not in {
            item["knowledge_object_id"] for item in answer["citations"]
        }
        assert len(gateway.answer_calls) == 1

        class VersionChangingGateway(RecordingD7Gateway):
            async def answer(
                self,
                *,
                question: str,
                contexts: list[str],
            ) -> AnswerOutput:
                output = await super().answer(question=question, contexts=contexts)
                async with app.state.database.transaction() as mutation_session:
                    row = await mutation_session.get(
                        ProjectAuthorizationProfile,
                        UUID(active["id"]),
                    )
                    assert row is not None
                    row.row_version += 1
                return output

        changing_gateway = VersionChangingGateway(dimensions=settings.vector_dimensions)
        app.dependency_overrides[get_model_gateway] = lambda: changing_gateway
        changed = client.post(
            f"{api_prefix}/qa",
            headers=identity.owner_headers(),
            json={**qa_payload, "question": "Generate this answer while policy changes"},
        )
        assert_error(changed, 409, "AUTHORIZATION_VERSION_CHANGED")
        assert len(changing_gateway.answer_calls) == 1
        assert "The reviewed release task" not in changed.text
    finally:
        app.dependency_overrides.pop(get_model_gateway, None)


def test_inactive_authorization_blocks_text_and_voice_every_turn(
    client: httpx.Client,
    api_prefix: str,
    identity: Identity,
) -> None:
    profile = _authorization_profile(
        client,
        api_prefix=api_prefix,
        identity=identity,
    )
    inactive_text = client.post(
        f"{api_prefix}/qa",
        headers=identity.owner_headers(),
        json={
            "question": "Can this inactive profile answer?",
            "external_mode": True,
            "authorization_profile_id": profile["id"],
        },
    )
    assert_error(inactive_text, 409, "AUTHORIZATION_PROFILE_INACTIVE")
    inactive_voice = client.post(
        f"{api_prefix}/voice-qa/sessions",
        headers=identity.owner_headers(),
        json={
            "project_id": str(identity.project_a_id),
            "external_mode": True,
            "authorization_profile_id": profile["id"],
        },
    )
    assert_error(inactive_voice, 409, "AUTHORIZATION_PROFILE_INACTIVE")

    active = _activate_profile(
        client,
        api_prefix=api_prefix,
        identity=identity,
        profile=profile,
    )
    voice_session = assert_success(
        client.post(
            f"{api_prefix}/voice-qa/sessions",
            headers=identity.owner_headers(),
            json={
                "project_id": str(identity.project_a_id),
                "external_mode": True,
                "authorization_profile_id": profile["id"],
            },
        ),
        201,
    )
    assert voice_session["authorization_profile_version"] == active["row_version"]
    deactivated = assert_success(
        client.post(
            f"{api_prefix}/project-authorizations/{profile['id']}/deactivate",
            headers=identity.owner_headers(),
            json={"expected_version": active["row_version"]},
        )
    )
    assert deactivated["status"] == "inactive"
    assert_error(
        client.post(
            f"{api_prefix}/qa",
            headers=identity.owner_headers(),
            json={
                "question": "Can a deactivated profile answer?",
                "external_mode": True,
                "authorization_profile_id": profile["id"],
            },
        ),
        409,
        "AUTHORIZATION_PROFILE_INACTIVE",
    )
    assert_error(
        _upload_turn(
            client,
            api_prefix,
            identity,
            voice_session["id"],
            _wav(),
            key="inactive-authorization-voice-turn",
        ),
        409,
        "AUTHORIZATION_PROFILE_INACTIVE",
    )


def test_privacy_version_confirmation_and_one_time_cleanup_token(
    client: httpx.Client,
    api_prefix: str,
    identity: Identity,
) -> None:
    settings = assert_success(
        client.get(f"{api_prefix}/privacy/settings", headers=identity.owner_headers())
    )
    assert settings["allow_third_party_model"] is False
    assert_error(
        client.patch(
            f"{api_prefix}/privacy/settings",
            headers=identity.owner_headers(),
            json={
                "expected_version": settings["row_version"],
                "allow_third_party_model": True,
            },
        ),
        422,
        "SECOND_CONFIRMATION_REQUIRED",
    )
    updated = assert_success(
        client.patch(
            f"{api_prefix}/privacy/settings",
            headers=identity.owner_headers(),
            json={
                "expected_version": settings["row_version"],
                "confirmed": True,
                "allow_third_party_model": True,
                "allow_third_party_asr": True,
                "allow_third_party_tts": True,
                "allow_save_voice_answers": True,
                "default_meeting_classification": "L1",
                "default_person_classification": "L1",
            },
        )
    )
    assert updated["row_version"] == settings["row_version"] + 1
    reloaded = assert_success(
        client.get(f"{api_prefix}/privacy/settings", headers=identity.owner_headers())
    )
    assert reloaded["row_version"] == updated["row_version"]
    assert reloaded["allow_third_party_asr"] is True
    assert reloaded["allow_third_party_model"] is True
    assert reloaded["allow_third_party_tts"] is True
    assert reloaded["allow_save_voice_answers"] is True
    default_person = assert_success(
        client.post(
            f"{api_prefix}/people",
            headers=identity.owner_headers(),
            json={
                "display_name": "Default Privacy Person",
                "project_id": str(identity.project_a_id),
            },
        ),
        201,
    )
    assert default_person["classification"] == "L1"
    default_meeting = assert_success(
        client.post(
            f"{api_prefix}/meetings",
            headers=identity.owner_headers(),
            json={
                "project_id": str(identity.project_a_id),
                "source_type": "meeting",
                "started_at": "2026-08-14T09:00:00+08:00",
                "source_timezone": "Asia/Shanghai",
                "capture_device_id": "privacy-default-test",
                "client_version": "1.0.0",
                "participants": [],
            },
        ),
        201,
    )
    assert default_meeting["classification"] == "L1"
    assert_error(
        client.patch(
            f"{api_prefix}/privacy/settings",
            headers=identity.owner_headers(),
            json={
                "expected_version": settings["row_version"],
                "question_audio_retention_hours": 1,
            },
        ),
        409,
        "VERSION_CONFLICT",
    )
    preview = assert_success(
        client.post(
            f"{api_prefix}/privacy/cleanup/preview",
            headers=identity.owner_headers(),
        )
    )
    assert set(preview) == {
        "question_audio_count",
        "answer_audio_count",
        "reclaimable_bytes",
        "cleanup_token",
        "expires_at",
    }
    executed = assert_success(
        client.post(
            f"{api_prefix}/privacy/cleanup/execute",
            headers=identity.owner_headers(),
            json={"cleanup_token": preview["cleanup_token"]},
        )
    )
    assert executed == {
        "deleted_question_audio_count": 0,
        "deleted_answer_audio_count": 0,
        "reclaimed_bytes": 0,
    }
    assert_error(
        client.post(
            f"{api_prefix}/privacy/cleanup/execute",
            headers=identity.owner_headers(),
            json={"cleanup_token": preview["cleanup_token"]},
        ),
        409,
        "CLEANUP_TOKEN_ALREADY_USED",
    )


def test_privacy_cleanup_rejects_tampered_out_of_bounds_reference(
    client: httpx.Client,
    app: FastAPI,
    settings: Settings,
    api_prefix: str,
    identity: Identity,
) -> None:
    voice_session = assert_success(
        client.post(
            f"{api_prefix}/voice-qa/sessions",
            headers=identity.owner_headers(),
            json={
                "project_id": str(identity.project_a_id),
                "classification_max": "L1",
            },
        ),
        201,
    )
    turn = assert_success(
        _upload_turn(
            client,
            api_prefix,
            identity,
            voice_session["id"],
            _wav(),
            key="privacy-cleanup-boundary-turn",
        ),
        201,
    )["turn"]

    async def expire_turn() -> None:
        async with app.state.database.transaction() as session:
            row = await session.get(VoiceQaTurn, UUID(turn["id"]))
            assert row is not None
            row.status = VoiceQaTurnStatus.FAILED
            row.created_at = datetime.now(UTC) - timedelta(hours=48)

    asyncio.run(expire_turn())
    preview = assert_success(
        client.post(
            f"{api_prefix}/privacy/cleanup/preview",
            headers=identity.owner_headers(),
        )
    )
    assert preview["question_audio_count"] == 1
    outside = settings.voice_qa_state_root.parent / "must-not-delete.wav"
    outside.write_bytes(b"outside-controlled-root")

    async def tamper_preview() -> None:
        async with app.state.database.transaction() as session:
            row = await session.scalar(
                sa.select(PrivacyCleanupPreview).where(
                    PrivacyCleanupPreview.token_hash
                    == hashlib.sha256(preview["cleanup_token"].encode()).hexdigest()
                )
            )
            assert row is not None
            turn_row = await session.get(VoiceQaTurn, UUID(turn["id"]))
            assert turn_row is not None
            turn_row.question_audio_ref = "../must-not-delete.wav"
            row.artifact_refs = [
                {
                    "kind": "question",
                    "turn_id": turn["id"],
                    "ref": "../must-not-delete.wav",
                    "size_bytes": outside.stat().st_size,
                }
            ]

    asyncio.run(tamper_preview())
    assert_error(
        client.post(
            f"{api_prefix}/privacy/cleanup/execute",
            headers=identity.owner_headers(),
            json={"cleanup_token": preview["cleanup_token"]},
        ),
        422,
        "VOICE_STORAGE_INVALID_REFERENCE",
    )
    assert outside.read_bytes() == b"outside-controlled-root"


def test_privacy_cleanup_token_expiry_and_allowed_artifact_boundary(
    client: httpx.Client,
    app: FastAPI,
    settings: Settings,
    api_prefix: str,
    identity: Identity,
    sealed_meeting: dict[str, object],
) -> None:
    analysis = _complete_analysis(
        client,
        app,
        settings,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=str(sealed_meeting["id"]),
        key=f"privacy-cleanup-formal-source-{uuid4()}",
    )
    approved = _approve(
        client,
        api_prefix=api_prefix,
        identity=identity,
        candidate=analysis["key_points"][0],
    )
    knowledge = _publish(
        client,
        api_prefix=api_prefix,
        identity=identity,
        candidate_id=approved["id"],
        idempotency_key=f"privacy-cleanup-knowledge-{uuid4()}",
    )
    original_audio = {
        path: hashlib.sha256(path.read_bytes()).hexdigest()
        for path in Path(settings.audio_storage_root).rglob("*.wav")
    }
    assert original_audio

    voice_session = assert_success(
        client.post(
            f"{api_prefix}/voice-qa/sessions",
            headers=identity.owner_headers(),
            json={
                "project_id": str(identity.project_a_id),
                "classification_max": "L1",
            },
        ),
        201,
    )
    turn = assert_success(
        _upload_turn(
            client,
            api_prefix,
            identity,
            voice_session["id"],
            _wav(),
            key="privacy-cleanup-expired-question",
        ),
        201,
    )["turn"]

    async def expire_turn() -> str:
        async with app.state.database.transaction() as session:
            row = await session.get(VoiceQaTurn, UUID(turn["id"]))
            assert row is not None
            row.status = VoiceQaTurnStatus.FAILED
            row.created_at = datetime.now(UTC) - timedelta(hours=48)
            return row.question_audio_ref

    question_reference = asyncio.run(expire_turn())
    question_path = VoiceQaStorage(settings).resolve(question_reference)
    assert question_path.is_file()

    expired_preview = assert_success(
        client.post(
            f"{api_prefix}/privacy/cleanup/preview",
            headers=identity.owner_headers(),
        )
    )

    async def expire_preview() -> None:
        async with app.state.database.transaction() as session:
            row = await session.scalar(
                sa.select(PrivacyCleanupPreview).where(
                    PrivacyCleanupPreview.token_hash
                    == hashlib.sha256(expired_preview["cleanup_token"].encode()).hexdigest()
                )
            )
            assert row is not None
            row.expires_at = datetime.now(UTC) - timedelta(seconds=1)

    asyncio.run(expire_preview())
    assert_error(
        client.post(
            f"{api_prefix}/privacy/cleanup/execute",
            headers=identity.owner_headers(),
            json={"cleanup_token": expired_preview["cleanup_token"]},
        ),
        422,
        "CLEANUP_TOKEN_EXPIRED",
    )
    assert question_path.is_file()

    valid_preview = assert_success(
        client.post(
            f"{api_prefix}/privacy/cleanup/preview",
            headers=identity.owner_headers(),
        )
    )
    assert valid_preview["question_audio_count"] == 1
    executed = assert_success(
        client.post(
            f"{api_prefix}/privacy/cleanup/execute",
            headers=identity.owner_headers(),
            json={"cleanup_token": valid_preview["cleanup_token"]},
        )
    )
    assert executed["deleted_question_audio_count"] == 1
    assert not question_path.exists()
    assert {
        path: hashlib.sha256(path.read_bytes()).hexdigest()
        for path in original_audio
    } == original_audio
    assert_success(
        client.get(
            f"{api_prefix}/meetings/{sealed_meeting['id']}",
            headers=identity.owner_headers(),
        )
    )
    assert_success(
        client.get(
            f"{api_prefix}/knowledge-objects/{knowledge['id']}",
            headers=identity.owner_headers(),
        )
    )


def test_encrypted_backup_verify_restore_and_controlled_delete(
    client: httpx.Client,
    app: FastAPI,
    settings: Settings,
    api_prefix: str,
    identity: Identity,
) -> None:
    _prepare_migration_revision(app)
    password = "correct horse battery staple"
    created = assert_success(
        client.post(
            f"{api_prefix}/backups",
            headers=identity.owner_headers(),
            json={"password": password},
        ),
        201,
    )
    assert created["filename"].startswith("knowledge-vault-backup-")
    assert created["filename"].endswith(".kvb")
    backup_path = Path(settings.backup_storage_root) / created["filename"]
    assert backup_path.is_file()
    assert backup_path.read_bytes().startswith(b"KVB1")
    assert password.encode("utf-8") not in backup_path.read_bytes()

    assert_error(
        client.post(
            f"{api_prefix}/backups/{created['id']}/verify",
            headers=identity.owner_headers(),
            json={"password": "wrong-password"},
        ),
        422,
        "BACKUP_PASSWORD_INVALID",
    )
    verified = assert_success(
        client.post(
            f"{api_prefix}/backups/{created['id']}/verify",
            headers=identity.owner_headers(),
            json={"password": password},
        )
    )
    assert verified["valid"] is True
    assert verified["migration_revision"] == MIGRATION_REVISION
    restore_preview = assert_success(
        client.post(
            f"{api_prefix}/backups/{created['id']}/restore/preview",
            headers=identity.owner_headers(),
            json={"password": password},
        )
    )
    assert restore_preview["migration_revision"] == MIGRATION_REVISION
    assert_error(
        client.post(
            f"{api_prefix}/backups/{created['id']}/restore",
            headers=identity.owner_headers(),
            json={
                "password": password,
                "preview_token": restore_preview["preview_token"],
                "confirmed": False,
            },
        ),
        422,
        "SECOND_CONFIRMATION_REQUIRED",
    )
    restored = assert_success(
        client.post(
            f"{api_prefix}/backups/{created['id']}/restore",
            headers=identity.owner_headers(),
            json={
                "password": password,
                "preview_token": restore_preview["preview_token"],
                "confirmed": True,
            },
        )
    )
    assert restored["restored"] is True
    assert restored["protection_backup_created"] is True

    listed = assert_success(client.get(f"{api_prefix}/backups", headers=identity.owner_headers()))
    assert created["id"] in {item["id"] for item in listed["items"]}
    assert any(item["filename"].startswith("protection-") for item in listed["items"])
    assert_error(
        client.request(
            "DELETE",
            f"{api_prefix}/backups/{created['id']}",
            headers=identity.owner_headers(),
            json={"confirmed": False},
        ),
        422,
        "SECOND_CONFIRMATION_REQUIRED",
    )
    deleted = assert_success(
        client.request(
            "DELETE",
            f"{api_prefix}/backups/{created['id']}",
            headers=identity.owner_headers(),
            json={"confirmed": True},
        )
    )
    assert deleted["status"] == "deleted"
    assert not backup_path.exists()


def test_tampered_backup_is_rejected_before_decryption(
    client: httpx.Client,
    app: FastAPI,
    settings: Settings,
    api_prefix: str,
    identity: Identity,
) -> None:
    _prepare_migration_revision(app)
    password = "tamper-resistant-backup-password"
    created = assert_success(
        client.post(
            f"{api_prefix}/backups",
            headers=identity.owner_headers(),
            json={"password": password},
        ),
        201,
    )
    path = Path(settings.backup_storage_root) / created["filename"]
    package = bytearray(path.read_bytes())
    package[-1] ^= 0x01
    path.write_bytes(package)

    assert_error(
        client.post(
            f"{api_prefix}/backups/{created['id']}/verify",
            headers=identity.owner_headers(),
            json={"password": password},
        ),
        422,
        "BACKUP_INTEGRITY_FAILED",
    )


def test_restore_failure_rolls_back_database_and_controlled_files(
    client: httpx.Client,
    app: FastAPI,
    api_prefix: str,
    identity: Identity,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _prepare_migration_revision(app)
    password = "rollback-protection-password"
    created = assert_success(
        client.post(
            f"{api_prefix}/backups",
            headers=identity.owner_headers(),
            json={"password": password},
        ),
        201,
    )

    async def add_live_marker() -> None:
        async with app.state.database.transaction() as session:
            await session.execute(sa.text("CREATE TABLE restore_rollback_marker (value TEXT)"))
            await session.execute(
                sa.text("INSERT INTO restore_rollback_marker (value) VALUES ('live-state')")
            )

    asyncio.run(add_live_marker())
    preview = assert_success(
        client.post(
            f"{api_prefix}/backups/{created['id']}/restore/preview",
            headers=identity.owner_headers(),
            json={"password": password},
        )
    )

    original_replace = BackupService._replace_controlled_roots
    attempts = 0

    def fail_first_replacement(settings: Settings, staging_root: Path) -> None:
        nonlocal attempts
        attempts += 1
        if attempts == 1:
            raise OSError("simulated restore failure after database replacement")
        original_replace(settings, staging_root)

    monkeypatch.setattr(
        BackupService,
        "_replace_controlled_roots",
        staticmethod(fail_first_replacement),
    )
    failed = client.post(
        f"{api_prefix}/backups/{created['id']}/restore",
        headers=identity.owner_headers(),
        json={
            "password": password,
            "preview_token": preview["preview_token"],
            "confirmed": True,
        },
    )
    error = assert_error(failed, 500, "BACKUP_RESTORE_FAILED")
    assert error["details"] == {"rollback_performed": True}
    assert attempts == 2

    async def read_marker() -> str | None:
        async with app.state.database.session() as session:
            return await session.scalar(
                sa.text("SELECT value FROM restore_rollback_marker LIMIT 1")
            )

    assert asyncio.run(read_marker()) == "live-state"


def test_backup_stops_if_usb_disappears_before_atomic_write(
    app: FastAPI,
    settings: Settings,
    tmp_path: Path,
) -> None:
    usb_vault = (tmp_path / "usb" / "vault").resolve()
    backup_root = usb_vault / "backups"
    usb_settings = settings.model_copy(
        update={
            "runtime_mode": "usb_license",
            "vault_storage_root": usb_vault,
            "backup_storage_root": backup_root,
        }
    )

    class UnpluggingGuard:
        def __init__(self) -> None:
            self.validations = 0

        def validate_now(self) -> None:
            self.validations += 1
            if self.validations > 1:
                raise PortableAuthorizationError("USB_NOT_FOUND")

        def apply_storage_paths(self) -> None:
            return None

    guard = UnpluggingGuard()
    service = BackupService()
    with pytest.raises(AppError) as captured:
        asyncio.run(
            service._create_package(
                settings=usb_settings,
                guard=guard,  # type: ignore[arg-type]
                password="usb-unplug-backup-password",
                prefix="knowledge-vault-backup",
                migration_revision=MIGRATION_REVISION,
            )
        )
    assert captured.value.code == "USB_NOT_FOUND"
    assert guard.validations == 2
    assert list(backup_root.glob("*.kvb")) == []


def test_backup_restore_preserves_database_audio_and_configuration_hashes(
    client: httpx.Client,
    app: FastAPI,
    settings: Settings,
    api_prefix: str,
    identity: Identity,
    sealed_meeting: dict[str, object],
    caplog: pytest.LogCaptureFixture,
) -> None:
    _prepare_migration_revision(app)
    analysis = _complete_analysis(
        client,
        app,
        settings,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=str(sealed_meeting["id"]),
        key=f"backup-consistency-source-{uuid4()}",
    )
    approved = _approve(
        client,
        api_prefix=api_prefix,
        identity=identity,
        candidate=analysis["key_points"][0],
    )
    knowledge = _publish(
        client,
        api_prefix=api_prefix,
        identity=identity,
        candidate_id=approved["id"],
        idempotency_key=f"backup-consistency-knowledge-{uuid4()}",
    )
    privacy = assert_success(
        client.get(f"{api_prefix}/privacy/settings", headers=identity.owner_headers())
    )
    expected_privacy = assert_success(
        client.patch(
            f"{api_prefix}/privacy/settings",
            headers=identity.owner_headers(),
            json={
                "expected_version": privacy["row_version"],
                "confirmed": True,
                "default_meeting_classification": "L1",
            },
        )
    )
    audio_hashes = {
        path.relative_to(Path(settings.audio_storage_root)).as_posix(): hashlib.sha256(
            path.read_bytes()
        ).hexdigest()
        for path in Path(settings.audio_storage_root).rglob("*.wav")
    }
    assert audio_hashes

    password = "d16-isolated-consistency-password"
    backup = assert_success(
        client.post(
            f"{api_prefix}/backups",
            headers=identity.owner_headers(),
            json={"password": password},
        ),
        201,
    )
    assert password not in caplog.text

    assert_success(
        client.patch(
            f"{api_prefix}/privacy/settings",
            headers=identity.owner_headers(),
            json={
                "expected_version": expected_privacy["row_version"],
                "confirmed": True,
                "default_meeting_classification": "L2",
            },
        )
    )
    first_audio = next(Path(settings.audio_storage_root).rglob("*.wav"))
    first_audio.write_bytes(b"mutated-after-backup")

    preview = assert_success(
        client.post(
            f"{api_prefix}/backups/{backup['id']}/restore/preview",
            headers=identity.owner_headers(),
            json={"password": password},
        )
    )
    restored = assert_success(
        client.post(
            f"{api_prefix}/backups/{backup['id']}/restore",
            headers=identity.owner_headers(),
            json={
                "password": password,
                "preview_token": preview["preview_token"],
                "confirmed": True,
            },
        )
    )
    assert restored["restored"] is True
    assert restored["protection_backup_created"] is True
    assert password not in caplog.text

    restored_privacy = assert_success(
        client.get(f"{api_prefix}/privacy/settings", headers=identity.owner_headers())
    )
    assert restored_privacy["default_meeting_classification"] == "L1"
    assert_success(
        client.get(
            f"{api_prefix}/meetings/{sealed_meeting['id']}",
            headers=identity.owner_headers(),
        )
    )
    assert_success(
        client.get(
            f"{api_prefix}/knowledge-objects/{knowledge['id']}",
            headers=identity.owner_headers(),
        )
    )
    assert {
        path.relative_to(Path(settings.audio_storage_root)).as_posix(): hashlib.sha256(
            path.read_bytes()
        ).hexdigest()
        for path in Path(settings.audio_storage_root).rglob("*.wav")
    } == audio_hashes

    repeated = client.post(
        f"{api_prefix}/backups/{backup['id']}/restore",
        headers=identity.owner_headers(),
        json={
            "password": password,
            "preview_token": preview["preview_token"],
            "confirmed": True,
        },
    )
    assert_error(repeated, 422, "RESTORE_PREVIEW_TOKEN_INVALID")
