from __future__ import annotations

import hashlib
import os
import re
import unicodedata
import wave
from pathlib import Path, PurePosixPath
from uuid import NAMESPACE_URL, UUID, uuid4, uuid5

import sqlalchemy as sa
from fastapi import UploadFile
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError, ConflictError, NotFoundError
from app.models.audio import AudioFile
from app.models.enums import (
    CaptureState,
    IngestStatus,
    ProviderPolicy,
    SyncState,
    TaskStatus,
    TaskType,
)
from app.models.meeting import Meeting
from app.models.processing import ProcessingTask
from app.services.access import AccessContext
from app.services.audit import add_audit_event

_CHUNK_SIZE = 1024 * 1024
_MAX_AUDIO_BYTES = 500 * 1024 * 1024
_SHA256 = re.compile(r"^[0-9a-f]{64}$")
_ALLOWED_CONTENT_TYPES = frozenset({"audio/wav", "audio/x-wav"})


def _safe_unlink(path: Path | None) -> None:
    if path is None:
        return
    try:
        path.unlink(missing_ok=True)
    except OSError:
        # Cleanup is best effort; the original storage/database error remains primary.
        pass


def _sanitize_wav_filename(filename: str | None) -> str:
    normalized = unicodedata.normalize("NFKC", filename or "")
    leaf = normalized.replace("\\", "/").rsplit("/", 1)[-1]
    if Path(leaf).suffix.lower() != ".wav":
        raise AppError(
            code="INVALID_AUDIO_FORMAT",
            message="音频文件扩展名必须是 .wav",
            status_code=415,
        )
    stem = leaf[:-4]
    stem = re.sub(r"[^\w.-]+", "_", stem, flags=re.UNICODE).strip("._-")
    return f"{stem[:180] or 'audio'}.wav"


def _is_valid_wav(header: bytes, path: Path) -> bool:
    if len(header) < 12 or header[:4] != b"RIFF" or header[8:12] != b"WAVE":
        return False
    try:
        with wave.open(str(path), "rb") as wav_file:
            return (
                wav_file.getnchannels() > 0
                and wav_file.getframerate() > 0
                and wav_file.getsampwidth() > 0
                and wav_file.getnframes() > 0
            )
    except (EOFError, wave.Error):
        return False


def _wav_duration_ms(path: Path) -> int:
    try:
        with wave.open(str(path), "rb") as wav_file:
            frame_rate = wav_file.getframerate()
            frame_count = wav_file.getnframes()
    except (EOFError, wave.Error) as exc:
        raise AppError(
            code="INVALID_AUDIO_FORMAT",
            message="文件不是有效的 RIFF/WAVE 音频",
            status_code=415,
        ) from exc
    if frame_rate <= 0 or frame_count <= 0:
        raise AppError(
            code="INVALID_AUDIO_FORMAT",
            message="WAV 音频时长无效",
            status_code=415,
        )
    return max(1, round(frame_count * 1000 / frame_rate))


