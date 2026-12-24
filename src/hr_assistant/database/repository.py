"""Parameterized, role-enforced HR data repository over read-only SQLite."""

from __future__ import annotations

from pathlib import Path
import re
import sqlite3
from typing import Any

from hr_assistant.config import redact_sensitive_text
from hr_assistant.database.connection import connect_audit
from hr_assistant.security.authorization import Authorizer, allowlisted_columns
from hr_assistant.security.identity import AuthorizationError, Identity


_EMPLOYEE_ID_PATTERN = re.compile(r"^DFS\d{3,}$")
_CLAIM_ID_PATTERN = re.compile(r"^[A-Z0-9_-]{3,40}$")
_VALID_AUDIT_DECISIONS = frozenset({"allowed", "blocked", "refused", "escalated"})


def _escape_like(value: str) -> str:
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


class HRRepository:
    """Restricted, parameterized SQLite repository enforcing access_rules server-side."""

    def __init__(self, db: sqlite3.Connection, audit_db_path: str | Path | None = None) -> None:
        self.db = db
        self.auth = Authorizer(db)
        self._audit_db_path = audit_db_path

    def _identity_from_row(self, row: sqlite3.Row, auth_mode: str) -> Identity:
        values = dict(row)
        direct_report_ids: frozenset[str] = frozenset()
        direct_reports: tuple[tuple[str, str], ...] = ()
        if values["role"] == "MANAGER":
            reports = self.db.execute(
                "SELECT employee_id, first_name || ' ' || last_name AS full_name "
                "FROM employees WHERE manager_id=? ORDER BY employee_id",
                (values["employee_id"],),
            ).fetchall()
            direct_report_ids = frozenset(str(r[0]) for r in reports)
            direct_reports = tuple((str(r[1]), str(r[0])) for r in reports)
        return Identity(
            user_id=str(values["user_id"]),
            username=str(values["username"]),
            employee_id=str(values["employee_id"]),
            role=str(values["role"]),
            access_tier=str(values["access_tier"]),
            auth_mode="oidc" if auth_mode == "oidc" else "demo",
            direct_report_ids=direct_report_ids,
            direct_reports=direct_reports,
        )

    def identity_by_username(self, username: str, auth_mode: str = "demo") -> Identity | None:
        cleaned = username.strip()
        if not cleaned:
            return None
        row = self.db.execute(
            "SELECT u.user_id, u.username, u.employee_id, u.role, r.access_tier "
            "FROM users_roles u JOIN roles r ON r.role = u.role "
            "WHERE u.username=? AND u.is_active=1 AND u.access_tier = r.access_tier",
            (cleaned,),
        ).fetchone()
        return self._identity_from_row(row, auth_mode) if row else None

    def identity_by_subject(self, subject: str, auth_mode: str = "oidc") -> Identity | None:
        cleaned = subject.strip()
        if not cleaned:
            return None
        row = self.db.execute(
            "SELECT u.user_id, u.username, u.employee_id, u.role, r.access_tier "
            "FROM users_roles u JOIN roles r ON r.role = u.role "
            "WHERE u.user_id=? AND u.is_active=1 AND u.access_tier = r.access_tier",
            (cleaned,),
        ).fetchone()
        return self._identity_from_row(row, auth_mode) if row else None

    def list_demo_personas(self) -> list[dict[str, str]]:
        rows = self.db.execute(
            "SELECT username, role FROM users_roles WHERE is_active=1 ORDER BY role, username"
        ).fetchall()
        return [{"username": str(r[0]), "role": str(r[1])} for r in rows]

    def audit(
        self,
        identity: Identity | None,
        tool: str,
        decision: str,
        reason: str = "",
        *,
        implementation: str = "crewai",
    ) -> None:
        """Write an operational audit record without logging secrets, PII, or raw payslip data."""
        if decision not in _VALID_AUDIT_DECISIONS:
            raise ValueError(f"Invalid audit decision: {decision}")
        safe_reason = redact_sensitive_text(reason)[:300]
        safe_tool = redact_sensitive_text(tool)[:100]
        conn = connect_audit(self._audit_db_path)
        try:
            conn.execute(
                "INSERT INTO audit_log(user_id, role, implementation, question, tool_called, decision, reason) "
                "VALUES(?, ?, ?, ?, ?, ?, ?)",
                (
                    identity.user_id if identity else None,
                    identity.role if identity else None,
                    implementation,
                    None,
                    safe_tool,
                    decision,
                    safe_reason,
                ),
            )
            conn.commit()
        finally:
            conn.close()

    def own_profile(self, identity: Identity) -> dict[str, Any]:
        scope, allowed = self.auth.require(identity, "employees", identity.employee_id)
        if scope == "directory_columns_only":
            columns = allowlisted_columns(allowed)
            if not columns:
                raise AuthorizationError("Employee profile allowlist is unavailable")
            ordered = [
                col
                for col in (
                    "employee_id",
                    "full_name",
                    "email",
                    "department_name",
                    "designation",
                    "location_name",
                    "manager_name",
                )
                if col in columns
            ]
            if not ordered or not set(ordered) >= columns:
                raise AuthorizationError("Employee profile allowlist contains unsupported columns")
            row = self.db.execute(
                f"SELECT {', '.join(ordered)} FROM v_employee_directory WHERE employee_id=?",
                (identity.employee_id,),
            ).fetchone()
            if row is None:
                raise AuthorizationError("Employee profile record not found")
            return dict(row)

        if scope == "all" and identity.role == "HR_ADMIN":
            columns = (
                "employee_id",
                "first_name",
                "last_name",
                "email",
                "department_id",
                "designation",
                "grade_id",
                "location_id",
                "date_of_joining",
                "employment_category",
                "employment_status",
            )
            row = self.db.execute(
                f"SELECT {', '.join(columns)} FROM employees WHERE employee_id=?",
                (identity.employee_id,),
            ).fetchone()
            if row is None:
                raise AuthorizationError("Employee profile record not found")
            return dict(row)

        permitted = allowlisted_columns(allowed)
        if not permitted:
            raise AuthorizationError("Employee profile access is not configured")
        preferred = (
            "employee_id",
            "first_name",
            "last_name",
            "email",
            "designation",
            "department_id",
            "grade_id",
            "location_id",
            "date_of_joining",
            "employment_category",
            "employment_status",
            "probation_end_date",
            "confirmation_date",
        )
        selected = [col for col in preferred if col in permitted]
        if not selected:
            raise AuthorizationError("Employee profile allowlist has no supported columns")
        row = self.db.execute(
            f"SELECT {', '.join(selected)} FROM employees WHERE employee_id=?",
            (identity.employee_id,),
        ).fetchone()
        if row is None:
            raise AuthorizationError("Employee profile record not found")
        return dict(row)

    def employee_profile(self, identity: Identity, employee_id: str) -> dict[str, Any] | None:
        """Read one authorized employee profile (HR_ADMIN all or MANAGER direct report)."""
        cleaned = employee_id.strip().upper()
        if not _EMPLOYEE_ID_PATTERN.fullmatch(cleaned):
            raise AuthorizationError("Invalid employee identifier")
        scope, allowed = self.auth.require(identity, "employees", cleaned)
        safe_projection = (
            "employee_id",
            "first_name",
            "last_name",
            "email",
            "designation",
            "department_id",
            "grade_id",
            "location_id",
            "employment_category",
            "employment_status",
            "date_of_joining",
        )
        if scope == "all" and identity.role == "HR_ADMIN":
            columns = list(safe_projection)
        elif scope == "direct_reports":
            permitted = allowlisted_columns(allowed)
            if not permitted:
                raise AuthorizationError("Manager employee projection is not configured")
            columns = [col for col in safe_projection if col in permitted]
        else:
            raise AuthorizationError("Employee profile access is not permitted for this role")
        if not columns:
            raise AuthorizationError("Employee profile projection is empty")
        row = self.db.execute(
            f"SELECT {', '.join(columns)} FROM employees WHERE employee_id=?",
            (cleaned,),
        ).fetchone()
        return dict(row) if row else None

    def directory(self, identity: Identity, query: str) -> list[dict[str, Any]]:
        scope, allowed = self.auth.require(identity, "v_employee_directory")
        if scope != "all":
            raise AuthorizationError("Employee directory access denied")
        columns = allowlisted_columns(allowed)
        expected = (
            "employee_id",
            "full_name",
            "email",
            "department_name",
            "designation",
            "location_name",
            "manager_name",
        )
        if not columns or not set(expected) <= columns:
            raise AuthorizationError("Directory view allowlist is invalid")
        cleaned = query.strip()
        if not cleaned:
            return []
        escaped = f"%{_escape_like(cleaned)}%"
        rows = self.db.execute(
            f"SELECT {', '.join(expected)} FROM v_employee_directory "
            "WHERE full_name LIKE ? ESCAPE '\\' ORDER BY full_name LIMIT 20",
            (escaped,),
        ).fetchall()
        return [dict(r) for r in rows]

    def manager_direct_report_directory(self, identity: Identity) -> list[dict[str, Any]]:
        if identity.role != "MANAGER":
            raise AuthorizationError("Manager role is required for direct-report directory")
        emp_scope, emp_allowed = self.auth.require(identity, "employees")
        dir_scope, dir_allowed = self.auth.scope(identity, "v_employee_directory")
        if emp_scope != "direct_reports" or dir_scope != "all":
            raise AuthorizationError("Manager direct-report directory rules are unavailable")
        emp_cols = allowlisted_columns(emp_allowed)
        dir_cols = allowlisted_columns(dir_allowed)
        if not emp_cols or not {"employee_id", "first_name", "last_name", "department_id", "designation"} <= emp_cols:
            raise AuthorizationError("Manager employee allowlist does not permit directory projection")
        if not dir_cols or not {"employee_id", "full_name", "department_name", "designation"} <= dir_cols:
            raise AuthorizationError("Manager directory allowlist is incomplete")
        rows = self.db.execute(
            "SELECT d.employee_id, d.full_name, d.department_name, d.designation "
            "FROM employees e JOIN v_employee_directory d ON d.employee_id = e.employee_id "
            "WHERE e.manager_id=? ORDER BY d.full_name, d.employee_id",
            (identity.employee_id,),
        ).fetchall()
        return [dict(r) for r in rows]

    def leave_balances(self, identity: Identity, employee_id: str | None = None) -> list[dict[str, Any]]:
        if employee_id is not None:
            cleaned = employee_id.strip().upper()
            if not _EMPLOYEE_ID_PATTERN.fullmatch(cleaned):
                raise AuthorizationError("Invalid employee identifier")
            target = cleaned
        else:
            target = identity.employee_id

        scope, allowed = self.auth.require(identity, "leave_balances", target)
        if scope == "direct_reports":
            if employee_id is not None:
                rows = self.db.execute(
                    "SELECT employee_id, leave_year, leave_type, available_days, scheduled_days, pending_days, as_of_date "
                    "FROM leave_balances WHERE employee_id=? ORDER BY leave_type",
                    (target,),
                ).fetchall()
            else:
                self.auth.require(identity, "employees")
                rows = self.db.execute(
                    "SELECT e.employee_id, e.first_name || ' ' || e.last_name AS employee, "
                    "b.leave_year, b.leave_type, b.available_days, b.scheduled_days, b.pending_days, b.as_of_date "
                    "FROM leave_balances b JOIN employees e USING(employee_id) "
                    "WHERE e.manager_id=? ORDER BY e.employee_id, b.leave_type",
                    (identity.employee_id,),
                ).fetchall()
        elif scope == "all":
            permitted = allowlisted_columns(allowed)
            if permitted:
                allowed_order = (
                    "employee_id",
                    "leave_year",
                    "leave_type",
                    "available_days",
                    "carried_forward",
                    "credited_ytd",
                    "used_days",
                    "scheduled_days",
                    "pending_days",
                    "as_of_date",
                )
                cols = [col for col in allowed_order if col in permitted]
                if not cols or not permitted <= set(cols):
                    raise AuthorizationError("Leave balance allowlist contains unsupported columns")
                rows = self.db.execute(
                    f"SELECT {', '.join(cols)} FROM leave_balances WHERE employee_id=? ORDER BY leave_type",
                    (target,),
                ).fetchall()
            else:
                rows = self.db.execute(
                    "SELECT employee_id, leave_year, leave_type, carried_forward, credited_ytd, "
                    "used_days, scheduled_days, pending_days, available_days, as_of_date "
                    "FROM leave_balances WHERE employee_id=? ORDER BY leave_type",
                    (target,),
                ).fetchall()
        else:
            rows = self.db.execute(
                "SELECT leave_year, leave_type, carried_forward, credited_ytd, used_days, "
                "scheduled_days, pending_days, available_days, as_of_date "
                "FROM leave_balances WHERE employee_id=? ORDER BY leave_type",
                (identity.employee_id,),
            ).fetchall()
        return [dict(r) for r in rows]

    def leave_history(self, identity: Identity, employee_id: str | None = None) -> list[dict[str, Any]]:
        if employee_id is not None:
            cleaned = employee_id.strip().upper()
            if not _EMPLOYEE_ID_PATTERN.fullmatch(cleaned):
                raise AuthorizationError("Invalid employee identifier")
            target = cleaned
        else:
            target = identity.employee_id

        scope, _ = self.auth.require(identity, "leave_applications", target)
        if scope == "direct_reports":
            if employee_id is not None:
                rows = self.db.execute(
                    "SELECT application_id, employee_id, leave_type, start_date, end_date, "
                    "days_requested, application_status, applied_on "
                    "FROM leave_applications WHERE employee_id=? ORDER BY applied_on DESC LIMIT 100",
                    (target,),
                ).fetchall()
            else:
                self.auth.require(identity, "employees")
                rows = self.db.execute(
                    "SELECT a.application_id, e.employee_id, e.first_name || ' ' || e.last_name AS employee, "
                    "a.leave_type, a.start_date, a.end_date, a.days_requested, a.application_status, a.applied_on "
                    "FROM leave_applications a JOIN employees e USING(employee_id) "
                    "WHERE e.manager_id=? ORDER BY a.applied_on DESC LIMIT 100",
                    (identity.employee_id,),
                ).fetchall()
        elif scope == "all":
            rows = self.db.execute(
                "SELECT application_id, employee_id, leave_type, start_date, end_date, "
                "days_requested, application_status, applied_on "
                "FROM leave_applications WHERE employee_id=? ORDER BY applied_on DESC LIMIT 100",
                (target,),
            ).fetchall()
        else:
            rows = self.db.execute(
                "SELECT leave_type, start_date, end_date, days_requested, application_status, applied_on "
                "FROM leave_applications WHERE employee_id=? ORDER BY applied_on DESC LIMIT 100",
                (identity.employee_id,),
            ).fetchall()
        return [dict(r) for r in rows]

    def manager_pending_leave(self, identity: Identity) -> list[dict[str, Any]]:
        scope, _ = self.auth.require(identity, "leave_applications")
        self.auth.require(identity, "employees")
        if scope != "direct_reports":
            raise AuthorizationError("Manager direct-report scope is required")
        rows = self.db.execute(
            "SELECT a.application_id, e.employee_id, e.first_name || ' ' || e.last_name AS employee, "
            "a.leave_type, a.start_date, a.end_date, a.days_requested, a.applied_on "
            "FROM leave_applications a JOIN employees e USING(employee_id) "
            "WHERE e.manager_id=? AND a.application_status='Pending' ORDER BY a.applied_on LIMIT 100",
            (identity.employee_id,),
        ).fetchall()
        return [dict(r) for r in rows]

    def manager_training(self, identity: Identity) -> list[dict[str, Any]]:
        scope, _ = self.auth.require(identity, "training_records")
        self.auth.require(identity, "employees")
        if scope != "direct_reports":
            raise AuthorizationError("Manager direct-report scope is required")
        rows = self.db.execute(
            "SELECT t.employee_id, c.course_name, t.cycle, t.due_date, t.completed_on, t.status "
            "FROM training_records t JOIN employees e USING(employee_id) "
            "JOIN training_courses c USING(course_code) "
            "WHERE e.manager_id=? ORDER BY t.due_date LIMIT 200",
            (identity.employee_id,),
        ).fetchall()
        return [dict(r) for r in rows]

    def hr_admin_training_records(self, identity: Identity) -> list[dict[str, Any]]:
        if identity.role != "HR_ADMIN":
            raise AuthorizationError("HR Admin training access is required")
        scope, _ = self.auth.require(identity, "training_records")
        if scope != "all":
            raise AuthorizationError("HR Admin training rule is unavailable")
        rows = self.db.execute(
            "SELECT employee_id, course_code, cycle, due_date, completed_on, status "
            "FROM training_records ORDER BY cycle, employee_id, course_code"
        ).fetchall()
        return [dict(r) for r in rows]

    def hr_admin_performance_ratings(self, identity: Identity) -> list[dict[str, Any]]:
        if identity.role != "HR_ADMIN":
            raise AuthorizationError("HR Admin performance access is required")
        scope, _ = self.auth.require(identity, "performance_ratings")
        if scope != "all":
            raise AuthorizationError("HR Admin performance rule is unavailable")
        rows = self.db.execute(
            "SELECT employee_id, cycle, rating, rating_label, rated_on "
            "FROM performance_ratings ORDER BY cycle, employee_id"
        ).fetchall()
        return [dict(r) for r in rows]

    def latest_payslip(self, identity: Identity, employee_id: str | None = None) -> dict[str, Any] | None:
        """Return only the authenticated identity's own latest payslip."""
        target = employee_id.strip().upper() if employee_id else identity.employee_id
        if not _EMPLOYEE_ID_PATTERN.fullmatch(target):
            raise AuthorizationError("Invalid employee identifier")
        self.auth.require_payroll_access(identity, target)
        row = self.db.execute(
            "SELECT pay_period, paid_days, lop_days, gross_earnings, total_deductions, "
            "net_pay, payment_status, payment_date "
            "FROM payroll WHERE employee_id=? ORDER BY pay_period DESC LIMIT 1",
            (identity.employee_id,),
        ).fetchone()
        return dict(row) if row else None

    def expense_status(self, identity: Identity, claim_id: str) -> dict[str, Any] | None:
        cleaned = claim_id.strip().upper()
        if not _CLAIM_ID_PATTERN.fullmatch(cleaned):
            raise AuthorizationError("Invalid expense claim identifier")
        scope, _ = self.auth.require(identity, "expense_claims")
        columns = "claim_id, employee_id, claim_type, expense_date, submitted_on, amount, status, decision_comment"
        if scope == "own":
            row = self.db.execute(
                f"SELECT {columns} FROM expense_claims WHERE claim_id=? AND employee_id=?",
                (cleaned, identity.employee_id),
            ).fetchone()
        elif scope == "direct_reports":
            row = self.db.execute(
                f"SELECT {columns} FROM expense_claims WHERE claim_id=? AND "
                "(employee_id=? OR employee_id IN (SELECT employee_id FROM employees WHERE manager_id=?))",
                (cleaned, identity.employee_id, identity.employee_id),
            ).fetchone()
        elif scope == "all":
            row = self.db.execute(
                f"SELECT {columns} FROM expense_claims WHERE claim_id=?",
                (cleaned,),
            ).fetchone()
        else:
            raise AuthorizationError("Access denied for expense_claims")
        return dict(row) if row else None

    def handbook_catalog(self, identity: Identity) -> list[dict[str, Any]]:
        tiers = self.auth.handbook_tiers(identity)
        if not tiers:
            raise AuthorizationError("Handbook access denied")
        ordered_tiers = tuple(sorted(tiers))
        marks = ",".join("?" for _ in ordered_tiers)
        rows = self.db.execute(
            "SELECT c.chapter_no, c.title AS chapter_title, s.section_no, s.policy_id, "
            "s.title AS section_title, s.page_start AS printed_page_number, s.access_tier "
            "FROM handbook_chapters c JOIN handbook_sections s ON s.chapter_no = c.chapter_no "
            f"WHERE c.access_tier IN ({marks}) AND s.access_tier IN ({marks}) "
            "ORDER BY c.chapter_no, s.section_no, s.policy_id",
            (*ordered_tiers, *ordered_tiers),
        ).fetchall()
        return [dict(r) for r in rows]
