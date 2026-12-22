from __future__ import annotations

import asyncio
from datetime import UTC, datetime
from typing import Any
from uuid import UUID, uuid4

import httpx
import pytest
import sqlalchemy as sa
from fastapi import FastAPI

from app.core.config import Settings
from app.models.analysis import AnalysisCandidate
from app.models.enums import Classification, TaskStatus, TaskType
from app.models.knowledge import KnowledgeChunkIndex
from app.models.meeting import Meeting
from app.models.processing import ProcessingTask
from app.workers.embedding import EmbeddingWorker
from tests.conftest import Identity
from tests.helpers import assert_error, assert_success
from tests.test_analysis_candidates import _complete_analysis
from tests.test_knowledge_objects import (
    RecordingEmbeddingGateway,
    _approve,
    _embedding_settings,
    _publish,
)


@pytest.fixture
def global_analysis(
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
        key=f"global-surfaces-{uuid4()}",
    )


def _all_candidates(analysis: dict[str, Any]) -> list[dict[str, Any]]:
    return [
        *analysis["key_points"],
        *analysis["decisions"],
        *analysis["action_items"],
    ]


def _create_meeting(
    client: httpx.Client,
    *,
    api_prefix: str,
    identity: Identity,
    project_id: UUID,
    classification: str,
    started_at: str,
) -> dict[str, Any]:
    return assert_success(
        client.post(
            f"{api_prefix}/meetings",
            headers=identity.owner_headers(),
            json={
                "project_id": str(project_id),
                "source_type": "meeting",
                "started_at": started_at,
                "ended_at": started_at,
                "source_timezone": "Asia/Shanghai",
                "classification": classification,
                "capture_device_id": "global-test-recorder",
                "client_version": "1.0.0",
                "participants": [],
            },
        ),
        201,
    )


def test_dashboard_aggregates_without_l3_or_cross_project_leaks(
    client: httpx.Client,
    app: FastAPI,
    api_prefix: str,
    identity: Identity,
    global_analysis: dict[str, Any],
) -> None:
    l3 = _create_meeting(
        client,
        api_prefix=api_prefix,
        identity=identity,
        project_id=identity.project_a_id,
        classification="L3",
        started_at="2026-08-10T12:00:00+08:00",
    )
    other_project = _create_meeting(
        client,
        api_prefix=api_prefix,
        identity=identity,
        project_id=identity.project_b_id,
        classification="L1",
        started_at="2026-08-10T11:00:00+08:00",
    )

    async def make_source_meeting_visible_to_member() -> None:
        async with app.state.database.transaction() as session:
            meeting = await session.get(Meeting, UUID(global_analysis["meeting_id"]))
            assert meeting is not None
            meeting.classification = Classification.L1

    asyncio.run(make_source_meeting_visible_to_member())

    owner_response = client.get(
        f"{api_prefix}/dashboard",
        headers=identity.owner_headers(),
    )
    owner = assert_success(owner_response)
    assert owner["meeting_count"] == 2
    assert owner["pending_candidate_count"] == 3
    assert owner["approved_candidate_count"] == 0
    assert owner["requires_user_action"] is True
    assert any(item["type"] == "pending_candidates" for item in owner["alerts"])
    visible_ids = {item["meeting_id"] for item in owner["recent_meetings"]}
    assert l3["id"] not in visible_ids
    assert other_project["id"] in visible_ids
    assert global_analysis["key_points"][0]["content"] not in owner_response.text

    project_a = assert_success(
        client.get(
            f"{api_prefix}/dashboard",
            headers=identity.project_member_headers(identity.project_a_id),
        )
    )
    assert project_a["meeting_count"] == 1
    assert project_a["pending_candidate_count"] == 3
    assert {item["meeting_id"] for item in project_a["recent_meetings"]} == {
        global_analysis["meeting_id"]
    }


