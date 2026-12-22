from __future__ import annotations

import asyncio
import hashlib
from typing import Any
from uuid import UUID, uuid4

import httpx
import pytest
import sqlalchemy as sa
from fastapi import FastAPI

from app.core.config import Settings
from app.models.audit import AuditEvent
from app.models.relationships import PersonRelationship, RelationshipEvidence
from app.models.transcription import TranscriptSegment
from tests.conftest import Identity
from tests.helpers import assert_error, assert_success
from tests.test_analysis_candidates import _complete_analysis
from tests.test_people import _create_person


@pytest.fixture
def relationship_source(
    client: httpx.Client,
    app: FastAPI,
    settings: Settings,
    api_prefix: str,
    identity: Identity,
    sealed_meeting: dict[str, object],
) -> dict[str, Any]:
    return _complete_analysis(
        client,
        app,
        settings,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=str(sealed_meeting["id"]),
        key=f"relationship-analysis-{uuid4()}",
    )


def _evidence(app: FastAPI, candidate: dict[str, Any], meeting_id: str) -> dict[str, str]:
    segment_id = UUID(candidate["source_segment_ids"][0])

    async def load() -> TranscriptSegment:
        async with app.state.database.session() as session:
            segment = await session.get(TranscriptSegment, segment_id)
            assert segment is not None
            return segment

    segment = asyncio.run(load())
    return {
        "meeting_id": meeting_id,
        "candidate_id": candidate["id"],
        "segment_id": str(segment.id),
        "source_content_hash": hashlib.sha256(segment.text.encode("utf-8")).hexdigest(),
    }


def test_relationship_evidence_review_graph_lock_and_soft_delete(
    client: httpx.Client,
    app: FastAPI,
    api_prefix: str,
    identity: Identity,
    sealed_meeting: dict[str, object],
    relationship_source: dict[str, Any],
) -> None:
    source = _create_person(
        client,
        api_prefix=api_prefix,
        identity=identity,
        name="Relationship Source",
    )
    target = _create_person(
        client,
        api_prefix=api_prefix,
        identity=identity,
        name="Relationship Target",
    )
    evidence = _evidence(
        app,
        relationship_source["key_points"][0],
        str(sealed_meeting["id"]),
    )
    created = assert_success(
        client.post(
            f"{api_prefix}/relationships",
            headers=identity.owner_headers(),
            json={
                "project_id": str(identity.project_a_id),
                "source_person_id": source["id"],
                "target_person_id": target["id"],
                "relationship_type": "colleague",
                "title": "Works with",
                "classification": "L2",
                "origin": "ai",
                "evidence": [evidence],
            },
        ),
        201,
    )
    assert created["review_status"] == "needs_review"
    assert created["evidence_count"] == 1
    assert created["evidence"][0]["source_content_hash"] == evidence["source_content_hash"]

    assert assert_success(
        client.get(f"{api_prefix}/relationship-graph", headers=identity.owner_headers())
    )["edges"] == []
    confirmed = assert_success(
        client.post(
            f"{api_prefix}/relationships/{created['id']}/confirm",
            headers=identity.owner_headers(),
            json={"expected_version": created["row_version"]},
        )
    )
    assert confirmed["review_status"] == "confirmed"
    assert confirmed["row_version"] == 2
    graph = assert_success(
        client.get(
            f"{api_prefix}/people/{source['id']}/relationship-graph",
            headers=identity.owner_headers(),
        )
    )
    assert len(graph["nodes"]) == 2
    assert graph["edges"][0]["source_person_id"] == source["id"]
    assert graph["edges"][0]["target_person_id"] == target["id"]
    assert graph["edges"][0]["evidence_count"] == 1
    assert graph["edges"][0]["can_open_evidence"] is True

    assert_error(
        client.patch(
            f"{api_prefix}/relationships/{created['id']}",
            headers=identity.owner_headers(),
            json={"expected_version": 1, "title": "Stale edit"},
        ),
        409,
        "VERSION_CONFLICT",
    )
    edited = assert_success(
        client.patch(
            f"{api_prefix}/relationships/{created['id']}",
            headers=identity.owner_headers(),
            json={
                "expected_version": confirmed["row_version"],
                "title": "Reviewed working relationship",
                "description": "Edited without changing source evidence.",
            },
        )
    )
    assert edited["row_version"] == confirmed["row_version"] + 1
    assert edited["review_status"] == "confirmed"
    assert edited["evidence"] == created["evidence"]
    rejected = assert_success(
        client.post(
            f"{api_prefix}/relationships/{created['id']}/reject",
            headers=identity.owner_headers(),
            json={"expected_version": edited["row_version"]},
        )
    )
    assert rejected["review_status"] == "rejected"
    deleted = assert_success(
        client.request(
            "DELETE",
            f"{api_prefix}/relationships/{created['id']}",
            headers=identity.owner_headers(),
            json={"expected_version": rejected["row_version"]},
        )
    )
    assert deleted["deleted_at"] is not None

    async def verify_retained() -> tuple[int, list[str]]:
        async with app.state.database.session() as session:
            relationship = await session.get(PersonRelationship, UUID(created["id"]))
            assert relationship is not None and relationship.deleted_at is not None
            evidence_count = int(
                await session.scalar(
                    sa.select(sa.func.count(RelationshipEvidence.id)).where(
                        RelationshipEvidence.relationship_id == relationship.id
                    )
                )
                or 0
            )
            events = list(
                (
                    await session.scalars(
                        sa.select(AuditEvent.event_type).where(
                            AuditEvent.resource_id == relationship.id
                        )
                    )
                ).all()
            )
            return evidence_count, events

    retained, events = asyncio.run(verify_retained())
    assert retained == 1
    assert {
        "relationship.confirmed",
        "relationship.updated",
        "relationship.rejected",
        "relationship.deleted",
    } <= set(events)


