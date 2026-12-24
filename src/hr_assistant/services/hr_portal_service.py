"""Controlled portal service layer for non-chat FastAPI endpoints."""

from __future__ import annotations

from typing import Any

from hr_assistant.database import HRRepository
from hr_assistant.rag import (
    ChromaHandbookRetriever,
    HandbookRetrieverProtocol,
    get_ingestion_status,
)
from hr_assistant.security import AuthorizationError, Authorizer, Identity


class HRPortalService:
    """Separates FastAPI HTTP routing from repository, RAG, and authorization calls."""

    def __init__(self, *, enable_audit: bool = True) -> None:
        self.enable_audit = enable_audit

    def _audit(
        self,
        repo: HRRepository,
        identity: Identity,
        operation: str,
        decision: str,
        reason: str = "",
    ) -> None:
        if self.enable_audit:
            repo.audit(identity, operation, decision, reason)

    def own_profile(self, repo: HRRepository, identity: Identity) -> dict[str, Any]:
        try:
            data = repo.own_profile(identity)
            self._audit(repo, identity, "api_own_profile", "allowed")
            return data
        except AuthorizationError as exc:
            self._audit(repo, identity, "api_own_profile", "blocked", type(exc).__name__)
            raise

    def own_leave_balances(self, repo: HRRepository, identity: Identity) -> list[dict[str, Any]]:
        try:
            rows = repo.leave_balances(identity, identity.employee_id)
            self._audit(repo, identity, "api_own_leave_balances", "allowed")
            return rows
        except AuthorizationError as exc:
            self._audit(repo, identity, "api_own_leave_balances", "blocked", type(exc).__name__)
            raise

    def own_leave_history(self, repo: HRRepository, identity: Identity) -> list[dict[str, Any]]:
        try:
            rows = repo.leave_history(identity, identity.employee_id)
            self._audit(repo, identity, "api_own_leave_history", "allowed")
            return rows
        except AuthorizationError as exc:
            self._audit(repo, identity, "api_own_leave_history", "blocked", type(exc).__name__)
            raise

    def own_payslip(self, repo: HRRepository, identity: Identity) -> dict[str, Any] | None:
        try:
            record = repo.latest_payslip(identity, identity.employee_id)
            self._audit(repo, identity, "api_own_payslip", "allowed" if record else "refused")
            return record
        except AuthorizationError as exc:
            self._audit(repo, identity, "api_own_payslip", "blocked", type(exc).__name__)
            raise

    def search_directory(self, repo: HRRepository, identity: Identity, query: str) -> list[dict[str, Any]]:
        try:
            rows = repo.directory(identity, query)
            self._audit(repo, identity, "api_directory_search", "allowed" if rows else "refused")
            return rows
        except AuthorizationError as exc:
            self._audit(repo, identity, "api_directory_search", "blocked", type(exc).__name__)
            raise

    def employee_profile(self, repo: HRRepository, identity: Identity, employee_id: str) -> dict[str, Any] | None:
        try:
            record = repo.employee_profile(identity, employee_id)
            self._audit(repo, identity, "api_employee_profile", "allowed" if record else "refused")
            return record
        except AuthorizationError as exc:
            self._audit(repo, identity, "api_employee_profile", "blocked", type(exc).__name__)
            raise

    def manager_direct_reports(self, repo: HRRepository, identity: Identity) -> list[dict[str, Any]]:
        try:
            rows = repo.manager_direct_report_directory(identity)
            self._audit(repo, identity, "api_manager_direct_reports", "allowed")
            return rows
        except AuthorizationError as exc:
            self._audit(repo, identity, "api_manager_direct_reports", "blocked", type(exc).__name__)
            raise

    def manager_pending_leave(self, repo: HRRepository, identity: Identity) -> list[dict[str, Any]]:
        try:
            rows = repo.manager_pending_leave(identity)
            self._audit(repo, identity, "api_manager_pending_leave", "allowed")
            return rows
        except AuthorizationError as exc:
            self._audit(repo, identity, "api_manager_pending_leave", "blocked", type(exc).__name__)
            raise

    def manager_training(self, repo: HRRepository, identity: Identity) -> list[dict[str, Any]]:
        try:
            rows = repo.manager_training(identity)
            self._audit(repo, identity, "api_manager_training", "allowed")
            return rows
        except AuthorizationError as exc:
            self._audit(repo, identity, "api_manager_training", "blocked", type(exc).__name__)
            raise

    def manager_team_leave_balances(
        self,
        repo: HRRepository,
        identity: Identity,
        employee_id: str | None = None,
    ) -> list[dict[str, Any]]:
        if identity.role != "MANAGER":
            self._audit(repo, identity, "api_manager_leave_balances", "blocked", "Non-manager denied")
            raise AuthorizationError("Manager role is required")
        try:
            rows = repo.leave_balances(identity, employee_id)
            self._audit(repo, identity, "api_manager_leave_balances", "allowed")
            return rows
        except AuthorizationError as exc:
            self._audit(repo, identity, "api_manager_leave_balances", "blocked", type(exc).__name__)
            raise

    def hr_admin_training(self, repo: HRRepository, identity: Identity) -> list[dict[str, Any]]:
        try:
            rows = repo.hr_admin_training_records(identity)
            self._audit(repo, identity, "api_hr_admin_training", "allowed")
            return rows
        except AuthorizationError as exc:
            self._audit(repo, identity, "api_hr_admin_training", "blocked", type(exc).__name__)
            raise

    def hr_admin_performance(self, repo: HRRepository, identity: Identity) -> list[dict[str, Any]]:
        try:
            rows = repo.hr_admin_performance_ratings(identity)
            self._audit(repo, identity, "api_hr_admin_performance", "allowed")
            return rows
        except AuthorizationError as exc:
            self._audit(repo, identity, "api_hr_admin_performance", "blocked", type(exc).__name__)
            raise

    def handbook_status(self, identity: Identity, vectorstore_path=None) -> dict[str, Any]:
        status = get_ingestion_status(vectorstore_path)
        return {
            **status,
            "indexed": bool(status.get("active_collection") and int(status.get("chunk_count") or 0) > 0),
            "role": identity.role,
        }

    def handbook_catalog(self, repo: HRRepository, identity: Identity) -> tuple[list[str], list[dict[str, Any]]]:
        tiers = sorted(Authorizer(repo.db).handbook_tiers(identity))
        try:
            sections = repo.handbook_catalog(identity)
            self._audit(repo, identity, "api_handbook_catalog", "allowed")
            return tiers, sections
        except AuthorizationError as exc:
            self._audit(repo, identity, "api_handbook_catalog", "blocked", type(exc).__name__)
            raise

    def handbook_search(
        self,
        repo: HRRepository,
        retriever: HandbookRetrieverProtocol,
        identity: Identity,
        *,
        query: str = "",
        policy_id: str | None = None,
        chapter_number: str | None = None,
        top_k: int = 5,
    ) -> tuple[list[str], list[dict[str, Any]]]:
        auth = Authorizer(repo.db)
        tiers = auth.handbook_tiers(identity)
        if not tiers:
            self._audit(repo, identity, "api_handbook_search", "blocked", "no authorized handbook tiers")
            raise AuthorizationError("Handbook access denied")

        if policy_id:
            cleaned_pid = policy_id.strip().upper()
            row = repo.db.execute(
                "SELECT access_tier FROM handbook_sections WHERE policy_id=?",
                (cleaned_pid,),
            ).fetchone()
            if row is not None and str(row[0]) not in tiers:
                self._audit(repo, identity, "api_handbook_search", "blocked", f"restricted policy {cleaned_pid}")
                raise AuthorizationError(f"Access denied for restricted policy {cleaned_pid}")
            results = retriever.lookup_policy(cleaned_pid, identity)
            self._audit(repo, identity, "api_handbook_lookup", "allowed" if results else "refused")
            return sorted(tiers), results

        cleaned_q = query.strip()
        if not cleaned_q:
            return sorted(tiers), []

        if chapter_number and isinstance(retriever, ChromaHandbookRetriever):
            results = retriever.search_by_chapter(chapter_number.strip(), cleaned_q, identity, top_k=top_k)
        elif chapter_number:
            results = [
                item
                for item in retriever.search(cleaned_q, identity, top_k=top_k)
                if str(item.get("metadata", {}).get("chapter_number", "")) == chapter_number.strip()
            ]
        else:
            results = retriever.search(cleaned_q, identity, top_k=top_k)
        self._audit(repo, identity, "api_handbook_search", "allowed" if results else "refused")
        return sorted(tiers), results
