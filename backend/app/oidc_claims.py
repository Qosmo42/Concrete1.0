"""Post-verification OIDC ID-token claim checks.

This module accepts claims ONLY after a maintained OIDC relying-party library
has successfully verified the token signature and cryptographic profile.
It does not parse JWTs, fetch keys, or establish token authenticity.
"""
from dataclasses import dataclass
from datetime import datetime, timezone
from math import isfinite
from typing import Any, Mapping

from .oidc_transactions import validate_oidc_nonce


@dataclass(frozen=True)
class VerifiedOIDCIdentity:
    issuer: str
    subject: str
    audience: tuple[str, ...]


def _numeric_date(value: Any) -> float | None:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    numeric = float(value)
    return numeric if isfinite(numeric) else None


def validate_verified_id_token_claims(
    claims: Mapping[str, Any],
    *,
    expected_issuer: str,
    client_id: str,
    expected_nonce_hash: bytes,
    now: datetime | None = None,
    clock_skew_seconds: int = 60,
) -> VerifiedOIDCIdentity:
    """Validate core claims after signature verification; fail closed.

    The relying-party library must already have checked the signature,
    algorithm policy, key provenance, and token structure.
    """
    if not isinstance(claims, Mapping):
        raise ValueError("Verified ID-token claims must be a mapping.")
    if (
        not isinstance(expected_issuer, str) or not expected_issuer
        or not isinstance(client_id, str) or not client_id
    ):
        raise ValueError("Trusted OIDC issuer and client ID are required.")
    if (
        isinstance(clock_skew_seconds, bool)
        or not isinstance(clock_skew_seconds, int)
        or not 0 <= clock_skew_seconds <= 300
    ):
        raise ValueError("Clock skew must be between 0 and 300 seconds.")

    issuer = claims.get("iss")
    subject = claims.get("sub")
    audience_claim = claims.get("aud")
    if issuer != expected_issuer:
        raise ValueError("ID-token issuer mismatch.")
    if not isinstance(subject, str) or not subject or len(subject) > 255:
        raise ValueError("ID-token subject is missing or invalid.")

    if isinstance(audience_claim, str):
        audiences = (audience_claim,)
    elif (
        isinstance(audience_claim, (list, tuple))
        and audience_claim
        and all(isinstance(item, str) and item for item in audience_claim)
        and len(set(audience_claim)) == len(audience_claim)
    ):
        audiences = tuple(audience_claim)
    else:
        raise ValueError("ID-token audience is invalid.")
    if client_id not in audiences:
        raise ValueError("ID-token audience does not include this client.")
    authorized_party = claims.get("azp")
    if len(audiences) > 1 and authorized_party != client_id:
        raise ValueError("ID-token authorized party is missing or invalid.")
    if authorized_party is not None and authorized_party != client_id:
        raise ValueError("ID-token authorized party mismatch.")

    current = now or datetime.now(timezone.utc)
    if current.tzinfo is None:
        raise ValueError("Current time must be timezone-aware.")
    current_ts = current.astimezone(timezone.utc).timestamp()
    exp = _numeric_date(claims.get("exp"))
    issued_at = _numeric_date(claims.get("iat"))
    not_before = _numeric_date(claims.get("nbf")) if "nbf" in claims else None
    if exp is None or issued_at is None:
        raise ValueError("ID-token expiry and issued-at claims are required.")
    if current_ts >= exp + clock_skew_seconds:
        raise ValueError("ID-token has expired.")
    if issued_at > current_ts + clock_skew_seconds:
        raise ValueError("ID-token issued-at time is in the future.")
    if "nbf" in claims and (
        not_before is None or current_ts + clock_skew_seconds < not_before
    ):
        raise ValueError("ID-token is not yet valid.")

    nonce = claims.get("nonce")
    if not isinstance(nonce, str) or not validate_oidc_nonce(
        expected_hash=expected_nonce_hash,
        presented_nonce=nonce,
    ):
        raise ValueError("ID-token nonce mismatch.")

    return VerifiedOIDCIdentity(
        issuer=issuer,
        subject=subject,
        audience=audiences,
    )