def test_relationship_rejects_self_cross_project_missing_or_tampered_evidence(
    client: httpx.Client,
    app: FastAPI,
    api_prefix: str,
    identity: Identity,
    sealed_meeting: dict[str, object],
    relationship_source: dict[str, Any],
) -> None:
    source = _create_person(
        client,
        api_prefix=api_prefix,
        identity=identity,
        name="Relationship Validation Source",
    )
    other_project = _create_person(
        client,
        api_prefix=api_prefix,
        identity=identity,
        name="Relationship Other Project",
        project_id=identity.project_b_id,
    )
    evidence = _evidence(
        app,
        relationship_source["key_points"][0],
        str(sealed_meeting["id"]),
    )
    base = {
        "project_id": str(identity.project_a_id),
        "source_person_id": source["id"],
        "target_person_id": other_project["id"],
        "relationship_type": "partner",
        "title": "Invalid relationship",
        "classification": "L2",
        "evidence": [evidence],
    }
    assert_error(
        client.post(
            f"{api_prefix}/relationships",
            headers=identity.owner_headers(),
            json=base,
        ),
        409,
        "CROSS_PROJECT_RELATIONSHIP_FORBIDDEN",
    )
    self_payload = {
        **base,
        "target_person_id": source["id"],
    }
    assert_error(
        client.post(
            f"{api_prefix}/relationships",
            headers=identity.owner_headers(),
            json=self_payload,
        ),
        422,
        "VALIDATION_ERROR",
    )
    assert_error(
        client.post(
            f"{api_prefix}/relationships",
            headers=identity.owner_headers(),
            json={**base, "target_person_id": source["id"], "evidence": []},
        ),
        422,
        "VALIDATION_ERROR",
    )
    in_project = _create_person(
        client,
        api_prefix=api_prefix,
        identity=identity,
        name="Relationship Validation Target",
    )
    tampered = {**evidence, "source_content_hash": "0" * 64}
    assert_error(
        client.post(
            f"{api_prefix}/relationships",
            headers=identity.owner_headers(),
            json={**base, "target_person_id": in_project["id"], "evidence": [tampered]},
        ),
        422,
        "RELATIONSHIP_EVIDENCE_HASH_MISMATCH",
    )


def test_relationship_graph_filters_project_classification_and_evidence_access(
    client: httpx.Client,
    app: FastAPI,
    api_prefix: str,
    identity: Identity,
    sealed_meeting: dict[str, object],
    relationship_source: dict[str, Any],
) -> None:
    source = _create_person(
        client,
        api_prefix=api_prefix,
        identity=identity,
        name="Restricted Graph Source",
    )
    target = _create_person(
        client,
        api_prefix=api_prefix,
        identity=identity,
        name="Restricted Graph Target",
    )
    evidence = _evidence(
        app,
        relationship_source["key_points"][0],
        str(sealed_meeting["id"]),
    )
    created = assert_success(
        client.post(
            f"{api_prefix}/relationships",
            headers=identity.owner_headers(),
            json={
                "project_id": str(identity.project_a_id),
                "source_person_id": source["id"],
                "target_person_id": target["id"],
                "relationship_type": "partner",
                "title": "Restricted partnership",
                "classification": "L3",
                "evidence": [evidence],
            },
        ),
        201,
    )
    assert_success(
        client.post(
            f"{api_prefix}/relationships/{created['id']}/confirm",
            headers=identity.owner_headers(),
            json={"expected_version": created["row_version"]},
        )
    )

    owner_graph = assert_success(
        client.get(
            f"{api_prefix}/relationship-graph",
            headers=identity.owner_headers(),
            params={"project_id": str(identity.project_a_id)},
        )
    )
    assert [edge["id"] for edge in owner_graph["edges"]] == [created["id"]]

    low_clearance = identity.project_member_headers(identity.project_a_id)
    low_clearance["X-Classification-Ceiling"] = "L2"
    hidden_graph = assert_success(
        client.get(f"{api_prefix}/relationship-graph", headers=low_clearance)
    )
    assert hidden_graph["nodes"] == []
    assert hidden_graph["edges"] == []
    hidden_list = assert_success(
        client.get(f"{api_prefix}/relationships", headers=low_clearance)
    )
    assert hidden_list["items"] == []
    assert_error(
        client.get(
            f"{api_prefix}/relationships/{created['id']}",
            headers=low_clearance,
        ),
        404,
        "RESOURCE_NOT_FOUND",
    )

    wrong_project = assert_success(
        client.get(
            f"{api_prefix}/relationship-graph",
            headers=identity.project_member_headers(identity.project_b_id),
        )
    )
    assert wrong_project["nodes"] == []
    assert wrong_project["edges"] == []
