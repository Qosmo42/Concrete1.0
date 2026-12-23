from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_synthetic_evaluation_endpoint_returns_bounded_metrics():
    response = client.get("/api/v1/ai/evaluation-synthetic")

    assert response.status_code == 200
    data = response.json()
    assert data["dataset"] == "synthetic_only"
    assert data["review_threshold"] == 0.35
    assert data["sample_count"] == 100
    assert len(data["by_scenario"]) == 10
    assert [row["threshold"] for row in data["threshold_sweep"]] == [0.2, 0.35, 0.45, 0.55, 0.65, 0.75]
    assert all(row["sample_count"] == 100 for row in data["threshold_sweep"])
    assert sum(item["sample_count"] for item in data["by_scenario"]) == 100
    assert {item["scenario"] for item in data["by_scenario"]} == {
        "arp_identity_change", "unexpected_dhcp_server", "dns_resolver_change",
        "unknown_wifi_access_point", "certificate_validation_failure",
        "llmnr_nbns_mdns_anomaly",
        "smb_relay_indicator",
        "bgp_route_anomaly",
        "unauthorized_traffic_exposure",
        "session_integrity_anomaly",
    }
    assert (
        data["true_positive"]
        + data["false_positive"]
        + data["true_negative"]
        + data["false_negative"]
    ) == 100
    for metric in ("accuracy", "precision", "recall", "specificity", "f1_score"):
        assert 0.0 <= data[metric] <= 1.0


def test_synthetic_evaluation_endpoint_is_reproducible():
    first = client.get("/api/v1/ai/evaluation-synthetic").json()
    second = client.get("/api/v1/ai/evaluation-synthetic").json()

    assert first == second


def test_evaluation_endpoint_publishes_strict_response_schema():
    schema = app.openapi()
    response_schema = schema["paths"]["/api/v1/ai/evaluation-synthetic"]["get"]["responses"]["200"]["content"]["application/json"]["schema"]

    assert response_schema["$ref"] == "#/components/schemas/SyntheticEvaluationReport"
    model_schema = schema["components"]["schemas"]["SyntheticEvaluationReport"]
    assert model_schema["additionalProperties"] is False
    assert set(model_schema["required"]) == {
        "dataset", "review_threshold", "sample_count", "true_positive",
        "false_positive", "true_negative", "false_negative", "accuracy",
        "precision", "recall", "specificity", "f1_score",
        "actual_positive_count", "actual_negative_count",
        "predicted_positive_count", "predicted_negative_count",
        "precision_defined", "recall_defined", "specificity_defined", "f1_defined",
        "by_scenario", "threshold_sweep",
    }



def test_per_scenario_metrics_reconcile_with_global_confusion_matrix():
    data = client.get("/api/v1/ai/evaluation-synthetic").json()
    for key in (
        "true_positive", "false_positive", "true_negative", "false_negative",
        "actual_positive_count", "actual_negative_count",
        "predicted_positive_count", "predicted_negative_count",
    ):
        assert sum(row[key] for row in data["by_scenario"]) == data[key]



def test_threshold_sweep_confusion_counts_reconcile():
    data = client.get("/api/v1/ai/evaluation-synthetic").json()
    for row in data["threshold_sweep"]:
        assert (
            row["true_positive"] + row["false_positive"]
            + row["true_negative"] + row["false_negative"]
        ) == row["sample_count"]



def test_nested_evaluation_schemas_are_strict_and_linked():
    schema = app.openapi()["components"]["schemas"]
    report = schema["SyntheticEvaluationReport"]["properties"]
    assert report["by_scenario"]["items"]["$ref"] == (
        "#/components/schemas/ScenarioEvaluationReport"
    )
    assert report["threshold_sweep"]["items"]["$ref"] == (
        "#/components/schemas/ThresholdEvaluationReport"
    )
    for name in ("ScenarioEvaluationReport", "ThresholdEvaluationReport"):
        assert schema[name]["additionalProperties"] is False
