from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import (
    get_access_context,
    get_model_gateway,
    get_runtime_settings,
    get_session,
    require_idempotency_key,
    require_index_writer_context,
    require_owner_context,
)
from app.core.config import Settings
from app.core.responses import COMMON_ERROR_RESPONSES, SuccessResponse, ok
from app.models.enums import (
    AnalysisCandidateCategory,
    KnowledgeIndexStatus,
)
from app.schemas.knowledge import (
    KnowledgeIndexCreate,
    KnowledgeIndexRead,
    KnowledgeObjectListRead,
    KnowledgeObjectMutationRead,
    KnowledgeObjectRead,
    KnowledgeObjectStatePayload,
    KnowledgeReindexPayload,
    QARequest,
    QAResponseData,
    SearchRequest,
    SearchResponseData,
)
from app.services.access import AccessContext
from app.services.knowledge import KnowledgeIndexService
from app.services.knowledge_objects import KnowledgeObjectService
from app.services.model_gateway import ModelGateway
from app.services.qa import QAService
from app.services.retrieval import RetrievalService

router = APIRouter(tags=["knowledge"])
knowledge_object_service = KnowledgeObjectService()


@router.get(
    "/knowledge-objects",
    response_model=SuccessResponse[KnowledgeObjectListRead],
    responses=COMMON_ERROR_RESPONSES,
    summary="List accessible formal knowledge objects",
)
async def list_knowledge_objects(
    request: Request,
    project_id: UUID | None = None,
    meeting_id: UUID | None = None,
    object_type: AnalysisCandidateCategory | None = None,
    index_status: KnowledgeIndexStatus | None = None,
    is_active: bool = True,
    limit: int = Query(default=20, ge=1, le=100),
    cursor: str | None = Query(default=None, min_length=1, max_length=1024),
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(get_access_context),
) -> SuccessResponse[KnowledgeObjectListRead]:
    data = await knowledge_object_service.list(
        session,
        context=context,
        project_id=project_id,
        meeting_id=meeting_id,
        object_type=object_type,
        index_status=index_status,
        is_active=is_active,
        limit=limit,
        cursor=cursor,
    )
    return ok(request, data)


@router.get(
    "/meetings/{meeting_id}/knowledge-objects",
    response_model=SuccessResponse[list[KnowledgeObjectRead]],
    responses=COMMON_ERROR_RESPONSES,
    summary="List formal knowledge objects for an accessible meeting",
)
async def list_meeting_knowledge_objects(
    meeting_id: UUID,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(get_access_context),
) -> SuccessResponse[list[KnowledgeObjectRead]]:
    objects = await knowledge_object_service.list_for_meeting(
        session,
        context=context,
        meeting_id=meeting_id,
    )
    return ok(
        request,
        [await knowledge_object_service.to_read(session, item) for item in objects],
    )


@router.get(
    "/knowledge-objects/{knowledge_object_id}",
    response_model=SuccessResponse[KnowledgeObjectRead],
    responses=COMMON_ERROR_RESPONSES,
    summary="Get an accessible formal knowledge object",
)
async def get_knowledge_object(
    knowledge_object_id: UUID,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(get_access_context),
) -> SuccessResponse[KnowledgeObjectRead]:
    knowledge_object = await knowledge_object_service.get(
        session,
        context=context,
        knowledge_object_id=knowledge_object_id,
    )
    return ok(request, await knowledge_object_service.to_read(session, knowledge_object))


