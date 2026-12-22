#!/usr/bin/env python3
"""
v5_core.py - Shared constants, deterministic seeding, dataset loaders,
four-role partitioning, model factories, and experiment status logging.
"""
from __future__ import annotations

import csv
import datetime as dt
import hashlib
import os
import sys
import warnings
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import StratifiedGroupKFold, StratifiedKFold, train_test_split
from sklearn.tree import DecisionTreeClassifier
from xgboost import XGBClassifier
from lightgbm import LGBMClassifier
from catboost import CatBoostClassifier

warnings.filterwarnings("ignore", message="X does not have valid feature names")

V5_ROOT = Path(__file__).resolve().parents[2]
CODE_ROOT = V5_ROOT / "03_CODE"
DATA_PROCESSED = V5_ROOT / "02_DATA" / "PROCESSED_DATA"
CACHE_DIR = Path(
    os.environ.get("V5_RAW_CACHE_DIR", str(V5_ROOT / "02_DATA" / "RAW_CACHE"))
)
RESULTS_ROOT = V5_ROOT / "04_RESULTS"
FIGURES_ROOT = V5_ROOT / "05_FIGURES"
STATUS_CSV = V5_ROOT / "00_CURRENT_STATE" / "V5_EXPERIMENT_STATUS.csv"

SEED = 20260727
MODELS = ["LR", "RF", "XGB", "LGBM", "CAT"]

# 10 deterministic training seeds for EXP-07 (index 0 matches V4 canonical seed)
MULTI_TRAIN_SEEDS = [
    20260727,
    20260728,
    20260729,
    20260730,
    20260731,
    20260801,
    20260802,
    20260803,
    20260804,
    20260805,
]

EVENTS = [
    (pd.Timestamp("2020-04-18 00:00:00"), pd.Timestamp("2020-04-18 23:59:00")),
    (pd.Timestamp("2020-05-29 23:30:00"), pd.Timestamp("2020-05-30 06:00:00")),
    (pd.Timestamp("2020-06-05 10:00:00"), pd.Timestamp("2020-06-07 14:30:00")),
    (pd.Timestamp("2020-07-15 14:30:00"), pd.Timestamp("2020-07-15 19:00:00")),
]

METRO_ANALOG = [
    "TP2",
    "TP3",
    "H1",
    "DV_pressure",
    "Reservoirs",
    "Oil_temperature",
    "Motor_current",
]
METRO_DIGITAL = [
    "COMP",
    "DV_eletric",
    "Towers",
    "MPG",
    "Pressure_switch",
    "Oil_level",
    "Caudal_impulses",
]
METRO_COLS = METRO_ANALOG + METRO_DIGITAL

METRO_UNITS = {
    "TP2": "bar",
    "TP3": "bar",
    "H1": "bar",
    "DV_pressure": "bar",
    "Reservoirs": "bar",
    "Oil_temperature": "deg C",
    "Motor_current": "A",
}

HYD_COLS = [
    "PS1", "PS2", "PS3", "PS4", "PS5", "PS6",
    "EPS1", "FS1", "FS2", "TS1", "TS2", "TS3", "TS4", "VS1",
]
HYD_UNITS = {
    "PS1": "bar", "PS2": "bar", "PS3": "bar", "PS4": "bar", "PS5": "bar", "PS6": "bar",
    "EPS1": "W", "FS1": "L/min", "FS2": "L/min",
    "TS1": "deg C", "TS2": "deg C", "TS3": "deg C", "TS4": "deg C", "VS1": "mm/s",
}

AI_NUM = [
    "Air temperature [K]",
    "Process temperature [K]",
    "Rotational speed [rpm]",
    "Torque [Nm]",
    "Tool wear [min]",
]
AI_CAT = ["Type_H", "Type_L", "Type_M"]
AI_ALL_COLS = AI_NUM + AI_CAT

