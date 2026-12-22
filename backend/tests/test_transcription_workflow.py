from __future__ import annotations

import asyncio
import hashlib
import struct
from datetime import UTC, datetime, timedelta
from uuid import UUID

import httpx
import sqlalchemy as sa
from fastapi import FastAPI
from sqlalchemy.ext.asyncio import AsyncSession

from app.asr.base import (
    AsrProvider,
    AsrProviderError,
    AsrResult,
    AsrSegment,
    AsrStatusResult,
    AsrSubmitResult,
    ProviderJobState,
)
from app.core.config import Settings
from app.models.audio import AudioFile
from app.models.enums import TaskStatus
from app.models.processing import ProcessingTask
from app.models.transcription import AsrCallLog, Transcript
from app.services.transcription import TranscriptionService
from app.workers.transcription import TranscriptionWorker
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


def _upload(
    client: httpx.Client,
    *,
    api_prefix: str,
    identity: Identity,
    meeting_id: str,
    key: str,
) -> dict[str, object]:
    content = _wav_bytes()
    return assert_success(
        client.post(
            f"{api_prefix}/meetings/{meeting_id}/audio",
            headers={
                **identity.owner_headers(),
                "Idempotency-Key": key,
            },
            files={"file": ("recording.wav", content, "audio/wav")},
            data={"sha256": hashlib.sha256(content).hexdigest()},
        ),
        201,
    )


class FakeAsrProvider(AsrProvider):
    provider = "fake-real-adapter"

    def __init__(
        self,
        *,
        submit_failures: int = 0,
        status_failures: int = 0,
    ) -> None:
        self.submit_failures = submit_failures
        self.status_failures = status_failures
        self.submit_calls = 0
        self.status_calls = 0
        self.result_calls = 0

    async def submit(
        self,
        audio_file: str,
        *,
        idempotency_key: str | None = None,
        source_url: str | None = None,
    ) -> AsrSubmitResult:
        self.submit_calls += 1
        if self.submit_failures:
            self.submit_failures -= 1
            raise AsrProviderError(
                code="ASR_TEMPORARY_UNAVAILABLE",
                safe_message="供应商暂时不可用",
                retryable=True,
            )
        return AsrSubmitResult(
            provider=self.provider,
            provider_job_id="provider-job-001",
            provider_status="queued",
            request_id="provider-request-submit",
            duration_ms=12,
        )

    async def get_status(self, provider_job_id: str) -> AsrStatusResult:
        self.status_calls += 1
        if self.status_failures:
            self.status_failures -= 1
            raise AsrProviderError(
                code="ASR_TEMPORARY_UNAVAILABLE",
                safe_message="供应商状态查询暂时失败",
                retryable=True,
            )
        return AsrStatusResult(
            provider=self.provider,
            provider_job_id=provider_job_id,
            provider_status="completed",
            state=ProviderJobState.SUCCEEDED,
            request_id="provider-request-status",
            duration_ms=8,
        )

    async def get_result(self, provider_job_id: str) -> AsrResult:
        self.result_calls += 1
        return AsrResult(
            provider=self.provider,
            provider_job_id=provider_job_id,
            provider_status="completed",
            full_text="供应商全文字段不会覆盖分段拼接结果",
            segments=(
                AsrSegment(
                    provider_segment_id="segment-a",
                    start_ms=0,
                    end_ms=1_000,
                    speaker="Speaker 1",
                    text="我们今天讨论个人知识库。",
                    confidence=0.97,
                ),
                AsrSegment(
                    provider_segment_id="segment-b",
                    start_ms=1_000,
                    end_ms=2_000,
                    speaker=None,
                    text="开始服务端联调。",
                    confidence=None,
                ),
            ),
            request_id="provider-request-result",
            duration_ms=2_000,
        )


class TemporaryUploadRetryProvider(FakeAsrProvider):
    def __init__(self) -> None:
        super().__init__()
        self.prepare_calls = 0

    async def prepare_audio_source(
        self,
        audio_file: str,
        *,
        source_url: str | None = None,
    ) -> str | None:
        del audio_file, source_url
        self.prepare_calls += 1
        if self.prepare_calls == 1:
            raise AsrProviderError(
                code="ASR_TEMPORARY_UNAVAILABLE",
                safe_message="临时音频上传失败",
                retryable=True,
                provider_status="source_upload_failed",
            )
        return "oss://dashscope-instant/test/audio.wav"


