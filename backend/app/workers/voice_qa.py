from __future__ import annotations

import asyncio
import contextlib
import hashlib
import re
import wave
from datetime import UTC, datetime
from typing import NoReturn
from uuid import UUID

import sqlalchemy as sa
from sqlalchemy.ext.asyncio import AsyncSession

from app.asr import AsrProvider, AsrProviderError, AsrResult, ProviderJobState
from app.core.config import Settings
from app.core.errors import AppError
from app.core.security import mask_tracking_id
from app.db.database import Database
from app.models.authorization import ProjectAuthorizationProfile
from app.models.enums import (
    AuthorizationProfileStatus,
    KnowledgeIndexStatus,
    ProviderPolicy,
    TaskStatus,
    TaskType,
    VoiceQaSessionStatus,
    VoiceQaTurnStatus,
)
from app.models.knowledge import KnowledgeChunkIndex, KnowledgeObject
from app.models.meeting import Meeting
from app.models.privacy import PrivacySettings
from app.models.processing import ProcessingTask
from app.models.voice_qa import VoiceQaSession, VoiceQaTurn
from app.schemas.knowledge import QACitation, QARequest, QAResponseData, SearchFilters
from app.services.access import AccessContext, ActorRole, may_access_item
from app.services.audit import add_audit_event
from app.services.model_gateway import ModelGateway, ModelGatewayError
from app.services.qa import QAService
from app.services.voice_audio import validate_answer_wav
from app.services.voice_qa_storage import VoiceQaStorage
from app.tts import TtsProvider, TtsProviderError, TtsRequest, TtsResult
from app.workers.runner import TaskWorker

_AMBIGUOUS_REFERENCE = re.compile(
    r"(?i)(?:这(?:个|件|项)?|该(?:事项|决定|任务)?|上面|刚才|那个|它|他|她|"
    r"this|that|it|they|previous)"
)
_CLARIFICATION_ANSWER = "我无法从最近五轮的引用中确定你指的内容，请说得更具体一些。"


class _VoiceTurnCancelled(RuntimeError):
    pass


