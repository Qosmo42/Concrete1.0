"""FastAPI backend application for the Deccan Enterprise HR Assistant (CrewAI Edition)."""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from hr_assistant import __version__
from hr_assistant.auth import AuthService, reject_client_identity_overrides
from hr_assistant.config import configure_logging, settings
from hr_assistant.database import HRRepository
from hr_assistant.rag import HandbookRetrieverProtocol, HandbookRetrieverUnavailableError
from hr_assistant.security import (
    AuthenticationError,
    AuthorizationError,
    Identity,
    UnsupportedOperationError,
)
from hr_assistant.services import AssistantService, HRPortalService
from hr_assistant.observability.local_tracing import configure_local_tracing, shutdown_local_tracing
from hr_assistant.api.dependencies import (
    get_assistant_service,
    get_auth_service,
    get_current_identity,
    get_handbook_retriever,
    get_portal_service,
    get_repository,
)
from hr_assistant.api.schemas import (
    AuthStatusResponse,
    ChatRequest,
    ChatResponse,
    DemoLoginRequest,
    DemoLoginResponse,
    DemoPersonaItem,
    DemoPersonasResponse,
    ErrorResponse,
    HandbookCatalogResponse,
    HandbookSearchResponse,
    HandbookStatusResponse,
    HealthResponse,
    RecordsResponse,
    SingleRecordResponse,
    UserIdentityResponse,
    UserSummary,
)


configure_logging()
logger = logging.getLogger("hr_assistant.api")