class FirstPermanentFailureProvider(FakeAsrProvider):
    async def submit(
        self,
        audio_file: str,
        *,
        idempotency_key: str | None = None,
        source_url: str | None = None,
    ) -> AsrSubmitResult:
        if self.submit_calls == 0:
            self.submit_calls += 1
            raise AsrProviderError(
                code="ASR_PERMANENT_FAILURE",
                safe_message="供应商永久拒绝第一个测试任务",
                retryable=False,
                provider_status="FAILED",
            )
        return await super().submit(
            audio_file,
            idempotency_key=idempotency_key,
            source_url=source_url,
        )


class ControlledResultProvider(FakeAsrProvider):
    def __init__(self, result: AsrResult) -> None:
        super().__init__()
        self.result = result

    async def get_result(self, provider_job_id: str) -> AsrResult:
        self.result_calls += 1
        return self.result


def _worker_settings(
    settings: Settings,
    *,
    worker_id: str = "transcription-worker-test",
) -> Settings:
    return settings.model_copy(
        update={
            "worker_id": worker_id,
            "asr_poll_interval_seconds": 0.01,
            "asr_max_poll_seconds": 2.0,
            "asr_submission_idempotency_supported": True,
            "worker_lease_seconds": 60,
        }
    )


async def _read_call_logs(app: FastAPI, job_id: UUID) -> list[AsrCallLog]:
    async with app.state.database.session() as session:
        return list(
            (
                await session.scalars(
                    sa.select(AsrCallLog)
                    .where(AsrCallLog.job_id == job_id)
                    .order_by(AsrCallLog.created_at, AsrCallLog.id)
                )
            ).all()
        )


async def _count_transcripts(app: FastAPI, job_id: UUID) -> int:
    async with app.state.database.session() as session:
        return int(
            await session.scalar(
                sa.select(sa.func.count())
                .select_from(Transcript)
                .where(Transcript.job_id == job_id)
            )
            or 0
        )


def test_real_asr_worker_persists_stable_transcript_and_job_query(
    client: httpx.Client,
    app: FastAPI,
    settings: Settings,
    api_prefix: str,
    identity: Identity,
    sealed_meeting: dict[str, object],
) -> None:
    upload = _upload(
        client,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=str(sealed_meeting["id"]),
        key="transcription-success-0001",
    )
    job_id = str(upload["transcription_task"]["id"])  # type: ignore[index]

    queued = assert_success(
        client.get(
            f"{api_prefix}/jobs/{job_id}",
            headers=identity.owner_headers(),
        )
    )["job"]
    assert queued["job_id"] == job_id
    assert queued["status"] == "queued"
    assert queued["attempt_count"] == 0
    assert "provider_job_id" not in queued

    pending = assert_success(
        client.get(
            f"{api_prefix}/meetings/{sealed_meeting['id']}/transcript",
            headers=identity.owner_headers(),
        )
    )
    assert pending["status"] == "queued"
    assert pending["full_text"] is None
    assert pending["segments"] == []

    provider = FakeAsrProvider(status_failures=2)
    worker = TranscriptionWorker(
        database=app.state.database,
        provider=provider,
        settings=_worker_settings(settings),
    )
    assert asyncio.run(worker.run_once()) is True
    assert provider.submit_calls == 1
    assert provider.status_calls == 3
    assert provider.result_calls == 1
    call_logs = asyncio.run(_read_call_logs(app, UUID(job_id)))
    assert [(item.operation, item.outcome) for item in call_logs] == [
        ("submit", "success"),
        ("status", "failure"),
        ("status", "failure"),
        ("status", "success"),
        ("result", "success"),
    ]

    completed = assert_success(
        client.get(
            f"{api_prefix}/jobs/{job_id}",
            headers=identity.owner_headers(),
        )
    )["job"]
    assert completed["status"] == "succeeded"
    assert completed["attempt_count"] == 1
    assert completed["finished_at"]

    first = assert_success(
        client.get(
            f"{api_prefix}/meetings/{sealed_meeting['id']}/transcript",
            headers=identity.owner_headers(),
        )
    )
    second = assert_success(
        client.get(
            f"{api_prefix}/meetings/{sealed_meeting['id']}/transcript",
            headers=identity.owner_headers(),
        )
    )
    assert first == second
    assert first["full_text"] == "我们今天讨论个人知识库。开始服务端联调。"
    assert [item["sequence"] for item in first["segments"]] == [1, 2]
    assert first["segments"][0]["speaker"] == "Speaker 1"
    assert first["segments"][0]["source_content_hash"] == hashlib.sha256(
        first["segments"][0]["text"].encode("utf-8")
    ).hexdigest()
    assert first["segments"][1]["speaker"] is None
    assert first["segments"][1]["confidence"] is None
    assert len({item["segment_id"] for item in first["segments"]}) == 2
    assert asyncio.run(worker.run_once()) is False
    assert provider.submit_calls == 1

    forbidden_retry = client.post(
        f"{api_prefix}/jobs/{job_id}/retry",
        headers={
            **identity.owner_headers(),
            "Idempotency-Key": "retry-succeeded-0001",
        },
        json={"reason": "must_not_retry_success"},
    )
    assert_error(forbidden_retry, 409, "JOB_RETRY_NOT_ALLOWED")


