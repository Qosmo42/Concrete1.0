from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health_endpoint() -> None:
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_synthetic_change_recommends_review() -> None:
    response = client.post(
        "/api/v1/analysis/preview",
        json={
            "scenario": "arp_identity_change",
            "asset_id": "lab-router-01",
            "observed_change": True,
            "trusted_baseline_available": True,
            "source_is_authorized": True,
        },
    )
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "review_recommended"
    assert data["risk_level"] == "moderate"
    assert data["confidence"] == 0.5


def test_missing_baseline_withholds_conclusion() -> None:
    response = client.post(
        "/api/v1/analysis/preview",
        json={
            "scenario": "dns_resolver_change",
            "asset_id": "lab-host-02",
            "observed_change": True,
            "trusted_baseline_available": False,
            "source_is_authorized": True,
        },
    )
    assert response.status_code == 200
    assert response.json()["status"] == "insufficient_data"


def test_unknown_fields_are_rejected() -> None:
    response = client.post(
        "/api/v1/analysis/preview",
        json={
            "scenario": "arp_identity_change",
            "asset_id": "lab-router-01",
            "observed_change": True,
            "unexpected": "must-not-be-accepted",
        },
    )
    assert response.status_code == 422

def test_research_model_card_is_explicitly_non_operational():
    response = client.get("/api/v1/ai/research-model")
    assert response.status_code == 200
    data = response.json()
    assert data["model_id"] == "logistic-regression-metadata-baseline-v1"
    assert data["status"] == "implemented_waiting_for_authorized_dataset"
    assert data["training_mode"] == "offline_only"
    assert data["model_artifact_bundled"] is False
    assert data["trained_on_authorized_field_data"] is False
    assert data["operationally_validated"] is False
    assert data["live_network_access"] is False
    assert data["packet_or_payload_inspection"] is False
    assert data["credential_collection"] is False
    assert data["automatic_countermeasures"] is False
    assert len(data["input_features"]) == 4
