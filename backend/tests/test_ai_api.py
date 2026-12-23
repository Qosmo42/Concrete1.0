from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_synthetic_ai_endpoint_returns_explainable_result():
    response = client.post(
        "/api/v1/ai/analyze-synthetic",
        json={
            "scenario": "dns_resolver_change",
            "asset_id": "synthetic-host-03",
            "source_is_authorized": True,
            "trusted_baseline_available": True,
            "baseline_sample_count": 100,
            "deviation_score": 0.9,
            "corroborating_signal_count": 4,
            "repeated_observations": 5,
        },
    )

    assert response.status_code == 200
    data = response.json()
    assert data["engine"] == "explainable-anomaly-scorer"
    assert data["status"] == "high_priority_review"
    assert data["anomaly_score"] == 0.95
    assert data["confidence"] == 1.0
    assert data["reasons"]
    assert data["limitations"]


def test_synthetic_ai_endpoint_withholds_unauthorized_source():
    response = client.post(
        "/api/v1/ai/analyze-synthetic",
        json={
            "scenario": "dns_resolver_change",
            "asset_id": "synthetic-host-03",
            "source_is_authorized": False,
            "trusted_baseline_available": True,
            "baseline_sample_count": 100,
            "deviation_score": 1.0,
        },
    )

    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "insufficient_data"
    assert data["anomaly_score"] == 0.0
    assert data["risk_level"] == "undetermined"


def test_synthetic_ai_endpoint_rejects_unknown_fields():
    response = client.post(
        "/api/v1/ai/analyze-synthetic",
        json={
            "scenario": "dns_resolver_change",
            "asset_id": "synthetic-host-03",
            "deviation_score": 0.5,
            "live_packet_capture": True,
        },
    )

    assert response.status_code == 422
