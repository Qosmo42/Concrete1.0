"""Reproducible, explicitly synthetic labelled samples for detector evaluation.

These fixtures are engineering test data, not measurements of real networks.
They must never be used to claim field accuracy or train a production model.
"""
from __future__ import annotations

import random
from dataclasses import dataclass

from .ai_engine import Scenario, SyntheticTelemetryWindow


@dataclass(frozen=True)
class LabeledSyntheticSample:
    """A synthetic feature window paired with its generator-known label."""

    sample_id: str
    expected_anomaly: bool
    telemetry: SyntheticTelemetryWindow


def build_synthetic_dataset(
    *, benign_count: int = 50, anomalous_count: int = 50, seed: int = 20261220
) -> list[LabeledSyntheticSample]:
    """Build deterministic, bounded toy data with a small overlap between classes."""
    if not 1 <= benign_count <= 5_000:
        raise ValueError("benign_count must be between 1 and 5000")
    if not 1 <= anomalous_count <= 5_000:
        raise ValueError("anomalous_count must be between 1 and 5000")

    rng = random.Random(seed)
    scenarios: tuple[Scenario, ...] = (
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
    )
    samples: list[LabeledSyntheticSample] = []

    for index in range(benign_count):
        # A few benign outliers intentionally exercise false-positive handling.
        deviation = rng.uniform(0.02, 0.48 if index % 9 == 0 else 0.28)
        corroborating = rng.randint(0, 2 if index % 9 == 0 else 1)
        repeated = rng.randint(0, 2)
        telemetry = SyntheticTelemetryWindow(
            scenario=scenarios[index % len(scenarios)],
            asset_id=f"synthetic-benign-{index:04d}",
            baseline_sample_count=rng.randint(30, 150),
            deviation_score=round(deviation, 4),
            corroborating_signal_count=corroborating,
            repeated_observations=repeated,
        )
        samples.append(LabeledSyntheticSample(f"benign-{index:04d}", False, telemetry))

    for index in range(anomalous_count):
        # A few weakly expressed anomalous labels intentionally test missed detections.
        weak_case = index % 10 == 0
        deviation = rng.uniform(0.22, 0.48) if weak_case else rng.uniform(0.52, 0.98)
        corroborating = rng.randint(0, 2) if weak_case else rng.randint(2, 4)
        repeated = rng.randint(0, 2) if weak_case else rng.randint(2, 5)
        telemetry = SyntheticTelemetryWindow(
            scenario=scenarios[(index + 2) % len(scenarios)],
            asset_id=f"synthetic-anomalous-{index:04d}",
            baseline_sample_count=rng.randint(30, 150),
            deviation_score=round(deviation, 4),
            corroborating_signal_count=corroborating,
            repeated_observations=repeated,
        )
        samples.append(LabeledSyntheticSample(f"anomalous-{index:04d}", True, telemetry))

    rng.shuffle(samples)
    return samples
