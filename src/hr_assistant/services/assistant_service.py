"""Controlled service layer bridging callers (API/UI) to preflight + CrewAI."""

from __future__ import annotations

import logging
from pathlib import Path
from typing import Any, Callable

from hr_assistant.crews import (
    CrewExecutionResult,
    HRCrewOrchestrator,
    validate_orchestration_outputs,
)
from hr_assistant.database import HRRepository, connect
from hr_assistant.rag import ChromaHandbookRetriever, HandbookRetrieverProtocol
from hr_assistant.security import AuthorizationError, AuthorizationPreflight, Identity, PreflightDecision
from hr_assistant.tasks import AssistantResponse
from hr_assistant.observability.local_tracing import operation_span


logger = logging.getLogger("hr_assistant.service")


class AssistantService:
    """Orchestrates deterministic preflight, CrewAI execution, and post-validation."""

    def __init__(
        self,
        *,
        retriever: HandbookRetrieverProtocol | None = None,
        llm: Any | None = None,
        db_path: Path | None = None,
        audit_db_path: Path | None = None,
        enable_audit: bool = True,
        orchestrator_factory: Callable[..., HRCrewOrchestrator] | None = None,
    ) -> None:
        self.retriever = retriever or ChromaHandbookRetriever(db_path=db_path)
        self.llm = llm
        self.db_path = db_path
        self.audit_db_path = audit_db_path
        self.enable_audit = enable_audit
        self._orchestrator_factory = orchestrator_factory or HRCrewOrchestrator

    def _safe_audit(self, repo: HRRepository, identity: Identity, tool: str, decision: str, reason: str) -> None:
        if self.enable_audit:
            repo.audit(identity, tool, decision, reason)

    def handle_question(self, identity: Identity, question: str) -> AssistantResponse:
        """Process one HR assistant query with fail-closed security at entry and exit."""
        with operation_span("assistant.request", "request") as trace:
            response = self._handle_question(identity, question)
            trace.count(len(response.sources))
            if response.decision in {"blocked", "unsupported"}:
                trace.status("blocked", "authorization")
            elif response.decision == "error":
                trace.status("failure", "internal")
            return response

    def _handle_question(self, identity: Identity, question: str) -> AssistantResponse:
        """Internal request flow; tracing wrapper never receives content attributes."""
        if not isinstance(identity, Identity):
            return AssistantResponse(
                allowed=False,
                decision="blocked",
                category="blocked",
                answer="Valid server-resolved identity is required.",
            )

        db = connect(readonly=True, db_path=self.db_path)
        repo = HRRepository(db, audit_db_path=self.audit_db_path)
        try:
            with operation_span("assistant.preflight", "preflight") as trace:
                preflight: PreflightDecision = AuthorizationPreflight(db).evaluate(question, identity)
                if not preflight.allowed:
                    trace.status("blocked", "authorization")
            if not preflight.allowed:
                self._safe_audit(repo, identity, "assistant_preflight", preflight.decision, preflight.category_hint)
                return AssistantResponse(
                    allowed=False,
                    decision=preflight.decision,
                    category=preflight.category_hint,
                    answer=preflight.reason,
                    sources=[],
                )

            orchestrator = self._orchestrator_factory(
                identity=identity,
                preflight=preflight,
                retriever=self.retriever,
                llm=self.llm,
                db_path=self.db_path,
                audit_db_path=self.audit_db_path,
            )
            result: CrewExecutionResult = orchestrator.run(question)

            if result.route == "unsupported":
                self._safe_audit(repo, identity, "assistant_crew", "refused", "unsupported classification")
                return AssistantResponse(
                    allowed=False,
                    decision="unsupported",
                    category="unsupported",
                    answer=result.unsupported_reason
                    or "This request is not supported by an authorized HR workflow.",
                    sources=[],
                )

            with operation_span("assistant.validation", "validation") as trace:
                validation_errors = validate_orchestration_outputs(db, identity, result)
                if validation_errors:
                    trace.status("blocked", "validation")
            if validation_errors or result.validated_output is None:
                self._safe_audit(repo, identity, "assistant_validation", "blocked", "post-validation failed")
                return AssistantResponse(
                    allowed=False,
                    decision="blocked",
                    category=result.route,
                    answer="The response could not be verified against authorized handbook or HR sources.",
                    sources=[],
                    validation_errors=validation_errors,
                )

            sources: list[dict[str, Any]] = [
                {"kind": "handbook", **citation.model_dump()}
                for citation in result.validated_output.handbook_citations
            ] + [
                src.model_dump()
                for src in result.validated_output.database_sources
            ]
            self._safe_audit(repo, identity, "assistant_crew", "allowed", f"route={result.route}")

            return AssistantResponse(
                allowed=True,
                decision="allowed",
                category=result.route,
                answer=result.validated_output.final_answer,
                sources=sources,
            )
        except AuthorizationError:
            logger.warning("Authorization rejected request for role=%s", identity.role)
            self._safe_audit(repo, identity, "assistant_service", "blocked", "AuthorizationError")
            return AssistantResponse(
                allowed=False,
                decision="blocked",
                category="blocked",
                answer="You are not authorized to access the requested information.",
                sources=[],
            )
        except Exception as exc:
            logger.error("AssistantService failure type=%s", type(exc).__name__)
            return AssistantResponse(
                allowed=False,
                decision="error",
                category="error",
                answer="The HR assistant could not complete this request safely. Please try again later.",
                sources=[],
            )
        finally:
            db.close()
