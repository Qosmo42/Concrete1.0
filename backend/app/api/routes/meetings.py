from __future__ import annotations

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Body, Depends, Query, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import (
    get_access_context,
    get_session,
    require_privileged_context,
)
from app.core.responses import COMMON_ERROR_RESPONSES, SuccessResponse, ok
from app.models.enums import CaptureState, Classification, IngestStatus, SyncState
from app.schemas.meeting import (
    MeetingCreate,
    MeetingListRead,
    MeetingRead,
    MeetingSeal,
    MeetingStatusRead,
)
from app.schemas.people import (
    MeetingSpeakersRead,
    SpeakerIdentityConfirm,
    SpeakerIdentityUnbind,
    SpeakerSummaryRead,
)
from app.services.access import AccessContext
from app.services.meeting import MeetingService
from app.services.people import SpeakerIdentityService

router = APIRouter(prefix="/meetings", tags=["meetings"])
service = MeetingService()
speaker_service = SpeakerIdentityService()


@router.post(
    "",
    response_model=SuccessResponse[MeetingRead],
    status_code=status.HTTP_201_CREATED,
    responses=COMMON_ERROR_RESPONSES,
    summary="创建会议记录元数据",
)
async def create_meeting(
    payload: MeetingCreate,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(require_privileged_context),
) -> SuccessResponse[MeetingRead]:
    meeting = await service.create(
        session,
        context=context,
        payload=payload,
    )
    return ok(request, MeetingRead.model_validate(meeting))


@router.get(
    "",
    response_model=SuccessResponse[MeetingListRead],
    responses=COMMON_ERROR_RESPONSES,
    summary="List accessible meetings using stable cursor pagination",
)
async def list_meetings(
    request: Request,
    limit: int = Query(default=20, ge=1, le=100),
    cursor: str | None = Query(default=None, min_length=1, max_length=1024),
    project_id: UUID | None = None,
    classification: Classification | None = None,
    capture_state: CaptureState | None = None,
    sync_state: SyncState | None = None,
    ingest_status: IngestStatus | None = None,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(get_access_context),
) -> SuccessResponse[MeetingListRead]:
    result = await service.list(
        session,
        context=context,
        limit=limit,
        cursor=cursor,
        project_id=project_id,
        classification=classification,
        capture_state=capture_state,
        sync_state=sync_state,
        ingest_status=ingest_status,
    )
    return ok(request, result)


@router.get(
    "/{meeting_id}",
    response_model=SuccessResponse[MeetingRead],
    responses=COMMON_ERROR_RESPONSES,
    summary="读取会议元数据",
)
async def get_meeting(
    meeting_id: UUID,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(get_access_context),
) -> SuccessResponse[MeetingRead]:
    meeting = await service.get(
        session,
        context=context,
        meeting_id=meeting_id,
    )
    return ok(request, MeetingRead.model_validate(meeting))


@router.post(
    "/{meeting_id}/seal",
    response_model=SuccessResponse[MeetingRead],
    responses=COMMON_ERROR_RESPONSES,
    summary="封存会议",
)
async def seal_meeting(
    meeting_id: UUID,
    payload: MeetingSeal,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(require_privileged_context),
) -> SuccessResponse[MeetingRead]:
    meeting = await service.seal(
        session,
        context=context,
        meeting_id=meeting_id,
        payload=payload,
    )
    return ok(request, MeetingRead.model_validate(meeting))


@router.get(
    "/{meeting_id}/status",
    response_model=SuccessResponse[MeetingStatusRead],
    responses=COMMON_ERROR_RESPONSES,
    summary="读取会议聚合状态",
    description="返回录制、同步、入库三条状态轴以及最新处理任务；客户端不能伪造完成状态。",
)
async def get_meeting_status(
    meeting_id: UUID,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(get_access_context),
) -> SuccessResponse[MeetingStatusRead]:
    data = await service.status(
        session,
        context=context,
        meeting_id=meeting_id,
    )
    return ok(request, data)


@router.post(
    "/{meeting_id}/archive",
    response_model=SuccessResponse[MeetingRead],
    responses=COMMON_ERROR_RESPONSES,
    summary="归档已编译会议",
)
async def archive_meeting(
    meeting_id: UUID,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(require_privileged_context),
) -> SuccessResponse[MeetingRead]:
    meeting = await service.archive(
        session,
        context=context,
        meeting_id=meeting_id,
    )
    return ok(request, MeetingRead.model_validate(meeting))


@router.get(
    "/{meeting_id}/speakers",
    response_model=SuccessResponse[MeetingSpeakersRead],
    responses=COMMON_ERROR_RESPONSES,
    summary="Aggregate real transcript segments by anonymous speaker",
)
async def list_meeting_speakers(
    meeting_id: UUID,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(get_access_context),
) -> SuccessResponse[MeetingSpeakersRead]:
    data = await speaker_service.list(
        session,
        context=context,
        meeting_id=meeting_id,
    )
    return ok(request, data)


@router.put(
    "/{meeting_id}/speakers/{speaker_label}/identity",
    response_model=SuccessResponse[SpeakerSummaryRead],
    responses=COMMON_ERROR_RESPONSES,
    summary="Actively confirm or rebind one meeting speaker identity",
)
async def confirm_speaker_identity(
    meeting_id: UUID,
    speaker_label: str,
    payload: SpeakerIdentityConfirm,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(get_access_context),
) -> SuccessResponse[SpeakerSummaryRead]:
    data = await speaker_service.confirm(
        session,
        context=context,
        meeting_id=meeting_id,
        speaker_label=speaker_label,
        payload=payload,
    )
    return ok(request, data)


@router.delete(
    "/{meeting_id}/speakers/{speaker_label}/identity",
    response_model=SuccessResponse[SpeakerSummaryRead],
    responses=COMMON_ERROR_RESPONSES,
    summary="Unbind one meeting speaker without changing transcript evidence",
)
async def unbind_speaker_identity(
    meeting_id: UUID,
    speaker_label: str,
    request: Request,
    payload: Annotated[SpeakerIdentityUnbind | None, Body()] = None,
    expected_version: int | None = Query(default=None, ge=1),
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(get_access_context),
) -> SuccessResponse[SpeakerSummaryRead]:
    if payload is None:
        if expected_version is None:
            from app.core.errors import AppError

            raise AppError(
                code="EXPECTED_VERSION_REQUIRED",
                message="expected_version is required in the request body or query.",
                status_code=422,
            )
        payload = SpeakerIdentityUnbind(expected_version=expected_version)
    elif expected_version is not None and payload.expected_version != expected_version:
        from app.core.errors import AppError

        raise AppError(
            code="EXPECTED_VERSION_MISMATCH",
            message="Body and query expected_version values must match.",
            status_code=422,
        )
    data = await speaker_service.unbind(
        session,
        context=context,
        meeting_id=meeting_id,
        speaker_label=speaker_label,
        payload=payload,
    )
    return ok(request, data)
