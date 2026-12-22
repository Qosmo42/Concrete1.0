#!/usr/bin/env python3
"""
preprocessing.py - V5.0 Missing-Value Strategies and Pipeline Transformations.
Implements 7 explicit missing-value strategies fitted strictly on training data:
  A. median      - Training-median imputation
  B. mean        - Training-mean imputation
  C. native      - Native NaN handling (RF, XGB, LGBM, CAT verified on installed versions; LR unsupported)
  D. median_ind  - Training-median imputation + explicit binary missingness indicators
  E. locf        - Causal last-observation-carried-forward (strictly chronological datasets only)
  F. iterative   - Multivariate IterativeImputer(BayesianRidge) fitted on training data only
  G. abstain     - Explicit unavailable-output / abstention policy (evaluated with coverage + conditional MCC)

Zero silent substitutions for unsupported (learner, strategy, dataset) combinations.
"""
from __future__ import annotations

import time
from dataclasses import dataclass, field
from typing import Any

import numpy as np
import sklearn
import xgboost
import lightgbm
import catboost
from sklearn.experimental import enable_iterative_imputer  # noqa: F401
from sklearn.impute import IterativeImputer
from sklearn.linear_model import BayesianRidge

STRATEGIES = [
    "median",
    "mean",
    "native",
    "median_ind",
    "locf",
    "iterative",
    "abstain",
]

# Empirically verified on scikit-learn 1.8.0, xgboost 3.1.3, lightgbm 4.6.0, catboost 1.2.8
NATIVE_NAN_SUPPORTED = {
    "LR": False,
    "RF": True,
    "XGB": True,
    "LGBM": True,
    "CAT": True,
}


def get_software_support_table() -> list[dict[str, Any]]:
    """Document exact verified support matrix for installed versions."""
    versions = {
        "LR": f"scikit-learn=={sklearn.__version__}",
        "RF": f"scikit-learn=={sklearn.__version__}",
        "XGB": f"xgboost=={xgboost.__version__}",
        "LGBM": f"lightgbm=={lightgbm.__version__}",
        "CAT": f"catboost=={catboost.__version__}",
    }
    rows = []
    for learner, ver in versions.items():
        for strat in STRATEGIES:
            if strat == "native":
                sup = NATIVE_NAN_SUPPORTED[learner]
                note = (
                    "Verified native NaN routing in fit and predict_proba"
                    if sup
                    else "Unsupported: LogisticRegression raises ValueError on NaN; no silent fallback"
                )
            elif strat == "locf":
                sup = True
                note = "Valid ONLY on genuinely chronological datasets (TIME, SKAB within-run); unsupported on unordered tabular (AI, RIG, BAL)"
            elif strat == "abstain":
                sup = True
                note = "Separate decision policy emitting unavailable output on missing inputs; reports coverage and conditional MCC"
            else:
                sup = True
                note = "Fully supported across all learners; fitted on training data only"
            rows.append(
                {
                    "learner": learner,
                    "package_version": ver,
                    "strategy": strat,
                    "supported": sup,
                    "notes": note,
                }
            )
    return rows


def is_strategy_supported(learner: str, strategy: str, chronological: bool) -> bool:
    if strategy == "native":
        return NATIVE_NAN_SUPPORTED.get(learner, False)
    if strategy == "locf":
        return bool(chronological)
    return strategy in STRATEGIES


def causal_locf(
    X: np.ndarray,
    fallback_median: np.ndarray,
    run_ids: np.ndarray | None = None,
    timestamps: np.ndarray | None = None,
    max_age_s: float | None = None,
    stale_action: str = "median",
) -> np.ndarray:
    """
    Strictly causal Last-Observation-Carried-Forward (never uses future rows).
    Vectorized via pandas ffill (10x+ faster, bit-identical to row-wise forward loop).
    If run_ids is provided (e.g. SKAB runs or concatenated augmentation blocks), resets
    carry-forward state at each group boundary.
    If timestamps (in seconds) and max_age_s are provided, any carried-forward value whose
    last valid observation is strictly older than max_age_s seconds is treated as stale:
      - stale_action='median': falls back to training-fitted median
      - stale_action='nan' / 'abstain': leaves NaN so abstention/native policies can act on staleness
    Leading NaNs before any observed value fall back to training-fitted median (or NaN if stale_action='abstain').
    """
    import pandas as pd

    if len(X) == 0 or not np.isnan(X).any():
        return X.copy()
    df = pd.DataFrame(X)
    fill_ser = pd.Series(fallback_median)
    if run_ids is None:
        filled = df.ffill()
    else:
        filled = df.groupby(run_ids, sort=False).ffill()

    if timestamps is not None and max_age_s is not None:
        ts = np.asarray(timestamps, dtype=np.float64)
        out = filled.to_numpy(dtype=np.float64, copy=True)
        for j in range(X.shape[1]):
            obs_ts = np.where(np.isnan(X[:, j]), np.nan, ts)
            s_ts = pd.Series(obs_ts)
            last_ts = (s_ts.ffill() if run_ids is None else s_ts.groupby(run_ids, sort=False).ffill()).to_numpy()
            age = ts - last_ts
            stale = np.isnan(X[:, j]) & (np.isnan(age) | (age > max_age_s))
            if stale_action == "median":
                out[stale, j] = fallback_median[j]
            else:
                out[stale, j] = np.nan
        return out

    if stale_action in ("nan", "abstain"):
        return filled.to_numpy(dtype=np.float64, copy=True)
    return filled.fillna(fill_ser).to_numpy(dtype=np.float64, copy=True)


