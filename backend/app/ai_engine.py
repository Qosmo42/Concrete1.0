"""Explainable anomaly-scoring prototype for synthetic defensive telemetry.

This is a deterministic research baseline, not a trained machine-learning model.
It accepts synthetic feature summaries only; it does not collect packets, inspect
live networks, or trigger countermeasures.
"""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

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


class SyntheticTelemetryWindow(BaseModel):
    """A bounded, privacy-preserving summary of a synthetic observation window."""

    model_config = ConfigDict(extra="forbid")

    scenario: Scenario
    asset_id: str = Field(min_length=1, max_length=64, pattern=r"^[A-Za-z0-9_.:-]+$")
    source_is_authorized: bool = True
    trusted_baseline_available: bool = True
    baseline_sample_count: int = Field(default=100, ge=0, le=100_000)
    deviation_score: float = Field(ge=0.0, le=1.0)
    corroborating_signal_count: int = Field(default=0, ge=0, le=20)
    repeated_observations: int = Field(default=0, ge=0, le=100)


class ScoreComponent(BaseModel):
    """One normalized input and its auditable contribution to the total score."""

    model_config = ConfigDict(extra="forbid")

    name: Literal[
        "baseline_deviation",
        "corroborating_signals",
        "repeated_observations",
        "baseline_quality",
    ]
    observed_value: float = Field(ge=0.0)
    normalized_value: float = Field(ge=0.0, le=1.0)
    weight: float = Field(ge=0.0, le=1.0)
    contribution: float = Field(ge=0.0, le=1.0)


class AIAnalysisResult(BaseModel):
    """Explainable result; score is a review-priority signal, not proof of attack."""

    model_config = ConfigDict(extra="forbid")

    engine: Literal["explainable-anomaly-scorer"]
    model_version: str
    scenario: Scenario
    asset_id: str
    status: Literal["insufficient_data", "baseline_consistent", "review_recommended", "high_priority_review"]
    anomaly_score: float = Field(ge=0.0, le=1.0)
    confidence: float = Field(ge=0.0, le=1.0)
    risk_level: Literal["undetermined", "low", "moderate", "high"]
    score_breakdown: list[ScoreComponent] = Field(default_factory=list)
    reasons: list[str] = Field(default_factory=list)
    limitations: list[str] = Field(default_factory=list)


def analyze_synthetic_window(event: SyntheticTelemetryWindow) -> AIAnalysisResult:
    """Score a synthetic feature window and expose every weighted contribution."""
    limitations = [
        "Prototype v0.3 uses transparent weighted rules; it is not a trained ML model.",
        "A high score indicates review priority, not proof of malicious activity.",
        "Confidence expresses evidence quality, not the probability of an attack.",
        "Results require corroboration and review by an authorized analyst.",
        "Only synthetic feature summaries are accepted; no live traffic is inspected.",
        "Weights and thresholds are uncalibrated research defaults, not production settings.",
    ]

    if not event.source_is_authorized:
        return _withheld(event, "The data source is not confirmed as authorized.", limitations)

    if not event.trusted_baseline_available or event.baseline_sample_count < 20:
        return _withheld(
            event,
            "A trusted baseline with at least 20 reference samples is required.",
            limitations,
        )

    baseline_quality = min(event.baseline_sample_count / 100.0, 1.0)
    corroboration = min(event.corroborating_signal_count / 4.0, 1.0)
    recurrence = min(event.repeated_observations / 5.0, 1.0)
    components = [
        ScoreComponent(
            name="baseline_deviation",
            observed_value=event.deviation_score,
            normalized_value=event.deviation_score,
            weight=0.50,
            contribution=round(0.50 * event.deviation_score, 4),
        ),
        ScoreComponent(
            name="corroborating_signals",
            observed_value=event.corroborating_signal_count,
            normalized_value=round(corroboration, 4),
            weight=0.25,
            contribution=round(0.25 * corroboration, 4),
        ),
        ScoreComponent(
            name="repeated_observations",
            observed_value=event.repeated_observations,
            normalized_value=round(recurrence, 4),
            weight=0.15,
            contribution=round(0.15 * recurrence, 4),
        ),
        ScoreComponent(
            name="baseline_quality",
            observed_value=event.baseline_sample_count,
            normalized_value=round(baseline_quality, 4),
            weight=0.10,
            contribution=round(0.10 * baseline_quality, 4),
        ),
    ]
    score = round(sum(item.contribution for item in components), 4)

    # Confidence expresses evidence quality, not the probability of an attack.
    confidence = round(
        min(0.20 + 0.35 * baseline_quality + 0.25 * corroboration + 0.20 * recurrence, 1.0),
        4,
    )
    reasons = [
        f"{item.name}: normalized={item.normalized_value:.2f}, "
        f"weight={item.weight:.2f}, contribution={item.contribution:.2f}."
        for item in components
    ]

    if score >= 0.65:
        status: Literal["insufficient_data", "baseline_consistent", "review_recommended", "high_priority_review"] = "high_priority_review"
        risk: Literal["undetermined", "low", "moderate", "high"] = "high"
        reasons.append("The synthetic score crossed the high-priority review threshold (0.65).")
    elif score >= 0.35:
        status = "review_recommended"
        risk = "moderate"
        reasons.append("The synthetic score crossed the analyst-review threshold (0.35).")
    else:
        status = "baseline_consistent"
        risk = "low"
        reasons.append("The synthetic score remains below the analyst-review threshold.")

    return AIAnalysisResult(
        engine="explainable-anomaly-scorer",
        model_version="0.3.0",
        scenario=event.scenario,
        asset_id=event.asset_id,
        status=status,
        anomaly_score=score,
        confidence=confidence,
        risk_level=risk,
        score_breakdown=components,
        reasons=reasons,
        limitations=limitations,
    )


def _withheld(
    event: SyntheticTelemetryWindow,
    reason: str,
    limitations: list[str],
) -> AIAnalysisResult:
    return AIAnalysisResult(
        engine="explainable-anomaly-scorer",
        model_version="0.3.0",
        scenario=event.scenario,
        asset_id=event.asset_id,
        status="insufficient_data",
        anomaly_score=0.0,
        confidence=0.0,
        risk_level="undetermined",
        score_breakdown=[],
        reasons=[reason],
        limitations=limitations,
    )
