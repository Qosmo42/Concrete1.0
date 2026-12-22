from __future__ import annotations

import asyncio
import hashlib
import json
from datetime import UTC, datetime
from typing import Any
from uuid import UUID, uuid4

import httpx
import pytest
import sqlalchemy as sa
from fastapi import FastAPI
from pydantic import SecretStr, ValidationError

from app.api.dependencies import get_model_gateway, get_runtime_settings
from app.core.config import Settings
from app.models.analysis import AnalysisCandidate
from app.models.audit import AuditEvent
from app.models.enums import (
    AnalysisCandidateReviewStatus,
    Classification,
    TaskStatus,
    TaskType,
)
from app.models.knowledge import KnowledgeChunkIndex, KnowledgeObject
from app.models.meeting import Meeting
from app.models.processing import ProcessingTask
from app.schemas.common import SourceLocator
from app.schemas.knowledge import QACitation
from app.services.knowledge_canonical import (
    LOCAL_LEXICAL_INDEX_MODEL,
    canonicalize_knowledge_object,
    knowledge_object_content_hash,
)
from app.services.model_gateway import AnswerOutput, EmbeddingOutput, ModelGatewayError
from app.workers.embedding import EmbeddingWorker
from tests.conftest import Identity
from tests.helpers import assert_error, assert_success
from tests.test_analysis_candidates import _complete_analysis


@pytest.fixture
def completed_analysis_d6(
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
        key=f"knowledge-object-analysis-{uuid4()}",
    )


def _approve(
    client: httpx.Client,
    *,
    api_prefix: str,
    identity: Identity,
    candidate: dict[str, Any],
) -> dict[str, Any]:
    return assert_success(
        client.post(
            f"{api_prefix}/analysis-candidates/{candidate['id']}/confirm",
            headers=identity.owner_headers(),
            json={"expected_version": candidate["version"]},
        )
    )


def _publish(
    client: httpx.Client,
    *,
    api_prefix: str,
    identity: Identity,
    candidate_id: str,
    idempotency_key: str,
) -> dict[str, Any]:
    return assert_success(
        client.post(
            f"{api_prefix}/analysis-candidates/{candidate_id}/publish",
            headers={
                **identity.owner_headers(),
                "Idempotency-Key": idempotency_key,
            },
        )
    )


class RecordingEmbeddingGateway:
    def __init__(self, *, dimensions: int, model: str = "embed-test-1536") -> None:
        self.dimensions = dimensions
        self.model = model
        self.calls: list[tuple[str, int | None]] = []

    async def embed(
        self,
        text: str,
        *,
        dimensions: int | None = None,
    ) -> EmbeddingOutput:
        self.calls.append((text, dimensions))
        return EmbeddingOutput(
            vector=[1.0] + [0.0] * (self.dimensions - 1),
            model=self.model,
            request_id="embedding-request-test",
            duration_ms=11,
        )


class RecordingD7Gateway(RecordingEmbeddingGateway):
    def __init__(self, *, dimensions: int, model: str = "embed-test-1536") -> None:
        super().__init__(dimensions=dimensions, model=model)
        self.answer_calls: list[tuple[str, list[str]]] = []
        self.answer_model = "qwen-test"

    async def answer(self, *, question: str, contexts: list[str]) -> AnswerOutput:
        self.answer_calls.append((question, list(contexts)))
        return AnswerOutput(
            answer="The reviewed release task is owned by Reviewer A.",
            model=self.answer_model,
        )


class MutatingD7Gateway(RecordingD7Gateway):
    def __init__(self, *, dimensions: int, mutate) -> None:
        super().__init__(dimensions=dimensions)
        self.mutate = mutate

    async def answer(self, *, question: str, contexts: list[str]) -> AnswerOutput:
        output = await super().answer(question=question, contexts=contexts)
        await self.mutate()
        return output


class FailingD7Gateway(RecordingD7Gateway):
    async def answer(self, *, question: str, contexts: list[str]) -> AnswerOutput:
        self.answer_calls.append((question, list(contexts)))
        raise ModelGatewayError(
            code="MODEL_TEMPORARY_UNAVAILABLE",
            safe_message="The answer model is temporarily unavailable.",
            retryable=True,
            request_id="model-failure-request",
        )


def _embedding_settings(settings: Settings, model: str) -> Settings:
    return settings.model_copy(
        update={
            "model_provider": "dashscope",
            "model_base_url": "https://example.invalid/compatible-mode/v1",
            "model_api_key": SecretStr("unit-test-secret"),
            "embedding_model": model,
        }
    )


def test_only_approved_candidates_can_publish(
    client: httpx.Client,
    api_prefix: str,
    identity: Identity,
    completed_analysis_d6: dict[str, Any],
) -> None:
    pending = completed_analysis_d6["key_points"][0]
    assert_error(
        client.post(
            f"{api_prefix}/analysis-candidates/{pending['id']}/publish",
            headers={
                **identity.owner_headers(),
                "Idempotency-Key": "publish-pending-0001",
            },
        ),
        409,
        "CANDIDATE_NOT_APPROVED",
    )

    rejected_candidate = completed_analysis_d6["decisions"][0]
    assert_success(
        client.post(
            f"{api_prefix}/analysis-candidates/{rejected_candidate['id']}/reject",
            headers=identity.owner_headers(),
            json={"expected_version": rejected_candidate["version"]},
        )
    )
    assert_error(
        client.post(
            f"{api_prefix}/analysis-candidates/{rejected_candidate['id']}/publish",
            headers={
                **identity.owner_headers(),
                "Idempotency-Key": "publish-rejected-0001",
            },
        ),
        409,
        "CANDIDATE_NOT_APPROVED",
    )


