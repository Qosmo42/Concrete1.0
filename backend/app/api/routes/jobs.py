from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import (
    get_asr_provider,
    get_session,
    require_idempotency_key,
    require_privileged_context,
)
from app.asr.base import AsrProvider
from app.core.errors import AppError
from app.core.responses import COMMON_ERROR_RESPONSES, SuccessResponse, ok
from app.schemas.transcription import (
    JobEnvelope,
    JobRead,
    JobRetryRead,
    JobRetryRequest,
)
from app.services.access import AccessContext
from app.services.transcription import TranscriptionService

router = APIRouter(prefix="/jobs", tags=["transcription-jobs"])
service = TranscriptionService()


def _read_job(job: object) -> JobRead:
    try:
        return JobRead.from_task(job)  # type: ignore[arg-type]
    except ValueError as exc:
        raise AppError(
            code="JOB_DATA_INCONSISTENT",
            message="转写任务数据关联不完整",
            status_code=500,
        ) from exc


@router.get(
    "/{job_id}",
    response_model=SuccessResponse[JobEnvelope],
    responses=COMMON_ERROR_RESPONSES,
    summary="查询真实语音转写任务",
)
async def get_transcription_job(
    job_id: UUID,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(require_privileged_context),
) -> SuccessResponse[JobEnvelope]:
    job = await service.get_job(
        session,
        context=context,
        job_id=job_id,
    )
    return ok(request, JobEnvelope(job=_read_job(job)))


@router.post(
    "/{job_id}/retry",
    response_model=SuccessResponse[JobRetryRead],
    responses=COMMON_ERROR_RESPONSES,
    summary="幂等地人工重试最终失败的转写任务",
)
async def retry_transcription_job(
    job_id: UUID,
    payload: JobRetryRequest,
    request: Request,
    idempotency_key: str = Depends(require_idempotency_key),
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(require_privileged_context),
    provider: AsrProvider | None = Depends(get_asr_provider),
) -> SuccessResponse[JobRetryRead]:
    job, replayed = await service.retry_failed_job(
        session,
        context=context,
        job_id=job_id,
        idempotency_key=idempotency_key,
        reason=payload.reason,
        provider=provider,
    )
    return ok(
        request,
        JobRetryRead(
            job=_read_job(job),
            idempotent_replay=replayed,
        ),
    )