def test_empty_asr_result_is_rejected_without_creating_a_transcript(
    client: httpx.Client,
    app: FastAPI,
    settings: Settings,
    api_prefix: str,
    identity: Identity,
    sealed_meeting: dict[str, object],
) -> None:
    upload = _upload(
        client,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=str(sealed_meeting["id"]),
        key="transcription-empty-result-0001",
    )
    job_id = UUID(str(upload["transcription_task"]["id"]))  # type: ignore[index]
    provider = ControlledResultProvider(
        AsrResult(
            provider="controlled-asr",
            provider_job_id="provider-empty-001",
            provider_status="completed",
            full_text="",
            segments=(),
        )
    )
    worker = TranscriptionWorker(
        database=app.state.database,
        provider=provider,
        settings=_worker_settings(settings),
    )

    assert asyncio.run(worker.run_once()) is True
    job = assert_success(
        client.get(
            f"{api_prefix}/jobs/{job_id}",
            headers=identity.owner_headers(),
        )
    )["job"]
    assert job["status"] == "failed"
    assert job["error_code"] == "ASR_PERMANENT_FAILURE"
    assert asyncio.run(_count_transcripts(app, job_id)) == 0


def test_low_confidence_asr_segments_are_preserved_for_review(
    client: httpx.Client,
    app: FastAPI,
    settings: Settings,
    api_prefix: str,
    identity: Identity,
    sealed_meeting: dict[str, object],
) -> None:
    _upload(
        client,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=str(sealed_meeting["id"]),
        key="transcription-low-confidence-0001",
    )
    provider = ControlledResultProvider(
        AsrResult(
            provider="controlled-asr",
            provider_job_id="provider-low-confidence-001",
            provider_status="completed",
            full_text="低置信度非敏感测试结果",
            segments=(
                AsrSegment(
                    provider_segment_id="low-confidence-segment-001",
                    start_ms=0,
                    end_ms=1_000,
                    speaker="Speaker 1",
                    text="低置信度非敏感测试结果",
                    confidence=0.1,
                ),
            ),
        )
    )
    worker = TranscriptionWorker(
        database=app.state.database,
        provider=provider,
        settings=_worker_settings(settings),
    )

    assert asyncio.run(worker.run_once()) is True
    transcript = assert_success(
        client.get(
            f"{api_prefix}/meetings/{sealed_meeting['id']}/transcript",
            headers=identity.owner_headers(),
        )
    )
    assert transcript["status"] == "succeeded"
    assert len(transcript["segments"]) == 1
    assert transcript["segments"][0]["confidence"] == 0.1
    assert transcript["segments"][0]["speaker"] == "Speaker 1"


def test_job_and_transcript_queries_return_contract_specific_404_errors(
    client: httpx.Client,
    api_prefix: str,
    identity: Identity,
) -> None:
    missing_id = "f79c405a-f113-4b5e-adf5-bb99e04d7e0c"
    assert_error(
        client.get(
            f"{api_prefix}/jobs/{missing_id}",
            headers=identity.owner_headers(),
        ),
        404,
        "JOB_NOT_FOUND",
    )
    assert_error(
        client.get(
            f"{api_prefix}/meetings/{missing_id}/transcript",
            headers=identity.owner_headers(),
        ),
        404,
        "MEETING_NOT_FOUND",
    )