class VoiceQaWorker:
    """Leased pipeline with hashed, controlled text checkpoints and safe logs."""

    def __init__(
        self,
        *,
        database: Database,
        asr_provider: AsrProvider,
        gateway: ModelGateway,
        tts_provider: TtsProvider,
        settings: Settings,
    ) -> None:
        self.database = database
        self.asr_provider = asr_provider
        self.gateway = gateway
        self.tts_provider = tts_provider
        self.settings = settings
        self.storage = VoiceQaStorage(settings)
        self.qa_service = QAService(settings, gateway)
        self._stage_cache: dict[UUID, tuple[str, QAResponseData | None]] = {}
        self.worker_id = f"{settings.worker_id}-voice-qa"
        self.runner = TaskWorker(
            database=database,
            worker_id=self.worker_id,
            lease_seconds=settings.worker_lease_seconds,
            handlers={TaskType.VOICE_QA: self._handle},
            task_types={TaskType.VOICE_QA},
            revalidate_authorization=self._revalidate_authorization,
        )

    async def run_once(self) -> bool:
        self.storage.cleanup_expired_answers(
            retention_hours=self.settings.voice_qa_answer_retention_hours
        )
        return await self.runner.run_once()

    async def _revalidate_authorization(self, task: ProcessingTask) -> bool:
        try:
            turn_id = UUID(str(task.task_metadata.get("turn_id")))
        except ValueError:
            return False
        async with self.database.transaction() as session:
            row = (
                await session.execute(
                    sa.select(VoiceQaTurn, VoiceQaSession)
                    .join(VoiceQaSession, VoiceQaSession.id == VoiceQaTurn.session_id)
                    .where(
                        VoiceQaTurn.id == turn_id,
                        VoiceQaTurn.processing_task_id == task.id,
                        VoiceQaSession.vault_id == task.vault_id,
                    )
                )
            ).one_or_none()
            if row is None:
                return False
            turn, voice_session = row
            current_project_id = (
                str(voice_session.project_id) if voice_session.project_id is not None else None
            )
            valid = (
                self.settings.runtime_mode != "usb_license"
                or self.settings.vault_storage_root is not None
            ) and (
                voice_session.status == VoiceQaSessionStatus.ACTIVE
                and turn.status
                in {
                    VoiceQaTurnStatus.RECORDED,
                    VoiceQaTurnStatus.TRANSCRIBING,
                    VoiceQaTurnStatus.SEARCHING,
                    VoiceQaTurnStatus.ANSWERING,
                    VoiceQaTurnStatus.SYNTHESIZING,
                    VoiceQaTurnStatus.FAILED,
                }
                and voice_session.provider_policy == task.provider_policy
                and current_project_id == task.task_metadata.get("project_id")
                and voice_session.classification_max.value
                == task.task_metadata.get("classification_max")
            )
            if valid and voice_session.authorization_profile_id is None:
                valid = not voice_session.external_mode
            elif valid:
                profile = await session.scalar(
                    sa.select(ProjectAuthorizationProfile).where(
                        ProjectAuthorizationProfile.id
                        == voice_session.authorization_profile_id,
                        ProjectAuthorizationProfile.vault_id == voice_session.vault_id,
                    )
                )
                valid = bool(
                    profile is not None
                    and profile.deleted_at is None
                    and profile.status == AuthorizationProfileStatus.ACTIVE
                    and profile.row_version == voice_session.authorization_profile_version
                )
            if not valid and turn.status not in {
                VoiceQaTurnStatus.SUCCEEDED,
                VoiceQaTurnStatus.CANCELLED,
            }:
                turn.status = VoiceQaTurnStatus.FAILED
                turn.error_code = "AUTHORIZATION_RECHECK_REQUIRED"
                turn.retryable = False
                turn.completed_at = datetime.now(UTC)
            return valid

    @staticmethod
    def _context(task: ProcessingTask, voice_session: VoiceQaSession) -> AccessContext:
        return AccessContext(
            vault_id=task.vault_id,
            actor_id=voice_session.created_by,
            actor_role=ActorRole.OWNER,
            project_id=voice_session.project_id,
            classification_ceiling=voice_session.classification_max,
            request_id=task.trace_id or str(task.id),
        )

    @staticmethod
    async def _revalidate_profile(
        session: AsyncSession,
        voice_session: VoiceQaSession,
        *,
        for_update: bool = False,
    ) -> None:
        if voice_session.authorization_profile_id is None:
            if voice_session.external_mode:
                raise AppError(
                    code="AUTHORIZATION_PROFILE_REQUIRED",
                    message="External voice answers require an authorization card.",
                    status_code=422,
                )
            return
        statement = (
            sa.select(ProjectAuthorizationProfile)
            .execution_options(populate_existing=True)
            .where(
                ProjectAuthorizationProfile.id == voice_session.authorization_profile_id,
                ProjectAuthorizationProfile.vault_id == voice_session.vault_id,
            )
        )
        if for_update:
            statement = statement.with_for_update()
        profile = await session.scalar(statement)
        if (
            profile is None
            or profile.deleted_at is not None
            or profile.status != AuthorizationProfileStatus.ACTIVE
        ):
            raise AppError(
                code="AUTHORIZATION_PROFILE_INACTIVE",
                message="The authorization card is inactive.",
                status_code=409,
            )
        if profile.row_version != voice_session.authorization_profile_version:
            raise AppError(
                code="AUTHORIZATION_VERSION_CHANGED",
                message="The authorization card changed during the voice answer.",
                status_code=409,
            )

    async def _require_voice_privacy(
        self,
        session: AsyncSession,
        *,
        vault_id: UUID,
        stage: str,
    ) -> None:
        privacy = await session.scalar(
            sa.select(PrivacySettings)
            .execution_options(populate_existing=True)
            .where(PrivacySettings.vault_id == vault_id)
        )
        # A missing row represents a vault that has not initialized the new
        # privacy profile yet.  Once initialized, its explicit switches are
        # authoritative for every provider call.
        if privacy is None:
            return
        allowed = {
            "asr": privacy.allow_third_party_asr,
            "tts": privacy.allow_third_party_tts,
        }[stage]
        if not allowed:
            raise AppError(
                code=f"THIRD_PARTY_{stage.upper()}_DISABLED",
                message=f"Privacy settings prohibit third-party {stage.upper()}.",
                status_code=403,
            )
        if stage == "tts" and not privacy.allow_save_voice_answers:
            raise AppError(
                code="VOICE_ANSWER_STORAGE_DISABLED",
                message="Privacy settings prohibit storing synthesized voice answers.",
                status_code=403,
            )

    async def _require_voice_privacy_preflight(
        self,
        session: AsyncSession,
        *,
        voice_session: VoiceQaSession,
        input_kind: str,
    ) -> None:
        privacy = await session.scalar(
            sa.select(PrivacySettings)
            .execution_options(populate_existing=True)
            .where(PrivacySettings.vault_id == voice_session.vault_id)
        )
        if privacy is None:
            return
        if input_kind != "text" and not privacy.allow_third_party_asr:
            raise AppError(
                code="THIRD_PARTY_ASR_DISABLED",
                message="Privacy settings prohibit third-party ASR.",
                status_code=403,
            )
        model_will_be_used = (
            voice_session.provider_policy
            == ProviderPolicy.ALLOW_APPROVED_THIRD_PARTY
            and self.settings.model_provider != "disabled"
        )
        if model_will_be_used and not privacy.allow_third_party_model:
            raise AppError(
                code="THIRD_PARTY_MODEL_DISABLED",
                message="Privacy settings prohibit third-party model processing.",
                status_code=403,
            )
        if not privacy.allow_third_party_tts:
            raise AppError(
                code="THIRD_PARTY_TTS_DISABLED",
                message="Privacy settings prohibit third-party TTS.",
                status_code=403,
            )
        if not privacy.allow_save_voice_answers:
            raise AppError(
                code="VOICE_ANSWER_STORAGE_DISABLED",
                message="Privacy settings prohibit storing synthesized voice answers.",
                status_code=403,
            )

    async def _handle(self, session: AsyncSession, task: ProcessingTask) -> None:
        try:
            turn_id = UUID(str(task.task_metadata.get("turn_id")))
        except ValueError:
            await self._fail(
                session,
                task,
                None,
                code="VOICE_TASK_METADATA_INVALID",
                retryable=False,
            )
            return
        row = (
            await session.execute(
                sa.select(VoiceQaTurn, VoiceQaSession)
                .join(VoiceQaSession, VoiceQaSession.id == VoiceQaTurn.session_id)
                .where(
                    VoiceQaTurn.id == turn_id,
                    VoiceQaTurn.processing_task_id == task.id,
                    VoiceQaSession.vault_id == task.vault_id,
                )
                .with_for_update()
            )
        ).one_or_none()
        if row is None:
            await self._fail(session, task, None, code="VOICE_TURN_NOT_FOUND", retryable=False)
            return
        turn, voice_session = row
        if (
            task.status == TaskStatus.CANCELLED
            or turn.status == VoiceQaTurnStatus.CANCELLED
        ):
            await session.rollback()
            return
        if voice_session.status != VoiceQaSessionStatus.ACTIVE:
            await self._fail(session, task, turn, code="VOICE_SESSION_ENDED", retryable=False)
            return
        context = self._context(task, voice_session)
        try:
            await self._revalidate_profile(session, voice_session)
            await self._require_voice_privacy_preflight(
                session,
                voice_session=voice_session,
                input_kind=str(task.task_metadata.get("input_kind") or "audio"),
            )
            if self._answer_audio_is_valid(turn):
                await self._revalidate_stored_citations(
                    session,
                    context=context,
                    voice_session=voice_session,
                    references=turn.citation_refs,
                )
                await self._revalidate_profile(
                    session,
                    voice_session,
                    for_update=True,
                )
                self._complete_turn(
                    session,
                    task=task,
                    turn=turn,
                    voice_session=voice_session,
                    context=context,
                    recovered=True,
                )
                self._stage_cache.pop(turn.id, None)
                return
            cached = self._stage_cache.get(turn.id)
            if cached is not None:
                question, answer = cached
            elif turn.answer_text_sha256 is not None and (
                turn.answer_text_ref is not None or turn.no_reliable_knowledge
            ):
                # A durable QA checkpoint is sufficient for TTS-only retry;
                # do not recover or repeat ASR merely to reconstruct a question
                # that will not be sent to retrieval or the model again.
                question = ""
                answer = None
            elif turn.question_text_sha256 is not None:
                if task.task_metadata.get("input_kind") == "text":
                    question = self.storage.read_text_checkpoint(
                        turn.question_audio_ref,
                        expected_sha256=turn.question_text_sha256,
                        kind="question",
                    )
                else:
                    question = await self._recover_asr_result(turn)
                self._stage_cache[turn.id] = (question, None)
                answer = None
            else:
                await self._require_voice_privacy(
                    session,
                    vault_id=voice_session.vault_id,
                    stage="asr",
                )
                question = await self._transcribe(session, task, turn)
                await session.refresh(task)
                await session.refresh(turn)
                self._require_not_cancelled(task, turn)
                turn.question_text_sha256 = hashlib.sha256(question.encode("utf-8")).hexdigest()
                turn.asr_completed_at = datetime.now(UTC)
                self._stage_cache[turn.id] = (question, None)
                add_audit_event(
                    session,
                    context=context,
                    event_type="voice_qa.asr_succeeded",
                    resource_type="voice_qa_turn",
                    resource_id=turn.id,
                    action="transcribe",
                    classification=voice_session.classification_max,
                    metadata={
                        "question_hash": turn.question_text_sha256,
                        "provider": turn.asr_provider,
                        "provider_request_id": turn.asr_request_id,
                    },
                )
                answer = None

            answer_text: str | None = None
            if turn.answer_text_sha256 is not None:
                if answer is not None:
                    answer_text = answer.answer
                elif turn.no_reliable_knowledge:
                    answer_text = ""
                elif turn.answer_text_ref is not None:
                    answer_text = self.storage.read_text_checkpoint(
                        turn.answer_text_ref,
                        expected_sha256=turn.answer_text_sha256,
                        kind="answer",
                    )
                else:
                    raise AppError(
                        code="VOICE_RETRY_CONTEXT_EXPIRED",
                        message=(
                            "The protected voice answer checkpoint expired; "
                            "paid stages will not be repeated."
                        ),
                        status_code=409,
                    )
            else:
                await self._revalidate_sources_before_model(session, voice_session)
                turn.status = VoiceQaTurnStatus.SEARCHING
                recent_refs = await self._recent_context_refs(
                    session,
                    session_id=voice_session.id,
                    sequence=turn.sequence,
                )
                turn.recent_context_refs = recent_refs
                meeting_ids = (
                    [voice_session.meeting_id]
                    if voice_session.meeting_id is not None
                    else self._referenced_meeting_ids(recent_refs)
                    if _AMBIGUOUS_REFERENCE.search(question)
                    else []
                )
                ambiguous_without_context = bool(
                    _AMBIGUOUS_REFERENCE.search(question)
                    and voice_session.meeting_id is None
                    and not meeting_ids
                )
                if ambiguous_without_context:
                    # Execute the required per-turn formal retrieval against an
                    # intentionally empty scope.  Never fall back to a global
                    # search that could guess what the pronoun refers to.
                    meeting_ids = [UUID(int=0)]
                await session.commit()
                task, turn, voice_session = await self._reload_for_stage(session, task.id, turn.id)
                answer = await self.qa_service.answer(
                    session,
                    context=context,
                    payload=QARequest(
                        question=question,
                        project_id=voice_session.project_id,
                        authorization_decision_id=task.authorization_decision_id,
                        provider_policy=voice_session.provider_policy,
                        authorization_profile_id=voice_session.authorization_profile_id,
                        external_mode=voice_session.external_mode,
                        filters=SearchFilters(
                            meeting_ids=meeting_ids,
                            classification_max=voice_session.classification_max,
                        ),
                    ),
                    commit=False,
                )
                await session.refresh(task)
                await session.refresh(turn)
                self._require_not_cancelled(task, turn)
                if answer.insufficient_evidence and _AMBIGUOUS_REFERENCE.search(question):
                    answer = answer.model_copy(update={"answer": _CLARIFICATION_ANSWER})
                self._stage_cache[turn.id] = (question, answer)
                answer_text = answer.answer
            if answer is not None:
                await self._revalidate_citations(
                    session,
                    context=context,
                    voice_session=voice_session,
                    citations=answer.citations,
                )
            else:
                await self._revalidate_stored_citations(
                    session,
                    context=context,
                    voice_session=voice_session,
                    references=turn.citation_refs,
                )
            turn.status = VoiceQaTurnStatus.ANSWERING
            if turn.answer_text_sha256 is None:
                assert answer is not None and answer_text is not None
                turn.answer_text_sha256 = hashlib.sha256(answer.answer.encode("utf-8")).hexdigest()
                turn.qa_completed_at = datetime.now(UTC)
                turn.qa_mode = answer.mode
                turn.citation_refs = self._citation_refs(answer.citations)
                turn.citation_count = len(answer.citations)
                turn.no_reliable_knowledge = answer.insufficient_evidence
                text_reference, text_digest = self.storage.write_answer_text(
                    session_id=voice_session.id,
                    turn_id=turn.id,
                    content=answer_text,
                )
                if text_digest != turn.answer_text_sha256:
                    self.storage.delete_reference(text_reference)
                    raise AppError(
                        code="VOICE_TEXT_HASH_MISMATCH",
                        message="The answer text checkpoint failed its integrity check.",
                        status_code=409,
                    )
                turn.answer_text_ref = text_reference
                add_audit_event(
                    session,
                    context=context,
                    event_type="voice_qa.qa_succeeded",
                    resource_type="voice_qa_turn",
                    resource_id=turn.id,
                    action="answer",
                    classification=voice_session.classification_max,
                    metadata={
                        "answer_hash": turn.answer_text_sha256,
                        "citation_ids": [
                            item["knowledge_object_id"] for item in turn.citation_refs
                        ],
                        "mode": turn.qa_mode,
                        "no_reliable_knowledge": turn.no_reliable_knowledge,
                    },
                )
            # Commit the protected QA checkpoint before any TTS attempt.  A
            # provider failure can therefore retry only synthesis without
            # repeating ASR, retrieval, or the answer model.
            await session.commit()
            task, turn, voice_session = await self._reload_for_stage(
                session,
                task.id,
                turn.id,
            )
            await self._revalidate_profile(session, voice_session)
            if turn.no_reliable_knowledge:
                await self._revalidate_profile(session, voice_session, for_update=True)
                self._complete_turn(
                    session,
                    task=task,
                    turn=turn,
                    voice_session=voice_session,
                    context=context,
                    recovered=False,
                )
                self._stage_cache.pop(turn.id, None)
                return
            if not answer_text:
                raise AppError(
                    code="VOICE_ANSWER_TEXT_INVALID",
                    message="The answer text checkpoint is unavailable.",
                    status_code=409,
                )
            turn.status = VoiceQaTurnStatus.SYNTHESIZING
            await self._revalidate_profile(session, voice_session)
            await self._require_voice_privacy(
                session,
                vault_id=voice_session.vault_id,
                stage="tts",
            )
            await session.commit()
            tts = await self._synthesize_with_cancellation(
                task_id=task.id,
                turn_id=turn.id,
                request=TtsRequest(
                    text=answer_text,
                    model=self.settings.tts_model,
                    voice=self.settings.tts_voice,
                    speed=self.settings.tts_speed,
                    audio_format=self.settings.tts_format,
                    sample_rate=self.settings.tts_sample_rate,
                    request_id=f"voice-qa-{turn.id}",
                ),
            )
            task, turn, voice_session = await self._reload_for_stage(session, task.id, turn.id)
            await self._revalidate_profile(session, voice_session)
            if tts.audio_format != "wav" or tts.content_type != "audio/wav":
                raise AppError(
                    code="VOICE_ANSWER_AUDIO_FORMAT_INVALID",
                    message="The speech provider did not return approved WAV audio.",
                    status_code=502,
                )
            validated_audio = validate_answer_wav(tts.audio)
            reference, digest = self.storage.write_answer(
                session_id=voice_session.id,
                turn_id=turn.id,
                extension=tts.audio_format,
                content=tts.audio,
            )
            if digest != validated_audio.sha256 or digest != tts.sha256:
                self.storage.delete_reference(reference)
                raise AppError(
                    code="VOICE_TTS_HASH_MISMATCH",
                    message="The synthesized audio failed its integrity check.",
                    status_code=502,
                    retryable=True,
                )
            turn.answer_audio_ref = reference
            turn.answer_audio_sha256 = digest
            turn.answer_duration_ms = validated_audio.duration_ms
            turn.answer_content_type = "audio/wav"
            turn.tts_provider = tts.provider
            turn.tts_model = tts.model
            turn.tts_voice = tts.voice
            turn.tts_request_id = mask_tracking_id(tts.request_id)
            try:
                await self._revalidate_profile(session, voice_session)
            except AppError:
                self.storage.delete_reference(reference)
                raise
            add_audit_event(
                session,
                context=context,
                event_type="voice_qa.tts_succeeded",
                resource_type="voice_qa_turn",
                resource_id=turn.id,
                action="synthesize",
                classification=voice_session.classification_max,
                metadata={
                    "audio_hash": digest,
                    "provider": turn.tts_provider,
                    "provider_request_id": turn.tts_request_id,
                    "first_byte_ms": tts.first_byte_ms,
                    "total_duration_ms": tts.total_duration_ms,
                },
            )
            # Persist the complete, hashed audio checkpoint before publishing
            # terminal status.  A lease recovery can validate and reuse it.
            await session.commit()
            task, turn, voice_session = await self._reload_for_stage(session, task.id, turn.id)
            await self._revalidate_profile(
                session,
                voice_session,
                for_update=True,
            )
            self._complete_turn(
                session,
                task=task,
                turn=turn,
                voice_session=voice_session,
                context=context,
                recovered=False,
            )
            self._stage_cache.pop(turn.id, None)
        except _VoiceTurnCancelled:
            await session.rollback()
            self._stage_cache.pop(turn.id, None)
            return
        except AsrProviderError as exc:
            await self._fail(
                session,
                task,
                turn,
                code=self._asr_error_code(exc),
                retryable=exc.retryable,
            )
        except AppError as exc:
            await self._fail(session, task, turn, code=exc.code, retryable=exc.retryable)
        except TtsProviderError as exc:
            await self._fail(session, task, turn, code=exc.code, retryable=exc.retryable)
        except ModelGatewayError as exc:
            await self._fail(session, task, turn, code=exc.code, retryable=exc.retryable)

    @staticmethod
    def _citation_refs(citations: list[QACitation]) -> list[dict[str, object]]:
        return [
            {
                "knowledge_index_id": str(item.knowledge_index_id),
                "knowledge_object_id": str(item.knowledge_object_id),
                "meeting_id": str(item.meeting_id),
                "candidate_id": str(item.candidate_id),
                "segment_id": str(item.segment_id),
                "similarity": item.similarity,
                "source_content_hash": item.source_content_hash,
            }
            for item in citations
        ]

    @staticmethod
    async def _recent_context_refs(
        session: AsyncSession,
        *,
        session_id: UUID,
        sequence: int,
    ) -> list[dict[str, object]]:
        previous_refs = list(
            (
                await session.scalars(
                    sa.select(VoiceQaTurn.citation_refs)
                    .where(
                        VoiceQaTurn.session_id == session_id,
                        VoiceQaTurn.sequence < sequence,
                        VoiceQaTurn.status == VoiceQaTurnStatus.SUCCEEDED,
                    )
                    .order_by(VoiceQaTurn.sequence.desc())
                    .limit(5)
                )
            ).all()
        )
        return [reference for turn_refs in reversed(previous_refs) for reference in turn_refs[:3]]

    @staticmethod
    def _referenced_meeting_ids(references: list[dict[str, object]]) -> list[UUID]:
        result: list[UUID] = []
        for reference in references:
            try:
                meeting_id = UUID(str(reference.get("meeting_id")))
            except ValueError:
                continue
            if meeting_id not in result:
                result.append(meeting_id)
        return result[:64]

    @staticmethod
    def _require_not_cancelled(task: ProcessingTask, turn: VoiceQaTurn) -> None:
        if (
            task.status == TaskStatus.CANCELLED
            or turn.status == VoiceQaTurnStatus.CANCELLED
        ):
            raise _VoiceTurnCancelled

    @staticmethod
    async def _reload_for_stage(
        session: AsyncSession,
        task_id: UUID,
        turn_id: UUID,
    ) -> tuple[ProcessingTask, VoiceQaTurn, VoiceQaSession]:
        row = (
            await session.execute(
                sa.select(ProcessingTask, VoiceQaTurn, VoiceQaSession)
                .join(VoiceQaTurn, VoiceQaTurn.processing_task_id == ProcessingTask.id)
                .join(VoiceQaSession, VoiceQaSession.id == VoiceQaTurn.session_id)
                .where(ProcessingTask.id == task_id, VoiceQaTurn.id == turn_id)
                .with_for_update()
            )
        ).one_or_none()
        if row is None:
            raise AppError(
                code="VOICE_TURN_NOT_FOUND",
                message="The voice QA turn is unavailable.",
                status_code=404,
            )
        task, turn, voice_session = row
        VoiceQaWorker._require_not_cancelled(task, turn)
        return task, turn, voice_session

    async def _synthesize_with_cancellation(
        self,
        *,
        task_id: UUID,
        turn_id: UUID,
        request: TtsRequest,
    ) -> TtsResult:
        synthesis = asyncio.create_task(self.tts_provider.synthesize(request))
        try:
            while not synthesis.done():
                done, _ = await asyncio.wait({synthesis}, timeout=0.1)
                if done:
                    break
                async with self.database.transaction() as check_session:
                    row = (
                        await check_session.execute(
                            sa.select(ProcessingTask.status, VoiceQaTurn.status)
                            .join(
                                VoiceQaTurn,
                                VoiceQaTurn.processing_task_id == ProcessingTask.id,
                            )
                            .where(
                                ProcessingTask.id == task_id,
                                VoiceQaTurn.id == turn_id,
                            )
                        )
                    ).one_or_none()
                if (
                    row is None
                    or row[0] == TaskStatus.CANCELLED
                    or row[1] == VoiceQaTurnStatus.CANCELLED
                ):
                    synthesis.cancel()
                    with contextlib.suppress(asyncio.CancelledError):
                        await synthesis
                    raise _VoiceTurnCancelled
            return await synthesis
        except asyncio.CancelledError:
            synthesis.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await synthesis
            raise

    async def _transcribe(
        self,
        session: AsyncSession,
        task: ProcessingTask,
        turn: VoiceQaTurn,
    ) -> str:
        path = self.storage.open_for_read(turn.question_audio_ref)
        turn.status = VoiceQaTurnStatus.TRANSCRIBING
        turn.asr_provider = self.asr_provider.provider
        turn.asr_model = self.settings.asr_model
        await session.flush()
        await session.commit()
        source_url = await self.asr_provider.prepare_audio_source(str(path), source_url=None)
        task_id = task.id
        turn_id = turn.id
        task.provider_status = "asr_submission_started"
        await session.commit()
        submission = await self.asr_provider.submit(
            str(path),
            idempotency_key=f"voice-qa-turn:{turn_id}",
            source_url=source_url,
        )
        task, turn, _ = await self._reload_for_stage(session, task_id, turn_id)
        # A safe provider job identifier is required to fetch an already-paid
        # ASR result after a Worker restart.  It is never returned by the API or
        # logged; the provider request ID remains masked as required.
        turn.asr_provider_job_id = submission.provider_job_id
        turn.asr_request_id = mask_tracking_id(submission.request_id)
        result = submission.result
        if result is None:
            result = await self._poll_asr(submission.provider_job_id)
        return self._question_from_asr_result(result)

    async def _recover_asr_result(self, turn: VoiceQaTurn) -> str:
        if not turn.asr_provider_job_id or not turn.question_text_sha256:
            raise AppError(
                code="VOICE_RETRY_CONTEXT_EXPIRED",
                message=(
                    "The protected in-memory voice context expired; "
                    "paid stages will not be repeated."
                ),
                status_code=409,
            )
        result = await self.asr_provider.get_result(turn.asr_provider_job_id)
        question = self._question_from_asr_result(result)
        if hashlib.sha256(question.encode("utf-8")).hexdigest() != turn.question_text_sha256:
            raise AppError(
                code="VOICE_ASR_RESULT_MISMATCH",
                message="The recovered ASR result did not match its checkpoint.",
                status_code=409,
            )
        return question

    def _question_from_asr_result(self, result: AsrResult) -> str:
        question = result.full_text.strip()
        if not question:
            raise AppError(
                code="VOICE_QUESTION_EMPTY",
                message="No question was recognized.",
                status_code=422,
            )
        confidences = [item.confidence for item in result.segments if item.confidence is not None]
        if (
            confidences
            and sum(confidences) / len(confidences) < self.settings.voice_qa_asr_min_confidence
        ):
            raise AppError(
                code="VOICE_ASR_LOW_CONFIDENCE",
                message="The question was not clear enough; please record it again.",
                status_code=422,
            )
        return question

    async def _poll_asr(self, provider_job_id: str) -> AsrResult:
        remaining = self.settings.asr_max_poll_seconds
        while remaining > 0:
            status = await self.asr_provider.get_status(provider_job_id)
            if status.state == ProviderJobState.SUCCEEDED:
                return await self.asr_provider.get_result(provider_job_id)
            if status.state == ProviderJobState.FAILED:
                raise AsrProviderError(
                    code="ASR_PERMANENT_FAILURE",
                    safe_message="Voice ASR failed.",
                    retryable=False,
                )
            delay = min(self.settings.asr_poll_interval_seconds, remaining)
            await asyncio.sleep(delay)
            remaining -= delay
        raise AsrProviderError(
            code="ASR_TIMEOUT",
            safe_message="Voice ASR timed out.",
            retryable=True,
        )

    @staticmethod
    async def _revalidate_sources_before_model(
        session: AsyncSession, voice_session: VoiceQaSession
    ) -> None:
        if voice_session.meeting_id is not None:
            from app.models.meeting import Meeting

            meeting = await session.scalar(
                sa.select(Meeting).where(
                    Meeting.id == voice_session.meeting_id,
                    Meeting.vault_id == voice_session.vault_id,
                    Meeting.project_id.is_not_distinct_from(voice_session.project_id),
                )
            )
            if meeting is None:
                raise AppError(
                    code="VOICE_SOURCE_SCOPE_CHANGED",
                    message="The voice QA scope is no longer available.",
                    status_code=409,
                )

    @staticmethod
    async def _revalidate_citations(
        session,
        *,
        context: AccessContext,
        voice_session: VoiceQaSession,
        citations: list[QACitation],
    ) -> None:
        if not citations:
            return
        index_ids = [item.knowledge_index_id for item in citations]
        rows = (
            await session.execute(
                sa.select(KnowledgeChunkIndex, KnowledgeObject, Meeting)
                .execution_options(populate_existing=True)
                .join(KnowledgeObject, KnowledgeObject.id == KnowledgeChunkIndex.object_id)
                .join(Meeting, Meeting.id == KnowledgeObject.meeting_id)
                .where(
                    KnowledgeChunkIndex.id.in_(index_ids),
                    KnowledgeChunkIndex.vault_id == voice_session.vault_id,
                    KnowledgeChunkIndex.is_active.is_(True),
                    KnowledgeObject.vault_id == voice_session.vault_id,
                    KnowledgeObject.is_active.is_(True),
                    KnowledgeObject.index_status == KnowledgeIndexStatus.INDEXED,
                    KnowledgeObject.row_version == KnowledgeChunkIndex.object_version,
                    Meeting.vault_id == voice_session.vault_id,
                )
            )
        ).all()
        current = {
            index.id: (index, knowledge_object, meeting)
            for index, knowledge_object, meeting in rows
        }
        for citation in citations:
            pair = current.get(citation.knowledge_index_id)
            if pair is None:
                VoiceQaWorker._source_mismatch()
            index, knowledge_object, meeting = pair
            locator = citation.source_locator
            if (
                index.object_id != citation.knowledge_object_id
                or index.source_content_hash != citation.source_content_hash
                or index.project_id != knowledge_object.project_id
                or index.classification != knowledge_object.classification
                or knowledge_object.meeting_id != citation.meeting_id
                or meeting.project_id != knowledge_object.project_id
                or meeting.classification != knowledge_object.classification
                or (voice_session.meeting_id is not None and meeting.id != voice_session.meeting_id)
                or locator.meeting_id != meeting.id
                or locator.candidate_id != knowledge_object.source_candidate_id
                or str(locator.segment_id)
                not in {str(item) for item in knowledge_object.source_segment_ids}
                or not may_access_item(
                    context,
                    classification=knowledge_object.classification,
                    project_id=knowledge_object.project_id,
                    requested_project_id=voice_session.project_id,
                    requested_max=voice_session.classification_max,
                )
            ):
                VoiceQaWorker._source_mismatch()

    @staticmethod
    async def _revalidate_stored_citations(
        session: AsyncSession,
        *,
        context: AccessContext,
        voice_session: VoiceQaSession,
        references: list[dict[str, object]],
    ) -> None:
        if not references:
            return
        index_ids: list[UUID] = []
        for reference in references:
            try:
                index_ids.append(UUID(str(reference["knowledge_index_id"])))
            except (KeyError, ValueError):
                VoiceQaWorker._source_mismatch()
        rows = (
            await session.execute(
                sa.select(KnowledgeChunkIndex, KnowledgeObject, Meeting)
                .execution_options(populate_existing=True)
                .join(KnowledgeObject, KnowledgeObject.id == KnowledgeChunkIndex.object_id)
                .join(Meeting, Meeting.id == KnowledgeObject.meeting_id)
                .where(
                    KnowledgeChunkIndex.id.in_(index_ids),
                    KnowledgeChunkIndex.vault_id == voice_session.vault_id,
                    KnowledgeChunkIndex.is_active.is_(True),
                    KnowledgeObject.vault_id == voice_session.vault_id,
                    KnowledgeObject.is_active.is_(True),
                    KnowledgeObject.index_status == KnowledgeIndexStatus.INDEXED,
                    KnowledgeObject.row_version == KnowledgeChunkIndex.object_version,
                    Meeting.vault_id == voice_session.vault_id,
                )
            )
        ).all()
        current = {
            index.id: (index, knowledge_object, meeting)
            for index, knowledge_object, meeting in rows
        }
        for reference in references:
            index_id = UUID(str(reference["knowledge_index_id"]))
            pair = current.get(index_id)
            if pair is None:
                VoiceQaWorker._source_mismatch()
            index, knowledge_object, meeting = pair
            if (
                str(index.object_id) != reference.get("knowledge_object_id")
                or index.source_content_hash != reference.get("source_content_hash")
                or str(knowledge_object.meeting_id) != reference.get("meeting_id")
                or str(knowledge_object.source_candidate_id) != reference.get("candidate_id")
                or str(reference.get("segment_id"))
                not in {str(item) for item in knowledge_object.source_segment_ids}
                or meeting.project_id != knowledge_object.project_id
                or meeting.classification != knowledge_object.classification
                or (voice_session.meeting_id is not None and meeting.id != voice_session.meeting_id)
                or not may_access_item(
                    context,
                    classification=knowledge_object.classification,
                    project_id=knowledge_object.project_id,
                    requested_project_id=voice_session.project_id,
                    requested_max=voice_session.classification_max,
                )
            ):
                VoiceQaWorker._source_mismatch()

    @staticmethod
    def _source_mismatch() -> NoReturn:
        raise AppError(
            code="VOICE_SOURCE_VERSION_MISMATCH",
            message="Voice QA sources changed while the answer was generated.",
            status_code=409,
        )

    def _answer_audio_is_valid(self, turn: VoiceQaTurn) -> bool:
        if (
            not turn.answer_audio_ref
            or not turn.answer_audio_sha256
            or not turn.answer_text_ref
            or not turn.answer_text_sha256
        ):
            return False
        try:
            path = self.storage.open_for_read(turn.answer_audio_ref)
            audio = validate_answer_wav(path.read_bytes())
            self.storage.read_text_checkpoint(
                turn.answer_text_ref,
                expected_sha256=turn.answer_text_sha256,
                kind="answer",
            )
            return audio.sha256 == turn.answer_audio_sha256
        except (AppError, OSError):
            return False

    @staticmethod
    def _complete_turn(
        session: AsyncSession,
        *,
        task: ProcessingTask,
        turn: VoiceQaTurn,
        voice_session: VoiceQaSession,
        context: AccessContext,
        recovered: bool,
    ) -> None:
        turn.status = VoiceQaTurnStatus.SUCCEEDED
        turn.error_code = None
        turn.retryable = False
        turn.completed_at = datetime.now(UTC)
        task.status = TaskStatus.SUCCEEDED
        task.progress = 100
        task.provider_status = "succeeded"
        task.finished_at = turn.completed_at
        task.lease_owner = None
        task.lease_expires_at = None
        task.heartbeat_at = None
        add_audit_event(
            session,
            context=context,
            event_type="voice_qa.turn_succeeded",
            resource_type="voice_qa_turn",
            resource_id=turn.id,
            action="complete",
            classification=voice_session.classification_max,
            metadata={
                "question_hash": turn.question_text_sha256,
                "answer_hash": turn.answer_text_sha256,
                "citation_ids": [item["knowledge_object_id"] for item in turn.citation_refs],
                "asr_provider": turn.asr_provider,
                "tts_provider": turn.tts_provider,
                "recovered_audio_checkpoint": recovered,
            },
        )

    @staticmethod
    def _asr_error_code(exc: AsrProviderError) -> str:
        if exc.code in {"ASR_TIMEOUT", "ASR_TEMPORARY_UNAVAILABLE", "ASR_RATE_LIMITED"}:
            return "VOICE_ASR_FAILED"
        return "VOICE_ASR_FAILED"

    async def _fail(
        self,
        session: AsyncSession,
        task: ProcessingTask,
        turn: VoiceQaTurn | None,
        *,
        code: str,
        retryable: bool,
    ) -> None:
        task_id = task.id
        turn_id = turn.id if turn is not None else None
        try:
            await session.rollback()
            reloaded_task = await session.get(ProcessingTask, task_id)
            turn = await session.get(VoiceQaTurn, turn_id) if turn_id is not None else None
        except Exception:
            return
        if reloaded_task is None:
            return
        task = reloaded_task
        now = datetime.now(UTC)
        task.status = TaskStatus.FAILED
        task.error_code = code
        task.error_message = f"Voice QA failed ({code})."
        task.provider_status = "failed"
        task.finished_at = now
        task.lease_owner = None
        task.lease_expires_at = None
        task.heartbeat_at = None
        if turn is not None:
            failed_stage = turn.status.value
            if code in {
                "AUTHORIZATION_PROFILE_REQUIRED",
                "AUTHORIZATION_PROFILE_INACTIVE",
                "AUTHORIZATION_VERSION_CHANGED",
            }:
                self.storage.delete_reference(turn.answer_audio_ref)
                turn.answer_audio_ref = None
                turn.answer_audio_sha256 = None
                turn.answer_duration_ms = None
                turn.answer_content_type = None
            turn.status = VoiceQaTurnStatus.FAILED
            turn.error_code = code
            turn.retryable = retryable
            turn.completed_at = now
            voice_session = await session.get(VoiceQaSession, turn.session_id)
            if voice_session is not None:
                context = self._context(task, voice_session)
                add_audit_event(
                    session,
                    context=context,
                    event_type="voice_qa.turn_failed",
                    resource_type="voice_qa_turn",
                    resource_id=turn.id,
                    action="fail",
                    outcome="failure",
                    classification=voice_session.classification_max,
                    metadata={
                        "error_code": code,
                        "retryable": retryable,
                        "stage": failed_stage,
                        "asr_provider": turn.asr_provider,
                        "asr_request_id": turn.asr_request_id,
                        "tts_provider": turn.tts_provider,
                        "tts_request_id": turn.tts_request_id,
                    },
                )

    @staticmethod
    def _wav_duration(content: bytes) -> int | None:
        import io

        try:
            with wave.open(io.BytesIO(content), "rb") as stream:
                return round(stream.getnframes() * 1000 / stream.getframerate())
        except (EOFError, wave.Error, ZeroDivisionError):
            return None
