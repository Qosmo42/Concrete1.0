from __future__ import annotations

import argparse
import asyncio
import hashlib
import json
import logging
import sys
import wave
from datetime import UTC, datetime, timedelta
from pathlib import Path
from time import monotonic
from uuid import UUID, uuid4

import sqlalchemy as sa
from sqlalchemy.orm import selectinload
from starlette.datastructures import Headers, UploadFile

from app.asr import build_asr_provider
from app.core.config import Settings
from app.core.security import install_sensitive_log_filters, safe_error_message
from app.db.database import Database
from app.models.enums import (
    CaptureState,
    Classification,
    SourceType,
    TaskStatus,
)
from app.models.meeting import Meeting
from app.models.processing import ProcessingTask
from app.models.transcription import AsrCallLog, Transcript
from app.services.access import AccessContext, ActorRole
from app.services.audio import AudioUploadService
from app.workers.transcription import TranscriptionWorker


def _mask(value: str | None) -> str | None:
    if not value:
        return None
    if len(value) <= 12:
        return "[REDACTED]"
    return f"{value[:8]}...{value[-4:]}"


def _wav_duration(path: Path) -> float:
    if not path.is_file() or path.suffix.lower() != ".wav":
        raise ValueError("The smoke-test input must be an existing WAV file")
    try:
        with wave.open(str(path), "rb") as audio:
            duration = audio.getnframes() / audio.getframerate()
    except (EOFError, wave.Error) as exc:
        raise ValueError("The smoke-test input is not a valid WAV file") from exc
    if not 10 <= duration <= 30:
        raise ValueError("The smoke-test WAV duration must be between 10 and 30 seconds")
    return duration


async def _load_evidence(
    database: Database,
    *,
    job_id: UUID,
) -> tuple[ProcessingTask, Transcript | None, list[AsrCallLog]]:
    async with database.session() as session:
        task = await session.get(ProcessingTask, job_id)
        if task is None:
            raise RuntimeError("Smoke-test transcription job disappeared")
        transcript = await session.scalar(
            sa.select(Transcript)
            .options(selectinload(Transcript.segments))
            .where(Transcript.job_id == job_id)
        )
        calls = list(
            (
                await session.scalars(
                    sa.select(AsrCallLog)
                    .where(AsrCallLog.job_id == job_id)
                    .order_by(AsrCallLog.created_at, AsrCallLog.id)
                )
            ).all()
        )
        return task, transcript, calls


