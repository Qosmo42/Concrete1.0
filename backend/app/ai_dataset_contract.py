"""Privacy-minimized contract for future, explicitly authorized AI datasets.

This module validates metadata summaries only. It does not collect traffic,
inspect payloads, or accept credentials or other secrets.
"""
from __future__ import annotations

from collections.abc import Iterable
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


Scenario = Literal[
    "arp_identity_change",
    "unexpected_dhcp_server",
    "dns_resolver_change",
    "unknown_wifi_access_point",
    "certificate_validation_failure",
    "llmnr_nbns_mdns_anomaly",
    "smb_relay_indicator",
    "bgp_route_anomaly",
    "unauthorized_traffic_exposure",
    "session_integrity_anomaly",
]
Label = Literal["confirmed_benign", "confirmed_incident", "uncertain"]


class PrivacyMinimizedFeatures(BaseModel):
    """Small allowlist of bounded, non-content telemetry summaries."""

    model_config = ConfigDict(extra="forbid", strict=True)

    deviation_score: float = Field(ge=0.0, le=1.0)
    corroborating_signal_count: int = Field(ge=0, le=100)
    repeated_observations: int = Field(ge=0, le=10_000)
    baseline_sample_count: int = Field(ge=0, le=1_000_000)


class GovernedDatasetRecord(BaseModel):
    """One labelled observation with explicit provenance and authorization."""

    model_config = ConfigDict(extra="forbid", strict=True)

    schema_version: Literal["1.0"]
    sample_id: str = Field(min_length=1, max_length=96, pattern=r"^[A-Za-z0-9_.:-]+$")
    dataset_version: str = Field(min_length=1, max_length=48, pattern=r"^[A-Za-z0-9_.-]+$")
    scenario: Scenario
    label: Label
    label_evidence_ref: str = Field(min_length=1, max_length=160)
    authorization_record_ref: str = Field(min_length=1, max_length=160)
    environment_ref: str = Field(min_length=1, max_length=96, pattern=r"^[A-Za-z0-9_.:-]+$")
    time_window_ref: str = Field(min_length=1, max_length=96, pattern=r"^[A-Za-z0-9_.:-]+$")
    independently_reviewed: bool
    features: PrivacyMinimizedFeatures

    @field_validator("label_evidence_ref", "authorization_record_ref")
    @classmethod
    def require_nonblank_provenance_reference(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("provenance references must not be blank")
        return value


def validate_governed_records(
    records: Iterable[GovernedDatasetRecord],
) -> list[GovernedDatasetRecord]:
    """Validate a non-empty dataset slice and reject duplicate sample IDs.

    Authorization references are required as provenance metadata; this
    validator cannot verify the underlying permission documents. A human
    governance review is still mandatory before any training use.
    """
    validated = list(records)
    if not validated:
        raise ValueError("at least one governed record is required")

    sample_ids = [record.sample_id for record in validated]
    if len(sample_ids) != len(set(sample_ids)):
        raise ValueError("sample_id values must be unique")

    return validated


__all__ = [
    "GovernedDatasetRecord",
    "PrivacyMinimizedFeatures",
    "Scenario",
    "Label",
    "validate_governed_records",
]