async def _set_knowledge_object_active(
    *,
    knowledge_object_id: UUID,
    payload: KnowledgeObjectStatePayload,
    request: Request,
    session: AsyncSession,
    context: AccessContext,
    active: bool,
    settings: Settings | None = None,
) -> SuccessResponse[KnowledgeObjectMutationRead]:
    knowledge_object, replayed = await knowledge_object_service.set_active(
        session,
        context=context,
        knowledge_object_id=knowledge_object_id,
        payload=payload,
        active=active,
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


@router.post(
    "/knowledge-objects/{knowledge_object_id}/deactivate",
    response_model=SuccessResponse[KnowledgeObjectMutationRead],
    responses=COMMON_ERROR_RESPONSES,
    summary="Deactivate a formal knowledge object",
)
async def deactivate_knowledge_object(
    knowledge_object_id: UUID,
    payload: KnowledgeObjectStatePayload,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(require_owner_context),
) -> SuccessResponse[KnowledgeObjectMutationRead]:
    return await _set_knowledge_object_active(
        knowledge_object_id=knowledge_object_id,
        payload=payload,
        request=request,
        session=session,
        context=context,
        active=False,
    )


@router.post(
    "/knowledge-objects/{knowledge_object_id}/reactivate",
    response_model=SuccessResponse[KnowledgeObjectMutationRead],
    responses=COMMON_ERROR_RESPONSES,
    summary="Reactivate a formal knowledge object and queue a fresh index",
)
async def reactivate_knowledge_object(
    knowledge_object_id: UUID,
    payload: KnowledgeObjectStatePayload,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(require_owner_context),
    settings: Settings = Depends(get_runtime_settings),
) -> SuccessResponse[KnowledgeObjectMutationRead]:
    return await _set_knowledge_object_active(
        knowledge_object_id=knowledge_object_id,
        payload=payload,
        request=request,
        session=session,
        context=context,
        active=True,
        settings=settings,
    )


@router.post(
    "/knowledge-objects/{knowledge_object_id}/reindex",
    response_model=SuccessResponse[KnowledgeObjectMutationRead],
    responses=COMMON_ERROR_RESPONSES,
    summary="Retry a failed index or explicitly rebuild an indexed object",
)
async def reindex_knowledge_object(
    knowledge_object_id: UUID,
    payload: KnowledgeReindexPayload,
    request: Request,
    idempotency_key: str = Depends(require_idempotency_key),
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(require_owner_context),
    settings: Settings = Depends(get_runtime_settings),
) -> SuccessResponse[KnowledgeObjectMutationRead]:
    knowledge_object, replayed = await knowledge_object_service.reindex(
        session,
        context=context,
        knowledge_object_id=knowledge_object_id,
        payload=payload,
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


@router.post(
    "/knowledge-indexes",
    response_model=SuccessResponse[KnowledgeIndexRead],
    status_code=status.HTTP_201_CREATED,
    responses=COMMON_ERROR_RESPONSES,
    summary="登记不含明文的知识向量索引",
)
async def create_knowledge_index(
    payload: KnowledgeIndexCreate,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(require_index_writer_context),
    settings: Settings = Depends(get_runtime_settings),
) -> SuccessResponse[KnowledgeIndexRead]:
    index = await KnowledgeIndexService(settings).upsert(
        session,
        context=context,
        payload=payload,
    )
    return ok(request, KnowledgeIndexRead.model_validate(index))


@router.post(
    "/search",
    response_model=SuccessResponse[SearchResponseData],
    responses=COMMON_ERROR_RESPONSES,
    summary="权限过滤后的正式知识检索",
    description=(
        "默认在受控数据库内执行中文词法检索；配置兼容的 Embedding 后仍支持 pgvector。"
        "项目、密级、审核状态和来源版本过滤均在返回结果前强制执行。"
    ),
)
async def search_knowledge(
    payload: SearchRequest,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(get_access_context),
    settings: Settings = Depends(get_runtime_settings),
    gateway: ModelGateway = Depends(get_model_gateway),
) -> SuccessResponse[SearchResponseData]:
    data = await RetrievalService(settings, gateway).search(
        session,
        context=context,
        payload=payload,
    )
    return ok(request, data)


@router.post(
    "/qa",
    response_model=SuccessResponse[QAResponseData],
    responses=COMMON_ERROR_RESPONSES,
    summary="基于临时最小授权上下文问答",
    description=(
        "明文上下文只在本次请求内存中使用，不写入 PostgreSQL 或普通日志；"
        "未配置模型时返回可追溯的原文摘录。"
    ),
)
async def answer_question(
    payload: QARequest,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(get_access_context),
    settings: Settings = Depends(get_runtime_settings),
    gateway: ModelGateway = Depends(get_model_gateway),
) -> SuccessResponse[QAResponseData]:
    data = await QAService(settings, gateway).answer(
        session,
        context=context,
        payload=payload,
        commit=True,
    )
    return ok(request, data)
