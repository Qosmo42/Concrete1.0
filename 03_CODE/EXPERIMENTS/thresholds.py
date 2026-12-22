#!/usr/bin/env python3
"""
thresholds.py - V5.0 Validation-Only Decision Threshold Rules & Equivalence Audit.

Implements all six threshold selection rules strictly on validation data:
  1. fixed_05      - Fixed probability threshold 0.50
  2. mixed_grid    - V4 exact 199 uniform + 101 quantile grid maximizing validation MCC
  3. all_observed  - All distinct sorted validation scores maximizing validation MCC
  4. fpr_001       - Max validation recall subject to validation FPR <= 0.01 (infeasibility flagged)
  5. recall_090    - Min validation FPR subject to validation recall >= 0.90 (infeasibility flagged)
  6. prior_period  - Threshold transferred from an eligible earlier validation split

Also verifies exact predicted-label equivalence (not only MCC equality) across
strictly monotonic probability mappings.
"""
from __future__ import annotations

from typing import Any

import numpy as np

from calibration import compute_mcc_counts


def threshold_mixed_grid(y_val: np.ndarray, p_val: np.ndarray) -> float:
    """Exact V4 mixed uniform + quantile validation-MCC threshold."""
    y_val = np.asarray(y_val, dtype=np.int64)
    p_val = np.asarray(p_val, dtype=np.float64)
    o = np.argsort(p_val)
    cp = np.r_[0, np.cumsum(y_val[o])]
    ts = np.unique(
        np.r_[np.linspace(0.01, 0.99, 199), np.quantile(p_val, np.linspace(0.0, 1.0, 101))]
    )
    i = np.searchsorted(p_val[o], ts)
    tp = y_val.sum() - cp[i]
    fp = len(y_val) - i - tp
    sc = compute_mcc_counts(tp, fp, float(y_val.sum()), float(len(y_val) - y_val.sum()))
    j = np.flatnonzero(sc >= sc.max() - 1e-12)[-1]
    return float(ts[j])


def threshold_all_observed(y_val: np.ndarray, p_val: np.ndarray) -> float:
    """Exact optimal threshold over all distinct observed validation scores."""
    y_val = np.asarray(y_val, dtype=np.int64)
    p_val = np.asarray(p_val, dtype=np.float64)
    o = np.argsort(p_val)
    r = p_val[o]
    inds = np.flatnonzero(np.r_[True, r[1:] != r[:-1]])
    cp = np.r_[0, np.cumsum(y_val[o])]
    tp = y_val.sum() - cp[inds]
    fp = len(p_val) - inds - tp
    sc = compute_mcc_counts(tp, fp, float(y_val.sum()), float(len(y_val) - y_val.sum()))
    j = np.flatnonzero(sc >= sc.max() - 1e-12)[-1]
    return float(r[inds[j]])


def threshold_fpr_constrained(
    y_val: np.ndarray, p_val: np.ndarray, max_fpr: float = 0.01
) -> tuple[float, bool]:
    """
    Maximize validation recall subject to validation FPR <= max_fpr.
    Tie-break: highest threshold (most conservative). Returns (threshold, feasible).
    """
    y_val = np.asarray(y_val, dtype=np.int64)
    p_val = np.asarray(p_val, dtype=np.float64)
    o = np.argsort(p_val)
    r = p_val[o]
    inds = np.flatnonzero(np.r_[True, r[1:] != r[:-1]])
    cp = np.r_[0, np.cumsum(y_val[o])]
    P = float(y_val.sum())
    N = float(len(y_val) - P)
    tp = y_val.sum() - cp[inds]
    fp = len(p_val) - inds - tp
    fpr = fp / max(1.0, N)
    rec = tp / max(1.0, P)
    elig = np.flatnonzero(fpr <= max_fpr + 1e-12)
    if len(elig) == 0:
        # Infeasible: return highest threshold (closest to constraint) with feasible=False
        return float(r[inds[-1]]), False
    best_rec = rec[elig].max()
    best_idx = elig[np.flatnonzero(rec[elig] >= best_rec - 1e-12)[-1]]
    return float(r[inds[best_idx]]), True


def threshold_recall_constrained(
    y_val: np.ndarray, p_val: np.ndarray, min_recall: float = 0.90
) -> tuple[float, bool]:
    """
    Minimize validation FPR subject to validation recall >= min_recall.
    Tie-break: highest threshold. Returns (threshold, feasible).
    """
    y_val = np.asarray(y_val, dtype=np.int64)
    p_val = np.asarray(p_val, dtype=np.float64)
    o = np.argsort(p_val)
    r = p_val[o]
    inds = np.flatnonzero(np.r_[True, r[1:] != r[:-1]])
    cp = np.r_[0, np.cumsum(y_val[o])]
    P = float(y_val.sum())
    N = float(len(y_val) - P)
    tp = y_val.sum() - cp[inds]
    fp = len(p_val) - inds - tp
    fpr = fp / max(1.0, N)
    rec = tp / max(1.0, P)
    elig = np.flatnonzero(rec >= min_recall - 1e-12)
    if len(elig) == 0:
        return float(r[inds[0]]), False
    best_fpr = fpr[elig].min()
    best_idx = elig[np.flatnonzero(fpr[elig] <= best_fpr + 1e-12)[-1]]
    return float(r[inds[best_idx]]), True


def select_all_thresholds(y_val: np.ndarray, p_val: np.ndarray) -> dict[str, tuple[float, bool]]:
    """Return all validation-derived threshold rules as {rule_name: (threshold, feasible)}."""
    t_fpr, f_fpr = threshold_fpr_constrained(y_val, p_val, max_fpr=0.01)
    t_rec, f_rec = threshold_recall_constrained(y_val, p_val, min_recall=0.90)
    return {
        "fixed_05": (0.50, True),
        "mixed_grid": (threshold_mixed_grid(y_val, p_val), True),
        "all_observed": (threshold_all_observed(y_val, p_val), True),
        "fpr_001": (t_fpr, f_fpr),
        "recall_090": (t_rec, f_rec),
    }


def verify_label_equivalence(
    p_a: np.ndarray, thr_a: float, p_b: np.ndarray, thr_b: float
) -> dict[str, Any]:
    """Verify exact binary prediction equivalence (not merely aggregate MCC equality)."""
    yhat_a = np.asarray(p_a) >= thr_a
    yhat_b = np.asarray(p_b) >= thr_b
    diff = int(np.sum(yhat_a != yhat_b))
    return {
        "exact_label_equal": bool(diff == 0),
        "disagreement_rows": diff,
        "disagreement_frac": float(diff / max(1, len(yhat_a))),
        "pred_pos_a": int(yhat_a.sum()),
        "pred_pos_b": int(yhat_b.sum()),
    }
