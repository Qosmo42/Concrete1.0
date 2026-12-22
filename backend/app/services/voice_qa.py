from __future__ import annotations

import hashlib
from datetime import UTC, datetime
from typing import Literal
from uuid import UUID, uuid4

import sqlalchemy as sa
from fastapi import UploadFile
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.errors import AppError, ConflictError, NotFoundError, PermissionDeniedError
from app.models.enums import (
    Classification,
    ProviderPolicy,
    TaskStatus,
    TaskType,
    VoiceQaSessionStatus,
    VoiceQaTurnStatus,
)
from app.models.meeting import Meeting
from app.models.processing import ProcessingTask
from app.models.voice_qa import VoiceQaSession, VoiceQaTurn
from app.schemas.voice_qa import (
    VoiceQaCitationRead,
    VoiceQaSessionCreate,
    VoiceQaTurnRead,
)
from app.services.access import AccessContext, classification_rank, may_access_item
from app.services.audit import add_audit_event
from app.services.authorization import AuthorizationService
from app.services.voice_audio import validate_voice_wav
from app.services.voice_qa_storage import VoiceQaStorage

_TERMINAL_TURN_STATUSES = {
    VoiceQaTurnStatus.SUCCEEDED,
    VoiceQaTurnStatus.FAILED,
    VoiceQaTurnStatus.CANCELLED,
}


def _min_classification(left: Classification, right: Classification) -> Classification:
    return left if classification_rank(left) <= classification_rank(right) else right


