from __future__ import annotations

from datetime import datetime
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import get_access_context, get_session
from app.core.responses import COMMON_ERROR_RESPONSES, SuccessResponse, ok
from app.models.enums import (
    Classification,
    RelationshipReviewStatus,
    RelationshipType,
)
from app.schemas.relationships import (
    RelationshipCreate,
    RelationshipDetailRead,
    RelationshipGraphRead,
    RelationshipListRead,
    RelationshipPatch,
    RelationshipVersionRequest,
)
from app.services.access import AccessContext
from app.services.relationships import RelationshipService

router = APIRouter(tags=["relationships"])
service = RelationshipService()


@router.post(
    "/relationships",
    response_model=SuccessResponse[RelationshipDetailRead],
    status_code=status.HTTP_201_CREATED,
    responses=COMMON_ERROR_RESPONSES,
)
async def create_relationship(
    payload: RelationshipCreate,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(get_access_context),
) -> SuccessResponse[RelationshipDetailRead]:
    return ok(
        request,
        await service.create(session, context=context, payload=payload),
    )


@router.get(
    "/relationships",
    response_model=SuccessResponse[RelationshipListRead],
    responses=COMMON_ERROR_RESPONSES,
)
async def list_relationships(
    request: Request,
    person_id: UUID | None = None,
    relationship_type: RelationshipType | None = None,
    project_id: UUID | None = None,
    review_status: RelationshipReviewStatus | None = None,
    classification: Classification | None = None,
    limit: int = Query(default=20, ge=1, le=100),
    cursor: str | None = Query(default=None, min_length=1, max_length=1024),
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(get_access_context),
) -> SuccessResponse[RelationshipListRead]:
    return ok(
        request,
        await service.list(
            session,
            context=context,
            person_id=person_id,
            relationship_type=relationship_type,
            project_id=project_id,
            review_status=review_status,
            classification=classification,
            limit=limit,
            cursor=cursor,
        ),
    )


@router.get(
    "/relationships/{relationship_id}",
    response_model=SuccessResponse[RelationshipDetailRead],
    responses=COMMON_ERROR_RESPONSES,
)
async def get_relationship(
    relationship_id: UUID,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(get_access_context),
) -> SuccessResponse[RelationshipDetailRead]:
    return ok(
        request,
        await service.detail(
            session,
            context=context,
            relationship_id=relationship_id,
        ),
    )


@router.patch(
    "/relationships/{relationship_id}",
    response_model=SuccessResponse[RelationshipDetailRead],
    responses=COMMON_ERROR_RESPONSES,
)
async def update_relationship(
    relationship_id: UUID,
    payload: RelationshipPatch,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(get_access_context),
) -> SuccessResponse[RelationshipDetailRead]:
    return ok(
        request,
        await service.update(
            session,
            context=context,
            relationship_id=relationship_id,
            payload=payload,
        ),
    )


@router.post(
    "/relationships/{relationship_id}/confirm",
    response_model=SuccessResponse[RelationshipDetailRead],
    responses=COMMON_ERROR_RESPONSES,
)
async def confirm_relationship(
    relationship_id: UUID,
    payload: RelationshipVersionRequest,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(get_access_context),
) -> SuccessResponse[RelationshipDetailRead]:
    return ok(
        request,
        await service.set_review_status(
            session,
            context=context,
            relationship_id=relationship_id,
            expected_version=payload.expected_version,
            target=RelationshipReviewStatus.CONFIRMED,
        ),
    )


@router.post(
    "/relationships/{relationship_id}/reject",
    response_model=SuccessResponse[RelationshipDetailRead],
    responses=COMMON_ERROR_RESPONSES,
)
async def reject_relationship(
    relationship_id: UUID,
    payload: RelationshipVersionRequest,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(get_access_context),
) -> SuccessResponse[RelationshipDetailRead]:
    return ok(
        request,
        await service.set_review_status(
            session,
            context=context,
            relationship_id=relationship_id,
            expected_version=payload.expected_version,
            target=RelationshipReviewStatus.REJECTED,
        ),
    )


@router.delete(
    "/relationships/{relationship_id}",
    response_model=SuccessResponse[RelationshipDetailRead],
    responses=COMMON_ERROR_RESPONSES,
)
async def delete_relationship(
    relationship_id: UUID,
    payload: RelationshipVersionRequest,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(get_access_context),
) -> SuccessResponse[RelationshipDetailRead]:
    return ok(
        request,
        await service.delete(
            session,
            context=context,
            relationship_id=relationship_id,
            expected_version=payload.expected_version,
        ),
    )


async def _relationship_graph(
    *,
    request: Request,
    session: AsyncSession,
    context: AccessContext,
    project_id: UUID | None,
    person_id: UUID | None,
    relationship_type: RelationshipType | None,
    review_status: RelationshipReviewStatus | None,
    occurred_from: datetime | None,
    occurred_until: datetime | None,
    node_limit: int,
    edge_limit: int,
) -> SuccessResponse[RelationshipGraphRead]:
    return ok(
        request,
        await service.graph(
            session,
            context=context,
            project_id=project_id,
            person_id=person_id,
            relationship_type=relationship_type,
            review_status=review_status,
            occurred_from=occurred_from,
            occurred_until=occurred_until,
            node_limit=node_limit,
            edge_limit=edge_limit,
        ),
    )


@router.get(
    "/relationship-graph",
    response_model=SuccessResponse[RelationshipGraphRead],
    responses=COMMON_ERROR_RESPONSES,
)
async def get_relationship_graph(
    request: Request,
    project_id: UUID | None = None,
    person_id: UUID | None = None,
    relationship_type: RelationshipType | None = None,
    review_status: RelationshipReviewStatus | None = None,
    occurred_from: datetime | None = None,
    occurred_until: datetime | None = None,
    node_limit: int = Query(default=100, ge=1, le=200),
    edge_limit: int = Query(default=200, ge=1, le=500),
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(get_access_context),
) -> SuccessResponse[RelationshipGraphRead]:
    return await _relationship_graph(
        request=request,
        session=session,
        context=context,
        project_id=project_id,
        person_id=person_id,
        relationship_type=relationship_type,
        review_status=review_status,
        occurred_from=occurred_from,
        occurred_until=occurred_until,
        node_limit=node_limit,
        edge_limit=edge_limit,
    )


@router.get(
    "/people/{person_id}/relationship-graph",
    response_model=SuccessResponse[RelationshipGraphRead],
    responses=COMMON_ERROR_RESPONSES,
)
async def get_person_relationship_graph(
    person_id: UUID,
    request: Request,
    project_id: UUID | None = None,
    relationship_type: RelationshipType | None = None,
    review_status: RelationshipReviewStatus | None = None,
    occurred_from: datetime | None = None,
    occurred_until: datetime | None = None,
    node_limit: int = Query(default=100, ge=1, le=200),
    edge_limit: int = Query(default=200, ge=1, le=500),
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(get_access_context),
) -> SuccessResponse[RelationshipGraphRead]:
    return await _relationship_graph(
        request=request,
        session=session,
        context=context,
        project_id=project_id,
        person_id=person_id,
        relationship_type=relationship_type,
        review_status=review_status,
        occurred_from=occurred_from,
        occurred_until=occurred_until,
        node_limit=node_limit,
        edge_limit=edge_limit,
    )
