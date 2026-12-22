from datetime import datetime
from typing import Literal

from pydantic import BaseModel


class RootResponse(BaseModel):
    application: str
    version: str
    description: str
    status: str


class DatabaseHealth(BaseModel):
    postgresql: Literal["healthy", "unavailable"]
    duckdb: Literal["healthy", "unavailable"]


class HealthResponse(BaseModel):
    status: Literal["healthy", "degraded"]
    application: str
    version: str
    environment: str
    timestamp: datetime
    databases: DatabaseHealth