class AudioUploadService:
    async def _find_by_idempotency_key(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        idempotency_key: str,
    ) -> AudioFile | None:
        return await session.scalar(
            sa.select(AudioFile).where(
                AudioFile.vault_id == context.vault_id,
                AudioFile.idempotency_key == idempotency_key,
            )
        )

    async def _find_by_meeting(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        meeting_id: UUID,
    ) -> AudioFile | None:
        return await session.scalar(
            sa.select(AudioFile)
            .where(
                AudioFile.vault_id == context.vault_id,
                AudioFile.meeting_id == meeting_id,
            )
            .order_by(AudioFile.created_at.asc())
            .limit(1)
        )

    async def _get_transcription_task(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        audio: AudioFile,
    ) -> ProcessingTask:
        task = await session.scalar(
            sa.select(ProcessingTask).where(
                ProcessingTask.id == audio.transcription_task_id,
                ProcessingTask.vault_id == context.vault_id,
            )
        )
        if task is None:
            raise AppError(
                code="DATABASE_UNAVAILABLE",
                message="音频对应的转写任务记录不可用",
                status_code=503,
                retryable=True,
            )
        return task

    async def _replay(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        existing: AudioFile,
        meeting_id: UUID,
        declared_sha256: str,
        storage_root: Path,
    ) -> tuple[AudioFile, ProcessingTask, bool]:
        if existing.meeting_id != meeting_id or existing.sha256 != declared_sha256:
            raise ConflictError(
                code="IDEMPOTENCY_CONFLICT",
                message="同一 Idempotency-Key 对应了不同会议或音频文件",
            )
        stored_file = storage_root / str(existing.meeting_id) / existing.stored_filename
        if not stored_file.is_file():
            raise AppError(
                code="STORAGE_WRITE_FAILED",
                message="音频记录存在，但服务端文件缺失",
                status_code=503,
                retryable=True,
            )
        task = await self._get_transcription_task(
            session,
            context=context,
            audio=existing,
        )
        return existing, task, True

    async def upload(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        meeting_id: UUID,
        upload_file: UploadFile,
        declared_sha256: str,
        idempotency_key: str,
        storage_root: Path,
        max_upload_bytes: int,
        temp_root: Path | None = None,
    ) -> tuple[AudioFile, ProcessingTask, bool]:
        if not _SHA256.fullmatch(declared_sha256):
            raise AppError(
                code="VALIDATION_ERROR",
                message="sha256 必须是 64 位小写十六进制字符串",
                status_code=422,
            )

        root = storage_root
        maximum_bytes = min(max_upload_bytes, _MAX_AUDIO_BYTES)
        temp_path: Path | None = None
        final_path: Path | None = None
        temp_created = False
        final_created = False
        committed = False
        try:
            existing = await self._find_by_idempotency_key(
                session,
                context=context,
                idempotency_key=idempotency_key,
            )
            if existing is not None:
                return await self._replay(
                    session,
                    context=context,
                    existing=existing,
                    meeting_id=meeting_id,
                    declared_sha256=declared_sha256,
                    storage_root=root,
                )

            meeting = await session.scalar(
                sa.select(Meeting)
                .where(
                    Meeting.id == meeting_id,
                    Meeting.vault_id == context.vault_id,
                )
                .with_for_update()
            )
            if meeting is None:
                raise NotFoundError("会议", meeting_id)
            if (
                meeting.capture_state != CaptureState.SEALED
                or meeting.ended_at is None
            ):
                raise ConflictError(
                    code="MEETING_NOT_SEALED",
                    message="会议尚未封存，不能上传最终音频",
                )

            meeting_audio = await self._find_by_meeting(
                session,
                context=context,
                meeting_id=meeting_id,
            )
            if meeting_audio is not None:
                if meeting_audio.sha256 != declared_sha256:
                    raise ConflictError(
                        code="MEETING_AUDIO_CONFLICT",
                        message="该会议已关联另一份最终音频",
                    )
                return await self._replay(
                    session,
                    context=context,
                    existing=meeting_audio,
                    meeting_id=meeting_id,
                    declared_sha256=declared_sha256,
                    storage_root=root,
                )

            safe_filename = _sanitize_wav_filename(upload_file.filename)
            declared_content_type = (
                (upload_file.content_type or "").lower().split(";", 1)[0]
            )
            if declared_content_type not in _ALLOWED_CONTENT_TYPES:
                raise AppError(
                    code="INVALID_AUDIO_FORMAT",
                    message="WAV 文件 Content-Type 必须是 audio/wav 或 audio/x-wav",
                    status_code=415,
                )

            audio_id = uuid4()
            task_id = uuid4()
            stored_filename = f"{audio_id}.wav"
            target_directory = root / str(meeting_id)
            target_directory.mkdir(parents=True, exist_ok=True)
            final_path = target_directory / stored_filename
            temporary_directory = (temp_root or target_directory) / str(meeting_id)
            temporary_directory.mkdir(parents=True, exist_ok=True)
            if os.path.splitdrive(str(temporary_directory.resolve()))[0].casefold() != (
                os.path.splitdrive(str(target_directory.resolve()))[0].casefold()
            ):
                raise AppError(
                    code="STORAGE_WRITE_FAILED",
                    message="Temporary and final audio storage must use the same device.",
                    status_code=503,
                    retryable=True,
                )
            temp_path = temporary_directory / f".{audio_id}.uploading"

            digest = hashlib.sha256()
            header = bytearray()
            size_bytes = 0
            with temp_path.open("xb") as target:
                temp_created = True
                while chunk := await upload_file.read(_CHUNK_SIZE):
                    size_bytes += len(chunk)
                    if size_bytes > maximum_bytes:
                        raise AppError(
                            code="AUDIO_TOO_LARGE",
                            message="音频文件超过 500 MiB 限制",
                            status_code=413,
                            details={"maximum_bytes": maximum_bytes},
                        )
                    if len(header) < 12:
                        header.extend(chunk[: 12 - len(header)])
                    digest.update(chunk)
                    target.write(chunk)
                target.flush()
                os.fsync(target.fileno())

            if size_bytes == 0:
                raise AppError(
                    code="EMPTY_AUDIO_FILE",
                    message="音频文件不能为空",
                    status_code=422,
                )
            if not _is_valid_wav(bytes(header), temp_path):
                raise AppError(
                    code="INVALID_AUDIO_FORMAT",
                    message="文件不是有效的 RIFF/WAVE 音频",
                    status_code=415,
                )
            duration_ms = _wav_duration_ms(temp_path)
            calculated_sha256 = digest.hexdigest()
            if calculated_sha256 != declared_sha256:
                raise AppError(
                    code="AUDIO_HASH_MISMATCH",
                    message="客户端与服务端音频哈希不一致",
                    status_code=422,
                    details={
                        "declared_sha256": declared_sha256,
                        "calculated_sha256": calculated_sha256,
                    },
                )

            storage_path = PurePosixPath(
                "data",
                "audio",
                str(meeting_id),
                stored_filename,
            ).as_posix()
            task_idempotency_key = (
                "audio-transcription:"
                + hashlib.sha256(idempotency_key.encode("utf-8")).hexdigest()
            )
            authorization_decision_id = uuid5(
                NAMESPACE_URL,
                f"audio-upload-authorization:{audio_id}",
            )
            task = ProcessingTask(
                id=task_id,
                vault_id=context.vault_id,
                task_type=TaskType.TRANSCRIBE,
                status=TaskStatus.QUEUED,
                meeting_id=meeting.id,
                input_artifact_ref=storage_path,
                input_snapshot_hash=calculated_sha256,
                authorization_decision_id=authorization_decision_id,
                requested_by=context.actor_id,
                idempotency_key=task_idempotency_key,
                provider_policy=ProviderPolicy.PRIVATE_ONLY,
                task_metadata={"input_kind": "audio_file"},
                trace_id=context.request_id,
            )
            audio = AudioFile(
                id=audio_id,
                vault_id=context.vault_id,
                meeting_id=meeting.id,
                original_filename=safe_filename,
                stored_filename=stored_filename,
                storage_path=storage_path,
                content_type="audio/wav",
                size_bytes=size_bytes,
                duration_ms=duration_ms,
                sha256=calculated_sha256,
                idempotency_key=idempotency_key,
                created_by=context.actor_id,
                transcription_task_id=task_id,
            )
            # AudioFile has a database foreign key to ProcessingTask but no ORM
            # relationship to it. Flush the task first so PostgreSQL never tries
            # to insert the audio row before its referenced task exists. Both
            # flushes remain inside this transaction and are rolled back together.
            session.add(task)
            await session.flush()
            session.add(audio)
            await session.flush()
            # The task/audio association is completed only after both sides exist,
            # avoiding the circular foreign-key insert ordering on PostgreSQL.
            task.audio_id = audio.id
            meeting.sync_state = SyncState.FROZEN
            if meeting.ingest_status == IngestStatus.CAPTURED:
                meeting.ingest_status = IngestStatus.QUEUED
            add_audit_event(
                session,
                context=context,
                event_type="audio_file.uploaded",
                resource_type="audio_file",
                resource_id=audio.id,
                action="upload",
                classification=meeting.classification,
                metadata={
                    "meeting_id": str(meeting.id),
                    "sha256": calculated_sha256,
                    "size_bytes": size_bytes,
                },
            )
            add_audit_event(
                session,
                context=context,
                event_type="processing_task.queued",
                resource_type="processing_task",
                resource_id=task.id,
                action="queue",
                classification=meeting.classification,
                authorization_decision_id=authorization_decision_id,
                metadata={
                    "task_type": TaskType.TRANSCRIBE.value,
                    "input_snapshot_hash": calculated_sha256,
                },
            )

            await session.flush()
            if final_path.exists():
                raise AppError(
                    code="STORAGE_WRITE_FAILED",
                    message="服务端音频存储路径发生冲突",
                    status_code=500,
                    retryable=True,
                )
            temp_path.replace(final_path)
            temp_created = False
            final_created = True
            temp_path = None
            await session.commit()
            committed = True
            return audio, task, False
        except IntegrityError:
            await session.rollback()
            if temp_created:
                _safe_unlink(temp_path)
            if final_created and not committed:
                _safe_unlink(final_path)
            existing = await self._find_by_idempotency_key(
                session,
                context=context,
                idempotency_key=idempotency_key,
            )
            if existing is None:
                existing = await self._find_by_meeting(
                    session,
                    context=context,
                    meeting_id=meeting_id,
                )
            if existing is None:
                raise
            return await self._replay(
                session,
                context=context,
                existing=existing,
                meeting_id=meeting_id,
                declared_sha256=declared_sha256,
                storage_root=root,
            )
        except OSError as exc:
            await session.rollback()
            if temp_created:
                _safe_unlink(temp_path)
            if final_created and not committed:
                _safe_unlink(final_path)
            raise AppError(
                code="STORAGE_WRITE_FAILED",
                message="服务端文件保存失败",
                status_code=500,
                retryable=True,
            ) from exc
        except Exception:
            await session.rollback()
            if temp_created:
                _safe_unlink(temp_path)
            if final_created and not committed:
                _safe_unlink(final_path)
            raise
        finally:
            await upload_file.close()