def test_global_candidate_cursor_filters_permissions_and_batch_semantics(
    client: httpx.Client,
    app: FastAPI,
    api_prefix: str,
    identity: Identity,
    global_analysis: dict[str, Any],
) -> None:
    candidates = _all_candidates(global_analysis)

    async def align_candidate_timestamps() -> None:
        async with app.state.database.transaction() as session:
            await session.execute(
                sa.update(AnalysisCandidate).values(
                    updated_at=datetime(2026, 8, 10, 7, 0, tzinfo=UTC)
                )
            )

    asyncio.run(align_candidate_timestamps())
    assert_error(
        client.post(
            f"{api_prefix}/analysis-candidates/batch-confirm",
            headers=identity.project_member_headers(identity.project_a_id),
            json={
                "items": [
                    {
                        "candidate_id": candidates[0]["id"],
                        "expected_version": candidates[0]["version"],
                    }
                ]
            },
        ),
        403,
        "PERMISSION_DENIED",
    )
    first_page = assert_success(
        client.get(
            f"{api_prefix}/analysis-candidates",
            headers=identity.owner_headers(),
            params={"limit": 2},
        )
    )
    assert len(first_page["items"]) == 2
    assert first_page["next_cursor"]
    second_page = assert_success(
        client.get(
            f"{api_prefix}/analysis-candidates",
            headers=identity.owner_headers(),
            params={"limit": 2, "cursor": first_page["next_cursor"]},
        )
    )
    ids = [item["id"] for item in first_page["items"] + second_page["items"]]
    assert len(ids) == len(set(ids)) == 3

    decisions = assert_success(
        client.get(
            f"{api_prefix}/analysis-candidates",
            headers=identity.owner_headers(),
            params={"category": "decision", "status": "needs_review"},
        )
    )["items"]
    assert len(decisions) == 1
    assert decisions[0]["category"] == "decision"
    assert decisions[0]["meeting_id"] == global_analysis["meeting_id"]
    assert "content" in decisions[0]
    assert_error(
        client.get(
            f"{api_prefix}/analysis-candidates",
            headers=identity.owner_headers(),
            params={"cursor": "not-a-valid-cursor"},
        ),
        422,
        "INVALID_CURSOR",
    )

    partial_confirm = assert_success(
        client.post(
            f"{api_prefix}/analysis-candidates/batch-confirm",
            headers=identity.owner_headers(),
            json={
                "items": [
                    {
                        "candidate_id": candidates[0]["id"],
                        "expected_version": candidates[0]["version"],
                    },
                    {
                        "candidate_id": candidates[1]["id"],
                        "expected_version": 999,
                    },
                ]
            },
        )
    )
    assert partial_confirm["succeeded"] == 1
    assert partial_confirm["conflicted"] == 1
    assert {item["outcome"] for item in partial_confirm["items"]} == {
        "success",
        "conflict",
    }

    partial_reject = assert_success(
        client.post(
            f"{api_prefix}/analysis-candidates/batch-reject",
            headers=identity.owner_headers(),
            json={
                "items": [
                    {
                        "candidate_id": candidates[2]["id"],
                        "expected_version": candidates[2]["version"],
                    },
                    {
                        "candidate_id": candidates[0]["id"],
                        "expected_version": candidates[0]["version"],
                    },
                ]
            },
        )
    )
    assert partial_reject["succeeded"] == 1
    assert partial_reject["conflicted"] == 1
    assert_error(
        client.post(
            f"{api_prefix}/analysis-candidates/batch-confirm",
            headers=identity.owner_headers(),
            json={
                "items": [
                    {"candidate_id": str(uuid4()), "expected_version": 1}
                    for _ in range(51)
                ]
            },
        ),
        422,
        "VALIDATION_ERROR",
    )

    async def allow_project_member() -> None:
        async with app.state.database.transaction() as session:
            meeting = await session.get(Meeting, UUID(global_analysis["meeting_id"]))
            assert meeting is not None
            meeting.classification = Classification.L1

    asyncio.run(allow_project_member())
    own_project = assert_success(
        client.get(
            f"{api_prefix}/analysis-candidates",
            headers=identity.project_member_headers(identity.project_a_id),
        )
    )["items"]
    other_project = assert_success(
        client.get(
            f"{api_prefix}/analysis-candidates",
            headers=identity.project_member_headers(identity.project_b_id),
        )
    )["items"]
    assert len(own_project) == 3
    assert other_project == []