def test_publish_is_idempotent_copies_reviewed_values_and_isolates_scope(
    client: httpx.Client,
    app: FastAPI,
    api_prefix: str,
    identity: Identity,
    completed_analysis_d6: dict[str, Any],
) -> None:
    candidate = completed_analysis_d6["action_items"][0]
    edited = assert_success(
        client.patch(
            f"{api_prefix}/analysis-candidates/{candidate['id']}",
            headers=identity.owner_headers(),
            json={
                "expected_version": candidate["version"],
                "title": "Reviewed release task",
                "content": "Publish only the reviewed current content.",
                "owner": "Reviewer A",
                "due_at": "2026-08-18T02:00:00Z",
            },
        )
    )
    approved = _approve(
        client,
        api_prefix=api_prefix,
        identity=identity,
        candidate=edited,
    )
    published = _publish(
        client,
        api_prefix=api_prefix,
        identity=identity,
        candidate_id=approved["id"],
        idempotency_key="publish-reviewed-0001",
    )
    replay = _publish(
        client,
        api_prefix=api_prefix,
        identity=identity,
        candidate_id=approved["id"],
        idempotency_key="publish-reviewed-0002",
    )

    assert published["idempotent_replay"] is False
    assert replay["idempotent_replay"] is True
    assert replay["id"] == published["id"]
    assert published["title"] == approved["title"]
    assert published["content"] == approved["content"]
    assert published["owner"] == approved["owner"]
    assert published["due_at"] == approved["due_at"]
    assert published["source_segment_ids"] == approved["source_segment_ids"]
    assert published["source_candidate_version"] == approved["version"]
    assert published["version"] == 1
    assert published["index_status"] == "queued"
    assert published["index_task_id"]
    assert published["source_locator"]["candidate_id"] == approved["id"]
    assert published["source_locator"]["meeting_id"] == completed_analysis_d6["meeting_id"]
    assert published["source_locator"]["segment_id"] in approved["source_segment_ids"]

    listed = assert_success(
        client.get(
            f"{api_prefix}/meetings/{completed_analysis_d6['meeting_id']}/knowledge-objects",
            headers=identity.owner_headers(),
        )
    )
    assert [item["id"] for item in listed] == [published["id"]]
    fetched = assert_success(
        client.get(
            f"{api_prefix}/knowledge-objects/{published['id']}",
            headers=identity.owner_headers(),
        )
    )
    assert fetched["id"] == published["id"]

    other_vault_headers = identity.owner_headers()
    other_vault_headers["X-Vault-ID"] = str(uuid4())
    assert_error(
        client.get(
            f"{api_prefix}/knowledge-objects/{published['id']}",
            headers=other_vault_headers,
        ),
        404,
        "RESOURCE_NOT_FOUND",
    )
    assert_error(
        client.get(
            f"{api_prefix}/meetings/{completed_analysis_d6['meeting_id']}/knowledge-objects",
            headers=identity.project_member_headers(identity.project_b_id),
        ),
        404,
        "RESOURCE_NOT_FOUND",
    )

    async def inspect_database() -> tuple[int, int, list[AuditEvent]]:
        async with app.state.database.session() as session:
            object_count = await session.scalar(sa.select(sa.func.count(KnowledgeObject.id)))
            task_count = await session.scalar(
                sa.select(sa.func.count(ProcessingTask.id)).where(
                    ProcessingTask.task_type == TaskType.EMBED
                )
            )
            audits = list(
                (
                    await session.scalars(
                        sa.select(AuditEvent).where(
                            AuditEvent.event_type.like("knowledge_object.%")
                        )
                    )
                ).all()
            )
            return int(object_count or 0), int(task_count or 0), audits

    object_count, task_count, audits = asyncio.run(inspect_database())
    assert object_count == 1
    assert task_count == 1
    assert [item.event_type for item in audits] == [
        "knowledge_object.published",
        "knowledge_object.published",
    ]
    serialized_audit = json.dumps(
        [item.event_metadata for item in audits],
        ensure_ascii=False,
        sort_keys=True,
    )
    assert approved["title"] not in serialized_audit
    assert approved["content"] not in serialized_audit


