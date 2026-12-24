"""End-to-end pipeline: load -> clean -> features -> train -> evaluate -> analyse.

Usable stand-alone (``python -m ml.pipeline "Online Retail.xlsx"``) or from Django.
"""
from __future__ import annotations

import json
import time
from dataclasses import dataclass, field
from pathlib import Path

import pandas as pd

from . import anomalies, config, customers, data, forecasting, products
from .metrics import clean_json


@dataclass
class PipelineOutput:
    sales: pd.DataFrame
    returns: pd.DataFrame
    report: dict
    daily: pd.DataFrame
    forecast: dict | None = None
    forecast_error: str | None = None
    rfm: pd.DataFrame | None = None
    segments: dict | None = None
    spend: dict | None = None
    spend_error: str | None = None
    spend_pred: pd.Series | None = None
    daily_anoms: pd.DataFrame | None = None
    invoice_anoms: pd.DataFrame | None = None
    product_table: pd.DataFrame | None = None
    basket: list = field(default_factory=list)
    returns_summary: dict = field(default_factory=dict)
    seconds: float = 0.0


def run(path: str | Path | None = None, raw: pd.DataFrame | None = None, model_dir: Path | None = None,
        horizon: int = 30, progress=lambda m: None) -> PipelineOutput:
    t0 = time.time()
    model_dir = Path(model_dir or config.MODEL_DIR)
    model_dir.mkdir(parents=True, exist_ok=True)

    progress("Loading dataset")
    if raw is None:
        raw = data.load_raw(path)
    else:
        raw = data.normalise_columns(raw)

    progress("Cleaning and validating data")
    sales, returns, report = data.clean(raw)
    daily = data.daily_series(sales)
    report["trading_days"] = int(len(daily))
    out = PipelineOutput(sales=sales, returns=returns, report=report, daily=daily)

    gross = float(sales["Revenue"].sum())
    ret = float(returns["Revenue"].sum())
    out.returns_summary = {
        "gross_revenue": gross, "returns_value": ret, "return_rate_pct": ret / gross * 100 if gross else 0.0,
        "return_lines": int(len(returns)),
        "daily": {str(k.date()): float(v) for k, v in returns.groupby(returns["InvoiceDate"].dt.normalize())["Revenue"].sum().items()},
    }

    progress("Forecasting models (Linear Regression, Random Forest, XGBoost, LSTM)")
    try:
        out.forecast = forecasting.run_forecasting(daily, model_dir, horizon=horizon, progress=progress)
    except Exception as exc:
        out.forecast_error = f"{exc.__class__.__name__}: {exc}"

    progress("Customer segmentation (RFM + K-Means)")
    try:
        t = customers.rfm_table(sales)
        t = customers.rfm_scores(t)
        t, seg_info = customers.kmeans_segments(t)
        out.rfm, out.segments = t, seg_info
    except Exception as exc:
        out.segments = {"error": f"{exc.__class__.__name__}: {exc}"}

    progress("Customer revenue prediction (next 90 days)")
    try:
        out.spend, out.spend_pred = customers.run_spend_model(sales, model_dir, progress=progress)
        if out.rfm is not None and out.spend_pred is not None and len(out.spend_pred):
            out.rfm["predicted_90d_spend"] = out.spend_pred.reindex(out.rfm.index)
    except Exception as exc:
        out.spend_error = f"{exc.__class__.__name__}: {exc}"

    progress("Anomaly detection")
    out.daily_anoms = anomalies.daily_anomalies(daily)
    out.invoice_anoms = anomalies.invoice_anomalies(sales)

    progress("Product analysis")
    out.product_table = products.product_summary(sales)
    out.basket = products.basket_pairs(sales)

    out.seconds = round(time.time() - t0, 1)
    progress("Pipeline finished")
    return out


def summary_json(out: PipelineOutput) -> dict:
    """Compact, human-readable summary written next to the models for transparency."""
    return clean_json({
        "cleaning": out.report,
        "forecast": None if not out.forecast else {k: v for k, v in out.forecast.items()
                                                   if k not in ("series", "predictions", "future", "importance")},
        "forecast_error": out.forecast_error,
        "segments": out.segments,
        "spend": None if not out.spend else {k: v for k, v in out.spend.items()
                                             if k not in ("test_scatter", "test_customer_ids", "importance")},
        "spend_error": out.spend_error,
        "seconds": out.seconds,
    })


if __name__ == "__main__":  # pragma: no cover
    import sys
    src = sys.argv[1] if len(sys.argv) > 1 else str(config.BASE_DIR / "data" / "Online Retail.xlsx")
    res = run(src, progress=lambda m: print(f"[pipeline] {m}"))
    p = config.ARTIFACT_DIR / "pipeline_summary.json"
    p.write_text(json.dumps(summary_json(res), indent=2))
    print("Wrote", p)
