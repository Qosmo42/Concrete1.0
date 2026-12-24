"""FastAPI dependency injection providers for DB, auth, security, RAG, and CrewAI."""

from __future__ import annotations

from collections.abc import Generator
import sqlite3

from fastapi import Depends, Header

from hr_assistant.auth import AuthService
from hr_assistant.config import settings
from hr_assistant.database import HRRepository, connect
from hr_assistant.rag import ChromaHandbookRetriever, HandbookRetrieverProtocol
from hr_assistant.security import Identity
from hr_assistant.services import AssistantService, HRPortalService


def get_db() -> Generator[sqlite3.Connection, None, None]:
    """Yield a read-only SQLite connection per request."""
    conn = connect(readonly=True)
    try:
        yield conn
    finally:
        conn.close()


def get_repository(db: sqlite3.Connection = Depends(get_db)) -> HRRepository:
    return HRRepository(db)


def get_auth_service(repo: HRRepository = Depends(get_repository)) -> AuthService:
    return AuthService(repo, cfg=settings)


def get_current_identity(
    x_demo_user: str | None = Header(default=None),
    authorization: str | None = Header(default=None),
    auth_service: AuthService = Depends(get_auth_service),
) -> Identity:
    """Resolve authenticated Identity server-side from headers."""
    return auth_service.resolve_request_identity(
        x_demo_user=x_demo_user,
        authorization=authorization,
    )


def get_portal_service() -> HRPortalService:
    return HRPortalService(enable_audit=True)


def get_handbook_retriever() -> HandbookRetrieverProtocol:
    return ChromaHandbookRetriever()


def get_assistant_service() -> AssistantService:
    return AssistantService(
        retriever=ChromaHandbookRetriever(),
        enable_audit=True,
    )
