from __future__ import annotations

import hashlib
import secrets
from datetime import UTC, datetime, timedelta
from uuid import UUID

import sqlalchemy as sa
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError, ConflictError
from app.models.enums import Classification, VoiceQaTurnStatus
from app.models.privacy import PrivacyCleanupPreview, PrivacySettings
from app.models.voice_qa import VoiceQaSession, VoiceQaTurn
from app.schemas.privacy import (
    PrivacyCleanupExecuteRead,
    PrivacyCleanupPreviewRead,
    PrivacySettingsPatch,
    PrivacySettingsRead,
)
from app.services.access import AccessContext, classification_rank
from app.services.audit import add_audit_event
from app.services.voice_qa_storage import VoiceQaStorage

_TERMINAL = {
    VoiceQaTurnStatus.SUCCEEDED,
    VoiceQaTurnStatus.FAILED,
    VoiceQaTurnStatus.CANCELLED,
}


def _aware(value: datetime) -> datetime:
    return value.replace(tzinfo=UTC) if value.tzinfo is None else value


class PrivacyService:
    async def get_or_create(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
    ) -> PrivacySettings:
        settings = await session.scalar(
            sa.select(PrivacySettings).where(PrivacySettings.vault_id == context.vault_id)
        )
        if settings is None:
            settings = PrivacySettings(vault_id=context.vault_id)
            session.add(settings)
            await session.commit()
            await session.refresh(settings)
        return settings

    async def get(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
    ) -> PrivacySettingsRead:
        return PrivacySettingsRead.model_validate(
            await self.get_or_create(session, context=context)
        )

    @staticmethod
    def _requires_confirmation(
        current: PrivacySettings,
        payload: PrivacySettingsPatch,
    ) -> bool:
        fields = payload.model_fields_set
        if (
            "default_meeting_classification" in fields
            and payload.default_meeting_classification is not None
            and classification_rank(payload.default_meeting_classification)
            < classification_rank(current.default_meeting_classification)
        ):
            return True
        if (
            "default_person_classification" in fields
            and payload.default_person_classification is not None
            and classification_rank(payload.default_person_classification)
            < classification_rank(current.default_person_classification)
        ):
            return True
        for field in (
            "allow_third_party_asr",
            "allow_third_party_model",
            "allow_third_party_tts",
            "allow_save_voice_answers",
            "allow_export_l3",
        ):
            if field in fields and getattr(payload, field) and not getattr(current, field):
                return True
        for field in (
            "question_audio_retention_hours",
            "answer_audio_retention_hours",
        ):
            if (
                field in fields
                and getattr(payload, field) is not None
                and getattr(payload, field) > getattr(current, field)
            ):
                return True
        return False

    async def update(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        payload: PrivacySettingsPatch,
    ) -> PrivacySettingsRead:
        settings = await self.get_or_create(session, context=context)
        settings = await session.scalar(
            sa.select(PrivacySettings).where(PrivacySettings.id == settings.id).with_for_update()
        )
        assert settings is not None
        if settings.row_version != payload.expected_version:
            raise ConflictError(
                code="VERSION_CONFLICT",
                message="The privacy settings version does not match expected_version.",
                details={
                    "expected_version": payload.expected_version,
                    "current_version": settings.row_version,
                },
            )
        fields = payload.model_fields_set - {"expected_version", "confirmed"}
        if self._requires_confirmation(settings, payload) and not payload.confirmed:
            raise AppError(
                code="SECOND_CONFIRMATION_REQUIRED",
                message="This privacy change requires explicit second confirmation.",
                status_code=422,
            )
        for field in fields:
            setattr(settings, field, getattr(payload, field))
        add_audit_event(
            session,
            context=context,
            event_type="privacy.settings_updated",
            resource_type="privacy_settings",
            resource_id=settings.id,
            action="update",
            classification=Classification.L3,
            metadata={
                "fields": sorted(fields),
                "second_confirmation": payload.confirmed,
            },
        )
        await session.commit()
        await session.refresh(settings)
        return PrivacySettingsRead.model_validate(settings)

    async def preview_cleanup(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        storage: VoiceQaStorage,
        ttl_seconds: int,
    ) -> PrivacyCleanupPreviewRead:
        settings = await self.get_or_create(session, context=context)
        now = datetime.now(UTC)
        question_cutoff = now - timedelta(hours=settings.question_audio_retention_hours)
        answer_cutoff = now - timedelta(hours=settings.answer_audio_retention_hours)
        rows = (
            await session.execute(
                sa.select(VoiceQaTurn, VoiceQaSession)
                .join(VoiceQaSession, VoiceQaSession.id == VoiceQaTurn.session_id)
                .where(
                    VoiceQaSession.vault_id == context.vault_id,
                    VoiceQaTurn.status.in_(_TERMINAL),
                )
            )
        ).all()
        artifacts: list[dict[str, str | int]] = []
        question_count = 0
        answer_count = 0
        reclaimable_bytes = 0
        seen: set[str] = set()
        for turn, _voice_session in rows:
            candidates = []
            if _aware(turn.created_at) <= question_cutoff:
                candidates.append(("question", turn.question_audio_ref))
            if turn.answer_audio_ref is not None and _aware(turn.created_at) <= answer_cutoff:
                candidates.append(("answer", turn.answer_audio_ref))
            for kind, reference in candidates:
                if reference in seen:
                    continue
                seen.add(reference)
                try:
                    path = storage.resolve(reference)
                except AppError:
                    continue
                if not path.is_file():
                    continue
                try:
                    size = path.stat().st_size
                except OSError:
                    continue
                artifacts.append(
                    {
                        "kind": kind,
                        "turn_id": str(turn.id),
                        "ref": reference,
                        "size_bytes": size,
                    }
                )
                reclaimable_bytes += size
                if kind == "question":
                    question_count += 1
                else:
                    answer_count += 1
        token = secrets.token_urlsafe(32)
        expires_at = now + timedelta(seconds=ttl_seconds)
        preview = PrivacyCleanupPreview(
            vault_id=context.vault_id,
            token_hash=hashlib.sha256(token.encode("utf-8")).hexdigest(),
            settings_version=settings.row_version,
            artifact_refs=artifacts,
            question_audio_count=question_count,
            answer_audio_count=answer_count,
            reclaimable_bytes=reclaimable_bytes,
            expires_at=expires_at,
        )
        session.add(preview)
        await session.flush()
        add_audit_event(
            session,
            context=context,
            event_type="privacy.cleanup_previewed",
            resource_type="privacy_cleanup_preview",
            resource_id=preview.id,
            action="preview",
            classification=Classification.L3,
            metadata={
                "question_audio_count": question_count,
                "answer_audio_count": answer_count,
                "reclaimable_bytes": reclaimable_bytes,
            },
        )
        await session.commit()
        return PrivacyCleanupPreviewRead(
            question_audio_count=question_count,
            answer_audio_count=answer_count,
            reclaimable_bytes=reclaimable_bytes,
            cleanup_token=token,
            expires_at=expires_at,
        )

    async def execute_cleanup(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        token: str,
        storage: VoiceQaStorage,
    ) -> PrivacyCleanupExecuteRead:
        token_hash = hashlib.sha256(token.encode("utf-8")).hexdigest()
        preview = await session.scalar(
            sa.select(PrivacyCleanupPreview)
            .where(
                PrivacyCleanupPreview.vault_id == context.vault_id,
                PrivacyCleanupPreview.token_hash == token_hash,
            )
            .with_for_update()
        )
        now = datetime.now(UTC)
        if preview is None:
            raise AppError(
                code="CLEANUP_TOKEN_INVALID",
                message="The cleanup preview token is invalid.",
                status_code=422,
            )
        if preview.used_at is not None:
            raise ConflictError(
                code="CLEANUP_TOKEN_ALREADY_USED",
                message="The cleanup preview token has already been used.",
            )
        if _aware(preview.expires_at) <= now:
            raise AppError(
                code="CLEANUP_TOKEN_EXPIRED",
                message="The cleanup preview token has expired.",
                status_code=422,
            )
        settings = await self.get_or_create(session, context=context)
        if settings.row_version != preview.settings_version:
            raise ConflictError(
                code="CLEANUP_PREVIEW_STALE",
                message="Privacy settings changed after the cleanup preview.",
            )
        deleted_questions = 0
        deleted_answers = 0
        reclaimed = 0
        for artifact in preview.artifact_refs:
            try:
                turn_id = UUID(str(artifact["turn_id"]))
                kind = str(artifact["kind"])
                reference = str(artifact["ref"])
                expected_size = int(artifact["size_bytes"])
            except (KeyError, TypeError, ValueError):
                continue
            turn = await session.get(VoiceQaTurn, turn_id)
            if turn is None:
                continue
            current_ref = turn.question_audio_ref if kind == "question" else turn.answer_audio_ref
            if current_ref != reference:
                continue
            path = storage.resolve(reference)
            if not path.is_file():
                continue
            storage.delete_reference(reference)
            if path.exists():
                continue
            reclaimed += expected_size
            if kind == "question":
                deleted_questions += 1
            elif kind == "answer":
                deleted_answers += 1
                turn.answer_audio_ref = None
                turn.answer_audio_sha256 = None
                turn.answer_duration_ms = None
                turn.answer_content_type = None
        preview.used_at = now
        add_audit_event(
            session,
            context=context,
            event_type="privacy.cleanup_executed",
            resource_type="privacy_cleanup_preview",
            resource_id=preview.id,
            action="execute",
            classification=Classification.L3,
            metadata={
                "deleted_question_audio_count": deleted_questions,
                "deleted_answer_audio_count": deleted_answers,
                "reclaimed_bytes": reclaimed,
            },
        )
        await session.commit()
        return PrivacyCleanupExecuteRead(
            deleted_question_audio_count=deleted_questions,
            deleted_answer_audio_count=deleted_answers,
            reclaimed_bytes=reclaimed,
        )
