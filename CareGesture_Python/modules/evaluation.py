"""Standalone evaluation report exporter (JSON + CSV) for CareGesture Python."""

import csv
import json
from pathlib import Path
import joblib

from config import MODEL_PATH, BASE_DIR


def export_evaluation_report(model_path: Path = MODEL_PATH, out_dir: Path = BASE_DIR / "reports") -> None:
    if not model_path.exists():
        raise FileNotFoundError(
            f"No trained model found at {model_path}. Run `python -m modules.model_training` first."
        )
    out_dir.mkdir(parents=True, exist_ok=True)
    bundle = joblib.load(model_path)
    meta = bundle.get("metadata", {})

    json_path = out_dir / "evaluation_report.json"
    json_path.write_text(json.dumps(meta, indent=2), encoding="utf-8")

    csv_path = out_dir / "evaluation_summary.csv"
    models = meta.get("models", {})
    with csv_path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.writer(f)
        writer.writerow([
            "model", "feature_set", "split_used", "accuracy", "macro_precision",
            "macro_recall", "macro_f1", "false_alerts", "missed_requests",
            "wrong_requests", "rejected_count", "prediction_latency_ms",
        ])
        for name, m in models.items():
            writer.writerow([
                name, meta.get("feature_set"), meta.get("split_used"),
                m.get("accuracy"), m.get("macro_precision"), m.get("macro_recall"),
                m.get("macro_f1"), m.get("false_alerts"), m.get("missed_requests"),
                m.get("wrong_requests"), m.get("rejected_count"), m.get("prediction_latency_ms"),
            ])

    print(f"Saved evaluation reports to {out_dir}")


if __name__ == "__main__":
    export_evaluation_report()
