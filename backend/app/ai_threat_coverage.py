"""High-level defensive coverage catalogue for MITM-related threat families.

This is a planning and reporting catalogue, not an attack simulator or packet
inspection engine. "Prototype indicator" means only that a bounded synthetic
metadata scenario exists; it does not mean field detection is implemented.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Literal


CoverageStatus = Literal["synthetic_prototype", "planned"]


@dataclass(frozen=True)
class ThreatFamily:
    threat_id: str
    name: str
    status: CoverageStatus
    synthetic_scenario: str | None
    required_defensive_evidence: tuple[str, ...]
    limitation: str


THREAT_COVERAGE: tuple[ThreatFamily, ...] = (
    ThreatFamily(
        "MITM-01", "ARP identity manipulation", "synthetic_prototype",
        "arp_identity_change",
        ("authorized asset identity history", "time-correlated identity-change event"),
        "Synthetic metadata only; no ARP packet capture or active network probing.",
    ),
    ThreatFamily(
        "MITM-02", "Unauthorized DHCP service", "synthetic_prototype",
        "unexpected_dhcp_server",
        ("approved DHCP service inventory", "authorized server identity observation"),
        "No DHCP packet crafting, rogue-server deployment, or live discovery.",
    ),
    ThreatFamily(
        "MITM-03", "DNS resolver manipulation", "synthetic_prototype",
        "dns_resolver_change",
        ("approved resolver inventory", "resolver identity change event"),
        "No DNS poisoning simulation or interception; metadata summaries only.",
    ),
    ThreatFamily(
        "MITM-04", "LLMNR / NBT-NS / mDNS name-resolution abuse", "synthetic_prototype",
        "llmnr_nbns_mdns_anomaly",
        ("authorized name-resolution policy", "approved resolver and service inventory"),
        "Requires a separately reviewed, privacy-minimized telemetry source.",
    ),
    ThreatFamily(
        "MITM-05", "Rogue or evil-twin Wi-Fi access point", "synthetic_prototype",
        "unknown_wifi_access_point",
        ("approved access-point inventory", "authorized network identity observation"),
        "No wireless scanning, deauthentication, or access-point impersonation.",
    ),
    ThreatFamily(
        "MITM-06", "TLS validation failure or downgrade indicators", "synthetic_prototype",
        "certificate_validation_failure",
        ("certificate validation outcome", "approved TLS policy metadata"),
        "No TLS interception, downgrade execution, or collection of session secrets.",
    ),
    ThreatFamily(
        "MITM-07", "SMB authentication relay indicators", "synthetic_prototype",
        "smb_relay_indicator",
        ("authorized authentication audit events", "server identity and policy metadata"),
        "Requires carefully scoped server-side audit data; no relay execution.",
    ),
    ThreatFamily(
        "MITM-08", "BGP route hijack or route-leak indicators", "synthetic_prototype",
        "bgp_route_anomaly",
        ("authorized routing telemetry", "approved prefix and origin policy"),
        "Requires routing-operator data and expert review; no route manipulation.",
    ),
    ThreatFamily(
        "MITM-09", "Unauthorized traffic exposure or capture", "synthetic_prototype",
        "unauthorized_traffic_exposure",
        ("approved network-boundary audit events", "data-minimized exposure indicators"),
        "No payload collection or interception; evidence must remain metadata-only.",
    ),
    ThreatFamily(
        "MITM-10", "Session-token theft or session hijacking indicators", "synthetic_prototype",
        "session_integrity_anomaly",
        ("identity-provider security events", "session-risk metadata without token values"),
        "Never ingest tokens, cookies, passwords, or private session contents.",
    ),
)


def get_threat_coverage() -> tuple[ThreatFamily, ...]:
    """Return the immutable, ordered threat coverage catalogue."""
    return THREAT_COVERAGE


def summarize_threat_coverage() -> dict[str, int]:
    """Count catalogue entries by implementation maturity."""
    return {
        "total": len(THREAT_COVERAGE),
        "synthetic_prototype": sum(
            item.status == "synthetic_prototype" for item in THREAT_COVERAGE
        ),
        "planned": sum(item.status == "planned" for item in THREAT_COVERAGE),
    }


__all__ = [
    "CoverageStatus",
    "ThreatFamily",
    "THREAT_COVERAGE",
    "get_threat_coverage",
    "summarize_threat_coverage",
]
