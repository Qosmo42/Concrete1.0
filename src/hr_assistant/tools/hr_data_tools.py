"""Role-scoped, repository-backed CrewAI BaseTools for read-only HR data."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Type

from crewai.tools import BaseTool
from pydantic import BaseModel, Field, PrivateAttr

from hr_assistant.database import HRRepository, connect
from hr_assistant.security import AuthorizationError, Identity


class EmptyInput(BaseModel):
    """Schema for tools that accept no user-supplied identifiers."""


class OptionalEmployeeInput(BaseModel):
    employee_id: str = Field(
        default="",
        description="Optional employee ID (e.g., DFS1031) for authorized manager/HR queries; leave blank for own record.",
    )


class RequiredEmployeeInput(BaseModel):
    employee_id: str = Field(..., min_length=4, max_length=20, description="Authorized employee ID (e.g., DFS1072).")


class DirectoryQueryInput(BaseModel):
    query: str = Field(..., min_length=1, max_length=100, description="Employee full or partial name to search.")


class ExpenseClaimInput(BaseModel):
    claim_id: str = Field(..., min_length=3, max_length=40, description="Expense claim identifier.")


class _RepositoryTool(BaseTool):
    """Base class holding server-bound Identity and read-only SQLite access."""

    _identity: Identity = PrivateAttr()
    _db_path: Path | None = PrivateAttr(default=None)
    _audit_db_path: Path | None = PrivateAttr(default=None)

    def __init__(
        self,
        identity: Identity,
        *,
        db_path: Path | None = None,
        audit_db_path: Path | None = None,
        **kwargs,
    ) -> None:
        super().__init__(**kwargs)
        self._identity = identity
        self._db_path = db_path
        self._audit_db_path = audit_db_path

    def _open_repo(self) -> tuple[object, HRRepository]:
        db = connect(readonly=True, db_path=self._db_path)
        return db, HRRepository(db, audit_db_path=self._audit_db_path)

    @staticmethod
    def _dumps(table: str, records: list[dict] | dict | None, scope: str) -> str:
        rows = records if isinstance(records, list) else [records] if isinstance(records, dict) else []
        return json.dumps(
            {
                "table": table,
                "scope": scope,
                "record_count": len(rows),
                "records": rows,
            },
            ensure_ascii=False,
            default=str,
        )


class OwnProfileTool(_RepositoryTool):
    name: str = "own_profile"
    description: str = "Retrieve the authenticated user's own authorized employee profile."
    args_schema: Type[BaseModel] = EmptyInput

    def _run(self) -> str:
        db, repo = self._open_repo()
        try:
            data = repo.own_profile(self._identity)
            if self._audit_db_path is not None:
                repo.audit(self._identity, "own_profile", "allowed")
            return self._dumps("employees", data, "own")
        finally:
            db.close()


class OwnLatestPayslipTool(_RepositoryTool):
    name: str = "own_latest_payslip"
    description: str = "Retrieve the authenticated user's own latest payslip only."
    args_schema: Type[BaseModel] = EmptyInput

    def _run(self) -> str:
        db, repo = self._open_repo()
        try:
            data = repo.latest_payslip(self._identity, self._identity.employee_id)
            if self._audit_db_path is not None:
                repo.audit(self._identity, "own_latest_payslip", "allowed" if data else "refused")
            return self._dumps("payroll", data, "own")
        finally:
            db.close()


class OwnLeaveBalanceTool(_RepositoryTool):
    name: str = "own_leave_balance"
    description: str = "Retrieve the authenticated user's own current leave balances."
    args_schema: Type[BaseModel] = EmptyInput

    def _run(self) -> str:
        db, repo = self._open_repo()
        try:
            data = repo.leave_balances(self._identity, self._identity.employee_id)
            if self._audit_db_path is not None:
                repo.audit(self._identity, "own_leave_balance", "allowed")
            return self._dumps("leave_balances", data, "own")
        finally:
            db.close()


class LeaveBalanceTool(_RepositoryTool):
    name: str = "leave_balance"
    description: str = "Retrieve leave balances for self or an authorized direct report / employee."
    args_schema: Type[BaseModel] = OptionalEmployeeInput

    def _run(self, employee_id: str = "") -> str:
        db, repo = self._open_repo()
        try:
            target = employee_id.strip() or None
            if self._identity.role in {"EMPLOYEE", "PAYROLL_ADMIN"} and target and target.upper() != self._identity.employee_id:
                raise AuthorizationError("Cross-employee leave balance access is denied")
            data = repo.leave_balances(self._identity, target)
            if self._audit_db_path is not None:
                repo.audit(self._identity, "leave_balance", "allowed")
            return self._dumps("leave_balances", data, self._identity.role.lower())
        finally:
            db.close()


class OwnLeaveHistoryTool(_RepositoryTool):
    name: str = "own_leave_history"
    description: str = "Retrieve the authenticated user's own leave application history."
    args_schema: Type[BaseModel] = EmptyInput

    def _run(self) -> str:
        db, repo = self._open_repo()
        try:
            data = repo.leave_history(self._identity, self._identity.employee_id)
            if self._audit_db_path is not None:
                repo.audit(self._identity, "own_leave_history", "allowed")
            return self._dumps("leave_applications", data, "own")
        finally:
            db.close()


class LeaveHistoryTool(_RepositoryTool):
    name: str = "leave_application_history"
    description: str = "Retrieve leave application history for self or an authorized direct report / employee."
    args_schema: Type[BaseModel] = OptionalEmployeeInput

    def _run(self, employee_id: str = "") -> str:
        db, repo = self._open_repo()
        try:
            target = employee_id.strip() or None
            data = repo.leave_history(self._identity, target)
            if self._audit_db_path is not None:
                repo.audit(self._identity, "leave_application_history", "allowed")
            return self._dumps("leave_applications", data, self._identity.role.lower())
        finally:
            db.close()


class EmployeeDirectoryTool(_RepositoryTool):
    name: str = "employee_directory"
    description: str = "Search the safe public employee directory view by name."
    args_schema: Type[BaseModel] = DirectoryQueryInput

    def _run(self, query: str) -> str:
        db, repo = self._open_repo()
        try:
            data = repo.directory(self._identity, query)
            if self._audit_db_path is not None:
                repo.audit(self._identity, "employee_directory", "allowed" if data else "refused")
            return self._dumps("v_employee_directory", data, "directory_view")
        finally:
            db.close()


class ExpenseClaimStatusTool(_RepositoryTool):
    name: str = "expense_claim_status"
    description: str = "Retrieve status of a specific expense claim if authorized for the caller."
    args_schema: Type[BaseModel] = ExpenseClaimInput

    def _run(self, claim_id: str) -> str:
        db, repo = self._open_repo()
        try:
            data = repo.expense_status(self._identity, claim_id)
            if self._audit_db_path is not None:
                repo.audit(self._identity, "expense_claim_status", "allowed" if data else "refused")
            return self._dumps("expense_claims", data, self._identity.role.lower())
        finally:
            db.close()


class EmployeeProfileTool(_RepositoryTool):
    name: str = "employee_profile"
    description: str = "Retrieve one authorized employee profile (HR_ADMIN all or MANAGER direct report only)."
    args_schema: Type[BaseModel] = RequiredEmployeeInput

    def _run(self, employee_id: str) -> str:
        db, repo = self._open_repo()
        try:
            data = repo.employee_profile(self._identity, employee_id)
            if self._audit_db_path is not None:
                repo.audit(self._identity, "employee_profile", "allowed" if data else "refused")
            return self._dumps("employees", data, self._identity.role.lower())
        finally:
            db.close()


class ManagerDirectReportDirectoryTool(_RepositoryTool):
    name: str = "manager_direct_report_directory"
    description: str = "List only the authenticated manager's active direct reports."
    args_schema: Type[BaseModel] = EmptyInput

    def _run(self) -> str:
        db, repo = self._open_repo()
        try:
            data = repo.manager_direct_report_directory(self._identity)
            if self._audit_db_path is not None:
                repo.audit(self._identity, "manager_direct_report_directory", "allowed")
            return self._dumps("v_employee_directory", data, "direct_reports")
        finally:
            db.close()


class ManagerPendingLeaveTool(_RepositoryTool):
    name: str = "manager_pending_leave"
    description: str = "Retrieve pending leave applications for the authenticated manager's direct reports."
    args_schema: Type[BaseModel] = EmptyInput

    def _run(self) -> str:
        db, repo = self._open_repo()
        try:
            data = repo.manager_pending_leave(self._identity)
            if self._audit_db_path is not None:
                repo.audit(self._identity, "manager_pending_leave", "allowed")
            return self._dumps("leave_applications", data, "direct_reports")
        finally:
            db.close()


class ManagerTrainingTool(_RepositoryTool):
    name: str = "manager_training_status"
    description: str = "Retrieve mandatory training completion status for the manager's direct reports."
    args_schema: Type[BaseModel] = EmptyInput

    def _run(self) -> str:
        db, repo = self._open_repo()
        try:
            data = repo.manager_training(self._identity)
            if self._audit_db_path is not None:
                repo.audit(self._identity, "manager_training_status", "allowed")
            return self._dumps("training_records", data, "direct_reports")
        finally:
            db.close()


class HRAdminTrainingTool(_RepositoryTool):
    name: str = "hr_admin_training_records"
    description: str = "Retrieve authorized training compliance summary and overdue highlights for HR_ADMIN."
    args_schema: Type[BaseModel] = EmptyInput

    def _run(self) -> str:
        db, repo = self._open_repo()
        try:
            data = repo.hr_admin_training_records(self._identity)
            if self._audit_db_path is not None:
                repo.audit(self._identity, "hr_admin_training_records", "allowed")
            by_status: dict[str, int] = {}
            by_cycle: dict[str, int] = {}
            overdue_sample: list[dict] = []
            for row in data:
                st = str(row.get("status", "Unknown"))
                cy = str(row.get("cycle", "Unknown"))
                by_status[st] = by_status.get(st, 0) + 1
                by_cycle[cy] = by_cycle.get(cy, 0) + 1
                if st == "Overdue" and len(overdue_sample) < 20:
                    overdue_sample.append(row)
            return json.dumps(
                {
                    "table": "training_records",
                    "scope": "all",
                    "record_count": len(data),
                    "status_breakdown": by_status,
                    "cycle_breakdown": by_cycle,
                    "records": overdue_sample or data[:20],
                    "note": "Aggregated counts across all authorized rows plus bounded sample.",
                },
                ensure_ascii=False,
                default=str,
            )
        finally:
            db.close()


class HRAdminPerformanceTool(_RepositoryTool):
    name: str = "hr_admin_performance_ratings"
    description: str = "Retrieve authorized minimal performance-rating summary and sample for HR_ADMIN."
    args_schema: Type[BaseModel] = EmptyInput

    def _run(self) -> str:
        db, repo = self._open_repo()
        try:
            data = repo.hr_admin_performance_ratings(self._identity)
            if self._audit_db_path is not None:
                repo.audit(self._identity, "hr_admin_performance_ratings", "allowed")
            by_rating: dict[str, int] = {}
            for row in data:
                label = f"{row.get('rating')} ({row.get('rating_label')})"
                by_rating[label] = by_rating.get(label, 0) + 1
            return json.dumps(
                {
                    "table": "performance_ratings",
                    "scope": "all",
                    "record_count": len(data),
                    "rating_distribution": by_rating,
                    "records": data[:20],
                    "note": "Minimal projection omitting increment_pct and rated_by.",
                },
                ensure_ascii=False,
                default=str,
            )
        finally:
            db.close()


def build_hr_data_tools(
    identity: Identity,
    *,
    db_path: Path | None = None,
    audit_db_path: Path | None = None,
) -> list[BaseTool]:
    """Construct only the least-privilege HR data tools permitted for identity.role."""
    kwargs = {"db_path": db_path, "audit_db_path": audit_db_path}
    if identity.role == "EMPLOYEE":
        return [
            OwnProfileTool(identity, **kwargs),
            OwnLeaveBalanceTool(identity, **kwargs),
            OwnLeaveHistoryTool(identity, **kwargs),
            OwnLatestPayslipTool(identity, **kwargs),
            EmployeeDirectoryTool(identity, **kwargs),
            ExpenseClaimStatusTool(identity, **kwargs),
        ]
    if identity.role == "MANAGER":
        return [
            OwnProfileTool(identity, **kwargs),
            OwnLatestPayslipTool(identity, **kwargs),
            LeaveBalanceTool(identity, **kwargs),
            LeaveHistoryTool(identity, **kwargs),
            EmployeeProfileTool(identity, **kwargs),
            ManagerDirectReportDirectoryTool(identity, **kwargs),
            ManagerPendingLeaveTool(identity, **kwargs),
            ManagerTrainingTool(identity, **kwargs),
            EmployeeDirectoryTool(identity, **kwargs),
            ExpenseClaimStatusTool(identity, **kwargs),
        ]
    if identity.role == "HR_ADMIN":
        return [
            OwnProfileTool(identity, **kwargs),
            OwnLatestPayslipTool(identity, **kwargs),
            EmployeeProfileTool(identity, **kwargs),
            LeaveBalanceTool(identity, **kwargs),
            LeaveHistoryTool(identity, **kwargs),
            EmployeeDirectoryTool(identity, **kwargs),
            ExpenseClaimStatusTool(identity, **kwargs),
            HRAdminTrainingTool(identity, **kwargs),
            HRAdminPerformanceTool(identity, **kwargs),
        ]
    if identity.role == "PAYROLL_ADMIN":
        return [
            OwnProfileTool(identity, **kwargs),
            OwnLatestPayslipTool(identity, **kwargs),
            OwnLeaveBalanceTool(identity, **kwargs),
            EmployeeDirectoryTool(identity, **kwargs),
            ExpenseClaimStatusTool(identity, **kwargs),
        ]
    raise AuthorizationError(f"Unsupported role for tool construction: {identity.role}")
