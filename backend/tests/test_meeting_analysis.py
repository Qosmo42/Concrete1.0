from __future__ import annotations

import asyncio
import hashlib
import json
import logging
import struct
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID, uuid4

import httpx
import pytest
import sqlalchemy as sa
from fastapi import FastAPI
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.models.analysis import (
    AnalysisCandidate,
    AnalysisRetryRequest,
    MeetingAnalysis,
)
from app.models.enums import TaskStatus
from app.models.processing import ProcessingTask
from app.models.transcription import Transcript, TranscriptSegment
from app.services.model_gateway import (
    AnswerOutput,
    EmbeddingOutput,
    MeetingEvidence,
    ModelGatewayError,
    StructuredAnalysisOutput,
)
from app.workers.analysis import MeetingAnalysisWorker
from tests.conftest import Identity
from tests.helpers import assert_error, assert_success


def _wav_bytes() -> bytes:
    frames = b"\x00\x00" * 64
    return (
        b"RIFF"
        + struct.pack("<I", 36 + len(frames))
        + b"WAVE"
        + b"fmt "
        + struct.pack("<IHHIIHH", 16, 1, 1, 16_000, 32_000, 2, 16)
        + b"data"
        + struct.pack("<I", len(frames))
        + frames
    )


def _analysis_settings(settings: Settings) -> Settings:
    return settings.model_copy(
        update={
            "model_provider": "dashscope",
            "model_base_url": "https://dashscope.aliyuncs.com/compatible-mode/v1",
            "model_api_key": "test-model-key",
            "analysis_model": "qwen-plus",
            "analysis_prompt_version": "meeting-analysis-test-v1",
            "model_timeout_seconds": 5.0,
            "worker_lease_seconds": 60,
            "worker_id": "analysis-worker-test",
        }
    )


def _upload_audio(
    client: httpx.Client,
    *,
    api_prefix: str,
    identity: Identity,
    meeting_id: str,
    key: str,
) -> dict[str, Any]:
    content = _wav_bytes()
    return assert_success(
        client.post(
            f"{api_prefix}/meetings/{meeting_id}/audio",
            headers={**identity.owner_headers(), "Idempotency-Key": key},
            files={"file": ("analysis-test.wav", content, "audio/wav")},
            data={"sha256": hashlib.sha256(content).hexdigest()},
        ),
        201,
    )


async def _complete_transcript(
    app: FastAPI,
    upload: dict[str, Any],
    *,
    with_segments: bool = True,
) -> list[UUID]:
    task_id = UUID(str(upload["transcription_task"]["id"]))
    audio_id = UUID(str(upload["audio"]["id"]))
    meeting_id = UUID(str(upload["audio"]["meeting_id"]))
    now = datetime.now(UTC)
    async with app.state.database.transaction() as session:
        task = await session.get(ProcessingTask, task_id)
        assert task is not None
        task.status = TaskStatus.SUCCEEDED
        task.attempt = 1
        task.attempt_count = 1
        task.provider = "dashscope"
        task.provider_status = "succeeded"
        task.started_at = now
        task.finished_at = now
        transcript = Transcript(
            vault_id=task.vault_id,
            meeting_id=meeting_id,
            audio_id=audio_id,
            job_id=task.id,
            full_text="项目按计划推进。张三负责周五前完成接口联调。团队同意发布前增加回归测试。",
            provider="dashscope",
            provider_request_id="masked-transcription-request",
        )
        session.add(transcript)
        await session.flush()
        if not with_segments:
            return []
        segment_ids = [uuid4(), uuid4(), uuid4()]
        texts = [
            "项目按计划推进。",
            "张三负责周五前完成接口联调。",
            "团队同意发布前增加回归测试。",
        ]
        for index, (segment_id, text) in enumerate(
            zip(segment_ids, texts, strict=True),
            start=1,
        ):
            session.add(
                TranscriptSegment(
                    id=segment_id,
                    transcript_id=transcript.id,
                    meeting_id=meeting_id,
                    audio_id=audio_id,
                    job_id=task.id,
                    sequence=index,
                    start_ms=(index - 1) * 1_000,
                    end_ms=index * 1_000,
                    speaker=None if index == 1 else "发言人1",
                    text=text,
                    confidence=0.95,
                    provider="dashscope",
                    provider_segment_id=f"provider-segment-{index}",
                )
            )
        return segment_ids


