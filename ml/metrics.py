"""Evaluation metrics (regression + forecasting)."""
from __future__ import annotations

import numpy as np


def regression_metrics(y_true, y_pred, y_train=None) -> dict:
    """MAE, RMSE, R2 plus scale-free forecasting metrics.

    * MAPE / sMAPE   – percentage errors (MAPE ignores zero actuals)
    * MASE           – MAE scaled by the in-sample one-step naive MAE of the
                       *training* series (<1 means better than naive)
    * Bias           – mean(pred - actual); positive = over-forecasting
    """
    y_true = np.asarray(y_true, dtype=float)
    y_pred = np.asarray(y_pred, dtype=float)
    err = y_pred - y_true
    mae = float(np.mean(np.abs(err)))
    rmse = float(np.sqrt(np.mean(err ** 2)))
    ss_res = float(np.sum(err ** 2))
    ss_tot = float(np.sum((y_true - y_true.mean()) ** 2))
    r2 = float(1 - ss_res / ss_tot) if ss_tot > 0 else float("nan")
    nz = y_true != 0
    mape = float(np.mean(np.abs(err[nz] / y_true[nz])) * 100) if nz.any() else float("nan")
    denom = (np.abs(y_true) + np.abs(y_pred))
    smape = float(np.mean(np.where(denom == 0, 0, 2 * np.abs(err) / np.where(denom == 0, 1, denom))) * 100)
    out = {"MAE": mae, "RMSE": rmse, "R2": r2, "MAPE": mape, "sMAPE": smape,
           "Bias": float(np.mean(err)), "n": int(len(y_true))}
    if y_train is not None and len(y_train) > 1:
        yt = np.asarray(y_train, dtype=float)
        scale = float(np.mean(np.abs(np.diff(yt))))
        out["MASE"] = float(mae / scale) if scale > 0 else float("nan")
    return out


def clean_json(obj):
    """Make nested metric dicts JSON-safe (NaN/inf -> None, numpy -> python)."""
    if isinstance(obj, dict):
        return {str(k): clean_json(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [clean_json(v) for v in obj]
    if isinstance(obj, np.ndarray):
        return clean_json(obj.tolist())
    if isinstance(obj, (np.integer,)):
        return int(obj)
    if isinstance(obj, (np.floating, float)):
        f = float(obj)
        return f if np.isfinite(f) else None
    if isinstance(obj, (np.bool_,)):
        return bool(obj)
    return obj
