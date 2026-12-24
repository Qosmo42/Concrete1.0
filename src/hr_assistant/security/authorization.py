"""Deterministic SQLite access_rules authorization enforcement."""

from __future__ import annotations

import re
import sqlite3

from hr_assistant.security.identity import (
    TIER_QUALIFICATIONS,
    AuthorizationError,
    Identity,
)


_COLUMN_NAME_RE = re.compile(r"^[a-z_][a-z0-9_]*$")


def allowlisted_columns(allowed_columns: str | None) -> set[str] | None:
    """Parse and validate comma-delimited allowlisted column names from access_rules."""
    if not allowed_columns:
        return None
    clause = allowed_columns.split("(", 1)[0].split(";", 1)[0]
    columns = {part.strip().lower() for part in clause.split(",") if part.strip()}
    if not columns or any(not _COLUMN_NAME_RE.fullmatch(col) for col in columns):
        raise AuthorizationError("Invalid column allowlist configuration in access_rules")
    return columns


class Authorizer:
    """Server-side authorizer driven by the SQLite access_rules and roles tables."""

    def __init__(self, connection: sqlite3.Connection) -> None:
        self.connection = connection

    def scope(self, identity: Identity, table: str) -> tuple[str, str | None]:
        row = self.connection.execute(
            "SELECT scope, allowed_columns FROM access_rules WHERE role=? AND table_name=?",
            (identity.role, table),
        ).fetchone()
        if row is None:
            return ("none", None)
        return str(row[0]), row[1]

    def require(
        self,
        identity: Identity,
        table: str,
        target_employee: str | None = None,
    ) -> tuple[str, str | None]:
        """Enforce table and row-level scope for the authenticated Identity."""
        scope, columns = self.scope(identity, table)
        if scope == "none":
            raise AuthorizationError(f"Access denied for {table}")
        if scope in {"own", "directory_columns_only"}:
            if target_employee not in (None, identity.employee_id):
                raise AuthorizationError(f"Access denied for {table}")
        elif scope == "direct_reports":
            if target_employee not in (None, identity.employee_id):
                ok = self.connection.execute(
                    "SELECT 1 FROM employees WHERE employee_id=? AND manager_id=?",
                    (target_employee, identity.employee_id),
                ).fetchone()
                if not ok:
                    raise AuthorizationError(f"Access denied for {table}")
        elif scope != "all":
            raise AuthorizationError(f"Unsupported scope for {table}")
        return scope, columns

    def require_payroll_access(
        self,
        identity: Identity,
        target_employee: str | None = None,
    ) -> tuple[str, str | None]:
        """Enforce strict own-payslip restriction across all roles.

        HR_ADMIN must not automatically receive unrestricted cross-employee payroll
        access, and PAYROLL_ADMIN has no employee-assignment table in the schema.
        """
        target = target_employee or identity.employee_id
        if target != identity.employee_id:
            raise AuthorizationError(
                f"{identity.role} cross-employee payroll access is not permitted"
            )
        return self.require(identity, "payroll", identity.employee_id)

    def handbook_tiers(self, identity: Identity) -> set[str]:
        """Compute authorized handbook access tiers from access_rules and roles."""
        scope, allowed = self.scope(identity, "handbook_sections")
        if scope != "all" or not allowed:
            return set()
        rule_tiers = set(re.findall(r"'([A-Z]+)'", allowed))
        role_row = self.connection.execute(
            "SELECT access_tier FROM roles WHERE role=?",
            (identity.role,),
        ).fetchone()
        role_tier = str(role_row[0]) if role_row else ""
        qualified = TIER_QUALIFICATIONS.get(role_tier, frozenset())
        return rule_tiers & qualified
