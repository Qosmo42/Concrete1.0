from fastapi import APIRouter, Depends, Query

from app.dependencies import drug_service
from app.schemas import Drug

router = APIRouter(tags=["Лекарства"])


@router.get("/drugs", response_model=list[Drug])
async def drugs(
    name: str = Query(
        min_length=2, max_length=80, pattern=r"^[a-zA-Z0-9][a-zA-Z0-9 -]+$"
    ),
    limit: int = Query(10, ge=1, le=100),
    offset: int = Query(0, ge=0, le=25000),
    service=Depends(drug_service),
):
    return await service.search(name, limit, offset)
