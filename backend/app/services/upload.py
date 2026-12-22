from __future__ import annotations

from datetime import UTC, datetime
from uuid import UUID

import sqlalchemy as sa
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.errors import AppError, ConflictError, NotFoundError
from app.models.enums import CaptureState, SyncState, UploadStatus
from app.models.meeting import Meeting
from app.models.upload import UploadPart, UploadSession
from app.schemas.upload import UploadCreate, UploadFreezeRequest, UploadPartComplete
from app.services.access import AccessContext
from app.services.audit import add_audit_event
from app.services.utils import canonical_sha256


class UploadService:
    @staticmethod
    def _ensure_not_expired(upload: UploadSession) -> None:
        if upload.expires_at is None:
            return
        expires_at = upload.expires_at
        if expires_at.tzinfo is None:
            expires_at = expires_at.replace(tzinfo=UTC)
        if expires_at <= datetime.now(UTC):
            raise ConflictError(
                code="UPLOAD_EXPIRED",
                message="上传会话已经过期",
            )

    async def _get_meeting(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        meeting_id: UUID,
        for_update: bool = False,
    ) -> Meeting:
        statement = sa.select(Meeting).where(
            Meeting.id == meeting_id,
            Meeting.vault_id == context.vault_id,
        )
        if for_update:
            statement = statement.with_for_update()
        meeting = await session.scalar(statement)
        if meeting is None:
            raise NotFoundError("会议", meeting_id)
        return meeting

    async def create(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        payload: UploadCreate,
        idempotency_key: str,
    ) -> UploadSession:
        existing = await session.scalar(
            sa.select(UploadSession)
            .options(selectinload(UploadSession.parts))
            .where(
                UploadSession.vault_id == context.vault_id,
                UploadSession.idempotency_key == idempotency_key,
            )
        )
        if existing is not None:
            comparable = (
                existing.meeting_id == payload.meeting_id
                and existing.asset_kind == payload.asset_kind
                and existing.expected_part_count == payload.expected_part_count
                and existing.expected_size_bytes == payload.expected_size_bytes
                and existing.expected_ciphertext_sha256
                == payload.expected_ciphertext_sha256
                and existing.object_key == payload.object_key
            )
            if comparable:
                return existing
            raise ConflictError(
                code="IDEMPOTENCY_CONFLICT",
                message="该幂等键已用于不同的上传请求",
            )

        meeting = await self._get_meeting(
            session,
            context=context,
            meeting_id=payload.meeting_id,
            for_update=True,
        )
        if meeting.ended_at is None:
            raise ConflictError(
                code="MEETING_NOT_SEALED",
                message="会议尚未结束，不能创建云端上传会话",
            )
        if payload.expires_at is not None and payload.expires_at <= datetime.now(UTC):
            raise AppError(
                code="UPLOAD_EXPIRY_INVALID",
                message="上传过期时间必须晚于当前时间",
                status_code=422,
            )
        upload = UploadSession(
            vault_id=context.vault_id,
            meeting_id=payload.meeting_id,
            asset_kind=payload.asset_kind,
            expected_part_count=payload.expected_part_count,
            expected_size_bytes=payload.expected_size_bytes,
            expected_ciphertext_sha256=payload.expected_ciphertext_sha256,
            object_key=payload.object_key,
            idempotency_key=idempotency_key,
            created_by=context.actor_id,
            expires_at=payload.expires_at,
        )
        session.add(upload)
        meeting.capture_state = CaptureState.SEALED
        meeting.sync_state = SyncState.UPLOADING
        await session.flush()
        add_audit_event(
            session,
            context=context,
            event_type="upload.created",
            resource_type="upload",
            resource_id=upload.id,
            action="create",
            classification=meeting.classification,
            metadata={"meeting_id": str(meeting.id)},
        )
        await session.commit()
        return await self.get(
            session,
            context=context,
            upload_id=upload.id,
        )

    async def get(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        upload_id: UUID,
        for_update: bool = False,
    ) -> UploadSession:
        statement = (
            sa.select(UploadSession)
            .options(selectinload(UploadSession.parts))
            .where(
                UploadSession.id == upload_id,
                UploadSession.vault_id == context.vault_id,
            )
        )
        if for_update:
            statement = statement.with_for_update()
        upload = await session.scalar(statement)
        if upload is None:
            raise NotFoundError("上传会话", upload_id)
        return upload

    async def complete_part(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        upload_id: UUID,
        part_number: int,
        payload: UploadPartComplete,
    ) -> UploadPart:
        upload = await self.get(
            session,
            context=context,
            upload_id=upload_id,
            for_update=True,
        )
        if upload.status != UploadStatus.OPEN:
            raise ConflictError(
                code="UPLOAD_FROZEN",
                message="上传已冻结或终止，不能再登记分片",
            )
        self._ensure_not_expired(upload)
        if part_number > upload.expected_part_count:
            raise ConflictError(
                code="UPLOAD_PART_OUT_OF_RANGE",
                message="分片编号超出预声明范围",
                details={"maximum": upload.expected_part_count},
            )
        existing = next(
            (part for part in upload.parts if part.part_number == part_number),
            None,
        )
        if existing is not None:
            if (
                existing.size_bytes == payload.size_bytes
                and existing.sha256 == payload.sha256
                and existing.etag == payload.etag
            ):
                return existing
            raise ConflictError(
                code="UPLOAD_PART_CONFLICT",
                message="同一分片编号已登记不同内容",
                details={"part_number": part_number},
            )
        part = UploadPart(
            vault_id=context.vault_id,
            upload_id=upload.id,
            part_number=part_number,
            size_bytes=payload.size_bytes,
            sha256=payload.sha256,
            etag=payload.etag,
        )
        session.add(part)
        await session.commit()
        await session.refresh(part)
        return part

    async def freeze(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        upload_id: UUID,
        payload: UploadFreezeRequest,
    ) -> UploadSession:
        upload = await self.get(
            session,
            context=context,
            upload_id=upload_id,
            for_update=True,
        )
        manifest_payload = payload.model_dump(mode="json")
        manifest_sha256 = canonical_sha256(manifest_payload)
        if upload.status == UploadStatus.FROZEN:
            if upload.manifest_sha256 == manifest_sha256:
                return upload
            raise ConflictError(
                code="IDEMPOTENCY_CONFLICT",
                message="冻结后的上传清单与本次请求不一致",
            )
        if upload.status != UploadStatus.OPEN:
            raise ConflictError(
                code="INVALID_STATE_TRANSITION",
                message="当前上传状态不能冻结",
                details={"current": upload.status.value},
            )
        self._ensure_not_expired(upload)
        if len(payload.parts) != upload.expected_part_count:
            raise ConflictError(
                code="UPLOAD_PARTS_INCOMPLETE",
                message="上传分片数量不完整",
                details={
                    "expected": upload.expected_part_count,
                    "actual": len(payload.parts),
                },
            )
        registered = {part.part_number: part for part in upload.parts}
        missing = [
            number
            for number in range(1, upload.expected_part_count + 1)
            if number not in registered
        ]
        if missing:
            raise ConflictError(
                code="UPLOAD_PARTS_INCOMPLETE",
                message="仍有分片未完成登记",
                details={"missing_part_numbers": missing},
            )
        for declared in payload.parts:
            saved = registered[declared.part_number]
            if (
                saved.size_bytes != declared.size_bytes
                or saved.sha256 != declared.sha256
                or saved.etag != declared.etag
            ):
                raise ConflictError(
                    code="UPLOAD_HASH_MISMATCH",
                    message="冻结清单与已登记分片不一致",
                    details={"part_number": declared.part_number},
                )
        registered_total = sum(part.size_bytes for part in upload.parts)
        if (
            registered_total != payload.total_size_bytes
            or payload.total_size_bytes != upload.expected_size_bytes
        ):
            raise ConflictError(
                code="UPLOAD_SIZE_MISMATCH",
                message="上传总大小与预声明值不一致",
                details={
                    "expected": upload.expected_size_bytes,
                    "actual": payload.total_size_bytes,
                },
            )
        if payload.ciphertext_sha256 != upload.expected_ciphertext_sha256:
            raise ConflictError(
                code="UPLOAD_HASH_MISMATCH",
                message="整包密文哈希与预声明值不一致",
            )
        upload.status = UploadStatus.FROZEN
        upload.object_version_id = payload.object_version_id
        upload.manifest_sha256 = manifest_sha256
        upload.frozen_at = datetime.now(UTC)
        meeting = await self._get_meeting(
            session,
            context=context,
            meeting_id=upload.meeting_id,
            for_update=True,
        )
        meeting.capture_state = CaptureState.SEALED
        meeting.sync_state = SyncState.FROZEN
        add_audit_event(
            session,
            context=context,
            event_type="upload.frozen",
            resource_type="upload",
            resource_id=upload.id,
            action="freeze",
            classification=meeting.classification,
            metadata={
                "manifest_sha256": manifest_sha256,
                "part_count": len(payload.parts),
            },
        )
        await session.commit()
        return await self.get(
            session,
            context=context,
            upload_id=upload.id,
        )

    async def abort(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        upload_id: UUID,
    ) -> UploadSession:
        upload = await self.get(
            session,
            context=context,
            upload_id=upload_id,
            for_update=True,
        )
        if upload.status == UploadStatus.ABORTED:
            return upload
        if upload.status == UploadStatus.FROZEN:
            raise ConflictError(
                code="UPLOAD_FROZEN",
                message="冻结版本不可直接终止；请走显式保留/删除流程",
            )
        upload.status = UploadStatus.ABORTED
        add_audit_event(
            session,
            context=context,
            event_type="upload.aborted",
            resource_type="upload",
            resource_id=upload.id,
            action="abort",
        )
        await session.commit()
        return await self.get(
            session,
            context=context,
            upload_id=upload.id,
        )
