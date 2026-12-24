"""Server-resolved identity model and security exception hierarchy."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Literal


VALID_ROLES = frozenset({"EMPLOYEE", "MANAGER", "HR_ADMIN", "PAYROLL_ADMIN"})
VALID_ACCESS_TIERS = frozenset({"ALL", "MGR", "HR"})
TIER_QUALIFICATIONS: dict[str, frozenset[str]] = {
    "ALL": frozenset({"ALL"}),
    "MGR": frozenset({"ALL", "MGR"}),
    "HR": frozenset({"ALL", "MGR", "HR"}),
}


@dataclass(frozen=True)
class Identity:
    """Immutable, server-resolved principal bound to each request."""

    user_id: str
    username: str
    employee_id: str
    role: str
    access_tier: str
    auth_mode: Literal["demo", "oidc"] = "demo"
    direct_report_ids: frozenset[str] = field(default_factory=frozenset, repr=False, compare=False)
    direct_reports: tuple[tuple[str, str], ...] = field(default_factory=tuple, repr=False, compare=False)

    def __post_init__(self) -> None:
        if self.role not in VALID_ROLES:
            raise ValueError(f"Unsupported role: {self.role}")
        if self.access_tier not in VALID_ACCESS_TIERS:
            raise ValueError(f"Unsupported access tier: {self.access_tier}")
        if not self.user_id or not self.username or not self.employee_id:
            raise ValueError("Identity requires non-empty user_id, username, and employee_id")


class AuthenticationError(PermissionError):
    """Raised when request authentication fails or is missing."""


class AuthorizationError(PermissionError):
    """Raised when an authenticated identity lacks permission for an action or target."""


class UnsupportedOperationError(ValueError):
    """Raised when a requested operation is not supported by the database or schema."""