SKAB_COLS = [
    "Accelerometer1RMS",
    "Accelerometer2RMS",
    "Current",
    "Pressure",
    "Temperature",
    "Thermocouple",
    "Voltage",
    "Volume Flow RateRMS",
]
SKAB_UNITS = {
    "Accelerometer1RMS": "g",
    "Accelerometer2RMS": "g",
    "Current": "A",
    "Pressure": "bar",
    "Temperature": "deg C",
    "Thermocouple": "deg C",
    "Voltage": "V",
    "Volume Flow RateRMS": "L/min",
}


def v4_seed(*args: Any) -> int:
    """Exact V4 SHA-256 seed function for byte-compatible V4 reference reproduction."""
    return int.from_bytes(
        hashlib.sha256("|".join(map(str, ("V4", SEED, *args))).encode()).digest()[:4],
        "big",
    )


def v5_seed(*args: Any) -> int:
    """Deterministic V5 SHA-256 seed function for new V5 experiments."""
    return int.from_bytes(
        hashlib.sha256("|".join(map(str, ("V5", SEED, *args))).encode()).digest()[:4],
        "big",
    )


def ts_to_sec(x: pd.Timestamp) -> int:
    return int(x.to_datetime64().astype("datetime64[s]").astype(np.int64))


def sec_to_stamp(s: int | np.integer) -> str:
    return str(np.datetime64(int(s), "s"))


def load_dataset(name: str) -> dict[str, Any]:
    """
    Load dataset cleanly with explicit metadata:
    returns dict(X, y, t, cols, n_analog, n_perturb_cols, groups, run_ids, meta_df, chronological).
    """
    if name in ("RIG", "RIG48"):
        df = pd.read_csv(DATA_PROCESSED / "rig_v5.csv")
        grp_col = "group" if name == "RIG" else "group_48"
        return {
            "X": df[HYD_COLS].to_numpy(dtype=np.float64),
            "y": df["leak"].to_numpy(dtype=np.int64),
            "t": None,
            "cols": list(HYD_COLS),
            "n_analog": 14,
            "n_perturb_cols": 14,
            "groups": df[grp_col].to_numpy(dtype=np.int64),
            "run_ids": None,
            "meta_df": df,
            "chronological": False,
        }
    if name == "AI":
        a = pd.read_csv(DATA_PROCESSED / "ai4i2020.csv")
        dummies = pd.get_dummies(a["Type"], prefix="Type", dtype=float)
        for c in AI_CAT:
            if c not in dummies.columns:
                dummies[c] = 0.0
        dummies = dummies[AI_CAT]
        X = np.c_[a[AI_NUM].to_numpy(dtype=np.float64), dummies.to_numpy(dtype=np.float64)]
        return {
            "X": X,
            "y": a["Machine failure"].to_numpy(dtype=np.int64),
            "t": None,
            "cols": list(AI_ALL_COLS),
            "n_analog": 5,
            "n_perturb_cols": 5,  # Perturbations leave Type indicators intact (exact V4 parity)
            "groups": None,
            "run_ids": None,
            "meta_df": a,
            "chronological": False,
        }
    if name == "SKAB":
        df = pd.read_csv(DATA_PROCESSED / "skab_v5.csv", parse_dates=["datetime"])
        # Sort deterministically by (run_id, datetime)
        df = df.sort_values(["run_id", "datetime"], kind="mergesort").reset_index(drop=True)
        t = df["datetime"].to_numpy(dtype="datetime64[s]").astype(np.int64)
        return {
            "X": df[SKAB_COLS].to_numpy(dtype=np.float64),
            "y": df["anomaly"].to_numpy(dtype=np.int64),
            "t": t,
            "cols": list(SKAB_COLS),
            "n_analog": 8,
            "n_perturb_cols": 8,
            "groups": df["run_id"].to_numpy(dtype=np.int64),
            "run_ids": df["run_id"].to_numpy(dtype=np.int64),
            "meta_df": df,
            "chronological": True,
        }
    if name in ("TIME", "BAL"):
        pkl_path = CACHE_DIR / "metropt_source.pkl"
        assert pkl_path.exists(), f"Missing {pkl_path}; run prepare.py first."
        m = pd.read_pickle(pkl_path)
        if name == "BAL":
            ids = np.loadtxt(DATA_PROCESSED / "derivative_rows.txt", dtype=int)
            m = m.iloc[ids].reset_index(drop=True)
        t = m["timestamp"].to_numpy(dtype="datetime64[s]").astype(np.int64)
        return {
            "X": m[METRO_COLS].to_numpy(dtype=np.float64),
            "y": m["status"].to_numpy(dtype=np.int64),
            "t": t,
            "cols": list(METRO_COLS),
            "n_analog": 7,
            "n_perturb_cols": 14,
            "groups": None,
            "run_ids": None,
            "meta_df": None,
            "chronological": (name == "TIME"),
        }
    raise ValueError(f"Unknown dataset: {name}")