def _valid_payload(segment_ids: list[UUID]) -> dict[str, object]:
    key_point = {
        "candidate_id": "model-key-point-1",
        "title": "项目进度",
        "content": "项目按计划推进。",
        "owner": None,
        "due_at": None,
        "confidence": 0.92,
        "source_segment_ids": [str(segment_ids[0])],
    }
    return {
        "summary": {
            "title": "项目联调会议",
            "overview": "会议确认了当前进度、接口联调待办和发布前测试要求。",
            "key_points": [key_point, dict(key_point)],
        },
        "decisions": [
            {
                "candidate_id": "model-decision-1",
                "title": "增加回归测试",
                "content": "发布前增加回归测试。",
                "owner": None,
                "due_at": None,
                "confidence": 0.88,
                "source_segment_ids": [str(segment_ids[2])],
            }
        ],
        "action_items": [
            {
                "candidate_id": "model-action-1",
                "title": "完成接口联调",
                "content": "完成服务端和客户端接口联调。",
                "owner": "张三",
                "due_at": None,
                "confidence": 0.9,
                "source_segment_ids": [str(segment_ids[1])],
            }
        ],
    }


class FakeAnalysisGateway:
    def __init__(self, content: str) -> None:
        self.content = content
        self.calls = 0
        self.seen_segments: list[MeetingEvidence] = []

    async def embed(
        self,
        text: str,
        *,
        dimensions: int | None = None,
    ) -> EmbeddingOutput:
        del text, dimensions
        raise AssertionError("embedding must not be called")

    async def answer(self, *, question: str, contexts: list[str]) -> AnswerOutput:
        del question, contexts
        raise AssertionError("answer must not be called")

    async def analyze_meeting(
        self,
        *,
        segments: list[MeetingEvidence],
        prompt_version: str,
    ) -> StructuredAnalysisOutput:
        assert prompt_version == "meeting-analysis-test-v1"
        self.calls += 1
        self.seen_segments = list(segments)
        return StructuredAnalysisOutput(
            content=self.content,
            provider="dashscope",
            model="qwen-plus",
            request_id="dashscope-request-1234567890abcdef",
            duration_ms=321,
        )


class RetryableFailureGateway(FakeAnalysisGateway):
    async def analyze_meeting(
        self,
        *,
        segments: list[MeetingEvidence],
        prompt_version: str,
    ) -> StructuredAnalysisOutput:
        assert segments
        assert prompt_version == "meeting-analysis-test-v1"
        self.calls += 1
        raise ModelGatewayError(
            code="MODEL_TEMPORARY_UNAVAILABLE",
            safe_message="controlled temporary provider failure",
            retryable=True,
            request_id="mimo-controlled-retry-1234567890",
            duration_ms=25,
        )


async def _analysis_row(app: FastAPI, job_id: UUID) -> MeetingAnalysis | None:
    async with app.state.database.session() as session:
        return await session.scalar(
            sa.select(MeetingAnalysis).where(MeetingAnalysis.job_id == job_id)
        )


async def _analysis_task(app: FastAPI, job_id: UUID) -> ProcessingTask:
    async with app.state.database.session() as session:
        task = await session.get(ProcessingTask, job_id)
        assert task is not None
        return task


async def _abandon_analysis_job(
    app: FastAPI,
    job_id: UUID,
    *,
    provider_status: str,
) -> None:
    async with app.state.database.transaction() as session:
        task = await session.get(ProcessingTask, job_id)
        assert task is not None
        task.status = TaskStatus.RUNNING
        task.attempt = 1
        task.attempt_count = 1
        task.provider_status = provider_status
        task.lease_owner = "crashed-analysis-worker"
        task.lease_expires_at = datetime.now(UTC) - timedelta(seconds=1)
        task.heartbeat_at = datetime.now(UTC) - timedelta(minutes=1)


def _create_job(
    client: httpx.Client,
    app: FastAPI,
    settings: Settings,
    *,
    api_prefix: str,
    identity: Identity,
    meeting_id: str,
) -> dict[str, Any]:
    app.state.settings = _analysis_settings(settings)
    return assert_success(
        client.post(
            f"{api_prefix}/meetings/{meeting_id}/analysis",
            headers=identity.owner_headers(),
        ),
        202,
    )


