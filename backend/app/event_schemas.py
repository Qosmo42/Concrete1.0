"""Strict, privacy-conscious schemas for synthetic defensive event records.

These models validate data shape only. They do not authenticate a sensor,
establish tenant ownership, or enable live event ingestion.
"""
from datetime import datetime, timezone
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator


EventFamily = Literal[
    "arp_identity_change",
    "unexpected_dhcp_server",
    "dns_resolver_change",
    "unknown_wifi_access_point",
    "certificate_validation_failure",
    "local_name_resolution_anomaly",
    "routing_integrity_alert",
    "smb_relay_exposure",
    "traffic_capture_exposure",
    "session_security_alert",
]


class DefensiveEventEnvelope(BaseModel):
    """Minimal event metadata; never include packet payloads or secrets."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    event_id: UUID
    event_family: EventFamily
    asset_ref: str = Field(
        min_length=1,
        max_length=64,
        pattern=r"^[A-Za-z0-9_.:-]+$",
    )
    observed_at: datetime
    sequence_number: int = Field(ge=0, le=2**63 - 1)
    change_observed: bool
    trusted_baseline_available: bool

    @field_validator("observed_at")
    @classmethod
    def require_timezone(cls, value: datetime) -> datetime:
        if value.tzinfo is None or value.utcoffset() is None:
            raise ValueError("observed_at must include a timezone offset")
        if value > datetime.now(timezone.utc):
            raise ValueError("observed_at cannot be in the future")
        return value


class EventValidationReceipt(BaseModel):
    """Validation result only; not proof of sensor identity or event truth."""

    model_config = ConfigDict(extra="forbid")

    accepted_for_review: bool
    event_id: UUID
    limitations: list[str] = Field(default_factory=list)