async def _make_retry_due(app: FastAPI, job_id: UUID) -> None:
    async with app.state.database.transaction() as session:
        job = await session.get(ProcessingTask, job_id)
        assert job is not None
        due = datetime.now(UTC) - timedelta(seconds=1)
        job.next_retry_at = due
        job.available_at = due


async def _make_abandoned_preparing_source(app: FastAPI, job_id: UUID) -> None:
    async with app.state.database.transaction() as session:
        job = await session.scalar(
            sa.select(ProcessingTask)
            .where(ProcessingTask.id == job_id)
            .with_for_update()
        )
        assert job is not None
        job.status = TaskStatus.SUBMITTING
        job.provider = "fake-real-adapter"
        job.provider_status = "preparing_source"
        job.attempt_count = 1
        job.started_at = datetime.now(UTC) - timedelta(minutes=2)
        job.lease_owner = "dead-preparation-worker"
        job.lease_expires_at = datetime.now(UTC) - timedelta(seconds=1)


async def _tamper_audio_file(
    app: FastAPI,
    settings: Settings,
    job_id: UUID,
) -> None:
    async with app.state.database.session() as session:
        audio = await session.scalar(
            sa.select(AudioFile).where(AudioFile.transcription_task_id == job_id)
        )
        assert audio is not None
    path = (
        settings.audio_storage_root
        / str(audio.meeting_id)
        / audio.stored_filename
    )
    path.write_bytes(path.read_bytes() + b"tampered")


def test_temporary_audio_upload_failure_can_retry_without_resubmitting_asr(
    client: httpx.Client,
    app: FastAPI,
    settings: Settings,
    api_prefix: str,
    identity: Identity,
    sealed_meeting: dict[str, object],
) -> None:
    upload = _upload(
        client,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=str(sealed_meeting["id"]),
        key="transcription-temporary-upload-retry-0001",
    )
    job_id = UUID(str(upload["transcription_task"]["id"]))  # type: ignore[index]
    provider = TemporaryUploadRetryProvider()
    worker_settings = _worker_settings(settings).model_copy(
        update={"asr_submission_idempotency_supported": False}
    )
    worker = TranscriptionWorker(
        database=app.state.database,
        provider=provider,
        settings=worker_settings,
    )

    assert asyncio.run(worker.run_once()) is True
    first = assert_success(
        client.get(
            f"{api_prefix}/jobs/{job_id}",
            headers=identity.owner_headers(),
        )
    )["job"]
    assert first["status"] == "retrying"
    assert first["attempt_count"] == 1
    assert provider.submit_calls == 0

    asyncio.run(_make_retry_due(app, job_id))
    assert asyncio.run(worker.run_once()) is True
    completed = assert_success(
        client.get(
            f"{api_prefix}/jobs/{job_id}",
            headers=identity.owner_headers(),
        )
    )["job"]
    assert completed["status"] == "succeeded"
    assert completed["attempt_count"] == 2
    assert provider.prepare_calls == 2
    assert provider.submit_calls == 1


def test_restart_before_real_submission_repeats_only_source_preparation(
    client: httpx.Client,
    app: FastAPI,
    settings: Settings,
    api_prefix: str,
    identity: Identity,
    sealed_meeting: dict[str, object],
) -> None:
    upload = _upload(
        client,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=str(sealed_meeting["id"]),
        key="transcription-pre-submit-restart-0001",
    )
    job_id = UUID(str(upload["transcription_task"]["id"]))  # type: ignore[index]
    asyncio.run(_make_abandoned_preparing_source(app, job_id))
    provider = FakeAsrProvider()
    worker_settings = _worker_settings(settings).model_copy(
        update={"asr_submission_idempotency_supported": False}
    )
    worker = TranscriptionWorker(
        database=app.state.database,
        provider=provider,
        settings=worker_settings,
    )

    assert asyncio.run(worker.run_once()) is True
    job = assert_success(
        client.get(
            f"{api_prefix}/jobs/{job_id}",
            headers=identity.owner_headers(),
        )
    )["job"]
    assert job["status"] == "succeeded"
    assert job["attempt_count"] == 2
    assert provider.submit_calls == 1


