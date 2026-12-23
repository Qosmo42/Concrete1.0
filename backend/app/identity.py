from dataclasses import dataclass
from typing import FrozenSet


@dataclass(frozen=True)
class SensorPrincipal:
    """Claims populated only after successful server-side verification."""
    sensor_id: str
    tenant_id: str
    allowed_assets: FrozenSet[str]
    allowed_event_families: FrozenSet[str]
    active: bool = True


@dataclass(frozen=True)
class AuthorizationDecision:
    allowed: bool
    reason: str


def authorize_event(principal: SensorPrincipal, *, tenant_id: str, asset_ref: str, event_family: str) -> AuthorizationDecision:
    """Check tenant and sensor scope; deny by default."""
    if not principal.active:
        return AuthorizationDecision(False, "sensor_inactive")
    if not principal.sensor_id or not principal.tenant_id:
        return AuthorizationDecision(False, "identity_incomplete")
    if tenant_id != principal.tenant_id:
        return AuthorizationDecision(False, "tenant_mismatch")
    if asset_ref not in principal.allowed_assets:
        return AuthorizationDecision(False, "asset_not_authorized")
    if event_family not in principal.allowed_event_families:
        return AuthorizationDecision(False, "event_family_not_authorized")
    return AuthorizationDecision(True, "authorized")