def test_embedding_worker_is_deterministic_idempotent_and_invalidates_old_version(
    client: httpx.Client,
    app: FastAPI,
    settings: Settings,
    api_prefix: str,
    identity: Identity,
    completed_analysis_d6: dict[str, Any],
) -> None:
    approved = _approve(
        client,
        api_prefix=api_prefix,
        identity=identity,
        candidate=completed_analysis_d6["key_points"][0],
    )
    published = _publish(
        client,
        api_prefix=api_prefix,
        identity=identity,
        candidate_id=approved["id"],
        idempotency_key="publish-embedding-0001",
    )
    gateway = RecordingEmbeddingGateway(dimensions=settings.vector_dimensions)
    worker = EmbeddingWorker(
        database=app.state.database,
        gateway=gateway,
        settings=_embedding_settings(settings, gateway.model),
    )
    assert asyncio.run(worker.run_once()) is True
    assert len(gateway.calls) == 1
    normalized_text, requested_dimensions = gateway.calls[0]
    assert requested_dimensions == settings.vector_dimensions
    assert normalized_text == canonicalize_knowledge_object(
        object_type=published["object_type"],
        title=published["title"],
        content=published["content"],
        owner=published["owner"],
        due_at=datetime.fromisoformat(published["due_at"].replace("Z", "+00:00"))
        if published["due_at"]
        else None,
    )

    async def inspect_index() -> tuple[KnowledgeObject, ProcessingTask, list[KnowledgeChunkIndex]]:
        async with app.state.database.session() as session:
            knowledge_object = await session.get(KnowledgeObject, UUID(published["id"]))
            assert knowledge_object is not None
            task = await session.get(ProcessingTask, knowledge_object.index_task_id)
            assert task is not None
            indexes = list(
                (
                    await session.scalars(
                        sa.select(KnowledgeChunkIndex)
                        .where(KnowledgeChunkIndex.object_id == knowledge_object.id)
                        .order_by(KnowledgeChunkIndex.object_version)
                    )
                ).all()
            )
            return knowledge_object, task, indexes

    knowledge_object, task, indexes = asyncio.run(inspect_index())
    assert knowledge_object.index_status.value == "indexed"
    assert task.status == TaskStatus.SUCCEEDED
    assert len(indexes) == 1
    first_index = indexes[0]
    assert first_index.object_id == knowledge_object.id
    assert first_index.object_version == knowledge_object.row_version == 1
    assert first_index.source_content_hash == knowledge_object_content_hash(normalized_text)
    assert first_index.embedding_model == gateway.model
    assert first_index.embedding_dimensions == settings.vector_dimensions
    assert first_index.source_locator == {
        "meeting_id": str(knowledge_object.meeting_id),
        "candidate_id": str(knowledge_object.source_candidate_id),
        "segment_id": published["source_locator"]["segment_id"],
    }
    assert first_index.index_metadata["source_segment_ids"] == published[
        "source_segment_ids"
    ]

    async def replay_same_task() -> None:
        async with app.state.database.transaction() as session:
            current = await session.get(KnowledgeObject, knowledge_object.id)
            current_task = await session.get(ProcessingTask, task.id)
            assert current is not None and current_task is not None
            current.index_status = "queued"
            current_task.status = TaskStatus.QUEUED
            current_task.progress = 0
            current_task.finished_at = None
            current_task.available_at = datetime.now(UTC)

    asyncio.run(replay_same_task())
    assert asyncio.run(worker.run_once()) is True
    assert len(gateway.calls) == 1

    reindex = assert_success(
        client.post(
            f"{api_prefix}/knowledge-objects/{published['id']}/reindex",
            headers={
                **identity.owner_headers(),
                "Idempotency-Key": "reindex-forced-0001",
            },
            json={"expected_version": 1, "force": True},
        )
    )
    assert reindex["version"] == 2
    assert reindex["index_status"] == "queued"
    reindex_replay = assert_success(
        client.post(
            f"{api_prefix}/knowledge-objects/{published['id']}/reindex",
            headers={
                **identity.owner_headers(),
                "Idempotency-Key": "reindex-forced-0001",
            },
            json={"expected_version": 1, "force": True},
        )
    )
    assert reindex_replay["idempotent_replay"] is True
    assert reindex_replay["version"] == 2
    assert reindex_replay["index_task_id"] == reindex["index_task_id"]
    assert asyncio.run(worker.run_once()) is True
    assert len(gateway.calls) == 2

    _, latest_task, latest_indexes = asyncio.run(inspect_index())
    assert latest_task.status == TaskStatus.SUCCEEDED
    assert [item.object_version for item in latest_indexes] == [1, 2]
    assert latest_indexes[0].is_active is False
    assert latest_indexes[0].valid_to is not None
    assert latest_indexes[1].is_active is True
    assert latest_indexes[1].valid_to is None

    search_payload = {
        "query": "reviewed knowledge search",
        "project_id": str(identity.project_a_id),
        "top_k": 10,
        "query_embedding": [1.0] + [0.0] * (settings.vector_dimensions - 1),
        "embedding_model": gateway.model,
        "provider_policy": "private_only",
        "filters": {
            "meeting_ids": [completed_analysis_d6["meeting_id"]],
            "object_types": [published["object_type"]],
        },
        "authorization_decision_id": str(uuid4()),
    }
    hits = assert_success(
        client.post(
            f"{api_prefix}/search",
            headers=identity.owner_headers(),
            json=search_payload,
        )
    )["hits"]
    assert len(hits) == 1
    assert hits[0]["object_id"] == published["id"]
    assert hits[0]["object_version"] == 2
    assert hits[0]["source_locator"] == latest_indexes[1].source_locator
    assert hits[0]["knowledge_object"]["id"] == published["id"]
    assert hits[0]["knowledge_object"]["version"] == 2

    isolated_hits = assert_success(
        client.post(
            f"{api_prefix}/search",
            headers=identity.project_member_headers(identity.project_b_id),
            json={**search_payload, "project_id": str(identity.project_b_id)},
        )
    )["hits"]
    assert isolated_hits == []