def get_roles(name: str, fold: int, data: dict[str, Any]) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """
    Return strictly disjoint (fit, cal, val, test) index arrays.
    Preserves exact V4 splits for TIME, BAL, AI, RIG, and implements clean grouped
    splits for RIG48 (48 non-target groups) and SKAB (34 independent physical runs).
    """
    y = data["y"]
    t = data["t"]
    if name in ("RIG", "RIG48"):
        group = data["groups"]
        bin_id = np.zeros(len(y), dtype=int)
        for j, (_, idx) in enumerate(
            StratifiedGroupKFold(10, shuffle=True, random_state=SEED).split(y, y, group)
        ):
            bin_id[idx] = j
        shift = (bin_id - 2 * (fold - 1)) % 10
        fit, cal, val, test = [
            np.flatnonzero(q) for q in [shift >= 4, shift == 2, shift == 3, shift <= 1]
        ]
        # Strict group disjointness check
        gsets = [set(np.unique(group[k])) for k in (fit, cal, val, test)]
        assert sum(len(s) for s in gsets) == len(np.unique(group)), "Group leakage detected!"
    elif name == "SKAB":
        # 34 independent physical runs partitioned into 10 disjoint run bins stratified by fault_group
        df = data["meta_df"]
        runs = df.groupby("run_id", as_index=False).agg(fg=("fault_group", "first"))
        fg_codes = pd.Categorical(runs["fg"]).codes
        run_bin = np.zeros(len(runs), dtype=int)
        for j, (_, r_idx) in enumerate(
            StratifiedKFold(10, shuffle=True, random_state=SEED).split(runs["run_id"], fg_codes)
        ):
            run_bin[r_idx] = j
        bin_map = dict(zip(runs["run_id"].to_numpy(), run_bin))
        row_bins = np.array([bin_map[r] for r in data["run_ids"]], dtype=int)
        shift = (row_bins - 2 * (fold - 1)) % 10
        fit, cal, val, test = [
            np.flatnonzero(q) for q in [shift >= 4, shift == 2, shift == 3, shift <= 1]
        ]
        gsets = [set(np.unique(data["run_ids"][k])) for k in (fit, cal, val, test)]
        assert sum(len(s) for s in gsets) == len(np.unique(data["run_ids"])), "SKAB run leakage!"
    elif name == "TIME":
        a, b = map(ts_to_sec, EVENTS[fold - 3])
        mid = (a + b) // 2
        va, vb = map(ts_to_sec, EVENTS[fold - 2])
        ta, tb = map(ts_to_sec, EVENTS[fold - 1])
        fit = np.flatnonzero(t < mid - 3600)[::10]
        cal = np.flatnonzero(
            (t >= mid + 3600) & (t <= min(b + 3 * 86400, va - 5 * 86400 - 3600))
        )
        val = np.flatnonzero((t >= va - 5 * 86400) & (t <= vb))
        test = np.flatnonzero((t >= ta - 5 * 86400) & (t <= tb))
        assert (
            t[fit].max()
            < t[cal].min()
            < t[cal].max()
            < t[val].min()
            < t[val].max()
            < t[test].min()
        ), "Chronological ordering violation!"
    elif name in ("BAL", "AI"):
        tv, test = list(
            StratifiedKFold(5, shuffle=True, random_state=SEED).split(y, y)
        )[fold - 1]
        fit, rest = train_test_split(
            tv, test_size=0.25, stratify=y[tv], random_state=SEED + fold
        )
        cal, val = train_test_split(
            rest, test_size=0.5, stratify=y[rest], random_state=SEED + 100 + fold
        )
        if t is not None:
            test = test[np.argsort(t[test])]
    else:
        raise ValueError(f"Unsupported role split: {name}")

    sets = (fit, cal, val, test)
    assert len(np.unique(np.concatenate(sets))) == sum(map(len, sets)), "Row overlap!"
    assert all(len(np.unique(y[k])) == 2 for k in sets), f"Single-class role in {name}_{fold}!"
    return sets


