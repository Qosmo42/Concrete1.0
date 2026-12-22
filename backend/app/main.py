from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from backend.app.api.router import api_router
from backend.app.core.config import settings
from backend.app.core.database import (
    close_database,
    init_db,
)
from backend.app.core.exceptions import (
    register_exception_handlers,
)
from backend.app.core.logging import (
    configure_logging,
    get_logger,
)
from backend.app.schemas.health import RootResponse

configure_logging()

logger = get_logger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):

    logger.info("Starting DataPilot AI")

    settings.upload_dir.mkdir(parents=True, exist_ok=True)

    settings.processed_dir.mkdir(parents=True, exist_ok=True)

    settings.reports_dir.mkdir(parents=True, exist_ok=True)

    init_db()

    logger.info("Database initialization completed")

    try:
        yield

    finally:
        close_database()

        logger.info("DataPilot AI shutdown completed")


app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    description=("An agentic business intelligence platform powered by Generative AI."),
    lifespan=lifespan,
    debug=False,
)


app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.frontend_url],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


register_exception_handlers(app)


app.include_router(
    api_router,
    prefix="/api/v1",
)


@app.get(
    "/",
    response_model=RootResponse,
    tags=["Application"],
)
def root():

    return RootResponse(
        application=settings.app_name,
        version=settings.app_version,
        description=("Agentic Business Intelligence Platform"),
        status="running",
    )
