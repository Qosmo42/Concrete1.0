#!/usr/bin/env python3
"""
calibration.py - V5.0 Probability Calibration, Ranking Safeguards,
and Comprehensive Classification / Reliability Diagnostics.

Separates:
  - Raw model scores
  - Platt scaling (C=1000.0)
  - Regularized Platt scaling (C=1.0)
  - Isotonic regression
  - Monotonicity safeguard (slope <= 0 -> fallback to raw), explicitly documented as
    motivated by the legacy non-chronological F3 diagnostic.

Computes Brier score, Murphy reliability/resolution/uncertainty decomposition + binning residual,
ECE (configurable bins: 10, 15, 20), Adaptive ECE, calibration slope & intercept,
ROC-AUC, Average Precision, Recall, Precision, FPR, MCC, Balanced Accuracy, and
reliability-diagram bin tables with sample counts + class-conditional diagnostics.
"""
from __future__ import annotations

from typing import Any, Callable

import numpy as np
from scipy.special import expit, logit
from sklearn.isotonic import IsotonicRegression
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score, roc_auc_score


def compute_mcc_counts(tp: np.ndarray | float, fp: np.ndarray | float, P: float, N: float) -> np.ndarray | float:
    """Exact Matthews Correlation Coefficient with safe zero-denominator handling (returns 0.0 for constant predictions)."""
    d = np.sqrt((tp + fp) * (P + N - tp - fp) * float(P) * float(N))
    return (tp * N - fp * P) / np.where(d > 0, d, 1.0)


def fit_calibration_maps(
    raw_cal: np.ndarray,
    y_cal: np.ndarray,
) -> tuple[dict[str, Callable[[np.ndarray], np.ndarray]], dict[str, tuple[float | None, float | None]], str]:
    """
    Fit probability calibration maps strictly on calibration split (raw_cal, y_cal).
    Returns:
      funs: dict mapping method -> callable(raw_scores -> calibrated_probs)
      params: dict mapping method -> (slope, intercept)
      primary_method: 'platt' if platt slope > 0 else 'raw' (monotonicity safeguard)
    """
    def safe_logit(p: np.ndarray) -> np.ndarray:
        return logit(np.clip(p, 1e-6, 1.0 - 1e-6))

    funs: dict[str, Callable[[np.ndarray], np.ndarray]] = {"raw": lambda p: np.asarray(p, dtype=np.float64)}
    params: dict[str, tuple[float | None, float | None]] = {"raw": (1.0, 0.0), "iso": (None, None)}

    z_cal = safe_logit(raw_cal)[:, None]
    for key, C in [("platt", 1000.0), ("regular", 1.0)]:
        lr = LogisticRegression(C=C, max_iter=1000).fit(z_cal, y_cal)
        w = float(lr.coef_[0, 0])
        b = float(lr.intercept_[0])
        funs[key] = lambda p, w=w, b=b: expit(w * safe_logit(p) + b)
        params[key] = (w, b)

    iso = IsotonicRegression(y_min=1e-6, y_max=1.0 - 1e-6, out_of_bounds="clip").fit(raw_cal, y_cal)
    funs["iso"] = lambda p, iso=iso: np.asarray(iso.predict(p), dtype=np.float64)

    # Safeguard against rank inversion (slope <= 0 -> fall back to raw)
    primary = "platt" if (params["platt"][0] is not None and params["platt"][0] > 0.0) else "raw"
    return funs, params, primary


def _bin_decomposition(y: np.ndarray, p: np.ndarray, bin_idx: np.ndarray, n_bins: int) -> tuple[float, float, float, list[dict[str, Any]]]:
    n = len(y)
    P = float(y.sum())
    base_rate = P / max(1, n)
    counts = np.bincount(bin_idx, minlength=n_bins)
    sum_y = np.bincount(bin_idx, weights=y, minlength=n_bins)
    sum_p = np.bincount(bin_idx, weights=p, minlength=n_bins)

    ece = 0.0
    rel = 0.0
    res = 0.0
    bin_rows = []
    for k in range(n_bins):
        cnt = int(counts[k])
        if cnt > 0:
            w = cnt / n
            obs = float(sum_y[k] / cnt)
            avg = float(sum_p[k] / cnt)
            ece += w * abs(obs - avg)
            rel += w * ((obs - avg) ** 2)
            res += w * ((obs - base_rate) ** 2)
            bin_rows.append(
                {
                    "bin": k,
                    "count": cnt,
                    "weight": w,
                    "mean_pred": avg,
                    "obs_rate": obs,
                    "abs_gap": abs(obs - avg),
                }
            )
        else:
            bin_rows.append(
                {
                    "bin": k,
                    "count": 0,
                    "weight": 0.0,
                    "mean_pred": np.nan,
                    "obs_rate": np.nan,
                    "abs_gap": np.nan,
                }
            )
    return float(ece), float(rel), float(res), bin_rows


def fit_recalibration_slope_intercept(y: np.ndarray, p: np.ndarray) -> tuple[float, float]:
    """Cox logistic calibration slope & intercept on evaluation split (diagnostic only)."""
    if len(np.unique(y)) < 2 or np.std(p) < 1e-12:
        return np.nan, np.nan
    z = logit(np.clip(p, 1e-6, 1.0 - 1e-6))[:, None]
    try:
        lr = LogisticRegression(C=1e6, max_iter=1000).fit(z, y)
        return float(lr.coef_[0, 0]), float(lr.intercept_[0])
    except Exception:
        return np.nan, np.nan


