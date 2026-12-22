from __future__ import annotations

import asyncio
import json
from typing import Any
from uuid import UUID, uuid4

import httpx
import pytest
import sqlalchemy as sa
from fastapi import FastAPI

from app.core.config import Settings
from app.models.analysis import AnalysisCandidate, MeetingAnalysis
from app.models.audit import AuditEvent
from app.models.knowledge import KnowledgeChunkIndex
from app.workers.analysis import MeetingAnalysisWorker
from tests.conftest import Identity
from tests.helpers import assert_error, assert_success
from tests.test_meeting_analysis import (
    FakeAnalysisGateway,
    _analysis_settings,
    _complete_transcript,
    _create_job,
    _upload_audio,
    _valid_payload,
)


def _complete_analysis(
    client: httpx.Client,
    app: FastAPI,
    settings: Settings,
    *,
    api_prefix: str,
    identity: Identity,
    meeting_id: str,
    key: str,
) -> dict[str, Any]:
    upload = _upload_audio(
        client,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=meeting_id,
        key=key,
    )
    segment_ids = asyncio.run(_complete_transcript(app, upload))
    _create_job(
        client,
        app,
        settings,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=meeting_id,
    )
    worker = MeetingAnalysisWorker(
        database=app.state.database,
        gateway=FakeAnalysisGateway(
            json.dumps(_valid_payload(segment_ids), ensure_ascii=False)
        ),
        settings=_analysis_settings(settings),
    )
    assert asyncio.run(worker.run_once()) is True
    return assert_success(
        client.get(
            f"{api_prefix}/meetings/{meeting_id}/analysis",
            headers=identity.owner_headers(),
        )
    )


@pytest.fixture
def completed_analysis(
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
        key=f"candidate-analysis-{uuid4()}",
    )


def test_worker_writes_independent_candidate_rows_and_query_uses_them(
    client: httpx.Client,
    app: FastAPI,
    api_prefix: str,
    identity: Identity,
    completed_analysis: dict[str, Any],
) -> None:
    analysis_id = UUID(completed_analysis["key_points"][0]["analysis_id"])

    async def load_rows() -> tuple[MeetingAnalysis, list[AnalysisCandidate]]:
        async with app.state.database.session() as session:
            analysis = await session.get(MeetingAnalysis, analysis_id)
            assert analysis is not None
            rows = list(
                (
                    await session.scalars(
                        sa.select(AnalysisCandidate)
                        .where(AnalysisCandidate.analysis_id == analysis_id)
                        .order_by(
                            AnalysisCandidate.category,
                            AnalysisCandidate.position,
                        )
                    )
                ).all()
            )
            return analysis, rows

    analysis, rows = asyncio.run(load_rows())
    expected = {
        item["candidate_id"]
        for field in (analysis.key_points, analysis.decisions, analysis.action_items)
        for item in field
    }
    assert len(rows) == 3
    assert {str(row.id) for row in rows} == expected
    assert {row.category.value for row in rows} == {
        "key_point",
        "decision",
        "action_item",
    }
    assert all(row.original_title == row.title for row in rows)
    assert all(row.original_content == row.content for row in rows)
    assert all(row.review_status.value == "needs_review" for row in rows)
    assert all(row.row_version == 1 for row in rows)

    candidate = completed_analysis["key_points"][0]
    assert candidate["version"] == 1
    assert candidate["review_status"] == "needs_review"
    assert candidate["item_id"] == candidate["candidate_id"] == candidate["id"]
    # The old response aliases remain available even though their authority is the new table.
    assert candidate["text"] == candidate["content"]
    assert_success(
        client.get(
            f"{api_prefix}/analysis-jobs/{completed_analysis['job_id']}",
            headers=identity.owner_headers(),
        )
    )


def test_edit_preserves_sources_and_rejects_system_read_only_fields(
    client: httpx.Client,
    app: FastAPI,
    api_prefix: str,
    identity: Identity,
    completed_analysis: dict[str, Any],
) -> None:
    candidate = completed_analysis["action_items"][0]
    candidate_id = candidate["candidate_id"]
    original_sources = candidate["source_segment_ids"]
    original_confidence = candidate["confidence"]
    original_title = candidate["original_title"]

    edited = assert_success(
        client.patch(
            f"{api_prefix}/analysis-candidates/{candidate_id}",
            headers=identity.owner_headers(),
            json={
                "expected_version": candidate["version"],
                "title": "人工调整后的待办",
                "content": "只修改允许人工编辑的业务字段",
                "owner": None,
                "due_at": "2026-08-10T18:00:00+08:00",
            },
        )
    )
    assert edited["version"] == candidate["version"] + 1
    assert edited["source_segment_ids"] == original_sources
    assert edited["confidence"] == original_confidence
    assert edited["original_title"] == original_title
    assert edited["idempotent_replay"] is False

    for read_only_payload in (
        {"confidence": 0.1},
        {"source_segment_ids": [str(uuid4())]},
    ):
        error = assert_error(
            client.patch(
                f"{api_prefix}/analysis-candidates/{candidate_id}",
                headers=identity.owner_headers(),
                json={
                    "expected_version": edited["version"],
                    "title": "不得落库的修改",
                    **read_only_payload,
                },
            ),
            422,
            "VALIDATION_ERROR",
        )
        assert error["details"]

    refreshed = assert_success(
        client.get(
            f"{api_prefix}/analysis-jobs/{completed_analysis['job_id']}",
            headers=identity.owner_headers(),
        )
    )["action_items"][0]
    assert refreshed["title"] == "人工调整后的待办"
    assert refreshed["source_segment_ids"] == original_sources
    assert refreshed["confidence"] == original_confidence
    assert refreshed["version"] == edited["version"]


