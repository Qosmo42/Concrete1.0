#!/usr/bin/env python3
"""
prepare_skab.py - V5.0 Third Real Physical Industrial Sensor Dataset:
Skoltech Anomaly Benchmark (SKAB; Katser & Kozitsin, 2020; waico/SKAB; GPL-3.0).
8 measured physical sensors on a closed-loop water-circulation pump testbed (1 Hz)
across 34 independent physical fault-injection runs (16 valve1, 4 valve2, 14 other).
Downloads from pinned GitHub commit SHA and verifies SHA-256 of the assembled CSV.
"""
from __future__ import annotations

import hashlib
import io
import os
import urllib.request
import zipfile
from pathlib import Path

import numpy as np
import pandas as pd

V5_ROOT = Path(__file__).resolve().parents[2]
DATA_PROCESSED = V5_ROOT / "02_DATA" / "PROCESSED_DATA"
CACHE_DIR = Path(os.environ.get("V5_RAW_CACHE_DIR", str(V5_ROOT / "02_DATA" / "RAW_CACHE")))

# Pinned immutable GitHub commit SHA on waico/SKAB (verified 2026-12-21) & OS-independent LF (\\n) CSV SHA-256
SKAB_COMMIT = "b2c0d46c2971dcbfe71e26087b6d231998bb91c2"
SKAB_URL = f"https://github.com/waico/SKAB/archive/{SKAB_COMMIT}.zip"
SKAB_CSV_SHA256 = "0991580660e6f83ac3a992450952e8de662ccfa536438c5b1a4e6993a0ac7af4"

SKAB_SENSORS = [
    "Accelerometer1RMS",
    "Accelerometer2RMS",
    "Current",
    "Pressure",
    "Temperature",
    "Thermocouple",
    "Voltage",
    "Volume Flow RateRMS",
]


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def prepare_skab() -> Path:
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    DATA_PROCESSED.mkdir(parents=True, exist_ok=True)
    skab_zip = CACHE_DIR / f"skab_{SKAB_COMMIT[:12]}.zip"
    legacy_zip = CACHE_DIR / "skab_master.zip"
    if not skab_zip.exists() and legacy_zip.exists():
        skab_zip = legacy_zip
    if not skab_zip.exists():
        print(f"Downloading pinned waico/SKAB archive ({SKAB_COMMIT[:12]})...", flush=True)
        urllib.request.urlretrieve(SKAB_URL, skab_zip)

    rows = []
    run_id = 0
    with zipfile.ZipFile(skab_zip, "r") as zf:
        csv_names = sorted(
            n for n in zf.namelist()
            if n.endswith(".csv") and "/data/" in n and any(f"/{cat}/" in n for cat in ["valve1", "valve2", "other"])
        )
        for name in csv_names:
            parts = Path(name).parts
            cat = parts[-2]
            fname = parts[-1]
            df = pd.read_csv(io.BytesIO(zf.read(name)), sep=";", parse_dates=["datetime"])
            if not set(SKAB_SENSORS + ["anomaly"]).issubset(df.columns):
                continue
            df = df.sort_values("datetime").reset_index(drop=True)
            df["run_id"] = run_id
            df["fault_group"] = cat
            df["source_file"] = f"{cat}/{fname}"
            df["anomaly"] = df["anomaly"].astype(int)
            rows.append(df[["datetime", "run_id", "fault_group", "source_file", "anomaly"] + SKAB_SENSORS])
            run_id += 1

    out_df = pd.concat(rows, ignore_index=True)
    assert not out_df[SKAB_SENSORS + ["anomaly"]].isna().any().any(), "Unexpected NaNs in SKAB!"
    out_path = DATA_PROCESSED / "skab_v5.csv"
    out_df.to_csv(out_path, index=False, lineterminator="\n")
    got_sha = sha256_file(out_path)
    assert got_sha == SKAB_CSV_SHA256, f"SKAB assembled CSV SHA-256 mismatch: {got_sha} != {SKAB_CSV_SHA256}"
    print(
        f"Prepared SKAB ({SKAB_COMMIT[:12]}): {len(out_df)} rows across {out_df['run_id'].nunique()} independent runs, "
        f"{int(out_df['anomaly'].sum())} anomaly rows ({100*out_df['anomaly'].mean():.2f}%), "
        f"csv_sha256={got_sha[:16]}... (VERIFIED)",
        flush=True,
    )
    return out_path


if __name__ == "__main__":
    prepare_skab()