def test_local_lexical_index_search_and_qa_do_not_call_embedding(
    client: httpx.Client,
    app: FastAPI,
    settings: Settings,
    api_prefix: str,
    identity: Identity,
    completed_analysis_d6: dict[str, Any],
) -> None:
    lexical_settings = settings.model_copy(
        update={
            "local_lexical_retrieval_enabled": True,
            "embedding_provider": "disabled",
            "embedding_model": None,
            "qa_lexical_min_similarity": 0.15,
        }
    )
    app.state.settings = lexical_settings
    candidate = completed_analysis_d6["action_items"][0]
    edited = assert_success(
        client.patch(
            f"{api_prefix}/analysis-candidates/{candidate['id']}",
            headers=identity.owner_headers(),
            json={
                "expected_version": candidate["version"],
                "title": "小米检索验收",
                "content": "小米检索验收由评审员甲负责，计划在本周五完成。",
                "owner": "评审员甲",
            },
        )
    )
    approved = _approve(
        client,
        api_prefix=api_prefix,
        identity=identity,
        candidate=edited,
    )
    published = _publish(
        client,
        api_prefix=api_prefix,
        identity=identity,
        candidate_id=approved["id"],
        idempotency_key="publish-local-lexical-0001",
    )
    assert published["index_status"] == "queued"

    gateway = RecordingD7Gateway(dimensions=settings.vector_dimensions)
    worker = EmbeddingWorker(
        database=app.state.database,
        gateway=gateway,
        settings=lexical_settings,
    )
    assert asyncio.run(worker.run_once()) is True
    assert gateway.calls == []

    async def inspect_index() -> tuple[KnowledgeObject, KnowledgeChunkIndex]:
        async with app.state.database.session() as session:
            knowledge_object = await session.get(KnowledgeObject, UUID(published["id"]))
            assert knowledge_object is not None
            index = await session.scalar(
                sa.select(KnowledgeChunkIndex).where(
                    KnowledgeChunkIndex.object_id == knowledge_object.id,
                    KnowledgeChunkIndex.is_active.is_(True),
                )
            )
            assert index is not None
            return knowledge_object, index

    knowledge_object, index = asyncio.run(inspect_index())
    assert knowledge_object.index_status == "indexed"
    assert knowledge_object.embedding_model == LOCAL_LEXICAL_INDEX_MODEL
    assert index.embedding is None
    assert index.embedding_model == LOCAL_LEXICAL_INDEX_MODEL
    assert index.index_metadata["retrieval_mode"] == "lexical"
    assert index.source_locator == published["source_locator"]

    search_payload = {
        "query": "谁负责小米检索验收？",
        "project_id": str(identity.project_a_id),
        "top_k": 5,
        "provider_policy": "private_only",
        "filters": {"classification_max": "L2"},
        "authorization_decision_id": str(uuid4()),
    }
    search = assert_success(
        client.post(
            f"{api_prefix}/search",
            headers=identity.owner_headers(),
            json=search_payload,
        )
    )
    assert search["retrieval_mode"] == "lexical"
    assert len(search["hits"]) == 1
    assert search["hits"][0]["object_id"] == published["id"]
    assert search["hits"][0]["source_locator"] == published["source_locator"]

    isolated = assert_success(
        client.post(
            f"{api_prefix}/search",
            headers=identity.project_member_headers(identity.project_b_id),
            json={**search_payload, "project_id": str(identity.project_b_id)},
        )
    )
    assert isolated["hits"] == []

    app.dependency_overrides[get_model_gateway] = lambda: gateway
    try:
        answer = assert_success(
            client.post(
                f"{api_prefix}/qa",
                headers=identity.owner_headers(),
                json={
                    "question": search_payload["query"],
                    "project_id": str(identity.project_a_id),
                    "provider_policy": "allow_approved_third_party",
                    "top_k": 5,
                    "filters": {"classification_max": "L2"},
                    "authorization_decision_id": str(uuid4()),
                },
            )
        )
        assert answer["mode"] == "model"
        assert answer["insufficient_evidence"] is False
        assert len(answer["citations"]) == 1
        assert answer["citations"][0]["knowledge_object_id"] == published["id"]
        assert len(gateway.answer_calls) == 1
        assert gateway.calls == []
    finally:
        app.dependency_overrides.pop(get_model_gateway, None)


