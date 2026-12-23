from fastapi import APIRouter, Depends

from app.dependencies import auth_service, current_user
from app.schemas import Credentials, Refresh, Tokens, UserOut

router = APIRouter(prefix="/auth", tags=["Авторизация"])


@router.post("/register", response_model=UserOut, status_code=201)
async def register(data: Credentials, service=Depends(auth_service)):
    return await service.register(data)


@router.post("/login", response_model=Tokens)
async def login(data: Credentials, service=Depends(auth_service)):
    return await service.login(data)


@router.post("/refresh", response_model=Tokens)
async def refresh(data: Refresh, service=Depends(auth_service)):
    return await service.refresh(data)


@router.get("/me", response_model=UserOut)
async def me(user=Depends(current_user)):
    return user