async def _run(audio_path: Path, report_path: Path) -> int:
    install_sensitive_log_filters()
    duration_seconds = _wav_duration(audio_path)
    settings = Settings()
    provider = build_asr_provider(settings)
    if provider is None:
        raise RuntimeError("ASR_PROVIDER is disabled")
    if settings.asr_provider not in {"aliyun_fun_asr", "xiaomi_mimo"}:
        raise RuntimeError("The real smoke test requires a supported ASR provider")
    expected_mode = (
        "file" if settings.asr_provider == "xiaomi_mimo" else "dashscope_temp"
    )
    if settings.asr_submit_mode != expected_mode:
        raise RuntimeError(f"The ASR smoke test requires ASR_SUBMIT_MODE={expected_mode}")

    worker_settings = settings.model_copy(
        update={"worker_id": f"d3-real-asr-smoke-{uuid4().hex[:8]}"}
    )
    database = Database(
        settings.database_url,
        echo=False,
        pool_size=settings.database_pool_size,
        max_overflow=settings.database_max_overflow,
    )
    vault_id = uuid4()
    actor_id = uuid4()
    meeting_id = uuid4()
    now = datetime.now(UTC)
    request_id = f"d3-real-asr-smoke-{uuid4()}"
    job_id: UUID | None = None
    try:
        async with database.transaction() as session:
            session.add(
                Meeting(
                    id=meeting_id,
                    vault_id=vault_id,
                    project_id=None,
                    source_type=SourceType.MEETING,
                    started_at=now - timedelta(seconds=duration_seconds),
                    ended_at=now,
                    source_timezone="Asia/Shanghai",
                    classification=Classification.L1,
                    capture_device_id="d3-real-asr-smoke",
                    client_version="d3-real-asr-smoke",
                    participant_refs=[],
                    capture_state=CaptureState.SEALED,
                )
            )

        context = AccessContext(
            vault_id=vault_id,
            actor_id=actor_id,
            actor_role=ActorRole.OWNER,
            project_id=None,
            classification_ceiling=Classification.L3,
            request_id=request_id,
        )
        digest = hashlib.sha256(audio_path.read_bytes()).hexdigest()  # noqa: ASYNC240
        with audio_path.open("rb") as audio_stream:
            upload = UploadFile(
                audio_stream,
                filename="d3-real-asr-smoke.wav",
                headers=Headers({"content-type": "audio/wav"}),
            )
            async with database.session() as session:
                _, task, replayed = await AudioUploadService().upload(
                    session,
                    context=context,
                    meeting_id=meeting_id,
                    upload_file=upload,
                    declared_sha256=digest,
                    idempotency_key=f"d3-real-asr-smoke-{uuid4()}",
                    storage_root=settings.audio_storage_root,
                    max_upload_bytes=settings.audio_max_upload_bytes,
                )
        if replayed:
            raise RuntimeError("A new smoke-test upload unexpectedly replayed")
        job_id = task.id
        async with database.transaction() as session:
            stored = await session.get(ProcessingTask, job_id)
            assert stored is not None
            stored.priority = 32_767

        worker = TranscriptionWorker(
            database=database,
            provider=provider,
            settings=worker_settings,
        )
        deadline = monotonic() + settings.asr_max_poll_seconds + 120
        task_state: ProcessingTask | None = None
        while monotonic() < deadline:
            await worker.run_once()
            task_state, _, _ = await _load_evidence(database, job_id=job_id)
            if task_state.status in {TaskStatus.SUCCEEDED, TaskStatus.FAILED}:
                break
            sleep_seconds = settings.worker_poll_interval_seconds
            if task_state.next_retry_at is not None:
                retry_delay = (
                    task_state.next_retry_at - datetime.now(UTC)
                ).total_seconds()
                sleep_seconds = max(0.1, min(retry_delay + 0.1, 30))
            await asyncio.sleep(sleep_seconds)
        if task_state is None:
            raise RuntimeError("Smoke-test worker did not observe its task")

        task_state, transcript, calls = await _load_evidence(
            database,
            job_id=job_id,
        )
        ordered_segments = (
            sorted(transcript.segments, key=lambda item: item.sequence)
            if transcript is not None
            else []
        )
        joined_text = "".join(item.text for item in ordered_segments)
        report = {
            "schema_version": 1,
            "executed_at": datetime.now(UTC).isoformat(),
            "provider": settings.asr_provider,
            "model": settings.asr_model,
            "submit_mode": settings.asr_submit_mode,
            "audio": {
                "duration_seconds": round(duration_seconds, 3),
                "sha256": digest,
                "content_included": False,
            },
            "job": {
                "job_id": str(job_id),
                "status": task_state.status.value,
                "attempt_count": task_state.attempt_count,
                "max_attempts": task_state.max_attempts,
                "provider_job_id_masked": _mask(task_state.provider_job_id),
                "provider_request_id_masked": _mask(
                    task_state.provider_request_id
                ),
                "provider_status": task_state.provider_status,
                "error_code": task_state.error_code,
                "error_message": (
                    safe_error_message(task_state.error_message)
                    if task_state.error_message
                    else None
                ),
                "created_at": task_state.created_at.isoformat(),
                "started_at": (
                    task_state.started_at.isoformat()
                    if task_state.started_at
                    else None
                ),
                "finished_at": (
                    task_state.finished_at.isoformat()
                    if task_state.finished_at
                    else None
                ),
            },
            "transcript": {
                "stored": transcript is not None,
                "segment_count": len(ordered_segments),
                "sequence_is_contiguous": [
                    item.sequence for item in ordered_segments
                ]
                == list(range(1, len(ordered_segments) + 1)),
                "time_order_is_valid": all(
                    item.start_ms < item.end_ms for item in ordered_segments
                ),
                "full_text_matches_segments": (
                    transcript is not None and transcript.full_text == joined_text
                ),
                "full_text_sha256": (
                    hashlib.sha256(joined_text.encode("utf-8")).hexdigest()
                    if joined_text
                    else None
                ),
                "text_included": False,
            },
            "asr_calls": [
                {
                    "operation": call.operation,
                    "outcome": call.outcome,
                    "duration_ms": call.duration_ms,
                    "request_id_masked": _mask(call.request_id),
                    "error_code": call.error_code,
                }
                for call in calls
            ],
            "asr_http_duration_ms_total": sum(
                call.duration_ms or 0 for call in calls
            ),
            "secrets_included": False,
        }
        report_path.parent.mkdir(parents=True, exist_ok=True)
        report_path.write_text(  # noqa: ASYNC240 - one small local JSON report
            json.dumps(report, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
        print(f"report={report_path.resolve()}")  # noqa: ASYNC240
        print(f"job_status={task_state.status.value}")
        print(f"segment_count={len(ordered_segments)}")
        print(
            "provider_job_id_masked="
            f"{report['job']['provider_job_id_masked']}"
        )
        return 0 if task_state.status == TaskStatus.SUCCEEDED else 1
    finally:
        await database.dispose()


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Run one billable, redacted, end-to-end ASR smoke test."
    )
    parser.add_argument("audio", type=Path)
    parser.add_argument(
        "--report",
        type=Path,
        default=Path("reports/real-asr-smoke.json"),
    )
    args = parser.parse_args()
    if sys.platform == "win32":
        asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())
    try:
        exit_code = asyncio.run(_run(args.audio.resolve(), args.report))
    except Exception as exc:
        logging.getLogger(__name__).error(
            "real ASR smoke test failed error=%s",
            safe_error_message(exc),
        )
        raise SystemExit(1) from exc
    raise SystemExit(exit_code)


if __name__ == "__main__":
    main()
