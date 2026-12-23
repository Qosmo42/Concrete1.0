from app.ai_threat_coverage import (
    THREAT_COVERAGE,
    get_threat_coverage,
    summarize_threat_coverage,
)


def test_catalogue_covers_ten_distinct_defensive_threat_families():
    coverage = get_threat_coverage()
    assert len(coverage) == 10
    assert len({item.threat_id for item in coverage}) == 10
    assert len({item.name for item in coverage}) == 10


def test_all_ten_families_have_synthetic_metadata_scenarios():
    summary = summarize_threat_coverage()
    assert summary == {
        "total": 10,
        "synthetic_prototype": 10,
        "planned": 0,
    }


def test_prototype_entries_reference_existing_synthetic_scenarios():
    prototype_scenarios = {
        item.synthetic_scenario
        for item in THREAT_COVERAGE
        if item.status == "synthetic_prototype"
    }
    assert prototype_scenarios == {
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
    }


def test_every_family_has_defensive_evidence_and_explicit_limitations():
    assert all(item.synthetic_scenario for item in THREAT_COVERAGE)
    assert all(item.required_defensive_evidence for item in THREAT_COVERAGE)
    assert all(item.limitation for item in THREAT_COVERAGE)