def compute_metrics(
    y: np.ndarray,
    p: np.ndarray,
    thr: float,
    detail: bool = False,
    n_bins: int = 10,
    with_cal_slope: bool = False,
) -> dict[str, Any]:
    """Compute exact V4-compatible + V5-extended metrics."""
    y = np.asarray(y, dtype=np.int64)
    p = np.asarray(p, dtype=np.float64)
    n = len(y)
    pos_pred = p >= thr
    P = float(y.sum())
    N = float(n) - P
    tp = float(y[pos_pred].sum())
    fp = float(pos_pred.sum()) - tp
    tn = N - fp
    fn = P - tp

    bs = float(np.mean((y - p) ** 2))
    unc = float((P * N) / (n ** 2)) if n > 0 else np.nan

    fixed_bins = np.minimum((p * n_bins).astype(int), n_bins - 1)
    ece, rel, res, _ = _bin_decomposition(y, p, fixed_bins, n_bins)

    q_edges = np.unique(np.quantile(p, np.linspace(0.0, 1.0, n_bins + 1)))[1:-1]
    ad_bins = np.searchsorted(q_edges, p, side="right")
    adaptive_ece, _, _, _ = _bin_decomposition(y, p, ad_bins, len(q_edges) + 1)

    recall = tp / P if P > 0 else np.nan
    specificity = tn / N if N > 0 else np.nan
    fpr = fp / N if N > 0 else np.nan
    precision = tp / max(1.0, tp + fp)
    f1 = (2.0 * tp) / max(1.0, P + tp + fp)
    bal_acc = 0.5 * (recall + specificity) if (P > 0 and N > 0) else np.nan
    mcc_val = float(compute_mcc_counts(tp, fp, P, N)) if (P > 0 and N > 0) else 0.0

    out: dict[str, Any] = {
        "mcc": mcc_val,
        "f1": float(f1),
        "precision": float(precision),
        "recall": float(recall),
        "fpr": float(fpr),
        "balanced_accuracy": float(bal_acc),
        "brier": bs,
        "ece": ece,
        "adaptive_ece": adaptive_ece,
        "rel": rel,
        "res": res,
        "unc": unc,
        "residual": float(bs - (rel - res + unc)),
        "tp": int(tp),
        "fp": int(fp),
        "tn": int(tn),
        "fn": int(fn),
        "pred_pos": int(tp + fp),
        "constant_pred": int((tp + fp == 0) or (tp + fp == n)),
    }
    if detail:
        if len(np.unique(y)) == 2:
            out["auc"] = float(roc_auc_score(y, p))
            out["ap"] = float(average_precision_score(y, p))
        else:
            out["auc"] = np.nan
            out["ap"] = np.nan
        # Class-conditional probability diagnostics
        pos_mask = y == 1
        neg_mask = y == 0
        out["mean_p_pos"] = float(p[pos_mask].mean()) if pos_mask.any() else np.nan
        out["mean_p_neg"] = float(p[neg_mask].mean()) if neg_mask.any() else np.nan
        out["brier_pos"] = float(np.mean((1.0 - p[pos_mask]) ** 2)) if pos_mask.any() else np.nan
        out["brier_neg"] = float(np.mean((0.0 - p[neg_mask]) ** 2)) if neg_mask.any() else np.nan
    if with_cal_slope:
        slope, intercept = fit_recalibration_slope_intercept(y, p)
        out["eval_cal_slope"] = slope
        out["eval_cal_intercept"] = intercept
    return out


def compute_reliability_table(
    y: np.ndarray,
    p: np.ndarray,
    n_bins: int = 10,
    adaptive: bool = False,
) -> list[dict[str, Any]]:
    y = np.asarray(y, dtype=np.int64)
    p = np.asarray(p, dtype=np.float64)
    if adaptive:
        q_edges = np.unique(np.quantile(p, np.linspace(0.0, 1.0, n_bins + 1)))[1:-1]
        bins = np.searchsorted(q_edges, p, side="right")
        _, _, _, rows = _bin_decomposition(y, p, bins, len(q_edges) + 1)
    else:
        bins = np.minimum((p * n_bins).astype(int), n_bins - 1)
        _, _, _, rows = _bin_decomposition(y, p, bins, n_bins)
    return rows


def compute_abstention_metrics(
    y: np.ndarray,
    p: np.ndarray,
    thr: float,
    abstain_mask: np.ndarray,
) -> dict[str, Any]:
    """
    Evaluate an explicit abstention policy: rows with abstain_mask==True emit NO prediction.
    Reports coverage, abstention_rate, abstained_positives_frac, and conditional MCC on covered rows.
    """
    y = np.asarray(y, dtype=np.int64)
    p = np.asarray(p, dtype=np.float64)
    abstain_mask = np.asarray(abstain_mask, dtype=bool)
    n = len(y)
    cov_mask = ~abstain_mask
    n_cov = int(cov_mask.sum())
    n_abs = int(abstain_mask.sum())
    P_total = int(y.sum())
    P_abs = int(y[abstain_mask].sum()) if n_abs > 0 else 0
    out = {
        "n_total": n,
        "n_covered": n_cov,
        "n_abstained": n_abs,
        "coverage": float(n_cov / max(1, n)),
        "abstention_rate": float(n_abs / max(1, n)),
        "abstained_pos_count": P_abs,
        "abstained_pos_frac": float(P_abs / max(1, P_total)),
    }
    if n_cov > 0 and len(np.unique(y[cov_mask])) == 2:
        cm = compute_metrics(y[cov_mask], p[cov_mask], thr, detail=False)
        out["cond_mcc"] = cm["mcc"]
        out["cond_recall"] = cm["recall"]
        out["cond_fpr"] = cm["fpr"]
        out["cond_brier"] = cm["brier"]
    else:
        out["cond_mcc"] = np.nan
        out["cond_recall"] = np.nan
        out["cond_fpr"] = np.nan
        out["cond_brier"] = np.nan
    return out