@pytest.mark.parametrize(
    ("configured", "expected_code"),
    [(True, "EMBEDDING_DIMENSION_MISMATCH"), (False, "EMBEDDING_NOT_CONFIGURED")],
)
def test_embedding_failures_are_explicit_and_never_write_fake_vectors(
    client: httpx.Client,
    app: FastAPI,
    settings: Settings,
    api_prefix: str,
    identity: Identity,
    completed_analysis_d6: dict[str, Any],
    configured: bool,
    expected_code: str,
) -> None:
    approved = _approve(
        client,
        api_prefix=api_prefix,
        identity=identity,
        candidate=completed_analysis_d6["key_points"][0],
    )
    published = _publish(
        client,
        api_prefix=api_prefix,
        identity=identity,
        candidate_id=approved["id"],
        idempotency_key=f"publish-failure-{configured}",
    )
    if configured:
        gateway = RecordingEmbeddingGateway(
            dimensions=settings.vector_dimensions - 1,
            model="wrong-dimension-model",
        )
        worker_settings = _embedding_settings(settings, gateway.model)
    else:
        gateway = RecordingEmbeddingGateway(dimensions=settings.vector_dimensions)
        worker_settings = settings
    worker = EmbeddingWorker(
        database=app.state.database,
        gateway=gateway,
        settings=worker_settings,
    )
    assert asyncio.run(worker.run_once()) is True

    async def inspect_failure() -> tuple[KnowledgeObject, ProcessingTask, int]:
        async with app.state.database.session() as session:
            knowledge_object = await session.get(KnowledgeObject, UUID(published["id"]))
            assert knowledge_object is not None
            task = await session.get(ProcessingTask, knowledge_object.index_task_id)
            assert task is not None
            index_count = await session.scalar(
                sa.select(sa.func.count(KnowledgeChunkIndex.id)).where(
                    KnowledgeChunkIndex.object_id == knowledge_object.id
                )
            )
            return knowledge_object, task, int(index_count or 0)

    knowledge_object, task, index_count = asyncio.run(inspect_failure())
    assert knowledge_object.index_status.value == "failed"
    assert knowledge_object.index_error_code == expected_code
    assert task.status == TaskStatus.FAILED
    assert task.error_code == expected_code
    assert index_count == 0
    if configured:
        assert len(gateway.calls) == 1
        assert task.error_details == {
            "expected_dimensions": settings.vector_dimensions,
            "actual_dimensions": settings.vector_dimensions - 1,
            "model": task.error_details["model"],
        }
        assert str(task.error_details["model"]).startswith("sha256:")
        assert gateway.model not in json.dumps(task.error_details)
    else:
        assert gateway.calls == []

    first_retry = assert_success(
        client.post(
            f"{api_prefix}/knowledge-objects/{published['id']}/reindex",
            headers={
                **identity.owner_headers(),
                "Idempotency-Key": "retry-failed-index-0001",
            },
            json={"expected_version": 1},
        )
    )
    replay_retry = assert_success(
        client.post(
            f"{api_prefix}/knowledge-objects/{published['id']}/reindex",
            headers={
                **identity.owner_headers(),
                "Idempotency-Key": "retry-failed-index-0001",
            },
            json={"expected_version": 1},
        )
    )
    assert first_retry["index_status"] == "queued"
    assert first_retry["idempotent_replay"] is False
    assert replay_retry["idempotent_replay"] is True
    assert replay_retry["index_task_id"] == first_retry["index_task_id"]


def test_canonical_text_and_source_locator_are_strict_and_cross_platform() -> None:
    due_at = datetime(2026, 8, 4, 9, 30, tzinfo=UTC)
    windows = canonicalize_knowledge_object(
        object_type="decision",
        title="中文标题\r\n第二行",
        content="第一段\r\n第二段\r末尾",
        owner=None,
        due_at=due_at,
    )
    unix = canonicalize_knowledge_object(
        object_type="decision",
        title="中文标题\n第二行",
        content="第一段\n第二段\n末尾",
        owner=None,
        due_at=due_at,
    )
    assert windows == unix
    assert knowledge_object_content_hash(windows) == knowledge_object_content_hash(unix)
    assert json.loads(windows) == {
        "schema_version": "knowledge-object-index-v1",
        "object_type": "decision",
        "title": "中文标题\n第二行",
        "content": "第一段\n第二段\n末尾",
        "owner": None,
        "due_at": "2026-08-04T09:30:00.000000Z",
    }

    meeting_id, candidate_id, segment_id = uuid4(), uuid4(), uuid4()
    locator = SourceLocator.model_validate(
        {
            "meeting_id": str(meeting_id),
            "candidate_id": str(candidate_id),
            "segment_id": str(segment_id),
        }
    )
    assert locator.meeting_id == meeting_id
    assert locator.candidate_id == candidate_id
    assert locator.segment_id == segment_id
    with pytest.raises(ValidationError):
        SourceLocator.model_validate(
            {"meeting_id": str(meeting_id), "transcript_text": "forbidden"}
        )
    with pytest.raises(ValidationError):
        QACitation.model_validate(
            {
                "knowledge_index_id": str(uuid4()),
                "knowledge_object_id": str(uuid4()),
                "meeting_id": str(meeting_id),
                "candidate_id": str(candidate_id),
                "segment_id": str(segment_id),
                "similarity": 0.9,
                "source_ref": "knowledge-object:test",
                "source_locator": {
                    "meeting_id": str(uuid4()),
                    "candidate_id": str(candidate_id),
                    "segment_id": str(segment_id),
                },
                "source_content_hash": "a" * 64,
            }
        )


def test_embedding_authorization_is_rechecked_before_the_model_call(
    client: httpx.Client,
    app: FastAPI,
    settings: Settings,
    api_prefix: str,
    identity: Identity,
    completed_analysis_d6: dict[str, Any],
) -> None:
    approved = _approve(
        client,
        api_prefix=api_prefix,
        identity=identity,
        candidate=completed_analysis_d6["key_points"][0],
    )
    published = _publish(
        client,
        api_prefix=api_prefix,
        identity=identity,
        candidate_id=approved["id"],
        idempotency_key="publish-auth-recheck-0001",
    )

    async def revoke_candidate() -> None:
        async with app.state.database.transaction() as session:
            candidate = await session.get(AnalysisCandidate, UUID(approved["id"]))
            assert candidate is not None
            candidate.review_status = AnalysisCandidateReviewStatus.REJECTED

    asyncio.run(revoke_candidate())
    gateway = RecordingEmbeddingGateway(dimensions=settings.vector_dimensions)
    worker = EmbeddingWorker(
        database=app.state.database,
        gateway=gateway,
        settings=_embedding_settings(settings, gateway.model),
    )
    assert asyncio.run(worker.run_once()) is True
    assert gateway.calls == []

    async def inspect_denial() -> tuple[str, str | None]:
        async with app.state.database.session() as session:
            knowledge_object = await session.get(KnowledgeObject, UUID(published["id"]))
            assert knowledge_object is not None
            task = await session.get(ProcessingTask, knowledge_object.index_task_id)
            assert task is not None
            return knowledge_object.index_status.value, task.error_code

    assert asyncio.run(inspect_denial()) == (
        "failed",
        "AUTHORIZATION_RECHECK_REQUIRED",
    )


