import pytest
from pydantic import ValidationError

from app.ai_dataset_contract import (
    GovernedDatasetRecord,
    PrivacyMinimizedFeatures,
    validate_governed_records,
)


def valid_record(**overrides):
    data = {
        "schema_version": "1.0",
        "sample_id": "sample-001",
        "dataset_version": "research-v1",
        "scenario": "arp_identity_change",
        "label": "confirmed_benign",
        "label_evidence_ref": "annotation-001",
        "authorization_record_ref": "permission-001",
        "environment_ref": "env-pseudonym-01",
        "time_window_ref": "window-2026-q4",
        "independently_reviewed": True,
        "features": {
            "deviation_score": 0.25,
            "corroborating_signal_count": 1,
            "repeated_observations": 2,
            "baseline_sample_count": 50,
        },
    }
    data.update(overrides)
    return data


def test_governed_record_accepts_minimal_documented_metadata():
    record = GovernedDatasetRecord.model_validate(valid_record())
    assert record.schema_version == "1.0"
    assert record.label == "confirmed_benign"
    assert record.features.deviation_score == 0.25


def test_uncertain_label_is_preserved_instead_of_forced_to_binary():
    record = GovernedDatasetRecord.model_validate(valid_record(label="uncertain"))
    assert record.label == "uncertain"


def test_feature_contract_rejects_payload_or_secret_fields():
    features = {
        "deviation_score": 0.25,
        "corroborating_signal_count": 1,
        "repeated_observations": 2,
        "baseline_sample_count": 50,
        "packet_payload": "must-not-be-stored",
    }
    with pytest.raises(ValidationError):
        PrivacyMinimizedFeatures.model_validate(features)


@pytest.mark.parametrize(
    "field,value",
    [
        ("deviation_score", 1.5),
        ("corroborating_signal_count", -1),
        ("repeated_observations", 10_001),
        ("baseline_sample_count", 1_000_001),
    ],
)
def test_feature_contract_rejects_out_of_range_values(field, value):
    features = {
        "deviation_score": 0.25,
        "corroborating_signal_count": 1,
        "repeated_observations": 2,
        "baseline_sample_count": 50,
    }
    features[field] = value
    with pytest.raises(ValidationError):
        PrivacyMinimizedFeatures.model_validate(features)


def test_record_requires_authorization_and_label_provenance():
    data = valid_record()
    del data["authorization_record_ref"]
    with pytest.raises(ValidationError):
        GovernedDatasetRecord.model_validate(data)


def test_dataset_slice_rejects_empty_and_duplicate_ids():
    first = GovernedDatasetRecord.model_validate(valid_record())
    second_data = valid_record()
    second_data["sample_id"] = "sample-002"
    second = GovernedDatasetRecord.model_validate(second_data)

    assert validate_governed_records([first, second]) == [first, second]
    with pytest.raises(ValueError, match="at least one"):
        validate_governed_records([])
    with pytest.raises(ValueError, match="unique"):
        validate_governed_records([first, first])

@pytest.mark.parametrize(
    "scenario",
    [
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
    ],
)
def test_governed_contract_accepts_all_ten_documented_scenario_labels(scenario):
    record = GovernedDatasetRecord.model_validate(valid_record(scenario=scenario))
    assert record.scenario == scenario



@pytest.mark.parametrize(
    "field",
    ["label_evidence_ref", "authorization_record_ref"],
)
@pytest.mark.parametrize("blank_value", ["", "   ", "\t\n"])
def test_governed_record_rejects_blank_provenance_references(field, blank_value):
    with pytest.raises(ValidationError):
        GovernedDatasetRecord.model_validate(valid_record(**{field: blank_value}))