class VoiceQaService:
    def __init__(self) -> None:
        self.authorization = AuthorizationService()

    @staticmethod
    async def get_recent_turns(
        session: AsyncSession,
        *,
        session_id: UUID,
    ) -> list[VoiceQaTurn]:
        rows = list(
            (
                await session.scalars(
                    sa.select(VoiceQaTurn)
                    .where(VoiceQaTurn.session_id == session_id)
                    .order_by(VoiceQaTurn.sequence.desc())
                    .limit(5)
                )
            ).all()
        )
        rows.reverse()
        return rows

    async def create_session(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        payload: VoiceQaSessionCreate,
    ) -> VoiceQaSession:
        project_id = payload.project_id
        meeting_id = payload.meeting_id
        external_mode = payload.external_mode or payload.authorization_profile_id is not None
        authorization_profile = None
        if external_mode:
            if payload.authorization_profile_id is None:
                raise AppError(
                    code="AUTHORIZATION_PROFILE_REQUIRED",
                    message="External voice answers require an active authorization card.",
                    status_code=422,
                )
            authorization_profile = await self.authorization.require_active_profile(
                session,
                context=context,
                profile_id=payload.authorization_profile_id,
            )
            if project_id is not None and project_id != authorization_profile.project_id:
                raise ConflictError(
                    code="VOICE_SCOPE_MISMATCH",
                    message="The authorization card belongs to a different project.",
                )
            project_id = authorization_profile.project_id
        meeting: Meeting | None = None
        if meeting_id is not None:
            meeting = await session.scalar(
                sa.select(Meeting).where(
                    Meeting.id == meeting_id,
                    Meeting.vault_id == context.vault_id,
                )
            )
            if meeting is None or not may_access_item(
                context,
                classification=meeting.classification,
                project_id=meeting.project_id,
            ):
                raise NotFoundError("Voice QA meeting", meeting_id)
            if project_id is not None and project_id != meeting.project_id:
                raise ConflictError(
                    code="VOICE_SCOPE_MISMATCH",
                    message="The requested project does not contain the meeting.",
                )
            project_id = meeting.project_id
        if context.actor_role.value == "project_member":
            if context.project_id is None or project_id != context.project_id:
                raise PermissionDeniedError("The voice QA scope is outside the current project.")
        requested_max = payload.classification_max or context.classification_ceiling
        classification_max = _min_classification(requested_max, context.classification_ceiling)
        if authorization_profile is not None:
            classification_max = _min_classification(
                classification_max,
                authorization_profile.classification_max,
            )
        if meeting is not None and classification_rank(
            meeting.classification
        ) > classification_rank(classification_max):
            raise PermissionDeniedError("The meeting exceeds the voice QA classification scope.")
        scope_contains_l3 = (
            meeting is not None and meeting.classification == Classification.L3
        ) or (meeting is None and classification_max == Classification.L3)
        if (
            authorization_profile.allowed_provider_policy
            if authorization_profile is not None
            else payload.provider_policy
        ) == ProviderPolicy.ALLOW_APPROVED_THIRD_PARTY and scope_contains_l3:
            raise PermissionDeniedError("L3 voice QA cannot use third-party model providers.")
        voice_session = VoiceQaSession(
            vault_id=context.vault_id,
            project_id=project_id,
            meeting_id=meeting_id,
            created_by=context.actor_id,
            provider_policy=(
                authorization_profile.allowed_provider_policy
                if authorization_profile is not None
                else payload.provider_policy
            ),
            classification_max=classification_max,
            external_mode=external_mode,
            authorization_profile_id=(
                authorization_profile.id if authorization_profile is not None else None
            ),
            authorization_profile_version=(
                authorization_profile.row_version if authorization_profile is not None else None
            ),
            requires_confirmation=(
                authorization_profile.require_confirmation
                if authorization_profile is not None
                else False
            ),
        )
        session.add(voice_session)
        await session.flush()
        add_audit_event(
            session,
            context=context,
            event_type="voice_qa.session_created",
            resource_type="voice_qa_session",
            resource_id=voice_session.id,
            action="create",
            classification=classification_max,
            metadata={
                "project_id": str(project_id) if project_id else None,
                "meeting_id": str(meeting_id) if meeting_id else None,
                "authorization_profile_id": (
                    str(authorization_profile.id) if authorization_profile is not None else None
                ),
            },
        )
        await session.commit()
        await session.refresh(voice_session)
        return voice_session

    async def get_session(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        session_id: UUID,
        for_update: bool = False,
    ) -> VoiceQaSession:
        statement = sa.select(VoiceQaSession).where(
            VoiceQaSession.id == session_id,
            VoiceQaSession.vault_id == context.vault_id,
        )
        if for_update:
            statement = statement.with_for_update()
        voice_session = await session.scalar(statement)
        if voice_session is None or not may_access_item(
            context,
            classification=voice_session.classification_max,
            project_id=voice_session.project_id,
            requested_project_id=voice_session.project_id,
            requested_max=voice_session.classification_max,
        ):
            raise NotFoundError("Voice QA session", session_id)
        return voice_session

    async def end_session(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        session_id: UUID,
        storage: VoiceQaStorage,
    ) -> tuple[VoiceQaSession, bool]:
        voice_session = await self.get_session(
            session, context=context, session_id=session_id, for_update=True
        )
        replayed = voice_session.status == VoiceQaSessionStatus.ENDED
        if not replayed:
            voice_session.status = VoiceQaSessionStatus.ENDED
            voice_session.ended_at = datetime.now(UTC)
            references = list(
                (
                    await session.scalars(
                        sa.select(VoiceQaTurn.question_audio_ref).where(
                            VoiceQaTurn.session_id == session_id
                        )
                    )
                ).all()
            )
            storage.delete_session_questions(session_id, references)
            add_audit_event(
                session,
                context=context,
                event_type="voice_qa.session_ended",
                resource_type="voice_qa_session",
                resource_id=session_id,
                action="end",
                classification=voice_session.classification_max,
            )
            await session.commit()
            await session.refresh(voice_session)
        return voice_session, replayed

    async def create_turn(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        session_id: UUID,
        upload_file: UploadFile,
        declared_sha256: str,
        idempotency_key: str,
        client_duration_ms: int,
        client_version: str,
        settings: Settings,
        storage: VoiceQaStorage,
    ) -> tuple[VoiceQaTurn, bool]:
        voice_session = await self.get_session(
            session, context=context, session_id=session_id, for_update=True
        )
        if voice_session.status != VoiceQaSessionStatus.ACTIVE:
            raise ConflictError(
                code="VOICE_SESSION_ENDED",
                message="The voice QA session has ended.",
            )
        if voice_session.authorization_profile_id is not None:
            assert voice_session.authorization_profile_version is not None
            await self.authorization.revalidate_session_profile(
                session,
                context=context,
                profile_id=voice_session.authorization_profile_id,
                expected_version=voice_session.authorization_profile_version,
            )
        existing = await session.scalar(
            sa.select(VoiceQaTurn).where(
                VoiceQaTurn.session_id == session_id,
                VoiceQaTurn.idempotency_key == idempotency_key,
            )
        )
        if existing is not None:
            if existing.question_audio_sha256 != declared_sha256:
                raise ConflictError(
                    code="IDEMPOTENCY_CONFLICT",
                    message="The idempotency key was used for different voice audio.",
                )
            return existing, True
        content = await upload_file.read(settings.voice_qa_max_audio_bytes + 1)
        digest = hashlib.sha256(content).hexdigest()
        if digest != declared_sha256:
            raise AppError(
                code="VOICE_AUDIO_HASH_MISMATCH",
                message="The uploaded voice audio SHA-256 does not match.",
                status_code=422,
            )
        validated = validate_voice_wav(
            content,
            maximum_bytes=settings.voice_qa_max_audio_bytes,
            maximum_duration_ms=settings.voice_qa_max_duration_ms,
            minimum_rms=settings.voice_qa_min_rms,
            declared_duration_ms=client_duration_ms,
        )
        current_sequence = await session.scalar(
            sa.select(sa.func.coalesce(sa.func.max(VoiceQaTurn.sequence), 0)).where(
                VoiceQaTurn.session_id == session_id
            )
        )
        sequence = int(current_sequence or 0) + 1
        turn = VoiceQaTurn(
            session_id=session_id,
            sequence=sequence,
            idempotency_key=idempotency_key,
            client_version=client_version,
            question_audio_ref="voice-qa/pending/question.wav",
            question_audio_sha256=digest,
            question_duration_ms=validated.duration_ms,
            requires_confirmation=voice_session.requires_confirmation,
        )
        session.add(turn)
        await session.flush()
        reference: str | None = None
        try:
            reference, stored_hash = storage.write_bytes_atomic(
                session_id=session_id,
                turn_id=turn.id,
                filename="question.wav",
                content=validated.content,
            )
            if stored_hash != digest:
                raise AppError(
                    code="VOICE_AUDIO_HASH_MISMATCH",
                    message="The stored voice audio SHA-256 does not match.",
                    status_code=422,
                )
            turn.question_audio_ref = reference
            task = ProcessingTask(
                vault_id=context.vault_id,
                task_type=TaskType.VOICE_QA,
                meeting_id=voice_session.meeting_id,
                input_artifact_ref=reference,
                input_snapshot_hash=digest,
                authorization_decision_id=uuid4(),
                requested_by=context.actor_id,
                idempotency_key=f"voice-qa:{session_id}:{idempotency_key}",
                provider_policy=voice_session.provider_policy,
                task_metadata={
                    "turn_id": str(turn.id),
                    "session_id": str(session_id),
                    "project_id": (
                        str(voice_session.project_id) if voice_session.project_id else None
                    ),
                    "classification_max": voice_session.classification_max.value,
                    "authorization_profile_id": (
                        str(voice_session.authorization_profile_id)
                        if voice_session.authorization_profile_id is not None
                        else None
                    ),
                    "authorization_profile_version": (voice_session.authorization_profile_version),
                },
                max_attempts=3,
                trace_id=context.request_id,
            )
            session.add(task)
            await session.flush()
            turn.processing_task_id = task.id
            add_audit_event(
                session,
                context=context,
                event_type="voice_qa.turn_recorded",
                resource_type="voice_qa_turn",
                resource_id=turn.id,
                action="queue",
                classification=voice_session.classification_max,
                metadata={
                    "question_audio_sha256": digest,
                    "duration_ms": validated.duration_ms,
                },
            )
            await session.commit()
        except Exception:
            await session.rollback()
            storage.delete_reference(reference)
            raise
        await session.refresh(turn)
        return turn, False

    async def create_text_turn(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        session_id: UUID,
        question: str,
        idempotency_key: str,
        client_version: str,
        authorization_profile_id: UUID | None,
        storage: VoiceQaStorage,
    ) -> tuple[VoiceQaTurn, bool]:
        voice_session = await self.get_session(
            session, context=context, session_id=session_id, for_update=True
        )
        if voice_session.status != VoiceQaSessionStatus.ACTIVE:
            raise ConflictError(
                code="VOICE_SESSION_ENDED",
                message="The voice QA session has ended.",
            )
        if voice_session.authorization_profile_id is None:
            raise AppError(
                code="AUTHORIZATION_PROFILE_REQUIRED",
                message="Text voice turns require an authorization card.",
                status_code=422,
            )
        if (
            authorization_profile_id is not None
            and authorization_profile_id != voice_session.authorization_profile_id
        ):
            raise AppError(
                code="AUTHORIZATION_PROJECT_MISMATCH",
                message="The authorization card does not match the voice session.",
                status_code=403,
            )
        assert voice_session.authorization_profile_version is not None
        await self.authorization.revalidate_session_profile(
            session,
            context=context,
            profile_id=voice_session.authorization_profile_id,
            expected_version=voice_session.authorization_profile_version,
        )
        normalized_question = question.strip()
        if not normalized_question:
            raise AppError(
                code="VOICE_QUESTION_EMPTY",
                message="The text question is empty.",
                status_code=422,
            )
        question_bytes = normalized_question.encode("utf-8")
        digest = hashlib.sha256(question_bytes).hexdigest()
        existing = await session.scalar(
            sa.select(VoiceQaTurn).where(
                VoiceQaTurn.session_id == session_id,
                VoiceQaTurn.idempotency_key == idempotency_key,
            )
        )
        if existing is not None:
            if (
                existing.question_text_sha256 != digest
                or not existing.question_audio_ref.endswith("/question.txt")
            ):
                raise ConflictError(
                    code="IDEMPOTENCY_CONFLICT",
                    message="The idempotency key was used for a different question.",
                )
            return existing, True
        current_sequence = await session.scalar(
            sa.select(sa.func.coalesce(sa.func.max(VoiceQaTurn.sequence), 0)).where(
                VoiceQaTurn.session_id == session_id
            )
        )
        sequence = int(current_sequence or 0) + 1
        turn = VoiceQaTurn(
            session_id=session_id,
            sequence=sequence,
            idempotency_key=idempotency_key,
            client_version=client_version,
            question_audio_ref="voice-qa/pending/question.txt",
            question_audio_sha256=digest,
            # Legacy storage columns remain non-null. Public schemas expose
            # these audio-only fields as null for text turns.
            question_duration_ms=1,
            question_text_sha256=digest,
            asr_completed_at=datetime.now(UTC),
            requires_confirmation=voice_session.requires_confirmation,
        )
        session.add(turn)
        await session.flush()
        reference: str | None = None
        try:
            reference, stored_hash = storage.write_bytes_atomic(
                session_id=session_id,
                turn_id=turn.id,
                filename="question.txt",
                content=question_bytes,
            )
            if stored_hash != digest:
                raise AppError(
                    code="VOICE_TEXT_HASH_MISMATCH",
                    message="The stored text question failed its integrity check.",
                    status_code=422,
                )
            turn.question_audio_ref = reference
            task = ProcessingTask(
                vault_id=context.vault_id,
                task_type=TaskType.VOICE_QA,
                meeting_id=voice_session.meeting_id,
                input_artifact_ref=reference,
                input_snapshot_hash=digest,
                authorization_decision_id=uuid4(),
                requested_by=context.actor_id,
                idempotency_key=f"voice-qa:{session_id}:{idempotency_key}",
                provider_policy=voice_session.provider_policy,
                task_metadata={
                    "turn_id": str(turn.id),
                    "session_id": str(session_id),
                    "input_kind": "text",
                    "project_id": (
                        str(voice_session.project_id) if voice_session.project_id else None
                    ),
                    "classification_max": voice_session.classification_max.value,
                    "authorization_profile_id": str(voice_session.authorization_profile_id),
                    "authorization_profile_version": voice_session.authorization_profile_version,
                },
                max_attempts=3,
                trace_id=context.request_id,
            )
            session.add(task)
            await session.flush()
            turn.processing_task_id = task.id
            add_audit_event(
                session,
                context=context,
                event_type="voice_qa.text_turn_recorded",
                resource_type="voice_qa_turn",
                resource_id=turn.id,
                action="queue",
                classification=voice_session.classification_max,
                metadata={"question_hash": digest, "input_kind": "text"},
            )
            await session.commit()
        except Exception:
            await session.rollback()
            storage.delete_reference(reference)
            raise
        await session.refresh(turn)
        return turn, False

    async def get_turn(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        turn_id: UUID,
        for_update: bool = False,
    ) -> tuple[VoiceQaTurn, VoiceQaSession]:
        statement = (
            sa.select(VoiceQaTurn, VoiceQaSession)
            .join(VoiceQaSession, VoiceQaSession.id == VoiceQaTurn.session_id)
            .where(
                VoiceQaTurn.id == turn_id,
                VoiceQaSession.vault_id == context.vault_id,
            )
        )
        if for_update:
            statement = statement.with_for_update()
        row = (await session.execute(statement)).one_or_none()
        if row is None:
            raise NotFoundError("Voice QA turn", turn_id)
        turn, voice_session = row
        if not may_access_item(
            context,
            classification=voice_session.classification_max,
            project_id=voice_session.project_id,
            requested_project_id=voice_session.project_id,
            requested_max=voice_session.classification_max,
        ):
            raise NotFoundError("Voice QA turn", turn_id)
        return turn, voice_session

    async def cancel_turn(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        turn_id: UUID,
    ) -> tuple[VoiceQaTurn, bool]:
        turn, voice_session = await self.get_turn(
            session, context=context, turn_id=turn_id, for_update=True
        )
        replayed = turn.status in _TERMINAL_TURN_STATUSES
        if not replayed:
            turn.status = VoiceQaTurnStatus.CANCELLED
            turn.completed_at = datetime.now(UTC)
            if turn.processing_task_id is not None:
                task = await session.get(ProcessingTask, turn.processing_task_id)
                if task is not None and task.status in {
                    TaskStatus.QUEUED,
                    TaskStatus.RUNNING,
                }:
                    task.status = TaskStatus.CANCELLED
                    task.finished_at = turn.completed_at
                    task.lease_owner = None
                    task.lease_expires_at = None
                    task.heartbeat_at = None
            add_audit_event(
                session,
                context=context,
                event_type="voice_qa.turn_cancelled",
                resource_type="voice_qa_turn",
                resource_id=turn.id,
                action="cancel",
                classification=voice_session.classification_max,
            )
            await session.commit()
            await session.refresh(turn)
        return turn, replayed

    async def retry_turn(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        turn_id: UUID,
    ) -> tuple[VoiceQaTurn, Literal["asr", "qa", "tts"]]:
        turn, _ = await self.get_turn(session, context=context, turn_id=turn_id, for_update=True)
        if turn.status != VoiceQaTurnStatus.FAILED or not turn.retryable:
            raise ConflictError(
                code="VOICE_TURN_NOT_RETRYABLE",
                message="Only retryable failed voice turns can be retried.",
            )
        resumed_from: Literal["asr", "qa", "tts"] = (
            "tts" if turn.answer_text_sha256 else "qa" if turn.question_text_sha256 else "asr"
        )
        turn.status = VoiceQaTurnStatus.RECORDED
        turn.error_code = None
        turn.retryable = False
        turn.completed_at = None
        if resumed_from == "asr":
            turn.asr_provider_job_id = None
            turn.asr_request_id = None
            turn.asr_completed_at = None
        if resumed_from == "asr":
            turn.question_text_sha256 = None
            turn.answer_text_sha256 = None
            turn.qa_completed_at = None
            turn.qa_mode = None
            turn.citation_count = 0
            turn.citation_refs = []
        elif resumed_from == "qa":
            turn.answer_text_sha256 = None
            turn.qa_completed_at = None
            turn.qa_mode = None
            turn.citation_count = 0
            turn.citation_refs = []
        # A crash can happen after an atomically verified TTS checkpoint but
        # before publishing the terminal status.  Preserve that checkpoint so
        # the next leased Worker validates and reuses it instead of paying TTS
        # again.  Partial metadata cannot qualify for reuse and is reset.
        has_answer_checkpoint = bool(
            resumed_from == "tts" and turn.answer_audio_ref and turn.answer_audio_sha256
        )
        if not has_answer_checkpoint:
            turn.answer_audio_ref = None
            turn.answer_audio_sha256 = None
            turn.answer_duration_ms = None
            turn.answer_content_type = None
            turn.tts_provider = None
            turn.tts_model = None
            turn.tts_voice = None
            turn.tts_request_id = None
        task = await session.get(ProcessingTask, turn.processing_task_id)
        if task is None:
            raise ConflictError(
                code="VOICE_TASK_MISSING",
                message="The voice task cannot be resumed.",
            )
        task.status = TaskStatus.QUEUED
        task.available_at = datetime.now(UTC)
        task.finished_at = None
        task.error_code = None
        task.error_message = None
        task.lease_owner = None
        task.lease_expires_at = None
        task.heartbeat_at = None
        await session.commit()
        await session.refresh(turn)
        return turn, resumed_from

    @staticmethod
    def to_read(
        turn: VoiceQaTurn,
        *,
        storage: VoiceQaStorage | None = None,
    ) -> VoiceQaTurnRead:
        citations = [VoiceQaCitationRead.model_validate(item) for item in turn.citation_refs]
        input_kind: Literal["audio", "text"] = (
            "text" if turn.question_audio_ref.endswith("/question.txt") else "audio"
        )
        answer: str | None = None
        if storage is not None and turn.answer_text_ref and turn.answer_text_sha256:
            answer = storage.read_text_checkpoint(
                turn.answer_text_ref,
                expected_sha256=turn.answer_text_sha256,
                kind="answer",
            )
        return VoiceQaTurnRead(
            id=turn.id,
            session_id=turn.session_id,
            sequence=turn.sequence,
            status=turn.status,
            input_kind=input_kind,
            question_audio_sha256=(
                turn.question_audio_sha256 if input_kind == "audio" else None
            ),
            question_duration_ms=(turn.question_duration_ms if input_kind == "audio" else None),
            question_text_sha256=turn.question_text_sha256,
            asr_provider=turn.asr_provider,
            asr_model=turn.asr_model,
            qa_mode=turn.qa_mode,
            citation_count=turn.citation_count,
            citations=citations,
            answer=answer,
            no_reliable_knowledge=turn.no_reliable_knowledge,
            answer_audio_sha256=turn.answer_audio_sha256,
            answer_duration_ms=turn.answer_duration_ms,
            answer_content_type=turn.answer_content_type,
            tts_provider=turn.tts_provider,
            tts_model=turn.tts_model,
            tts_voice=turn.tts_voice,
            error_code=turn.error_code,
            retryable=turn.retryable,
            requires_confirmation=turn.requires_confirmation,
            created_at=turn.created_at,
            completed_at=turn.completed_at,
        )
