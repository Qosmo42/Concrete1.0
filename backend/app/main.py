"""MITMA LAB DZ API entry point."""
from dataclasses import asdict
from pathlib import Path

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles

from .ai_engine import AIAnalysisResult, SyntheticTelemetryWindow, analyze_synthetic_window
from .ai_evaluation import (
    evaluate_synthetic_dataset,
    evaluate_synthetic_dataset_by_scenario,
    evaluate_threshold_sweep,
)
from .ai_synthetic_dataset import build_synthetic_dataset
from .detection import analyze_synthetic_indicator
from .schemas import (
    Finding,
    ScenarioEvaluationReport,
    SyntheticEvaluationReport,
    SyntheticIndicator,
    ThresholdEvaluationReport,
)

app = FastAPI(
    title="MITMA LAB DZ",
    description=(
        "Defensive network-security research API. "
        "Analysis endpoints accept synthetic indicators only."
    ),
    version="0.5.0",
)


@app.get("/health", tags=["health"])
def health() -> dict[str, str]:
    return {"status": "ok", "service": "mitma-lab-dz"}


@app.post(
    "/api/v1/analysis/preview",
    response_model=Finding,
    tags=["defensive-analysis"],
)
def preview_analysis(event: SyntheticIndicator) -> Finding:
    """Analyze a synthetic indicator with transparent demonstration rules."""
    return analyze_synthetic_indicator(event)


@app.post(
    "/api/v1/ai/analyze-synthetic",
    response_model=AIAnalysisResult,
    tags=["experimental-ai"],
)
def analyze_synthetic_telemetry(event: SyntheticTelemetryWindow) -> AIAnalysisResult:
    """Return an explainable score for a synthetic feature window only."""
    return analyze_synthetic_window(event)


@app.get(
    "/api/v1/ai/research-model",
    tags=["experimental-ai"],
)
def research_model_card() -> dict[str, object]:
    """Describe the offline learned baseline without implying deployment readiness."""
    return {
        "model_id": "logistic-regression-metadata-baseline-v1",
        "status": "implemented_waiting_for_authorized_dataset",
        "algorithm": "deterministic logistic regression",
        "training_mode": "offline_only",
        "input_features": [
            "deviation_score",
            "corroborating_signal_count",
            "repeated_observations",
            "baseline_sample_count",
        ],
        "output": "research review score; not an attack probability",
        "training_data_requirement": (
            "locally supplied, explicitly authorized, independently reviewed "
            "CSV or JSONL metadata dataset"
        ),
        "dataset_gates": [
            "both confirmed classes",
            "no unreviewed or conflicting labels",
            "class imbalance no greater than 5:1",
            "environment and time-window isolated train/validation/holdout partitions",
        ],
        "model_artifact_bundled": False,
        "trained_on_authorized_field_data": False,
        "operationally_validated": False,
        "live_network_access": False,
        "packet_or_payload_inspection": False,
        "credential_collection": False,
        "automatic_countermeasures": False,
        "limitations": [
            "Synthetic fixtures and software tests do not establish field accuracy.",
            "Scores are review-priority signals, not calibrated probabilities.",
            "A low score does not prove that a network is safe.",
            "Human review and independent evaluation are required before any operational consideration.",
        ],
    }


@app.get(
    "/api/v1/ai/evaluation-synthetic",
    response_model=SyntheticEvaluationReport,
    tags=["experimental-ai"],
)
def synthetic_evaluation_report() -> SyntheticEvaluationReport:
    """Return reproducible evaluation metrics for built-in synthetic fixtures."""
    samples = build_synthetic_dataset(benign_count=50, anomalous_count=50)
    report = asdict(
        evaluate_synthetic_dataset(samples, review_threshold=0.35)
    )
    by_scenario = [
        ScenarioEvaluationReport(scenario=scenario, **asdict(metrics))
        for scenario, metrics in evaluate_synthetic_dataset_by_scenario(
            samples, review_threshold=0.35
        ).items()
    ]
    threshold_sweep = [
        ThresholdEvaluationReport(threshold=threshold, **asdict(metrics))
        for threshold, metrics in evaluate_threshold_sweep(samples).items()
    ]
    return SyntheticEvaluationReport(
        dataset="synthetic_only",
        review_threshold=0.35,
        by_scenario=by_scenario,
        threshold_sweep=threshold_sweep,
        **report,
    )


# The public dashboard consumes only the synthetic demonstration endpoints
# above. Administrator routes are intentionally not mounted here.
FRONTEND_DIR = Path(__file__).resolve().parents[2] / "frontend"
if FRONTEND_DIR.is_dir():
    app.mount(
        "/",
        StaticFiles(directory=FRONTEND_DIR, html=True),
        name="research-dashboard",
    )