def test_knowledge_list_lifecycle_and_retrieval_exclusion(
    client: httpx.Client,
    app: FastAPI,
    settings: Settings,
    api_prefix: str,
    identity: Identity,
    global_analysis: dict[str, Any],
) -> None:
    approved = _approve(
        client,
        api_prefix=api_prefix,
        identity=identity,
        candidate=global_analysis["key_points"][0],
    )
    published = _publish(
        client,
        api_prefix=api_prefix,
        identity=identity,
        candidate_id=approved["id"],
        idempotency_key=f"global-publish-{uuid4()}",
    )
    gateway = RecordingEmbeddingGateway(dimensions=settings.vector_dimensions)
    worker = EmbeddingWorker(
        database=app.state.database,
        gateway=gateway,
        settings=_embedding_settings(settings, gateway.model),
    )
    assert asyncio.run(worker.run_once()) is True
    second_approved = _approve(
        client,
        api_prefix=api_prefix,
        identity=identity,
        candidate=global_analysis["decisions"][0],
    )
    second_published = _publish(
        client,
        api_prefix=api_prefix,
        identity=identity,
        candidate_id=second_approved["id"],
        idempotency_key=f"global-publish-second-{uuid4()}",
    )

    listed = assert_success(
        client.get(
            f"{api_prefix}/knowledge-objects",
            headers=identity.owner_headers(),
            params={"index_status": "indexed"},
        )
    )
    assert [item["id"] for item in listed["items"]] == [published["id"]]
    assert "content" not in listed["items"][0]
    assert listed["items"][0]["source_locator"]["segment_id"]
    first_page = assert_success(
        client.get(
            f"{api_prefix}/knowledge-objects",
            headers=identity.owner_headers(),
            params={"limit": 1},
        )
    )
    second_page = assert_success(
        client.get(
            f"{api_prefix}/knowledge-objects",
            headers=identity.owner_headers(),
            params={"limit": 1, "cursor": first_page["next_cursor"]},
        )
    )
    paged_ids = [
        item["id"] for item in first_page["items"] + second_page["items"]
    ]
    assert len(paged_ids) == len(set(paged_ids)) == 2
    assert assert_success(
        client.get(
            f"{api_prefix}/knowledge-objects",
            headers=identity.project_member_headers(identity.project_b_id),
        )
    )["items"] == []

    search_payload = {
        "query": "formal knowledge",
        "project_id": str(identity.project_a_id),
        "top_k": 10,
        "query_embedding": [1.0] + [0.0] * (settings.vector_dimensions - 1),
        "embedding_model": gateway.model,
        "provider_policy": "private_only",
        "filters": {"meeting_ids": [global_analysis["meeting_id"]]},
        "authorization_decision_id": str(uuid4()),
    }
    assert len(
        assert_success(
            client.post(
                f"{api_prefix}/search",
                headers=identity.owner_headers(),
                json=search_payload,
            )
        )["hits"]
    ) == 1

    deactivated = assert_success(
        client.post(
            f"{api_prefix}/knowledge-objects/{published['id']}/deactivate",
            headers=identity.owner_headers(),
            json={"expected_version": published["version"]},
        )
    )
    assert deactivated["is_active"] is False
    assert_error(
        client.post(
            f"{api_prefix}/knowledge-objects/{published['id']}/reactivate",
            headers=identity.project_member_headers(identity.project_a_id),
            json={"expected_version": deactivated["version"]},
        ),
        403,
        "PERMISSION_DENIED",
    )
    replay = assert_success(
        client.post(
            f"{api_prefix}/knowledge-objects/{published['id']}/deactivate",
            headers=identity.owner_headers(),
            json={"expected_version": published["version"]},
        )
    )
    assert replay["idempotent_replay"] is True
    remaining = assert_success(
        client.get(
            f"{api_prefix}/knowledge-objects",
            headers=identity.owner_headers(),
        )
    )["items"]
    assert [item["id"] for item in remaining] == [second_published["id"]]
    inactive = assert_success(
        client.get(
            f"{api_prefix}/knowledge-objects",
            headers=identity.owner_headers(),
            params={"is_active": "false"},
        )
    )["items"]
    assert [item["id"] for item in inactive] == [published["id"]]
    assert assert_success(
        client.post(
            f"{api_prefix}/search",
            headers=identity.owner_headers(),
            json=search_payload,
        )
    )["hits"] == []

    reactivated = assert_success(
        client.post(
            f"{api_prefix}/knowledge-objects/{published['id']}/reactivate",
            headers=identity.owner_headers(),
            json={"expected_version": deactivated["version"]},
        )
    )
    assert reactivated["is_active"] is True
    assert reactivated["index_status"] == "queued"
    assert reactivated["index_task_id"] != published["index_task_id"]
    reactivated_replay = assert_success(
        client.post(
            f"{api_prefix}/knowledge-objects/{published['id']}/reactivate",
            headers=identity.owner_headers(),
            json={"expected_version": deactivated["version"]},
        )
    )
    assert reactivated_replay["idempotent_replay"] is True

    async def active_index_count() -> int:
        async with app.state.database.session() as session:
            count = await session.scalar(
                sa.select(sa.func.count(KnowledgeChunkIndex.id)).where(
                    KnowledgeChunkIndex.object_id == UUID(published["id"]),
                    KnowledgeChunkIndex.is_active.is_(True),
                )
            )
            return int(count or 0)

    assert asyncio.run(active_index_count()) == 0


