from __future__ import annotations

from typing import Any
from uuid import UUID

import httpx
import pytest
from fastapi import FastAPI

from tests.helpers import assert_error, assert_success
from tests.test_feature_freeze_controls import _prepare_migration_revision
from tests.test_people import _create_person
from tests.test_relationships import _evidence, relationship_source  # noqa: F401


def _relationship_payload(
    *,
    source_person_id: str,
    target_person_id: str,
    project_id: str,
    meeting_id: str,
    candidate_id: str,
    segment_id: str,
    source_content_hash: str,
) -> dict[str, Any]:
    return {
        "source_person_id": source_person_id,
        "target_person_id": target_person_id,
        "relationship_type": "supervisor_subordinate",
        "title": "Reports to",
        "project_id": project_id,
        "classification": "L2",
        "description": "Relationship evidence is stored as identifiers only.",
        "evidence": [
            {
                "meeting_id": meeting_id,
                "candidate_id": candidate_id,
                "segment_id": segment_id,
                "source_content_hash": source_content_hash,
            }
        ],
    }


def test_relationship_requires_real_evidence_and_uses_optimistic_locking(
    client: httpx.Client,
    app: FastAPI,
    api_prefix: str,
    identity,
    sealed_meeting: dict[str, object],
    request: pytest.FixtureRequest,
) -> None:
    source_analysis: dict[str, Any] = request.getfixturevalue("relationship_source")
    source = _create_person(client, api_prefix=api_prefix, identity=identity, name="Source")
    target = _create_person(client, api_prefix=api_prefix, identity=identity, name="Target")
    evidence = _evidence(
        app,
        source_analysis["key_points"][0],
        str(sealed_meeting["id"]),
    )

    missing = client.post(
        f"{api_prefix}/relationships",
        headers=identity.owner_headers(),
        json={
            **_relationship_payload(
                source_person_id=source["id"],
                target_person_id=target["id"],
                project_id=str(identity.project_a_id),
                **evidence,
            ),
            "evidence": [],
        },
    )
    assert_error(missing, 422, "VALIDATION_ERROR")

    created = assert_success(
        client.post(
            f"{api_prefix}/relationships",
            headers=identity.owner_headers(),
            json=_relationship_payload(
                source_person_id=source["id"],
                target_person_id=target["id"],
                project_id=str(identity.project_a_id),
                **evidence,
            ),
        ),
        201,
    )
    assert created["review_status"] == "needs_review"
    assert created["evidence"][0]["segment_id"] == evidence["segment_id"]
    assert "text" not in created["evidence"][0]

    confirmed = assert_success(
        client.post(
            f"{api_prefix}/relationships/{created['id']}/confirm",
            headers=identity.owner_headers(),
            json={"expected_version": created["row_version"]},
        )
    )
    assert confirmed["review_status"] == "confirmed"
    stale = client.post(
        f"{api_prefix}/relationships/{created['id']}/reject",
        headers=identity.owner_headers(),
        json={"expected_version": created["row_version"]},
    )
    assert_error(stale, 409, "VERSION_CONFLICT")
    edited = assert_success(
        client.patch(
            f"{api_prefix}/relationships/{created['id']}",
            headers=identity.owner_headers(),
            json={
                "expected_version": confirmed["row_version"],
                "relationship_type": "custom",
                "description": "Edited relation without changing its source evidence.",
            },
        )
    )
    assert edited["review_status"] == "confirmed"
    deleted = assert_success(
        client.request(
            "DELETE",
            f"{api_prefix}/relationships/{created['id']}",
            headers=identity.owner_headers(),
            json={"expected_version": edited["row_version"]},
        )
    )
    assert deleted["deleted_at"] is not None


def test_authorization_card_external_session_and_privacy_conflict(
    client: httpx.Client,
    api_prefix: str,
    identity,
) -> None:
    profile = assert_success(
        client.post(
            f"{api_prefix}/project-authorizations",
            headers=identity.owner_headers(),
            json={
                "project_id": str(identity.project_a_id),
                "name": "External answers",
                "classification_max": "L1",
                "allowed_object_types": ["key_point"],
                "allowed_person_ids": [],
                "forbidden_topics": ["forbidden topic"],
                "allowed_provider_policy": "private_only",
                "require_citations": True,
                "require_confirmation": True,
            },
        ),
        201,
    )
    denied = client.post(
        f"{api_prefix}/voice-qa/sessions",
        headers=identity.owner_headers(),
        json={
            "project_id": str(identity.project_a_id),
            "external_mode": True,
            "authorization_profile_id": profile["id"],
        },
    )
    assert_error(denied, 409, "AUTHORIZATION_PROFILE_INACTIVE")

    assert_success(
        client.post(
            f"{api_prefix}/project-authorizations/{profile['id']}/activate",
            headers=identity.owner_headers(),
            json={"expected_version": profile["row_version"]},
        )
    )
    session = assert_success(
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
    assert session["external_mode"] is True

    privacy = assert_success(
        client.get(f"{api_prefix}/privacy/settings", headers=identity.owner_headers())
    )
    assert UUID(privacy["id"])
    updated = assert_success(
        client.patch(
            f"{api_prefix}/privacy/settings",
            headers=identity.owner_headers(),
            json={
                "expected_version": privacy["row_version"],
                "auto_cleanup_policy": {"enabled": False},
            },
        )
    )
    assert updated["id"] == privacy["id"]
    stale = client.patch(
        f"{api_prefix}/privacy/settings",
        headers=identity.owner_headers(),
        json={"expected_version": privacy["row_version"], "allow_export_l3": True},
    )
    assert updated["auto_cleanup_policy"] == {"enabled": False}
    assert_error(stale, 409, "VERSION_CONFLICT")


def test_encrypted_backup_restores_privacy_without_accepting_a_client_path(
    client: httpx.Client,
    app: FastAPI,
    api_prefix: str,
    identity,
) -> None:
    _prepare_migration_revision(app)
    password = "test-backup-password"
    original = assert_success(
        client.get(f"{api_prefix}/privacy/settings", headers=identity.owner_headers())
    )
    backup = assert_success(
        client.post(
            f"{api_prefix}/backups",
            headers=identity.owner_headers(),
            json={"password": password},
        ),
        201,
    )
    changed = assert_success(
        client.patch(
            f"{api_prefix}/privacy/settings",
            headers=identity.owner_headers(),
            json={
                "expected_version": original["row_version"],
                "default_meeting_classification": "L3",
            },
        )
    )
    preview = assert_success(
        client.post(
            f"{api_prefix}/backups/{backup['id']}/restore/preview",
            headers=identity.owner_headers(),
            json={"password": password},
        )
    )
    assert preview["database_table_count"] > 0
    assert preview["database_row_count"] > 0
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
    assert restored["rollback_performed"] is False
    current = assert_success(
        client.get(f"{api_prefix}/privacy/settings", headers=identity.owner_headers())
    )
    assert current["default_meeting_classification"] == original["default_meeting_classification"]
    assert current["row_version"] < changed["row_version"]