def test_analysis_creation_requires_completed_nonempty_transcript(
    client: httpx.Client,
    app: FastAPI,
    settings: Settings,
    api_prefix: str,
    identity: Identity,
    sealed_meeting: dict[str, object],
) -> None:
    app.state.settings = _analysis_settings(settings)
    upload = _upload_audio(
        client,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=str(sealed_meeting["id"]),
        key="analysis-not-ready-upload",
    )
    not_ready = client.post(
        f"{api_prefix}/meetings/{sealed_meeting['id']}/analysis",
        headers=identity.owner_headers(),
    )
    assert_error(not_ready, 409, "ANALYSIS_TRANSCRIPT_NOT_READY")

    asyncio.run(_complete_transcript(app, upload, with_segments=False))
    empty = client.post(
        f"{api_prefix}/meetings/{sealed_meeting['id']}/analysis",
        headers=identity.owner_headers(),
    )
    assert_error(empty, 422, "ANALYSIS_TRANSCRIPT_EMPTY")


def test_analysis_creation_is_idempotent_for_transcript_and_prompt_version(
    client: httpx.Client,
    app: FastAPI,
    settings: Settings,
    api_prefix: str,
    identity: Identity,
    sealed_meeting: dict[str, object],
) -> None:
    meeting_id = str(sealed_meeting["id"])
    upload = _upload_audio(
        client,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=meeting_id,
        key="analysis-idempotent-upload",
    )
    asyncio.run(_complete_transcript(app, upload))

    first = _create_job(
        client,
        app,
        settings,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=meeting_id,
    )
    second = _create_job(
        client,
        app,
        settings,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=meeting_id,
    )
    assert second == first

    async def count_tasks() -> int:
        async with app.state.database.session() as session:
            return int(
                await session.scalar(
                    sa.select(sa.func.count())
                    .select_from(ProcessingTask)
                    .where(ProcessingTask.id == UUID(str(first["analysis_job_id"])))
                )
                or 0
            )

    assert asyncio.run(count_tasks()) == 1


def test_worker_saves_valid_result_once_with_stable_candidates_and_real_sources(
    client: httpx.Client,
    app: FastAPI,
    settings: Settings,
    api_prefix: str,
    identity: Identity,
    sealed_meeting: dict[str, object],
    caplog: pytest.LogCaptureFixture,
) -> None:
    meeting_id = str(sealed_meeting["id"])
    upload = _upload_audio(
        client,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=meeting_id,
        key="analysis-success-upload",
    )
    segment_ids = asyncio.run(_complete_transcript(app, upload))
    created = _create_job(
        client,
        app,
        settings,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=meeting_id,
    )
    job_id = UUID(str(created["analysis_job_id"]))
    gateway = FakeAnalysisGateway(
        json.dumps(_valid_payload(segment_ids), ensure_ascii=False)
    )
    worker = MeetingAnalysisWorker(
        database=app.state.database,
        gateway=gateway,
        settings=_analysis_settings(settings),
    )

    with caplog.at_level(logging.INFO):
        assert asyncio.run(worker.run_once()) is True
    assert gateway.calls == 1
    assert [item.segment_id for item in gateway.seen_segments] == segment_ids
    assert asyncio.run(worker.run_once()) is False
    assert gateway.calls == 1

    result = asyncio.run(_analysis_row(app, job_id))
    assert result is not None
    assert result.review_status == "needs_review"
    assert result.model_name == "qwen-plus"
    assert result.model_request_id == "dashscop...cdef"
    assert len(result.key_points) == 1
    assert result.key_points[0]["owner"] is None
    assert result.key_points[0]["due_at"] is None
    assert result.key_points[0]["source_segment_ids"] == [str(segment_ids[0])]

    first = assert_success(
        client.get(
            f"{api_prefix}/meetings/{meeting_id}/analysis",
            headers=identity.owner_headers(),
        )
    )
    second = assert_success(
        client.get(
            f"{api_prefix}/meetings/{meeting_id}/analysis",
            headers=identity.owner_headers(),
        )
    )
    assert first == second
    assert first["status"] == "succeeded"
    assert first["job_id"] == str(job_id)
    assert first["review_status"] == "needs_review"
    assert first["title"] == first["summary"]["title"]
    assert first["overall_summary"] == first["summary"]["overview"]
    assert first["key_points"][0]["item_id"] == first["summary"]["key_points"][
        0
    ]["candidate_id"]
    assert first["key_points"][0]["text"] == first["key_points"][0]["content"]
    assert first["summary"]["key_points"][0]["candidate_id"] == second["summary"][
        "key_points"
    ][0]["candidate_id"]
    assert set(first["summary"]["key_points"][0]["source_segment_ids"]) <= {
        str(item) for item in segment_ids
    }
    by_job = assert_success(
        client.get(
            f"{api_prefix}/analysis-jobs/{job_id}",
            headers=identity.owner_headers(),
        )
    )
    assert by_job == first
    logs = caplog.text
    assert "test-model-key" not in logs
    assert "张三负责周五前完成接口联调" not in logs


