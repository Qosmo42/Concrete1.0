from fastapi import APIRouter, Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import get_access_context, get_session
from app.core.responses import COMMON_ERROR_RESPONSES, SuccessResponse, ok
from app.schemas.dashboard import DashboardRead
from app.services.access import AccessContext
from app.services.dashboard import DashboardService

router = APIRouter(prefix="/dashboard", tags=["dashboard"])
service = DashboardService()


@router.get(
    "",
    response_model=SuccessResponse[DashboardRead],
    responses=COMMON_ERROR_RESPONSES,
    summary="获取个人知识库首页聚合数据",
)
async def get_dashboard(
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(get_access_context),
) -> SuccessResponse[DashboardRead]:
    return ok(request, await service.get(session, context=context))