def test_task_center_filters_paginates_redacts_and_enforces_state_machine(
    client: httpx.Client,
    app: FastAPI,
    api_prefix: str,
    identity: Identity,
    sealed_meeting: dict[str, object],
) -> None:
    meeting_id = UUID(str(sealed_meeting["id"]))
    raw_vendor_error = "provider-key=secret-token; upstream payload was private"
    created_at = datetime(2026, 8, 10, 8, 0, tzinfo=UTC)

    async def seed_tasks() -> tuple[UUID, UUID, UUID]:
        async with app.state.database.transaction() as session:
            failed = ProcessingTask(
                vault_id=identity.vault_id,
                task_type=TaskType.SUMMARIZE,
                status=TaskStatus.FAILED,
                meeting_id=meeting_id,
                input_artifact_ref="artifact:failed",
                input_snapshot_hash="a" * 64,
                authorization_decision_id=uuid4(),
                requested_by=identity.owner_id,
                idempotency_key=f"task-failed-{uuid4()}",
                attempt=1,
                attempt_count=1,
                max_attempts=3,
                error_code="vendor-secret-token",
                error_message=raw_vendor_error,
                error_details={"raw": raw_vendor_error},
                created_at=created_at,
                updated_at=created_at,
                finished_at=created_at,
            )
            queued = ProcessingTask(
                vault_id=identity.vault_id,
                task_type=TaskType.DIARIZE,
                status=TaskStatus.QUEUED,
                meeting_id=meeting_id,
                input_artifact_ref="artifact:queued",
                input_snapshot_hash="b" * 64,
                authorization_decision_id=uuid4(),
                requested_by=identity.owner_id,
                idempotency_key=f"task-queued-{uuid4()}",
                created_at=created_at,
                updated_at=created_at,
            )
            running = ProcessingTask(
                vault_id=identity.vault_id,
                task_type=TaskType.QA,
                status=TaskStatus.RUNNING,
                meeting_id=meeting_id,
                input_artifact_ref="artifact:running",
                input_snapshot_hash="c" * 64,
                authorization_decision_id=uuid4(),
                requested_by=identity.owner_id,
                idempotency_key=f"task-running-{uuid4()}",
                lease_owner="worker-test",
                lease_expires_at=datetime(2026, 8, 10, 9, 0, tzinfo=UTC),
                created_at=created_at,
                updated_at=created_at,
            )
            session.add_all([failed, queued, running])
            await session.flush()
            return failed.id, queued.id, running.id

    failed_id, queued_id, running_id = asyncio.run(seed_tasks())
    failed_page_response = client.get(
        f"{api_prefix}/processing-tasks",
        headers=identity.owner_headers(),
        params={
            "project_id": str(identity.project_a_id),
            "task_type": "summarize",
            "status": "failed",
        },
    )
    failed_page = assert_success(failed_page_response)
    assert [item["id"] for item in failed_page["items"]] == [str(failed_id)]
    assert failed_page["items"][0]["can_retry"] is True
    assert failed_page["items"][0]["can_cancel"] is False
    assert failed_page["items"][0]["error_code"] == "TASK_FAILED"
    assert failed_page["items"][0]["error_summary"] == "Task failed (TASK_FAILED)."
    assert raw_vendor_error not in failed_page_response.text
    assert "vendor-secret-token" not in failed_page_response.text

    first = assert_success(
        client.get(
            f"{api_prefix}/processing-tasks",
            headers=identity.owner_headers(),
            params={"limit": 2},
        )
    )
    second = assert_success(
        client.get(
            f"{api_prefix}/processing-tasks",
            headers=identity.owner_headers(),
            params={"limit": 2, "cursor": first["next_cursor"]},
        )
    )
    task_ids = [item["id"] for item in first["items"] + second["items"]]
    assert len(task_ids) == len(set(task_ids)) == 3

    retried = assert_success(
        client.post(
            f"{api_prefix}/processing-tasks/{failed_id}/retry",
            headers=identity.owner_headers(),
        ),
        202,
    )
    assert retried["status"] == "queued"
    retried_replay = assert_success(
        client.post(
            f"{api_prefix}/processing-tasks/{failed_id}/retry",
            headers=identity.owner_headers(),
        ),
        202,
    )
    assert retried_replay["id"] == str(failed_id)
    assert retried_replay["status"] == "queued"
    cancelled = assert_success(
        client.post(
            f"{api_prefix}/processing-tasks/{queued_id}/cancel",
            headers=identity.owner_headers(),
        ),
        202,
    )
    assert cancelled["status"] == "cancelled"
    cancelled_replay = assert_success(
        client.post(
            f"{api_prefix}/processing-tasks/{queued_id}/cancel",
            headers=identity.owner_headers(),
        ),
        202,
    )
    assert cancelled_replay["status"] == "cancelled"
    assert_error(
        client.post(
            f"{api_prefix}/processing-tasks/{running_id}/cancel",
            headers=identity.owner_headers(),
        ),
        409,
        "INVALID_STATE_TRANSITION",
    )