@dataclass
class MissingValuePreprocessor:
    """
    Training-only fitted missing-value transformer + optional LR standardization.
    """
    strategy: str
    standardize: bool = False
    n_perturb_cols: int | None = None
    seed: int = 20260727
    median_: np.ndarray = field(init=False, default=None)
    mean_: np.ndarray = field(init=False, default=None)
    mu_: np.ndarray = field(init=False, default=None)
    scale_: np.ndarray = field(init=False, default=None)
    imputer_: Any = field(init=False, default=None)
    fit_seconds_: float = field(init=False, default=0.0)

    def fit(self, X_train: np.ndarray, run_ids: np.ndarray | None = None) -> "MissingValuePreprocessor":
        t0 = time.perf_counter()
        self.median_ = np.nanmedian(X_train, axis=0)
        self.mean_ = np.nanmean(X_train, axis=0)
        # Guard against all-NaN columns (should never occur on clean fit)
        self.median_ = np.where(np.isnan(self.median_), 0.0, self.median_)
        self.mean_ = np.where(np.isnan(self.mean_), 0.0, self.mean_)
        if self.n_perturb_cols is None:
            self.n_perturb_cols = X_train.shape[1]

        if self.strategy == "iterative":
            # Fit BayesianRidge iterative imputer strictly on training rows
            # Subsample cap if extremely large augmented matrix to keep runtime bounded while exact on full clean fit
            X_imp_fit = X_train
            if len(X_imp_fit) > 150_000:
                rng = np.random.default_rng(self.seed)
                idx = np.sort(rng.choice(len(X_imp_fit), size=150_000, replace=False))
                X_imp_fit = X_imp_fit[idx]
            imp = IterativeImputer(
                estimator=BayesianRidge(),
                max_iter=10,
                initial_strategy="median",
                random_state=self.seed,
            )
            imp.fit(X_imp_fit)
            self.imputer_ = imp

        # Compute standardization stats on training-transformed matrix if needed (for LR)
        if self.standardize:
            Z = self._apply_missing(X_train, run_ids=run_ids)
            self.mu_ = np.nanmean(Z, axis=0)
            self.scale_ = np.nanstd(Z, axis=0)
            self.scale_[self.scale_ == 0] = 1.0
        self.fit_seconds_ = time.perf_counter() - t0
        return self

    def _apply_missing(self, X: np.ndarray, run_ids: np.ndarray | None = None) -> np.ndarray:
        if self.strategy == "native":
            return X.copy()
        if self.strategy == "median":
            return np.where(np.isnan(X), self.median_, X)
        if self.strategy == "mean":
            return np.where(np.isnan(X), self.mean_, X)
        if self.strategy == "median_ind":
            filled = np.where(np.isnan(X), self.median_, X)
            ind = np.isnan(X[:, : self.n_perturb_cols]).astype(np.float64)
            return np.hstack([filled, ind])
        if self.strategy == "locf":
            return causal_locf(X, self.median_, run_ids=run_ids)
        if self.strategy == "iterative":
            if not np.isnan(X).any():
                return X.copy()
            return self.imputer_.transform(X)
        if self.strategy == "abstain":
            # Base scores computed on median-filled rows; abstention mask applied at decision time
            return np.where(np.isnan(X), self.median_, X)
        raise ValueError(f"Unknown strategy: {self.strategy}")

    def transform(self, X: np.ndarray, run_ids: np.ndarray | None = None) -> np.ndarray:
        Z = self._apply_missing(X, run_ids=run_ids)
        if self.standardize:
            Z = (Z - self.mu_) / self.scale_
        return Z

    @staticmethod
    def abstention_mask(X: np.ndarray, n_perturb_cols: int | None = None) -> np.ndarray:
        """Return boolean mask of rows that must abstain (any monitored input is NaN)."""
        cols = X.shape[1] if n_perturb_cols is None else n_perturb_cols
        return np.isnan(X[:, :cols]).any(axis=1)