def test_tampered_audio_is_rejected_before_any_asr_submission(
    client: httpx.Client,
    app: FastAPI,
    settings: Settings,
    api_prefix: str,
    identity: Identity,
    sealed_meeting: dict[str, object],
) -> None:
    upload = _upload(
        client,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=str(sealed_meeting["id"]),
        key="transcription-tampered-audio-0001",
    )
    job_id = UUID(str(upload["transcription_task"]["id"]))  # type: ignore[index]
    asyncio.run(_tamper_audio_file(app, settings, job_id))
    provider = FakeAsrProvider()
    worker = TranscriptionWorker(
        database=app.state.database,
        provider=provider,
        settings=_worker_settings(settings),
    )

    assert asyncio.run(worker.run_once()) is True
    job = assert_success(
        client.get(
            f"{api_prefix}/jobs/{job_id}",
            headers=identity.owner_headers(),
        )
    )["job"]
    assert job["status"] == "failed"
    assert job["error_code"] == "AUDIO_HASH_MISMATCH"
    assert provider.submit_calls == 0


def test_submit_failures_use_10_30_second_backoff_then_manual_retry_is_idempotent(
    client: httpx.Client,
    app: FastAPI,
    settings: Settings,
    api_prefix: str,
    identity: Identity,
    sealed_meeting: dict[str, object],
) -> None:
    upload = _upload(
        client,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=str(sealed_meeting["id"]),
        key="transcription-retry-0001",
    )
    job_id = UUID(str(upload["transcription_task"]["id"]))  # type: ignore[index]
    provider = FakeAsrProvider(submit_failures=3)
    app.state.asr_provider = provider
    worker = TranscriptionWorker(
        database=app.state.database,
        provider=provider,
        settings=_worker_settings(settings),
    )

    assert asyncio.run(worker.run_once()) is True
    first = assert_success(
        client.get(
            f"{api_prefix}/jobs/{job_id}",
            headers=identity.owner_headers(),
        )
    )["job"]
    assert first["status"] == "retrying"
    first_delay = (
        datetime.fromisoformat(first["next_retry_at"])
        - datetime.fromisoformat(first["updated_at"])
    ).total_seconds()
    assert 8 <= first_delay <= 11

    asyncio.run(_make_retry_due(app, job_id))
    assert asyncio.run(worker.run_once()) is True
    second = assert_success(
        client.get(
            f"{api_prefix}/jobs/{job_id}",
            headers=identity.owner_headers(),
        )
    )["job"]
    assert second["status"] == "retrying"
    second_delay = (
        datetime.fromisoformat(second["next_retry_at"])
        - datetime.fromisoformat(second["updated_at"])
    ).total_seconds()
    assert 28 <= second_delay <= 31

    asyncio.run(_make_retry_due(app, job_id))
    assert asyncio.run(worker.run_once()) is True
    failed = assert_success(
        client.get(
            f"{api_prefix}/jobs/{job_id}",
            headers=identity.owner_headers(),
        )
    )["job"]
    assert failed["status"] == "failed"
    assert failed["attempt_count"] == 3
    assert failed["error_code"] == "ASR_TEMPORARY_UNAVAILABLE"
    assert provider.submit_calls == 3

    retry_headers = {
        **identity.owner_headers(),
        "Idempotency-Key": "manual-retry-idempotent-0001",
    }
    retried = assert_success(
        client.post(
            f"{api_prefix}/jobs/{job_id}/retry",
            headers=retry_headers,
            json={"reason": "user_requested"},
        )
    )
    assert retried["job"]["status"] == "queued"
    assert retried["job"]["attempt_count"] == 0
    assert retried["idempotent_replay"] is False

    replay = assert_success(
        client.post(
            f"{api_prefix}/jobs/{job_id}/retry",
            headers=retry_headers,
            json={"reason": "user_requested"},
        )
    )
    assert replay["job"]["job_id"] == str(job_id)
    assert replay["idempotent_replay"] is True
    assert provider.submit_calls == 3


async def _make_abandoned_provider_job(app: FastAPI, job_id: UUID) -> None:
    async with app.state.database.transaction() as session:
        job = await session.scalar(
            sa.select(ProcessingTask)
            .where(ProcessingTask.id == job_id)
            .with_for_update()
        )
        assert job is not None
        job.status = TaskStatus.RUNNING
        job.provider = "fake-real-adapter"
        job.provider_job_id = "provider-existing-001"
        job.provider_status = "processing"
        job.attempt_count = 1
        job.started_at = datetime.now(UTC) - timedelta(minutes=2)
        job.lease_owner = "dead-worker"
        job.lease_expires_at = datetime.now(UTC) - timedelta(seconds=1)


