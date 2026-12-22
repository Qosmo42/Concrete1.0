from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import get_access_context, get_session
from app.core.responses import COMMON_ERROR_RESPONSES, SuccessResponse, ok
from app.models.enums import Classification
from app.schemas.people import (
    PersonAppearanceListRead,
    PersonCreate,
    PersonDetailRead,
    PersonListRead,
    PersonPatch,
    PersonRead,
)
from app.services.access import AccessContext
from app.services.people import PersonService

router = APIRouter(prefix="/people", tags=["people"])
service = PersonService()


@router.post(
    "",
    response_model=SuccessResponse[PersonRead],
    status_code=status.HTTP_201_CREATED,
    responses=COMMON_ERROR_RESPONSES,
    summary="Create a project-scoped person",
)
async def create_person(
    payload: PersonCreate,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(get_access_context),
) -> SuccessResponse[PersonRead]:
    person = await service.create(session, context=context, payload=payload)
    return ok(request, PersonRead.model_validate(person))


@router.get(
    "",
    response_model=SuccessResponse[PersonListRead],
    responses=COMMON_ERROR_RESPONSES,
    summary="List accessible active people with cursor pagination",
)
async def list_people(
    request: Request,
    limit: int = Query(default=20, ge=1, le=100),
    cursor: str | None = Query(default=None, min_length=1, max_length=1024),
    keyword: str | None = Query(default=None, max_length=255),
    organization: str | None = Query(default=None, max_length=255),
    project_id: UUID | None = None,
    classification: Classification | None = None,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(get_access_context),
) -> SuccessResponse[PersonListRead]:
    data = await service.list(
        session,
        context=context,
        limit=limit,
        cursor=cursor,
        keyword=keyword,
        organization=organization,
        project_id=project_id,
        classification=classification,
    )
    return ok(request, data)


@router.get(
    "/{person_id}",
    response_model=SuccessResponse[PersonDetailRead],
    responses=COMMON_ERROR_RESPONSES,
    summary="Read a person card and accessible appearance summary",
)
async def get_person(
    person_id: UUID,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(get_access_context),
) -> SuccessResponse[PersonDetailRead]:
    data = await service.detail(session, context=context, person_id=person_id)
    return ok(request, data)


@router.patch(
    "/{person_id}",
    response_model=SuccessResponse[PersonRead],
    responses=COMMON_ERROR_RESPONSES,
    summary="Update a person using optimistic concurrency",
)
async def update_person(
    person_id: UUID,
    payload: PersonPatch,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(get_access_context),
) -> SuccessResponse[PersonRead]:
    person = await service.update(
        session,
        context=context,
        person_id=person_id,
        payload=payload,
    )
    return ok(request, PersonRead.model_validate(person))


@router.delete(
    "/{person_id}",
    response_model=SuccessResponse[PersonRead],
    responses=COMMON_ERROR_RESPONSES,
    summary="Soft-delete a person while retaining meeting evidence",
)
async def delete_person(
    person_id: UUID,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(get_access_context),
) -> SuccessResponse[PersonRead]:
    person = await service.delete(session, context=context, person_id=person_id)
    return ok(request, PersonRead.model_validate(person))


@router.get(
    "/{person_id}/appearances",
    response_model=SuccessResponse[PersonAppearanceListRead],
    responses=COMMON_ERROR_RESPONSES,
    summary="List accessible meeting appearances with cursor pagination",
)
async def list_person_appearances(
    person_id: UUID,
    request: Request,
    limit: int = Query(default=20, ge=1, le=100),
    cursor: str | None = Query(default=None, min_length=1, max_length=1024),
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(get_access_context),
) -> SuccessResponse[PersonAppearanceListRead]:
    data = await service.appearances(
        session,
        context=context,
        person_id=person_id,
        limit=limit,
        cursor=cursor,
    )
    return ok(request, data)