@pytest.mark.parametrize(
    ("content", "error_code"),
    [
        ("not-json", "MODEL_RESULT_INVALID_JSON"),
        ("", "MODEL_EMPTY_RESULT"),
        ("{}", "MODEL_EMPTY_RESULT"),
        (
            '{"summary":{"title":"标题","overview":"概览"},"decisions":[]}',
            "MODEL_RESULT_SCHEMA_INVALID",
        ),
    ],
)
def test_worker_rejects_invalid_model_results(
    client: httpx.Client,
    app: FastAPI,
    settings: Settings,
    api_prefix: str,
    identity: Identity,
    sealed_meeting: dict[str, object],
    content: str,
    error_code: str,
) -> None:
    meeting_id = str(sealed_meeting["id"])
    upload = _upload_audio(
        client,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=meeting_id,
        key=f"analysis-invalid-{error_code.lower()}",
    )
    asyncio.run(_complete_transcript(app, upload))
    created = _create_job(
        client,
        app,
        settings,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=meeting_id,
    )
    job_id = UUID(str(created["analysis_job_id"]))
    worker = MeetingAnalysisWorker(
        database=app.state.database,
        gateway=FakeAnalysisGateway(content),
        settings=_analysis_settings(settings),
    )
    assert asyncio.run(worker.run_once()) is True
    task = asyncio.run(_analysis_task(app, job_id))
    assert task.status == TaskStatus.FAILED
    assert task.error_code == error_code
    assert asyncio.run(_analysis_row(app, job_id)) is None


def test_worker_rejects_unknown_source_segment_id(
    client: httpx.Client,
    app: FastAPI,
    settings: Settings,
    api_prefix: str,
    identity: Identity,
    sealed_meeting: dict[str, object],
) -> None:
    meeting_id = str(sealed_meeting["id"])
    upload = _upload_audio(
        client,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=meeting_id,
        key="analysis-invalid-source-upload",
    )
    segment_ids = asyncio.run(_complete_transcript(app, upload))
    created = _create_job(
        client,
        app,
        settings,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=meeting_id,
    )
    payload = _valid_payload(segment_ids)
    payload["decisions"][0]["source_segment_ids"] = [str(uuid4())]  # type: ignore[index]
    gateway = FakeAnalysisGateway(json.dumps(payload, ensure_ascii=False))
    worker = MeetingAnalysisWorker(
        database=app.state.database,
        gateway=gateway,
        settings=_analysis_settings(settings),
    )
    assert asyncio.run(worker.run_once()) is True
    task = asyncio.run(
        _analysis_task(app, UUID(str(created["analysis_job_id"])))
    )
    assert task.status == TaskStatus.FAILED
    assert task.error_code == "ANALYSIS_SOURCE_SEGMENT_INVALID"