async def _expire_provider_poll_window(app: FastAPI, job_id: UUID) -> None:
    await _make_abandoned_provider_job(app, job_id)
    async with app.state.database.transaction() as session:
        job = await session.get(ProcessingTask, job_id)
        assert job is not None
        job.submitted_at = datetime.now(UTC) - timedelta(minutes=5)


async def _make_unknown_submission(app: FastAPI, job_id: UUID) -> None:
    async with app.state.database.transaction() as session:
        job = await session.scalar(
            sa.select(ProcessingTask)
            .where(ProcessingTask.id == job_id)
            .with_for_update()
        )
        assert job is not None
        job.status = TaskStatus.SUBMITTING
        job.provider = "fake-real-adapter"
        job.attempt_count = 1
        job.started_at = datetime.now(UTC) - timedelta(minutes=2)
        job.lease_owner = "dead-worker"
        job.lease_expires_at = datetime.now(UTC) - timedelta(seconds=1)


async def _make_failed_job_with_provider_id(app: FastAPI, job_id: UUID) -> None:
    async with app.state.database.transaction() as session:
        job = await session.scalar(
            sa.select(ProcessingTask)
            .where(ProcessingTask.id == job_id)
            .with_for_update()
        )
        assert job is not None
        job.status = TaskStatus.FAILED
        job.provider = "fake-real-adapter"
        job.provider_job_id = "provider-manual-retry-existing"
        job.provider_status = "processing"
        job.attempt_count = 3
        job.error_code = "ASR_TEMPORARY_UNAVAILABLE"
        job.error_message = "状态查询暂时失败"
        job.finished_at = datetime.now(UTC)
        job.lease_owner = None
        job.lease_expires_at = None


def test_expired_worker_lease_resumes_existing_provider_job_without_resubmit(
    client: httpx.Client,
    app: FastAPI,
    settings: Settings,
    api_prefix: str,
    identity: Identity,
    sealed_meeting: dict[str, object],
) -> None:
    upload = _upload(
        client,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=str(sealed_meeting["id"]),
        key="transcription-recovery-0001",
    )
    job_id = UUID(str(upload["transcription_task"]["id"]))  # type: ignore[index]
    asyncio.run(_make_abandoned_provider_job(app, job_id))

    provider = FakeAsrProvider()
    worker = TranscriptionWorker(
        database=app.state.database,
        provider=provider,
        settings=_worker_settings(settings, worker_id="recovery-worker"),
    )
    assert asyncio.run(worker.run_once()) is True
    assert provider.submit_calls == 0
    assert provider.status_calls == 1
    assert provider.result_calls == 1
    job = assert_success(
        client.get(
            f"{api_prefix}/jobs/{job_id}",
            headers=identity.owner_headers(),
        )
    )["job"]
    assert job["status"] == "succeeded"
    assert job["attempt_count"] == 1


def test_unknown_submission_is_not_uploaded_again_without_provider_idempotency(
    client: httpx.Client,
    app: FastAPI,
    settings: Settings,
    api_prefix: str,
    identity: Identity,
    sealed_meeting: dict[str, object],
) -> None:
    upload = _upload(
        client,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=str(sealed_meeting["id"]),
        key="transcription-unknown-submit-0001",
    )
    job_id = UUID(str(upload["transcription_task"]["id"]))  # type: ignore[index]
    asyncio.run(_make_unknown_submission(app, job_id))

    provider = FakeAsrProvider()
    safe_settings = _worker_settings(
        settings,
        worker_id="safe-recovery-worker",
    ).model_copy(
        update={"asr_submission_idempotency_supported": False}
    )
    worker = TranscriptionWorker(
        database=app.state.database,
        provider=provider,
        settings=safe_settings,
    )
    assert asyncio.run(worker.run_once()) is True
    assert provider.submit_calls == 0
    job = assert_success(
        client.get(
            f"{api_prefix}/jobs/{job_id}",
            headers=identity.owner_headers(),
        )
    )["job"]
    assert job["status"] == "failed"
    assert job["error_code"] == "ASR_SUBMISSION_OUTCOME_UNKNOWN"