def test_d7_qa_uses_only_retrieved_formal_knowledge_and_real_citations(
    client: httpx.Client,
    app: FastAPI,
    settings: Settings,
    api_prefix: str,
    identity: Identity,
    completed_analysis_d6: dict[str, Any],
) -> None:
    candidate = completed_analysis_d6["action_items"][0]
    edited = assert_success(
        client.patch(
            f"{api_prefix}/analysis-candidates/{candidate['id']}",
            headers=identity.owner_headers(),
            json={
                "expected_version": candidate["version"],
                "title": "Reviewed release task",
                "content": "The reviewed release task is owned by Reviewer A.",
                "owner": "Reviewer A",
            },
        )
    )
    approved = _approve(
        client,
        api_prefix=api_prefix,
        identity=identity,
        candidate=edited,
    )
    published = _publish(
        client,
        api_prefix=api_prefix,
        identity=identity,
        candidate_id=approved["id"],
        idempotency_key="publish-d7-qa-0001",
    )
    gateway = RecordingD7Gateway(dimensions=settings.vector_dimensions)
    worker = EmbeddingWorker(
        database=app.state.database,
        gateway=gateway,
        settings=_embedding_settings(settings, gateway.model),
    )
    assert asyncio.run(worker.run_once()) is True

    payload = {
        "question": "What is the reviewed action item?",
        "project_id": str(identity.project_a_id),
        "authorization_decision_id": str(uuid4()),
        "provider_policy": "allow_approved_third_party",
        "top_k": 5,
        "query_embedding": [1.0] + [0.0] * (settings.vector_dimensions - 1),
        "embedding_model": gateway.model,
        "filters": {
            "meeting_ids": [completed_analysis_d6["meeting_id"]],
            "object_types": [published["object_type"]],
            "classification_max": "L2",
        },
    }
    app.dependency_overrides[get_model_gateway] = lambda: gateway
    try:
        answer = assert_success(
            client.post(
                f"{api_prefix}/qa",
                headers=identity.owner_headers(),
                json=payload,
            )
        )
        assert answer["mode"] == "model"
        assert answer["insufficient_evidence"] is False
        assert answer["answer"] == "The reviewed release task is owned by Reviewer A."
        assert len(answer["citations"]) == 1
        citation = answer["citations"][0]
        assert citation == {
            "knowledge_index_id": citation["knowledge_index_id"],
            "knowledge_object_id": published["id"],
            "meeting_id": completed_analysis_d6["meeting_id"],
            "candidate_id": approved["id"],
            "segment_id": published["source_locator"]["segment_id"],
            "similarity": 1.0,
            "source_ref": f"knowledge-object:{published['id']}",
            "source_locator": published["source_locator"],
            "source_content_hash": citation["source_content_hash"],
        }
        assert len(gateway.answer_calls) == 1
        assert gateway.answer_calls[0] == (
            payload["question"],
            [
                canonicalize_knowledge_object(
                    object_type=published["object_type"],
                    title=published["title"],
                    content=published["content"],
                    owner=published["owner"],
                    due_at=(
                        datetime.fromisoformat(published["due_at"].replace("Z", "+00:00"))
                        if published["due_at"]
                        else None
                    ),
                )
            ],
        )

        unsupported_audio_extension = client.post(
            f"{api_prefix}/qa",
            headers=identity.owner_headers(),
            json={**payload, "synthesize_answer_audio": True},
        )
        assert_error(unsupported_audio_extension, 422, "VALIDATION_ERROR")
        assert len(gateway.answer_calls) == 1

        no_match = assert_success(
            client.post(
                f"{api_prefix}/qa",
                headers=identity.owner_headers(),
                json={
                    **payload,
                    "authorization_decision_id": str(uuid4()),
                    "query_embedding": [0.0, 1.0]
                    + [0.0] * (settings.vector_dimensions - 2),
                },
            )
        )
        assert no_match["answer"] == "未找到可靠知识"
        assert no_match["citations"] == []
        assert no_match["insufficient_evidence"] is True
        assert len(gateway.answer_calls) == 1

        wrong_meeting = assert_success(
            client.post(
                f"{api_prefix}/qa",
                headers=identity.owner_headers(),
                json={
                    **payload,
                    "authorization_decision_id": str(uuid4()),
                    "filters": {**payload["filters"], "meeting_ids": [str(uuid4())]},
                },
            )
        )
        assert wrong_meeting["answer"] == "未找到可靠知识"

        wrong_project = assert_success(
            client.post(
                f"{api_prefix}/qa",
                headers=identity.project_member_headers(identity.project_b_id),
                json={
                    **payload,
                    "project_id": str(identity.project_b_id),
                    "authorization_decision_id": str(uuid4()),
                },
            )
        )
        assert wrong_project["answer"] == "未找到可靠知识"

        async def make_index_stale() -> None:
            async with app.state.database.transaction() as session:
                knowledge_object = await session.get(
                    KnowledgeObject,
                    UUID(published["id"]),
                )
                assert knowledge_object is not None
                knowledge_object.row_version = 2

        asyncio.run(make_index_stale())
        stale = assert_success(
            client.post(
                f"{api_prefix}/qa",
                headers=identity.owner_headers(),
                json={**payload, "authorization_decision_id": str(uuid4())},
            )
        )
        assert stale["answer"] == "未找到可靠知识"
        assert stale["citations"] == []
        assert len(gateway.answer_calls) == 1
    finally:
        app.dependency_overrides.pop(get_model_gateway, None)