def test_confirm_and_reject_are_idempotent_without_version_increment(
    client: httpx.Client,
    app: FastAPI,
    api_prefix: str,
    identity: Identity,
    completed_analysis: dict[str, Any],
) -> None:
    confirm_candidate = completed_analysis["key_points"][0]
    confirmed = assert_success(
        client.post(
            f"{api_prefix}/analysis-candidates/{confirm_candidate['id']}/confirm",
            headers=identity.owner_headers(),
            json={"expected_version": confirm_candidate["version"]},
        )
    )
    confirmed_replay = assert_success(
        client.post(
            f"{api_prefix}/analysis-candidates/{confirm_candidate['id']}/confirm",
            headers=identity.owner_headers(),
            json={"expected_version": confirm_candidate["version"]},
        )
    )
    assert confirmed["review_status"] == "approved"
    assert confirmed["version"] == confirm_candidate["version"] + 1
    assert confirmed["idempotent_replay"] is False
    assert confirmed_replay["idempotent_replay"] is True
    assert confirmed_replay["version"] == confirmed["version"]

    reject_candidate = completed_analysis["decisions"][0]
    rejected = assert_success(
        client.post(
            f"{api_prefix}/analysis-candidates/{reject_candidate['id']}/reject",
            headers=identity.owner_headers(),
            json={"expected_version": reject_candidate["version"]},
        )
    )
    rejected_replay = assert_success(
        client.post(
            f"{api_prefix}/analysis-candidates/{reject_candidate['id']}/reject",
            headers=identity.owner_headers(),
            json={"expected_version": reject_candidate["version"]},
        )
    )
    assert rejected["review_status"] == "rejected"
    assert rejected["version"] == reject_candidate["version"] + 1
    assert rejected_replay["idempotent_replay"] is True
    assert rejected_replay["version"] == rejected["version"]

    async def knowledge_count() -> int:
        async with app.state.database.session() as session:
            return int(
                await session.scalar(
                    sa.select(sa.func.count()).select_from(KnowledgeChunkIndex)
                )
                or 0
            )

    assert asyncio.run(knowledge_count()) == 0


def test_illegal_transitions_and_terminal_edits_are_blocked(
    client: httpx.Client,
    api_prefix: str,
    identity: Identity,
    completed_analysis: dict[str, Any],
) -> None:
    approved_source = completed_analysis["key_points"][0]
    approved = assert_success(
        client.post(
            f"{api_prefix}/analysis-candidates/{approved_source['id']}/confirm",
            headers=identity.owner_headers(),
            json={"expected_version": approved_source["version"]},
        )
    )
    error = assert_error(
        client.post(
            f"{api_prefix}/analysis-candidates/{approved['id']}/reject",
            headers=identity.owner_headers(),
            json={"expected_version": approved["version"]},
        ),
        409,
        "INVALID_STATE_TRANSITION",
    )
    assert error["details"] == {
        "candidate_id": approved["id"],
        "current_status": "approved",
        "target_status": "rejected",
    }
    assert_error(
        client.patch(
            f"{api_prefix}/analysis-candidates/{approved['id']}",
            headers=identity.owner_headers(),
            json={"expected_version": approved["version"], "title": "禁止编辑"},
        ),
        409,
        "CANDIDATE_NOT_EDITABLE",
    )

    rejected_source = completed_analysis["decisions"][0]
    rejected = assert_success(
        client.post(
            f"{api_prefix}/analysis-candidates/{rejected_source['id']}/reject",
            headers=identity.owner_headers(),
            json={"expected_version": rejected_source["version"]},
        )
    )
    assert_error(
        client.post(
            f"{api_prefix}/analysis-candidates/{rejected['id']}/confirm",
            headers=identity.owner_headers(),
            json={"expected_version": rejected["version"]},
        ),
        409,
        "INVALID_STATE_TRANSITION",
    )


