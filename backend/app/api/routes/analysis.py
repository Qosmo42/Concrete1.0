from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import (
    get_access_context,
    get_runtime_settings,
    get_session,
    require_idempotency_key,
    require_owner_context,
    require_privileged_context,
)
from app.core.config import Settings
from app.core.responses import COMMON_ERROR_RESPONSES, SuccessResponse, ok
from app.models.analysis import AnalysisCandidate
from app.models.enums import AnalysisCandidateCategory, AnalysisCandidateReviewStatus
from app.schemas.analysis import (
    AnalysisCandidateBatchPayload,
    AnalysisCandidateBatchRead,
    AnalysisCandidateEditPayload,
    AnalysisCandidateListRead,
    AnalysisCandidateMutationRead,
    AnalysisCandidateReviewPayload,
    AnalysisRetryPayload,
    AnalysisRetryRead,
    MeetingAnalysisRead,
)
from app.schemas.knowledge import KnowledgeObjectMutationRead
from app.services.access import AccessContext
from app.services.analysis import (
    AnalysisCandidateService,
    MeetingAnalysisService,
    candidate_to_read,
)
from app.services.knowledge_objects import KnowledgeObjectService

router = APIRouter(tags=["meeting-analysis"])
service = MeetingAnalysisService()
candidate_service = AnalysisCandidateService()
knowledge_object_service = KnowledgeObjectService()


def _candidate_mutation_read(
    candidate: AnalysisCandidate,
    *,
    idempotent_replay: bool,
) -> AnalysisCandidateMutationRead:
    return AnalysisCandidateMutationRead(
        **candidate_to_read(candidate).model_dump(),
        idempotent_replay=idempotent_replay,
    )


@router.get(
    "/analysis-candidates",
    response_model=SuccessResponse[AnalysisCandidateListRead],
    responses=COMMON_ERROR_RESPONSES,
    summary="List accessible analysis candidates",
)
async def list_analysis_candidates(
    request: Request,
    candidate_status: AnalysisCandidateReviewStatus | None = Query(
        default=None,
        alias="status",
    ),
    category: AnalysisCandidateCategory | None = None,
    meeting_id: UUID | None = None,
    project_id: UUID | None = None,
    limit: int = Query(default=20, ge=1, le=100),
    cursor: str | None = Query(default=None, min_length=1, max_length=1024),
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(get_access_context),
) -> SuccessResponse[AnalysisCandidateListRead]:
    data = await candidate_service.list(
        session,
        context=context,
        status=candidate_status,
        category=category,
        meeting_id=meeting_id,
        project_id=project_id,
        limit=limit,
        cursor=cursor,
    )
    return ok(request, data)


@router.post(
    "/analysis-candidates/batch-confirm",
    response_model=SuccessResponse[AnalysisCandidateBatchRead],
    responses=COMMON_ERROR_RESPONSES,
    summary="Confirm up to 50 candidates with partial-success semantics",
)
async def batch_confirm_analysis_candidates(
    payload: AnalysisCandidateBatchPayload,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(require_owner_context),
) -> SuccessResponse[AnalysisCandidateBatchRead]:
    return ok(
        request,
        await candidate_service.batch_review(
            session,
            context=context,
            payload=payload,
            approve=True,
        ),
    )


@router.post(
    "/analysis-candidates/batch-reject",
    response_model=SuccessResponse[AnalysisCandidateBatchRead],
    responses=COMMON_ERROR_RESPONSES,
    summary="Reject up to 50 candidates with partial-success semantics",
)
async def batch_reject_analysis_candidates(
    payload: AnalysisCandidateBatchPayload,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(require_owner_context),
) -> SuccessResponse[AnalysisCandidateBatchRead]:
    return ok(
        request,
        await candidate_service.batch_review(
            session,
            context=context,
            payload=payload,
            approve=False,
        ),
    )


@router.post(
    "/meetings/{meeting_id}/analysis",
    response_model=SuccessResponse[MeetingAnalysisRead],
    status_code=status.HTTP_202_ACCEPTED,
    responses=COMMON_ERROR_RESPONSES,
    summary="为已完成真实转写的会议创建幂等分析任务",
)
async def create_meeting_analysis(
    meeting_id: UUID,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(require_privileged_context),
    settings: Settings = Depends(get_runtime_settings),
) -> SuccessResponse[MeetingAnalysisRead]:
    task, result, _ = await service.create_job(
        session,
        context=context,
        meeting_id=meeting_id,
        settings=settings,
    )
    return ok(request, service.to_read(task, result))