def create_app() -> FastAPI:
    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        configure_local_tracing(
            enabled=settings.local_tracing_enabled,
            directory=settings.resolved_local_trace_directory,
        )
        try:
            yield
        finally:
            shutdown_local_tracing()

    app = FastAPI(
        title="Deccan Enterprise HR Assistant — CrewAI Edition",
        version=__version__,
        description="Role-secured enterprise HR assistant powered by CrewAI, FastAPI, SQLite, and ChromaDB.",
        lifespan=lifespan,
    )

    @app.exception_handler(AuthenticationError)
    async def _auth_error_handler(_request: Request, exc: AuthenticationError) -> JSONResponse:
        payload = ErrorResponse(error="authentication_failed", detail=str(exc), code="401")
        return JSONResponse(status_code=401, content=payload.model_dump())

    @app.exception_handler(AuthorizationError)
    async def _authz_error_handler(_request: Request, exc: AuthorizationError) -> JSONResponse:
        payload = ErrorResponse(error="authorization_denied", detail=str(exc), code="403")
        return JSONResponse(status_code=403, content=payload.model_dump())

    @app.exception_handler(UnsupportedOperationError)
    async def _unsupported_handler(_request: Request, exc: UnsupportedOperationError) -> JSONResponse:
        payload = ErrorResponse(error="unsupported_operation", detail=str(exc), code="400")
        return JSONResponse(status_code=400, content=payload.model_dump())

    @app.exception_handler(HandbookRetrieverUnavailableError)
    async def _rag_unavailable_handler(
        _request: Request, exc: HandbookRetrieverUnavailableError
    ) -> JSONResponse:
        payload = ErrorResponse(error="handbook_unavailable", detail=str(exc), code="503")
        return JSONResponse(status_code=503, content=payload.model_dump())

    @app.exception_handler(RequestValidationError)
    async def _validation_handler(_request: Request, _exc: RequestValidationError) -> JSONResponse:
        payload = ErrorResponse(
            error="validation_error",
            detail="Invalid request parameters or payload.",
            code="422",
        )
        return JSONResponse(status_code=422, content=payload.model_dump())

    @app.exception_handler(Exception)
    async def _unexpected_handler(_request: Request, exc: Exception) -> JSONResponse:
        logger.error("Unhandled API exception type=%s", type(exc).__name__)
        payload = ErrorResponse(
            error="internal_error",
            detail="An unexpected service error occurred. Please try again later.",
            code="500",
        )
        return JSONResponse(status_code=500, content=payload.model_dump())

    @app.get("/health", response_model=HealthResponse, tags=["system"])
    def health() -> HealthResponse:
        return HealthResponse(
            status="ok",
            service="deccan-hr-assistant-crewai",
            version=__version__,
        )

    @app.get("/auth/status", response_model=AuthStatusResponse, tags=["auth"])
    def auth_status() -> AuthStatusResponse:
        return AuthStatusResponse(
            app_env=settings.app_env,
            demo_auth_enabled=settings.demo_auth_enabled,
            oidc_configured=bool(
                settings.oidc_issuer and settings.oidc_audience and settings.oidc_jwks_url
            ),
        )

    @app.get("/auth/demo/personas", response_model=DemoPersonasResponse, tags=["auth"])
    def demo_personas(auth_service: AuthService = Depends(get_auth_service)) -> DemoPersonasResponse:
        personas = auth_service.list_demo_personas()
        return DemoPersonasResponse(
            warning="DEVELOPMENT DEMO MODE — NOT PRODUCTION AUTHENTICATION",
            personas=[DemoPersonaItem(**item) for item in personas],
        )

    @app.post("/auth/demo", response_model=DemoLoginResponse, tags=["auth"])
    def demo_login(
        body: DemoLoginRequest,
        auth_service: AuthService = Depends(get_auth_service),
    ) -> DemoLoginResponse:
        reject_client_identity_overrides(body.model_extra)
        identity = auth_service.authenticate_demo(body.username)
        return DemoLoginResponse(
            token=identity.username,
            warning="DEVELOPMENT DEMO MODE — NOT PRODUCTION AUTHENTICATION",
            user=UserSummary(
                user_id=identity.user_id,
                username=identity.username,
                employee_id=identity.employee_id,
                role=identity.role,
                access_tier=identity.access_tier,
                auth_mode=identity.auth_mode,
            ),
        )

    @app.get("/me", response_model=UserIdentityResponse, tags=["auth"])
    def current_user(
        identity: Identity = Depends(get_current_identity),
        auth_service: AuthService = Depends(get_auth_service),
    ) -> UserIdentityResponse:
        return UserIdentityResponse(
            user_id=identity.user_id,
            username=identity.username,
            employee_id=identity.employee_id,
            role=identity.role,
            access_tier=identity.access_tier,
            auth_mode=identity.auth_mode,
            demo_mode=auth_service.cfg.demo_auth_enabled,
            direct_report_count=len(identity.direct_report_ids),
        )

    @app.post("/chat", response_model=ChatResponse, tags=["assistant"])
    def assistant_chat(
        body: ChatRequest,
        identity: Identity = Depends(get_current_identity),
        assistant_service: AssistantService = Depends(get_assistant_service),
    ) -> ChatResponse:
        reject_client_identity_overrides(body.model_extra)
        result = assistant_service.handle_question(identity, body.question)
        return ChatResponse(
            allowed=result.allowed,
            decision=result.decision,
            category=result.category,
            answer=result.answer,
            sources=result.sources,
            validation_errors=result.validation_errors,
        )

    @app.get("/profile", tags=["employee"])
    def own_profile(
        identity: Identity = Depends(get_current_identity),
        repo: HRRepository = Depends(get_repository),
        portal: HRPortalService = Depends(get_portal_service),
    ) -> dict:
        return portal.own_profile(repo, identity)

    @app.get("/leave/balances", response_model=RecordsResponse, tags=["employee"])
    def own_leave_balances(
        identity: Identity = Depends(get_current_identity),
        repo: HRRepository = Depends(get_repository),
        portal: HRPortalService = Depends(get_portal_service),
    ) -> RecordsResponse:
        return RecordsResponse(records=portal.own_leave_balances(repo, identity))

    @app.get("/leave/history", response_model=RecordsResponse, tags=["employee"])
    def own_leave_history(
        identity: Identity = Depends(get_current_identity),
        repo: HRRepository = Depends(get_repository),
        portal: HRPortalService = Depends(get_portal_service),
    ) -> RecordsResponse:
        return RecordsResponse(records=portal.own_leave_history(repo, identity))

    @app.get("/payslip", response_model=SingleRecordResponse, tags=["employee"])
    def own_payslip(
        identity: Identity = Depends(get_current_identity),
        repo: HRRepository = Depends(get_repository),
        portal: HRPortalService = Depends(get_portal_service),
    ) -> SingleRecordResponse:
        return SingleRecordResponse(record=portal.own_payslip(repo, identity))

    @app.get("/directory", response_model=RecordsResponse, tags=["directory"])
    def employee_directory(
        q: str = Query(default="", max_length=100),
        identity: Identity = Depends(get_current_identity),
        repo: HRRepository = Depends(get_repository),
        portal: HRPortalService = Depends(get_portal_service),
    ) -> RecordsResponse:
        return RecordsResponse(records=portal.search_directory(repo, identity, q))

    @app.get("/employees/{employee_id}", response_model=SingleRecordResponse, tags=["directory"])
    def employee_profile(
        employee_id: str,
        identity: Identity = Depends(get_current_identity),
        repo: HRRepository = Depends(get_repository),
        portal: HRPortalService = Depends(get_portal_service),
    ) -> SingleRecordResponse:
        return SingleRecordResponse(record=portal.employee_profile(repo, identity, employee_id))

    @app.get("/manager/direct-reports", response_model=RecordsResponse, tags=["manager"])
    def manager_direct_reports(
        identity: Identity = Depends(get_current_identity),
        repo: HRRepository = Depends(get_repository),
        portal: HRPortalService = Depends(get_portal_service),
    ) -> RecordsResponse:
        return RecordsResponse(records=portal.manager_direct_reports(repo, identity))

    @app.get("/manager/pending-leave", response_model=RecordsResponse, tags=["manager"])
    def manager_pending_leave(
        identity: Identity = Depends(get_current_identity),
        repo: HRRepository = Depends(get_repository),
        portal: HRPortalService = Depends(get_portal_service),
    ) -> RecordsResponse:
        return RecordsResponse(records=portal.manager_pending_leave(repo, identity))

    @app.get("/manager/training", response_model=RecordsResponse, tags=["manager"])
    def manager_training(
        identity: Identity = Depends(get_current_identity),
        repo: HRRepository = Depends(get_repository),
        portal: HRPortalService = Depends(get_portal_service),
    ) -> RecordsResponse:
        return RecordsResponse(records=portal.manager_training(repo, identity))

    @app.get("/manager/leave-balances", response_model=RecordsResponse, tags=["manager"])
    def manager_leave_balances(
        employee_id: str | None = Query(default=None),
        identity: Identity = Depends(get_current_identity),
        repo: HRRepository = Depends(get_repository),
        portal: HRPortalService = Depends(get_portal_service),
    ) -> RecordsResponse:
        return RecordsResponse(records=portal.manager_team_leave_balances(repo, identity, employee_id))

    @app.get("/hr-admin/training", response_model=RecordsResponse, tags=["hr_admin"])
    def hr_admin_training(
        identity: Identity = Depends(get_current_identity),
        repo: HRRepository = Depends(get_repository),
        portal: HRPortalService = Depends(get_portal_service),
    ) -> RecordsResponse:
        return RecordsResponse(records=portal.hr_admin_training(repo, identity))

    @app.get("/hr-admin/performance", response_model=RecordsResponse, tags=["hr_admin"])
    def hr_admin_performance(
        identity: Identity = Depends(get_current_identity),
        repo: HRRepository = Depends(get_repository),
        portal: HRPortalService = Depends(get_portal_service),
    ) -> RecordsResponse:
        return RecordsResponse(records=portal.hr_admin_performance(repo, identity))

    @app.get("/handbook/status", response_model=HandbookStatusResponse, tags=["handbook"])
    def handbook_status(
        identity: Identity = Depends(get_current_identity),
        portal: HRPortalService = Depends(get_portal_service),
    ) -> HandbookStatusResponse:
        return HandbookStatusResponse(**portal.handbook_status(identity))

    @app.get("/handbook/catalog", response_model=HandbookCatalogResponse, tags=["handbook"])
    def handbook_catalog(
        identity: Identity = Depends(get_current_identity),
        repo: HRRepository = Depends(get_repository),
        portal: HRPortalService = Depends(get_portal_service),
    ) -> HandbookCatalogResponse:
        tiers, sections = portal.handbook_catalog(repo, identity)
        return HandbookCatalogResponse(authorized_tiers=tiers, sections=sections)

    @app.get("/handbook/search", response_model=HandbookSearchResponse, tags=["handbook"])
    def handbook_search(
        q: str = Query(default="", max_length=500),
        policy_id: str | None = Query(default=None, max_length=40),
        chapter: str | None = Query(default=None, max_length=10),
        top_k: int = Query(default=5, ge=1, le=10),
        identity: Identity = Depends(get_current_identity),
        repo: HRRepository = Depends(get_repository),
        retriever: HandbookRetrieverProtocol = Depends(get_handbook_retriever),
        portal: HRPortalService = Depends(get_portal_service),
    ) -> HandbookSearchResponse:
        tiers, results = portal.handbook_search(
            repo,
            retriever,
            identity,
            query=q,
            policy_id=policy_id,
            chapter_number=chapter,
            top_k=top_k,
        )
        return HandbookSearchResponse(
            query=q,
            policy_id=policy_id,
            chapter_number=chapter,
            authorized_tiers=tiers,
            results=results,
        )

    return app


app = create_app()
