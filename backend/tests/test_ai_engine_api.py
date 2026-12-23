from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def valid_payload():
    return {
        "scenario": "arp_identity_change",
        "asset_id": "synthetic-router-01",
        "source_is_authorized": True,
        "trusted_baseline_available": True,
        "baseline_sample_count": 100,
        "deviation_score": 0.9,
        "corroborating_signal_count": 4,
        "repeated_observations": 5,
    }


def test_synthetic_analysis_api_returns_auditable_score_breakdown():
    response = client.post("/api/v1/ai/analyze-synthetic", json=valid_payload())

    assert response.status_code == 200
    data = response.json()
    assert data["model_version"] == "0.3.0"
    assert len(data["score_breakdown"]) == 4
    assert sum(item["weight"] for item in data["score_breakdown"]) == 1.0
    assert sum(item["contribution"] for item in data["score_breakdown"]) == data["anomaly_score"]
    assert all(
        set(item) == {"name", "observed_value", "normalized_value", "weight", "contribution"}
        for item in data["score_breakdown"]
    )


def test_synthetic_analysis_api_withholds_breakdown_without_trusted_baseline():
    payload = valid_payload()
    payload["trusted_baseline_available"] = False

    response = client.post("/api/v1/ai/analyze-synthetic", json=payload)

    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "insufficient_data"
    assert data["risk_level"] == "undetermined"
    assert data["score_breakdown"] == []
    assert data["anomaly_score"] == 0.0


def test_synthetic_analysis_api_rejects_unexpected_input_fields():
    payload = valid_payload()
    payload["raw_packet_payload"] = "must-not-be-accepted"

    response = client.post("/api/v1/ai/analyze-synthetic", json=payload)

    assert response.status_code == 422


def test_openapi_publishes_strict_score_component_contract():
    schema = app.openapi()
    component = schema["components"]["schemas"]["ScoreComponent"]
    assert component["additionalProperties"] is False
    assert set(component["required"]) == {
        "name", "observed_value", "normalized_value", "weight", "contribution"
    }
    analysis = schema["components"]["schemas"]["AIAnalysisResult"]
    assert analysis["properties"]["score_breakdown"]["items"]["$ref"] == (
        "#/components/schemas/ScoreComponent"
    )
