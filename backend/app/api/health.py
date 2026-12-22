from datetime import UTC, datetime

import duckdb
from fastapi import APIRouter, Response
from sqlalchemy.exc import SQLAlchemyError

from backend.app.core.config import settings
from backend.app.core.database import (
    check_database_connection,
)
from backend.app.core.logging import get_logger
from backend.app.schemas.health import (
    DatabaseHealth,
    HealthResponse,
)

router = APIRouter(tags=["Health"])

logger = get_logger(__name__)


@router.get(
    "/health",
    response_model=HealthResponse,
    responses={503: {"model": HealthResponse}},
)
def health_check(response: Response):

    postgres_status = "unavailable"
    duckdb_status = "unavailable"

    try:
        if check_database_connection():
            postgres_status = "healthy"

    except SQLAlchemyError:
        logger.warning("PostgreSQL health check failed")

    try:
        connection = duckdb.connect(":memory:")

        try:
            result = connection.execute("SELECT 1").fetchone()

            if result == (1,):
                duckdb_status = "healthy"

        finally:
            connection.close()

    except duckdb.Error:
        logger.warning("DuckDB health check failed")

    overall_status = (
        "healthy"
        if postgres_status == "healthy" and duckdb_status == "healthy"
        else "degraded"
    )

    if overall_status == "degraded":
        response.status_code = 503

    return HealthResponse(
        status=overall_status,
        application=settings.app_name,
        version=settings.app_version,
        environment=settings.app_env,
        timestamp=datetime.now(UTC),
        databases=DatabaseHealth(
            postgresql=postgres_status,
            duckdb=duckdb_status,
        ),
    )