def test_d7_qa_discards_model_answer_if_source_changes_during_generation(
    client: httpx.Client,
    app: FastAPI,
    settings: Settings,
    api_prefix: str,
    identity: Identity,
    completed_analysis_d6: dict[str, Any],
) -> None:
    candidate = completed_analysis_d6["action_items"][0]
    approved = _approve(
        client,
        api_prefix=api_prefix,
        identity=identity,
        candidate=candidate,
    )
    published = _publish(
        client,
        api_prefix=api_prefix,
        identity=identity,
        candidate_id=approved["id"],
        idempotency_key="publish-d7-race-0001",
    )
    embedding_gateway = RecordingEmbeddingGateway(dimensions=settings.vector_dimensions)
    worker = EmbeddingWorker(
        database=app.state.database,
        gateway=embedding_gateway,
        settings=_embedding_settings(settings, embedding_gateway.model),
    )
    assert asyncio.run(worker.run_once()) is True

    async def deactivate_during_generation() -> None:
        async with app.state.database.transaction() as session:
            knowledge_object = await session.get(KnowledgeObject, UUID(published["id"]))
            assert knowledge_object is not None
            knowledge_object.is_active = False

    gateway = MutatingD7Gateway(
        dimensions=settings.vector_dimensions,
        mutate=deactivate_during_generation,
    )
    app.dependency_overrides[get_model_gateway] = lambda: gateway
    try:
        response = client.post(
            f"{api_prefix}/qa",
            headers=identity.owner_headers(),
            json={
                "question": "What is the action item?",
                "project_id": str(identity.project_a_id),
                "authorization_decision_id": str(uuid4()),
                "provider_policy": "allow_approved_third_party",
                "query_embedding": [1.0]
                + [0.0] * (settings.vector_dimensions - 1),
                "embedding_model": embedding_gateway.model,
                "filters": {
                    "meeting_ids": [completed_analysis_d6["meeting_id"]],
                    "classification_max": "L2",
                },
            },
        )
        assert_error(response, 409, "SOURCE_VERSION_MISMATCH")
        assert len(gateway.answer_calls) == 1
    finally:
        app.dependency_overrides.pop(get_model_gateway, None)


def test_l3_knowledge_never_calls_third_party_embedding_or_answer_model(
    client: httpx.Client,
    app: FastAPI,
    settings: Settings,
    api_prefix: str,
    identity: Identity,
    completed_analysis_d6: dict[str, Any],
) -> None:
    async def classify_source_as_l3() -> None:
        async with app.state.database.transaction() as session:
            meeting = await session.get(
                Meeting,
                UUID(completed_analysis_d6["meeting_id"]),
            )
            assert meeting is not None
            meeting.classification = Classification.L3

    asyncio.run(classify_source_as_l3())
    candidate = completed_analysis_d6["key_points"][0]
    approved = _approve(
        client,
        api_prefix=api_prefix,
        identity=identity,
        candidate=candidate,
    )
    published = _publish(
        client,
        api_prefix=api_prefix,
        identity=identity,
        candidate_id=approved["id"],
        idempotency_key="publish-l3-no-third-party-0001",
    )

    third_party = RecordingD7Gateway(dimensions=settings.vector_dimensions)
    vector_worker = EmbeddingWorker(
        database=app.state.database,
        gateway=third_party,
        settings=_embedding_settings(settings, third_party.model),
    )
    assert asyncio.run(vector_worker.run_once()) is True
    assert third_party.calls == []

    async def inspect_blocked_index() -> tuple[str, str | None, int]:
        async with app.state.database.session() as session:
            knowledge_object = await session.get(KnowledgeObject, UUID(published["id"]))
            assert knowledge_object is not None
            task = await session.get(ProcessingTask, knowledge_object.index_task_id)
            assert task is not None
            count = await session.scalar(
                sa.select(sa.func.count(KnowledgeChunkIndex.id)).where(
                    KnowledgeChunkIndex.object_id == knowledge_object.id
                )
            )
            return knowledge_object.index_status.value, task.error_code, int(count or 0)

    assert asyncio.run(inspect_blocked_index()) == (
        "failed",
        "L3_THIRD_PARTY_MODEL_FORBIDDEN",
        0,
    )

    requeued = assert_success(
        client.post(
            f"{api_prefix}/knowledge-objects/{published['id']}/reindex",
            headers={
                **identity.owner_headers(),
                "Idempotency-Key": "reindex-l3-locally-0001",
            },
            json={"expected_version": published["version"]},
        )
    )
    assert requeued["index_status"] == "queued"
    lexical_settings = settings.model_copy(
        update={
            "local_lexical_retrieval_enabled": True,
            "embedding_provider": "disabled",
            "embedding_model": None,
        }
    )
    lexical_worker = EmbeddingWorker(
        database=app.state.database,
        gateway=third_party,
        settings=lexical_settings,
    )
    assert asyncio.run(lexical_worker.run_once()) is True
    assert third_party.calls == []

    qa_settings = _embedding_settings(settings, third_party.model).model_copy(
        update={
            "local_lexical_retrieval_enabled": True,
            "embedding_provider": "disabled",
            "embedding_model": None,
        }
    )
    app.dependency_overrides[get_runtime_settings] = lambda: qa_settings
    app.dependency_overrides[get_model_gateway] = lambda: third_party
    try:
        search = assert_success(
            client.post(
                f"{api_prefix}/search",
                headers=identity.owner_headers(),
                json={
                    "query": candidate["title"],
                    "project_id": str(identity.project_a_id),
                    "provider_policy": "private_only",
                    "filters": {
                        "meeting_ids": [completed_analysis_d6["meeting_id"]],
                        "classification_max": "L3",
                    },
                    "authorization_decision_id": str(uuid4()),
                },
            )
        )
        assert len(search["hits"]) == 1, search
        answer = assert_success(
            client.post(
                f"{api_prefix}/qa",
                headers=identity.owner_headers(),
                json={
                    "question": candidate["title"],
                    "project_id": str(identity.project_a_id),
                    "provider_policy": "allow_approved_third_party",
                    "filters": {
                        "meeting_ids": [completed_analysis_d6["meeting_id"]],
                        "classification_max": "L3",
                    },
                },
            )
        )
        assert answer["mode"] == "extractive_fallback"
        assert answer["insufficient_evidence"] is False
        assert len(answer["citations"]) == 1
        assert third_party.answer_calls == []
    finally:
        app.dependency_overrides.pop(get_runtime_settings, None)
        app.dependency_overrides.pop(get_model_gateway, None)