def test_result_storage_failure_never_marks_task_succeeded(
    client: httpx.Client,
    app: FastAPI,
    settings: Settings,
    api_prefix: str,
    identity: Identity,
    sealed_meeting: dict[str, object],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    meeting_id = str(sealed_meeting["id"])
    upload = _upload_audio(
        client,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=meeting_id,
        key="analysis-storage-failure-upload",
    )
    segment_ids = asyncio.run(_complete_transcript(app, upload))
    created = _create_job(
        client,
        app,
        settings,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=meeting_id,
    )
    job_id = UUID(str(created["analysis_job_id"]))
    original_flush = AsyncSession.flush

    async def fail_after_analysis_insert(
        session: AsyncSession,
        objects: object | None = None,
    ) -> None:
        inserting_analysis = any(
            isinstance(item, MeetingAnalysis) for item in session.new
        )
        await original_flush(session, objects)
        if inserting_analysis:
            raise RuntimeError("controlled failure after analysis insert")

    monkeypatch.setattr(AsyncSession, "flush", fail_after_analysis_insert)
    worker = MeetingAnalysisWorker(
        database=app.state.database,
        gateway=FakeAnalysisGateway(
            json.dumps(_valid_payload(segment_ids), ensure_ascii=False)
        ),
        settings=_analysis_settings(settings),
    )
    assert asyncio.run(worker.run_once()) is True
    task = asyncio.run(_analysis_task(app, job_id))
    assert task.status == TaskStatus.FAILED
    assert task.error_code == "ANALYSIS_STORAGE_FAILED"
    assert asyncio.run(_analysis_row(app, job_id)) is None

    async def candidate_count() -> int:
        async with app.state.database.session() as session:
            return int(
                await session.scalar(
                    sa.select(sa.func.count()).select_from(AnalysisCandidate)
                )
                or 0
            )

    assert asyncio.run(candidate_count()) == 0


def test_failed_analysis_retry_is_idempotent_and_success_cannot_retry(
    client: httpx.Client,
    app: FastAPI,
    settings: Settings,
    api_prefix: str,
    identity: Identity,
    sealed_meeting: dict[str, object],
) -> None:
    meeting_id = str(sealed_meeting["id"])
    upload = _upload_audio(
        client,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=meeting_id,
        key="analysis-retry-upload",
    )
    segment_ids = asyncio.run(_complete_transcript(app, upload))
    created = _create_job(
        client,
        app,
        settings,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=meeting_id,
    )
    job_id = UUID(str(created["analysis_job_id"]))
    failed_worker = MeetingAnalysisWorker(
        database=app.state.database,
        gateway=FakeAnalysisGateway("not-json"),
        settings=_analysis_settings(settings),
    )
    assert asyncio.run(failed_worker.run_once()) is True

    headers = {**identity.owner_headers(), "Idempotency-Key": "analysis-retry-0001"}
    first = assert_success(
        client.post(
            f"{api_prefix}/analysis-jobs/{job_id}/retry",
            headers=headers,
            json={"reason": "corrected_prompt_retry"},
        )
    )
    second = assert_success(
        client.post(
            f"{api_prefix}/analysis-jobs/{job_id}/retry",
            headers=headers,
            json={"reason": "corrected_prompt_retry"},
        )
    )
    assert first["status"] == "queued"
    assert first["job_id"] == str(job_id)
    assert first["idempotent_replay"] is False
    assert second["idempotent_replay"] is True

    async def retry_count() -> int:
        async with app.state.database.session() as session:
            return int(
                await session.scalar(
                    sa.select(sa.func.count()).select_from(AnalysisRetryRequest)
                )
                or 0
            )

    assert asyncio.run(retry_count()) == 1
    success_gateway = FakeAnalysisGateway(
        json.dumps(_valid_payload(segment_ids), ensure_ascii=False)
    )
    success_worker = MeetingAnalysisWorker(
        database=app.state.database,
        gateway=success_gateway,
        settings=_analysis_settings(settings),
    )
    assert asyncio.run(success_worker.run_once()) is True
    forbidden = client.post(
        f"{api_prefix}/analysis-jobs/{job_id}/retry",
        headers={
            **identity.owner_headers(),
            "Idempotency-Key": "analysis-retry-succeeded",
        },
        json={"reason": "must_not_call_again"},
    )
    assert_error(forbidden, 409, "ANALYSIS_JOB_STATE_CONFLICT")
    assert success_gateway.calls == 1


def test_expired_pre_request_worker_lease_is_recovered_and_completed(
    client: httpx.Client,
    app: FastAPI,
    settings: Settings,
    api_prefix: str,
    identity: Identity,
    sealed_meeting: dict[str, object],
) -> None:
    meeting_id = str(sealed_meeting["id"])
    upload = _upload_audio(
        client,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=meeting_id,
        key="analysis-worker-crash-before-request",
    )
    segment_ids = asyncio.run(_complete_transcript(app, upload))
    created = _create_job(
        client,
        app,
        settings,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=meeting_id,
    )
    job_id = UUID(str(created["analysis_job_id"]))
    asyncio.run(
        _abandon_analysis_job(app, job_id, provider_status="preparing")
    )
    gateway = FakeAnalysisGateway(
        json.dumps(_valid_payload(segment_ids), ensure_ascii=False)
    )
    worker = MeetingAnalysisWorker(
        database=app.state.database,
        gateway=gateway,
        settings=_analysis_settings(settings),
    )

    assert asyncio.run(worker.run_once()) is True
    task = asyncio.run(_analysis_task(app, job_id))
    assert task.status == TaskStatus.SUCCEEDED
    assert gateway.calls == 1


def test_expired_in_flight_model_call_is_not_automatically_replayed(
    client: httpx.Client,
    app: FastAPI,
    settings: Settings,
    api_prefix: str,
    identity: Identity,
    sealed_meeting: dict[str, object],
) -> None:
    meeting_id = str(sealed_meeting["id"])
    upload = _upload_audio(
        client,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=meeting_id,
        key="analysis-worker-crash-during-request",
    )
    segment_ids = asyncio.run(_complete_transcript(app, upload))
    created = _create_job(
        client,
        app,
        settings,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=meeting_id,
    )
    job_id = UUID(str(created["analysis_job_id"]))
    asyncio.run(
        _abandon_analysis_job(app, job_id, provider_status="requesting")
    )
    gateway = FakeAnalysisGateway(
        json.dumps(_valid_payload(segment_ids), ensure_ascii=False)
    )
    worker = MeetingAnalysisWorker(
        database=app.state.database,
        gateway=gateway,
        settings=_analysis_settings(settings),
    )

    assert asyncio.run(worker.run_once()) is False
    task = asyncio.run(_analysis_task(app, job_id))
    assert task.status == TaskStatus.FAILED
    assert task.error_code == "MODEL_CALL_OUTCOME_UNKNOWN"
    assert gateway.calls == 0


def test_retryable_model_provider_failure_can_be_retried_to_success(
    client: httpx.Client,
    app: FastAPI,
    settings: Settings,
    api_prefix: str,
    identity: Identity,
    sealed_meeting: dict[str, object],
) -> None:
    meeting_id = str(sealed_meeting["id"])
    upload = _upload_audio(
        client,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=meeting_id,
        key="analysis-provider-retry-upload",
    )
    segment_ids = asyncio.run(_complete_transcript(app, upload))
    created = _create_job(
        client,
        app,
        settings,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=meeting_id,
    )
    job_id = UUID(str(created["analysis_job_id"]))
    failure_gateway = RetryableFailureGateway("unused")
    failed_worker = MeetingAnalysisWorker(
        database=app.state.database,
        gateway=failure_gateway,
        settings=_analysis_settings(settings),
    )
    assert asyncio.run(failed_worker.run_once()) is True
    failed = asyncio.run(_analysis_task(app, job_id))
    assert failed.status == TaskStatus.FAILED
    assert failed.error_code == "MODEL_TEMPORARY_UNAVAILABLE"
    assert failed.error_details == {"retryable": True}

    retried = assert_success(
        client.post(
            f"{api_prefix}/analysis-jobs/{job_id}/retry",
            headers={
                **identity.owner_headers(),
                "Idempotency-Key": "analysis-provider-retry-0001",
            },
            json={"reason": "temporary_provider_recovered"},
        )
    )
    assert retried["status"] == "queued"
    success_gateway = FakeAnalysisGateway(
        json.dumps(_valid_payload(segment_ids), ensure_ascii=False)
    )
    recovered_worker = MeetingAnalysisWorker(
        database=app.state.database,
        gateway=success_gateway,
        settings=_analysis_settings(settings),
    )
    assert asyncio.run(recovered_worker.run_once()) is True
    assert asyncio.run(_analysis_task(app, job_id)).status == TaskStatus.SUCCEEDED
    assert success_gateway.calls == 1
