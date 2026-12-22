from fastapi import APIRouter

from backend.app.api.datasets import router as datasets_router
from backend.app.api.health import router as health_router

api_router = APIRouter()

api_router.include_router(health_router)

api_router.include_router(datasets_router)
