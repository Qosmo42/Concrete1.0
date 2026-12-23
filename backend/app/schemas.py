"""Validated schemas for safe, synthetic indicator analysis.

These records are demonstrations, not raw packet captures or credentials.
"""
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class SyntheticIndicator(BaseModel):
    model_config = ConfigDict(extra="forbid")

    scenario: Literal[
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
    asset_id: str = Field(min_length=1, max_length=64, pattern=r"^[A-Za-z0-9_.:-]+$")
    observed_change: bool
    trusted_baseline_available: bool = True
    source_is_authorized: bool = True


class Finding(BaseModel):
    model_config = ConfigDict(extra="forbid")

    scenario: str
    status: Literal["insufficient_data", "review_recommended", "no_rule_match"]
    confidence: float = Field(ge=0.0, le=1.0)
    risk_level: Literal["undetermined", "low", "moderate", "high"]
    reasons: list[str] = Field(default_factory=list)
    limitations: list[str] = Field(default_factory=list)


class SyntheticEvaluationReport(BaseModel):
    """Validated metrics for the built-in synthetic benchmark only."""

    model_config = ConfigDict(extra="forbid")

    dataset: Literal["synthetic_only"]
    review_threshold: float = Field(ge=0.0, le=1.0)
    sample_count: int = Field(ge=1)
    true_positive: int = Field(ge=0)
    false_positive: int = Field(ge=0)
    true_negative: int = Field(ge=0)
    false_negative: int = Field(ge=0)
    actual_positive_count: int = Field(ge=0)
    actual_negative_count: int = Field(ge=0)
    predicted_positive_count: int = Field(ge=0)
    predicted_negative_count: int = Field(ge=0)
    precision_defined: bool
    recall_defined: bool
    specificity_defined: bool
    f1_defined: bool
    accuracy: float = Field(ge=0.0, le=1.0)
    precision: float = Field(ge=0.0, le=1.0)
    recall: float = Field(ge=0.0, le=1.0)
    specificity: float = Field(ge=0.0, le=1.0)
    f1_score: float = Field(ge=0.0, le=1.0)
    by_scenario: list["ScenarioEvaluationReport"] = Field(min_length=1)
    threshold_sweep: list["ThresholdEvaluationReport"] = Field(min_length=1)


class ScenarioEvaluationReport(BaseModel):
    """Synthetic-only metrics for one indicator family."""

    model_config = ConfigDict(extra="forbid")

    scenario: Literal[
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
    sample_count: int = Field(ge=1)
    true_positive: int = Field(ge=0)
    false_positive: int = Field(ge=0)
    true_negative: int = Field(ge=0)
    false_negative: int = Field(ge=0)
    actual_positive_count: int = Field(ge=0)
    actual_negative_count: int = Field(ge=0)
    predicted_positive_count: int = Field(ge=0)
    predicted_negative_count: int = Field(ge=0)
    precision_defined: bool
    recall_defined: bool
    specificity_defined: bool
    f1_defined: bool
    accuracy: float = Field(ge=0.0, le=1.0)
    precision: float = Field(ge=0.0, le=1.0)
    recall: float = Field(ge=0.0, le=1.0)
    specificity: float = Field(ge=0.0, le=1.0)
    f1_score: float = Field(ge=0.0, le=1.0)


class ThresholdEvaluationReport(BaseModel):
    """Metrics at one explicitly synthetic review threshold."""

    model_config = ConfigDict(extra="forbid")

    threshold: float = Field(ge=0.0, le=1.0)
    sample_count: int = Field(ge=1)
    true_positive: int = Field(ge=0)
    false_positive: int = Field(ge=0)
    true_negative: int = Field(ge=0)
    false_negative: int = Field(ge=0)
    actual_positive_count: int = Field(ge=0)
    actual_negative_count: int = Field(ge=0)
    predicted_positive_count: int = Field(ge=0)
    predicted_negative_count: int = Field(ge=0)
    precision_defined: bool
    recall_defined: bool
    specificity_defined: bool
    f1_defined: bool
    accuracy: float = Field(ge=0.0, le=1.0)
    precision: float = Field(ge=0.0, le=1.0)
    recall: float = Field(ge=0.0, le=1.0)
    specificity: float = Field(ge=0.0, le=1.0)
    f1_score: float = Field(ge=0.0, le=1.0)


SyntheticEvaluationReport.model_rebuild()
