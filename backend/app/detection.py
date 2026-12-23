"""Transparent demonstration rules for synthetic indicators only.

No live network collection, packet parsing, or countermeasures are implemented.
"""
from .schemas import Finding, SyntheticIndicator


def analyze_synthetic_indicator(event: SyntheticIndicator) -> Finding:
    if not event.source_is_authorized:
        return Finding(
            scenario=event.scenario,
            status="insufficient_data",
            confidence=0.0,
            risk_level="undetermined",
            reasons=["The data source is not marked as authorized."],
            limitations=["Analysis is withheld until data provenance is established."],
        )

    if not event.trusted_baseline_available:
        return Finding(
            scenario=event.scenario,
            status="insufficient_data",
            confidence=0.0,
            risk_level="undetermined",
            reasons=["No trusted baseline is available for comparison."],
            limitations=["A change alone cannot establish malicious activity."],
        )

    if not event.observed_change:
        return Finding(
            scenario=event.scenario,
            status="no_rule_match",
            confidence=0.25,
            risk_level="low",
            reasons=["The synthetic record does not report a deviation from baseline."],
            limitations=["This does not prove that the asset or network is safe."],
        )

    return Finding(
        scenario=event.scenario,
        status="review_recommended",
        confidence=0.5,
        risk_level="moderate",
        reasons=[
            "A synthetic deviation from a trusted baseline was reported.",
            "The scenario is mapped to a defensive review category.",
        ],
        limitations=[
            "This is a demonstration rule, not a validated detector.",
            "A baseline deviation is not proof of an attack.",
            "Corroborating telemetry and analyst review are required.",
        ],
    )