def test_restart_does_not_reset_the_provider_poll_timeout_window(
    client: httpx.Client,
    app: FastAPI,
    settings: Settings,
    api_prefix: str,
    identity: Identity,
    sealed_meeting: dict[str, object],
) -> None:
    upload = _upload(
        client,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=str(sealed_meeting["id"]),
        key="transcription-expired-poll-0001",
    )
    job_id = UUID(str(upload["transcription_task"]["id"]))  # type: ignore[index]
    asyncio.run(_expire_provider_poll_window(app, job_id))
    provider = FakeAsrProvider()
    worker = TranscriptionWorker(
        database=app.state.database,
        provider=provider,
        settings=_worker_settings(settings),
    )
    assert asyncio.run(worker.run_once()) is True
    assert provider.submit_calls == 0
    assert provider.status_calls == 0
    job = assert_success(
        client.get(
            f"{api_prefix}/jobs/{job_id}",
            headers=identity.owner_headers(),
        )
    )["job"]
    assert job["status"] == "failed"
    assert job["error_code"] == "TRANSCRIPTION_TIMEOUT"


def test_manual_retry_reuses_an_existing_provider_job_instead_of_uploading(
    client: httpx.Client,
    app: FastAPI,
    settings: Settings,
    api_prefix: str,
    identity: Identity,
    sealed_meeting: dict[str, object],
) -> None:
    upload = _upload(
        client,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=str(sealed_meeting["id"]),
        key="transcription-manual-resume-0001",
    )
    job_id = UUID(str(upload["transcription_task"]["id"]))  # type: ignore[index]
    asyncio.run(_make_failed_job_with_provider_id(app, job_id))
    provider = FakeAsrProvider()
    app.state.asr_provider = provider

    retried = assert_success(
        client.post(
            f"{api_prefix}/jobs/{job_id}/retry",
            headers={
                **identity.owner_headers(),
                "Idempotency-Key": "manual-resume-existing-0001",
            },
            json={"reason": "user_requested"},
        )
    )
    assert retried["job"]["status"] == "queued"
    assert provider.status_calls == 1

    worker = TranscriptionWorker(
        database=app.state.database,
        provider=provider,
        settings=_worker_settings(settings),
    )
    assert asyncio.run(worker.run_once()) is True
    assert provider.submit_calls == 0
    assert provider.status_calls == 2
    job = assert_success(
        client.get(
            f"{api_prefix}/jobs/{job_id}",
            headers=identity.owner_headers(),
        )
    )["job"]
    assert job["status"] == "succeeded"


class FailingStorageService(TranscriptionService):
    async def persist_result_and_succeed(
        self,
        session: AsyncSession,
        *,
        task: ProcessingTask,
        worker_id: str,
        result: AsrResult,
    ) -> Transcript:
        assert task.meeting_id is not None
        assert task.audio_id is not None
        transcript = Transcript(
            vault_id=task.vault_id,
            meeting_id=task.meeting_id,
            audio_id=task.audio_id,
            job_id=task.id,
            full_text="该记录必须随事务回滚。",
            provider=result.provider,
            provider_request_id=result.request_id,
        )
        session.add(transcript)
        await session.flush()
        raise RuntimeError("injected transcript storage failure")


def test_transcript_storage_failure_rolls_back_and_never_marks_success(
    client: httpx.Client,
    app: FastAPI,
    settings: Settings,
    api_prefix: str,
    identity: Identity,
    sealed_meeting: dict[str, object],
) -> None:
    upload = _upload(
        client,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=str(sealed_meeting["id"]),
        key="transcription-storage-rollback-0001",
    )
    job_id = UUID(str(upload["transcription_task"]["id"]))  # type: ignore[index]
    provider = FakeAsrProvider()
    worker = TranscriptionWorker(
        database=app.state.database,
        provider=provider,
        settings=_worker_settings(settings),
        service=FailingStorageService(),
    )
    assert asyncio.run(worker.run_once()) is True

    job = assert_success(
        client.get(
            f"{api_prefix}/jobs/{job_id}",
            headers=identity.owner_headers(),
        )
    )["job"]
    assert job["status"] == "retrying"
    assert job["error_code"] == "TRANSCRIPT_STORAGE_FAILED"
    assert asyncio.run(_count_transcripts(app, job_id)) == 0
    call_logs = asyncio.run(_read_call_logs(app, job_id))
    assert ("result", "success") in {
        (item.operation, item.outcome) for item in call_logs
    }

    asyncio.run(_make_retry_due(app, job_id))
    recovery_worker = TranscriptionWorker(
        database=app.state.database,
        provider=provider,
        settings=_worker_settings(
            settings,
            worker_id="transcript-storage-recovery-worker",
        ),
    )
    assert asyncio.run(recovery_worker.run_once()) is True
    recovered = assert_success(
        client.get(
            f"{api_prefix}/jobs/{job_id}",
            headers=identity.owner_headers(),
        )
    )["job"]
    assert recovered["status"] == "succeeded"
    assert provider.submit_calls == 1
    assert asyncio.run(_count_transcripts(app, job_id)) == 1