@router.get(
    "/analysis-jobs/{job_id}",
    response_model=SuccessResponse[MeetingAnalysisRead],
    responses=COMMON_ERROR_RESPONSES,
    summary="按任务 ID 只读查询会议分析状态和候选结果",
)
async def get_meeting_analysis_job(
    job_id: UUID,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(require_privileged_context),
) -> SuccessResponse[MeetingAnalysisRead]:
    task, result = await service.get_job(
        session,
        context=context,
        job_id=job_id,
    )
    return ok(request, service.to_read(task, result))


@router.get(
    "/meetings/{meeting_id}/analysis",
    response_model=SuccessResponse[MeetingAnalysisRead],
    responses=COMMON_ERROR_RESPONSES,
    summary="查询会议分析任务和待审核候选结果",
)
async def get_meeting_analysis(
    meeting_id: UUID,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(require_privileged_context),
) -> SuccessResponse[MeetingAnalysisRead]:
    task, result = await service.get_for_meeting(
        session,
        context=context,
        meeting_id=meeting_id,
    )
    return ok(request, service.to_read(task, result))


@router.post(
    "/analysis-jobs/{job_id}/retry",
    response_model=SuccessResponse[AnalysisRetryRead],
    responses=COMMON_ERROR_RESPONSES,
    summary="幂等重试失败的会议分析任务",
)
async def retry_meeting_analysis(
    job_id: UUID,
    payload: AnalysisRetryPayload,
    request: Request,
    idempotency_key: str = Depends(require_idempotency_key),
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(require_privileged_context),
) -> SuccessResponse[AnalysisRetryRead]:
    task, result, replayed = await service.retry_failed_job(
        session,
        context=context,
        job_id=job_id,
        idempotency_key=idempotency_key,
        payload=payload,
    )
    return ok(
        request,
        AnalysisRetryRead(
            **service.to_read(task, result).model_dump(),
            idempotent_replay=replayed,
        ),
    )


@router.patch(
    "/analysis-candidates/{candidate_id}",
    response_model=SuccessResponse[AnalysisCandidateMutationRead],
    responses=COMMON_ERROR_RESPONSES,
    summary="编辑待审核分析候选项",
)
async def edit_analysis_candidate(
    candidate_id: UUID,
    payload: AnalysisCandidateEditPayload,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(require_owner_context),
) -> SuccessResponse[AnalysisCandidateMutationRead]:
    candidate = await candidate_service.edit(
        session,
        context=context,
        candidate_id=candidate_id,
        payload=payload,
    )
    return ok(
        request,
        _candidate_mutation_read(candidate, idempotent_replay=False),
    )


@router.post(
    "/analysis-candidates/{candidate_id}/confirm",
    response_model=SuccessResponse[AnalysisCandidateMutationRead],
    responses=COMMON_ERROR_RESPONSES,
    summary="确认待审核分析候选项",
)
async def confirm_analysis_candidate(
    candidate_id: UUID,
    payload: AnalysisCandidateReviewPayload,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(require_owner_context),
) -> SuccessResponse[AnalysisCandidateMutationRead]:
    candidate, replayed = await candidate_service.review(
        session,
        context=context,
        candidate_id=candidate_id,
        expected_version=payload.expected_version,
        approve=True,
    )
    return ok(
        request,
        _candidate_mutation_read(candidate, idempotent_replay=replayed),
    )


@router.post(
    "/analysis-candidates/{candidate_id}/reject",
    response_model=SuccessResponse[AnalysisCandidateMutationRead],
    responses=COMMON_ERROR_RESPONSES,
    summary="拒绝待审核分析候选项",
)
async def reject_analysis_candidate(
    candidate_id: UUID,
    payload: AnalysisCandidateReviewPayload,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(require_owner_context),
) -> SuccessResponse[AnalysisCandidateMutationRead]:
    candidate, replayed = await candidate_service.review(
        session,
        context=context,
        candidate_id=candidate_id,
        expected_version=payload.expected_version,
        approve=False,
    )
    return ok(
        request,
        _candidate_mutation_read(candidate, idempotent_replay=replayed),
    )


@router.post(
    "/analysis-candidates/{candidate_id}/publish",
    response_model=SuccessResponse[KnowledgeObjectMutationRead],
    responses=COMMON_ERROR_RESPONSES,
    summary="Publish an approved candidate as a formal knowledge object",
)
async def publish_analysis_candidate(
    candidate_id: UUID,
    request: Request,
    idempotency_key: str = Depends(require_idempotency_key),
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(require_owner_context),
    settings: Settings = Depends(get_runtime_settings),
) -> SuccessResponse[KnowledgeObjectMutationRead]:
    knowledge_object, replayed = await knowledge_object_service.publish(
        session,
        context=context,
        candidate_id=candidate_id,
        idempotency_key=idempotency_key,
        settings=settings,
    )
    data = await knowledge_object_service.to_read(session, knowledge_object)
    return ok(
        request,
        KnowledgeObjectMutationRead(
            **data.model_dump(),
            idempotent_replay=replayed,
        ),
    )
