"""Security exports: Identity, Authorizer, AuthorizationPreflight, and evidence validators."""

from hr_assistant.security.authorization import Authorizer, allowlisted_columns
from hr_assistant.security.evidence import validate_database_records, validate_handbook_evidence
from hr_assistant.security.identity import (
    TIER_QUALIFICATIONS,
    VALID_ACCESS_TIERS,
    VALID_ROLES,
    AuthenticationError,
    AuthorizationError,
    Identity,
    UnsupportedOperationError,
)
from hr_assistant.security.preflight import AuthorizationPreflight, PreflightDecision

__all__ = [
    "AuthenticationError",
    "AuthorizationError",
    "AuthorizationPreflight",
    "Authorizer",
    "Identity",
    "PreflightDecision",
    "TIER_QUALIFICATIONS",
    "UnsupportedOperationError",
    "VALID_ACCESS_TIERS",
    "VALID_ROLES",
    "allowlisted_columns",
    "validate_database_records",
    "validate_handbook_evidence",
]