def test_stale_edit_and_review_return_redacted_version_conflict(
    client: httpx.Client,
    api_prefix: str,
    identity: Identity,
    completed_analysis: dict[str, Any],
) -> None:
    source = completed_analysis["action_items"][0]
    edited = assert_success(
        client.patch(
            f"{api_prefix}/analysis-candidates/{source['id']}",
            headers=identity.owner_headers(),
            json={"expected_version": source["version"], "owner": "新负责人"},
        )
    )
    for method, suffix, payload in (
        (client.patch, "", {"expected_version": source["version"], "title": "旧写入"}),
        (client.post, "/confirm", {"expected_version": source["version"]}),
        (client.post, "/reject", {"expected_version": source["version"]}),
    ):
        error = assert_error(
            method(
                f"{api_prefix}/analysis-candidates/{source['id']}{suffix}",
                headers=identity.owner_headers(),
                json=payload,
            ),
            409,
            "VERSION_CONFLICT",
        )
        assert error["details"] == {
            "candidate_id": source["id"],
            "expected_version": source["version"],
            "current_version": edited["version"],
        }
        serialized = json.dumps(error, ensure_ascii=False)
        assert source["title"] not in serialized
        assert source["content"] not in serialized


def test_candidate_access_is_isolated_by_vault_and_candidate_id(
    client: httpx.Client,
    app: FastAPI,
    settings: Settings,
    api_prefix: str,
    identity: Identity,
    completed_analysis: dict[str, Any],
) -> None:
    second_meeting = assert_success(
        client.post(
            f"{api_prefix}/meetings",
            headers=identity.owner_headers(),
            json={
                "project_id": str(identity.project_b_id),
                "source_type": "meeting",
                "started_at": "2026-08-02T09:00:00+08:00",
                "ended_at": "2026-08-02T10:00:00+08:00",
                "source_timezone": "Asia/Shanghai",
                "classification": "L2",
                "capture_device_id": "candidate-isolation-recorder",
                "client_version": "1.2.3",
                "participants": [],
            },
        ),
        201,
    )
    second = _complete_analysis(
        client,
        app,
        settings,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=second_meeting["id"],
        key=f"candidate-isolation-{uuid4()}",
    )
    first_candidate = completed_analysis["key_points"][0]
    second_candidate = second["key_points"][0]
    assert first_candidate["id"] != second_candidate["id"]
    assert first_candidate["analysis_id"] != second_candidate["analysis_id"]

    assert_success(
        client.patch(
            f"{api_prefix}/analysis-candidates/{first_candidate['id']}",
            headers=identity.owner_headers(),
            json={"expected_version": first_candidate["version"], "title": "仅会议一"},
        )
    )
    second_after = assert_success(
        client.get(
            f"{api_prefix}/meetings/{second_meeting['id']}/analysis",
            headers=identity.owner_headers(),
        )
    )["key_points"][0]
    assert second_after["title"] == second_candidate["title"]
    assert second_after["version"] == second_candidate["version"]

    foreign_headers = identity.owner_headers()
    foreign_headers["X-Vault-ID"] = str(uuid4())
    assert_error(
        client.post(
            f"{api_prefix}/analysis-candidates/{first_candidate['id']}/confirm",
            headers=foreign_headers,
            json={"expected_version": first_candidate["version"] + 1},
        ),
        404,
        "RESOURCE_NOT_FOUND",
    )
    assert_error(
        client.post(
            f"{api_prefix}/analysis-candidates/{second_candidate['id']}/confirm",
            headers=identity.project_member_headers(identity.project_a_id),
            json={"expected_version": second_candidate["version"]},
        ),
        403,
        "PERMISSION_DENIED",
    )


def test_review_audit_contains_only_non_content_metadata(
    client: httpx.Client,
    app: FastAPI,
    api_prefix: str,
    identity: Identity,
    completed_analysis: dict[str, Any],
) -> None:
    candidate = completed_analysis["action_items"][0]
    sensitive_marker = "SENSITIVE-CANDIDATE-BUSINESS-TEXT"
    edited = assert_success(
        client.patch(
            f"{api_prefix}/analysis-candidates/{candidate['id']}",
            headers=identity.owner_headers(request_id="candidate-audit-edit"),
            json={
                "expected_version": candidate["version"],
                "content": sensitive_marker,
            },
        )
    )
    assert_success(
        client.post(
            f"{api_prefix}/analysis-candidates/{candidate['id']}/confirm",
            headers=identity.owner_headers(request_id="candidate-audit-confirm"),
            json={"expected_version": edited["version"]},
        )
    )

    async def load_events() -> list[AuditEvent]:
        async with app.state.database.session() as session:
            return list(
                (
                    await session.scalars(
                        sa.select(AuditEvent)
                        .where(
                            AuditEvent.resource_type == "analysis_candidate",
                            AuditEvent.resource_id == UUID(candidate["id"]),
                        )
                        .order_by(AuditEvent.occurred_at)
                    )
                ).all()
            )

    events = asyncio.run(load_events())
    assert [event.action for event in events] == ["edit", "confirm"]
    for event in events:
        assert event.actor_id == identity.owner_id
        assert event.resource_id == UUID(candidate["id"])
        assert event.outcome == "success"
        assert set(event.event_metadata) == {
            "changed_fields",
            "before_version",
            "after_version",
            "review_status",
        }
        assert event.details_ciphertext_ref is None
        assert event.details_ciphertext_sha256 is None
        serialized = json.dumps(event.event_metadata, ensure_ascii=False)
        assert sensitive_marker not in serialized
        assert candidate["title"] not in serialized
        assert candidate["content"] not in serialized