def make_model(model_name: str, y_fit: np.ndarray, random_seed: int = SEED) -> Any:
    """Exact V4 model hyperparameters with configurable training seed."""
    pw = float((y_fit == 0).sum() / max(1, int(y_fit.sum())))
    if model_name == "LR":
        return LogisticRegression(
            C=1.0, max_iter=3000, class_weight="balanced", random_state=random_seed
        )
    if model_name == "RF":
        return RandomForestClassifier(
            n_estimators=250,
            min_samples_leaf=2,
            max_features="sqrt",
            class_weight="balanced_subsample",
            n_jobs=1,
            random_state=random_seed,
        )
    if model_name == "XGB":
        return XGBClassifier(
            n_estimators=250,
            max_depth=4,
            learning_rate=0.05,
            subsample=0.9,
            colsample_bytree=0.9,
            min_child_weight=1,
            reg_lambda=1.0,
            scale_pos_weight=pw,
            n_jobs=1,
            random_state=random_seed,
            eval_metric="logloss",
            tree_method="hist",
        )
    if model_name == "LGBM":
        return LGBMClassifier(
            n_estimators=250,
            num_leaves=31,
            learning_rate=0.05,
            max_depth=-1,
            class_weight="balanced",
            n_jobs=1,
            random_state=random_seed,
            verbosity=-1,
            force_col_wise=True,
        )
    if model_name == "CAT":
        return CatBoostClassifier(
            iterations=250,
            depth=6,
            learning_rate=0.05,
            loss_function="Logloss",
            auto_class_weights="Balanced",
            verbose=False,
            random_seed=random_seed,
            thread_count=1,
            allow_writing_files=False,
        )
    if model_name == "STUMP":
        return DecisionTreeClassifier(
            max_depth=1, class_weight="balanced", random_state=random_seed
        )
    if model_name == "SHALLOW_TREE":
        return DecisionTreeClassifier(
            max_depth=3, min_samples_leaf=10, class_weight="balanced", random_state=random_seed
        )
    raise ValueError(f"Unknown model: {model_name}")


def predict_proba_positive(model_name: str, clf: Any, X: np.ndarray) -> np.ndarray:
    if model_name == "CAT":
        return clf.predict_proba(X, thread_count=1)[:, 1].astype(np.float64)
    return clf.predict_proba(X)[:, 1].astype(np.float64)


def log_experiment_status(
    exp_id: str,
    configuration: str,
    train_seed: str | int,
    perturb_seed: str | int,
    start_time: str,
    end_time: str,
    runtime_sec: float,
    exit_status: str,
    output_path: str,
    verification_status: str,
) -> None:
    """Append a verified run entry to V5_EXPERIMENT_STATUS.csv."""
    STATUS_CSV.parent.mkdir(parents=True, exist_ok=True)
    header = [
        "Experiment_ID",
        "Configuration",
        "Training_Seed",
        "Perturbation_Seed",
        "Start_Time",
        "End_Time",
        "Runtime_Sec",
        "Exit_Status",
        "Output_Path",
        "Verification_Status",
    ]
    write_header = not STATUS_CSV.exists() or STATUS_CSV.stat().st_size == 0
    with STATUS_CSV.open("a", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        if write_header:
            w.writerow(header)
        w.writerow([
            exp_id,
            configuration,
            train_seed,
            perturb_seed,
            start_time,
            end_time,
            f"{runtime_sec:.2f}",
            exit_status,
            output_path,
            verification_status,
        ])


def utc_now_iso() -> str:
    return dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