def test_text_qa_empty_multiple_citations_duplicate_and_model_failure_are_safe(
    client: httpx.Client,
    app: FastAPI,
    settings: Settings,
    api_prefix: str,
    identity: Identity,
    completed_analysis_d6: dict[str, Any],
    caplog: pytest.LogCaptureFixture,
) -> None:
    assert_error(
        client.post(
            f"{api_prefix}/qa",
            headers=identity.owner_headers(),
            json={"question": ""},
        ),
        422,
        "VALIDATION_ERROR",
    )

    published: list[dict[str, Any]] = []
    for position, candidate in enumerate(
        [
            completed_analysis_d6["key_points"][0],
            completed_analysis_d6["decisions"][0],
        ]
    ):
        approved = _approve(
            client,
            api_prefix=api_prefix,
            identity=identity,
            candidate=candidate,
        )
        published.append(
            _publish(
                client,
                api_prefix=api_prefix,
                identity=identity,
                candidate_id=approved["id"],
                idempotency_key=f"publish-multi-citation-{position}",
            )
        )

    gateway = RecordingD7Gateway(dimensions=settings.vector_dimensions)
    worker = EmbeddingWorker(
        database=app.state.database,
        gateway=gateway,
        settings=_embedding_settings(settings, gateway.model),
    )
    assert asyncio.run(worker.run_once()) is True
    assert asyncio.run(worker.run_once()) is True

    question = "What formal knowledge was confirmed?"
    payload = {
        "question": question,
        "project_id": str(identity.project_a_id),
        "provider_policy": "allow_approved_third_party",
        "top_k": 5,
        "query_embedding": [1.0] + [0.0] * (settings.vector_dimensions - 1),
        "embedding_model": gateway.model,
        "filters": {"meeting_ids": [completed_analysis_d6["meeting_id"]]},
    }
    app.dependency_overrides[get_model_gateway] = lambda: gateway
    try:
        first = assert_success(
            client.post(f"{api_prefix}/qa", headers=identity.owner_headers(), json=payload)
        )
        repeated = assert_success(
            client.post(f"{api_prefix}/qa", headers=identity.owner_headers(), json=payload)
        )
        expected_ids = {item["id"] for item in published}
        assert {item["knowledge_object_id"] for item in first["citations"]} == expected_ids
        assert {item["knowledge_object_id"] for item in repeated["citations"]} == expected_ids
        assert all(
            item["meeting_id"] == item["source_locator"]["meeting_id"]
            and item["candidate_id"] == item["source_locator"]["candidate_id"]
            and item["segment_id"] == item["source_locator"]["segment_id"]
            for item in first["citations"]
        )
        # Text QA is stateless: a repeated request revalidates sources and
        # authorization instead of caching plaintext model output.
        assert len(gateway.answer_calls) == 2
    finally:
        app.dependency_overrides.pop(get_model_gateway, None)

    failing = FailingD7Gateway(
        dimensions=settings.vector_dimensions,
        model=gateway.model,
    )
    app.dependency_overrides[get_model_gateway] = lambda: failing
    try:
        failed = client.post(
            f"{api_prefix}/qa",
            headers=identity.owner_headers(request_id="qa-model-failure"),
            json={**payload, "question": "Synthetic question for failure hash"},
        )
        assert_error(failed, 503, "MODEL_TEMPORARY_UNAVAILABLE")
    finally:
        app.dependency_overrides.pop(get_model_gateway, None)

    assert "Synthetic question for failure hash" not in caplog.text

    async def question_hashes() -> list[str]:
        async with app.state.database.session() as session:
            metadata = list(
                (
                    await session.scalars(
                        sa.select(AuditEvent.event_metadata).where(
                            AuditEvent.event_type == "knowledge.search"
                        )
                    )
                ).all()
            )
            return [str(item["query_hash"]) for item in metadata if "query_hash" in item]

    assert hashlib.sha256(b"Synthetic question for failure hash").hexdigest() in asyncio.run(
        question_hashes()
    )