class BlockingAsrProvider(FakeAsrProvider):
    def __init__(self) -> None:
        super().__init__()
        self.submit_started = asyncio.Event()
        self.release_submit = asyncio.Event()

    async def submit(
        self,
        audio_file: str,
        *,
        idempotency_key: str | None = None,
        source_url: str | None = None,
    ) -> AsrSubmitResult:
        self.submit_started.set()
        await self.release_submit.wait()
        return await super().submit(
            audio_file,
            idempotency_key=idempotency_key,
            source_url=source_url,
        )


def test_two_workers_cannot_claim_or_submit_the_same_job(
    client: httpx.Client,
    app: FastAPI,
    settings: Settings,
    api_prefix: str,
    identity: Identity,
    sealed_meeting: dict[str, object],
) -> None:
    upload = _upload(
        client,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=str(sealed_meeting["id"]),
        key="transcription-two-workers-0001",
    )
    job_id = str(upload["transcription_task"]["id"])  # type: ignore[index]

    async def exercise() -> tuple[bool, bool, int]:
        provider = BlockingAsrProvider()
        first_worker = TranscriptionWorker(
            database=app.state.database,
            provider=provider,
            settings=_worker_settings(settings, worker_id="worker-concurrent-1"),
        )
        second_worker = TranscriptionWorker(
            database=app.state.database,
            provider=provider,
            settings=_worker_settings(settings, worker_id="worker-concurrent-2"),
        )
        first_task = asyncio.create_task(first_worker.run_once())
        await provider.submit_started.wait()
        second_result = await second_worker.run_once()
        provider.release_submit.set()
        first_result = await first_task
        return first_result, second_result, provider.submit_calls

    first_result, second_result, submit_calls = asyncio.run(exercise())
    assert first_result is True
    assert second_result is False
    assert submit_calls == 1
    job = assert_success(
        client.get(
            f"{api_prefix}/jobs/{job_id}",
            headers=identity.owner_headers(),
        )
    )["job"]
    assert job["status"] == "succeeded"


def test_one_permanent_task_failure_does_not_stop_following_jobs(
    client: httpx.Client,
    app: FastAPI,
    settings: Settings,
    api_prefix: str,
    identity: Identity,
    sealed_meeting: dict[str, object],
) -> None:
    second_meeting_response = client.post(
        f"{api_prefix}/meetings",
        headers=identity.owner_headers(),
        json={
            "project_id": str(identity.project_a_id),
            "source_type": "meeting",
            "started_at": "2026-07-29T11:00:00+08:00",
            "ended_at": "2026-07-29T11:01:00+08:00",
            "source_timezone": "Asia/Shanghai",
            "classification": "L2",
            "capture_device_id": "test-recorder-02",
            "client_version": "1.2.3",
            "participants": [],
        },
    )
    assert second_meeting_response.status_code == 201
    second_meeting = second_meeting_response.json()["data"]
    first_upload = _upload(
        client,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=str(sealed_meeting["id"]),
        key="transcription-isolated-failure-0001",
    )
    second_upload = _upload(
        client,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=str(second_meeting["id"]),
        key="transcription-isolated-success-0001",
    )
    job_ids = {
        str(first_upload["transcription_task"]["id"]),  # type: ignore[index]
        str(second_upload["transcription_task"]["id"]),  # type: ignore[index]
    }
    provider = FirstPermanentFailureProvider()
    worker = TranscriptionWorker(
        database=app.state.database,
        provider=provider,
        settings=_worker_settings(settings),
    )

    assert asyncio.run(worker.run_once()) is True
    assert asyncio.run(worker.run_once()) is True
    assert asyncio.run(worker.run_once()) is False
    statuses = {
        assert_success(
            client.get(
                f"{api_prefix}/jobs/{job_id}",
                headers=identity.owner_headers(),
            )
        )["job"]["status"]
        for job_id in job_ids
    }
    assert statuses == {"failed", "succeeded"}
    assert provider.submit_calls == 2
