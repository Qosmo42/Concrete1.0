#!/usr/bin/env python3
"""
prepare.py - V5.0 Data Preparation, Provenance & SHA-256 Verification
Downloads/caches unfiltered UCI MetroPT-3 (1,516,948 rows) and UCI Hydraulic Systems (2,205 cycles),
verifies pinned SHA-256 digests, builds extended hydraulic dataset (144-group, 48-group non-target,
stability flag), and verifies AI4I 2020 and balanced MetroPT-3 row mapping.
"""
from __future__ import annotations

import hashlib
import os
import shutil
import time
import zipfile
from pathlib import Path

import numpy as np
import pandas as pd
import requests

V5_ROOT = Path(__file__).resolve().parents[2]
DATA_PROCESSED = V5_ROOT / "02_DATA" / "PROCESSED_DATA"
CACHE_DIR = Path(
    os.environ.get(
        "V5_RAW_CACHE_DIR",
        str(V5_ROOT / "02_DATA" / "RAW_CACHE"),
    )
)
SEED = 20260727

METRO_SHA256 = "db30ccb4ea402e3c8bf2c99db06e288d4f2a772f6928f9dbe26a920d69793e24"
HYD_SHA256 = "24128aad2ee45eea7e6b63ebbd9992cdf25d0483a2cebefbfc13bc69079af1f2"
AI4I_SHA256 = "dc6630cd9b1f0f853922fad78a1b6436570d3f1ec863f1dd5c4340ac56bc8a8e"
BAL_LEGACY_V4_SHA256 = "4ee519a4bb19d7bdc65ea5987dd3b5e7182fb7844ec6237c10266324715dffc2"
BAL_CANONICAL_LF_SHA256 = "87c04d26b93a9bf1ef1c530470fecce63a58a8acd1d3b46f5a85c74734248ed7"

EVENTS = [
    ("F1", pd.Timestamp("2020-04-18 00:00:00"), pd.Timestamp("2020-04-18 23:59:00")),
    ("F2", pd.Timestamp("2020-05-29 23:30:00"), pd.Timestamp("2020-05-30 06:00:00")),
    ("F3", pd.Timestamp("2020-06-05 10:00:00"), pd.Timestamp("2020-06-07 14:30:00")),
    ("F4", pd.Timestamp("2020-07-15 14:30:00"), pd.Timestamp("2020-07-15 19:00:00")),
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

AI_NUM = [
    "Air temperature [K]",
    "Process temperature [K]",
    "Rotational speed [rpm]",
    "Torque [Nm]",
    "Tool wear [min]",
]
AI_CAT_COLS = ["Type_H", "Type_L", "Type_M"]
AI_ALL_COLS = AI_NUM + AI_CAT_COLS

HYD_COLS = [
    "PS1", "PS2", "PS3", "PS4", "PS5", "PS6",
    "EPS1", "FS1", "FS2", "TS1", "TS2", "TS3", "TS4", "VS1",
]
HYD_UNITS = {
    "PS1": "bar", "PS2": "bar", "PS3": "bar", "PS4": "bar", "PS5": "bar", "PS6": "bar",
    "EPS1": "W", "FS1": "L/min", "FS2": "L/min",
    "TS1": "deg C", "TS2": "deg C", "TS3": "deg C", "TS4": "deg C", "VS1": "mm/s",
}


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def download_file(url: str, dst: Path, expected_sha256: str | None = None, retries: int = 3) -> None:
    if dst.exists():
        if expected_sha256 is None or sha256_file(dst) == expected_sha256:
            return
        dst.unlink()
    part = dst.with_suffix(dst.suffix + ".part")
    for attempt in range(1, retries + 1):
        try:
            with requests.get(url, stream=True, timeout=(30, 60)) as r:
                r.raise_for_status()
                with part.open("wb") as f:
                    for chunk in r.iter_content(chunk_size=1 << 20):
                        if chunk:
                            f.write(chunk)
            if expected_sha256 is not None:
                got = sha256_file(part)
                if got != expected_sha256:
                    part.unlink(missing_ok=True)
                    raise ValueError(f"SHA-256 mismatch on {url}: {got} != {expected_sha256}")
            part.replace(dst)
            return
        except Exception as exc:
            part.unlink(missing_ok=True)
            if attempt == retries:
                raise
            print(f"Retry {attempt}/{retries} for {url} after error: {exc}", flush=True)
            time.sleep(2 * attempt)


def ensure_processed_base_files() -> None:
    """Verify immutable AI4I CSV and locate optional metropt_clean.csv (reconstructed from raw UCI + derivative_rows.txt if absent)."""
    DATA_PROCESSED.mkdir(parents=True, exist_ok=True)
    proj_data = V5_ROOT.parent / "02_DATA"
    # AI4I 2020 must exist (bundled in archive or copied from parent workspace)
    ai_dst = DATA_PROCESSED / "ai4i2020.csv"
    if not ai_dst.exists() and (proj_data / "ai4i2020.csv").exists():
        shutil.copy2(proj_data / "ai4i2020.csv", ai_dst)
    assert ai_dst.exists(), f"Missing required base CSV: {ai_dst}"
    assert sha256_file(ai_dst) == AI4I_SHA256, f"SHA-256 mismatch on {ai_dst}"

    # metropt_clean.csv: reconstructed deterministically with a single canonical LF schema
    # (columns ["timestamp", "status"] + METRO_COLS, lineterminator="\n") from UCI source + derivative_rows.txt.
    # Accepts either the canonical LF reconstruction hash or the legacy V4.1 parent-workspace file hash.
    bal_dst = DATA_PROCESSED / "metropt_clean.csv"
    if bal_dst.exists():
        got_bal = sha256_file(bal_dst)
        assert got_bal in (BAL_CANONICAL_LF_SHA256, BAL_LEGACY_V4_SHA256), (
            f"SHA-256 mismatch on {bal_dst}: got {got_bal}"
        )
    else:
        assert (DATA_PROCESSED / "derivative_rows.txt").exists(), (
            f"Neither {bal_dst} nor {DATA_PROCESSED / 'derivative_rows.txt'} found; cannot reconstruct BAL subset."
        )


def prepare_metropt() -> Path:
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    raw_csv = CACHE_DIR / "MetroPT3(AirCompressor).csv"
    if not raw_csv.exists():
        tmp_zip = CACHE_DIR / "metropt3_download.zip"
        print("Downloading UCI MetroPT-3 archive...", flush=True)
        download_file(
            "https://archive.ics.uci.edu/static/public/791/metropt+3+dataset.zip",
            tmp_zip,
        )
        with zipfile.ZipFile(tmp_zip) as zf, zf.open(raw_csv.name) as src, raw_csv.open("wb") as dst:
            shutil.copyfileobj(src, dst)
        tmp_zip.unlink()

    got = sha256_file(raw_csv)
    assert got == METRO_SHA256, f"MetroPT-3 SHA-256 mismatch: {got}"

    pkl_path = CACHE_DIR / "metropt_source.pkl"
    if not pkl_path.exists():
        m = pd.read_csv(raw_csv, parse_dates=["timestamp"])
        assert len(m) == 1516948
        assert m.timestamp.is_monotonic_increasing and m.timestamp.is_unique
        assert not m.isna().any().any()
        m["status"] = 0
        for _, a, b in EVENTS:
            m.loc[m.timestamp.between(a, b), "status"] = 1
        assert int(m["status"].sum()) == 29954

        # Reconstruct OR verify balanced derivative (59,445 rows) against exact UCI timestamps and values
        bal_path = DATA_PROCESSED / "metropt_clean.csv"
        row_ids_path = DATA_PROCESSED / "derivative_rows.txt"
        if bal_path.exists():
            d = pd.read_csv(bal_path, parse_dates=["timestamp"])
            z = m.set_index("timestamp").loc[d["timestamp"]]
            assert np.allclose(z[METRO_COLS].values, d[METRO_COLS].values, rtol=1e-10, atol=1e-10)
            assert np.array_equal(z["status"].values, d["status"].values)
            row_ids = m.set_index("timestamp").index.get_indexer(d["timestamp"])
            np.savetxt(row_ids_path, row_ids, fmt="%d")
        else:
            assert row_ids_path.exists(), f"Missing {row_ids_path} needed to reconstruct metropt_clean.csv"
            row_ids = np.loadtxt(row_ids_path, dtype=np.int64)
            assert len(row_ids) == 59445, f"Expected 59,445 derivative indices, got {len(row_ids)}"
            d = m[["timestamp", "status"] + METRO_COLS].iloc[row_ids].copy()
            d.to_csv(bal_path, index=False, lineterminator="\n")
            assert len(d) == 59445 and int(d["status"].sum()) == 29607, "Reconstructed BAL row/positive count mismatch"
            assert sha256_file(bal_path) == BAL_CANONICAL_LF_SHA256, f"Canonical BAL SHA-256 mismatch: {sha256_file(bal_path)}"
            print(f"Reconstructed {bal_path.name} deterministically from UCI source + derivative_rows.txt ({len(d)} rows, LF SHA-256 verified).", flush=True)

        m[["timestamp", "status"] + METRO_COLS].to_pickle(pkl_path)
        print(f"Prepared MetroPT-3: {len(m)} rows, {int(m['status'].sum())} positives, {len(d)} derivative rows verified.", flush=True)
    else:
        # Ensure metropt_clean.csv is also reconstructed cleanly with identical canonical LF schema when pkl cache exists
        bal_path = DATA_PROCESSED / "metropt_clean.csv"
        row_ids_path = DATA_PROCESSED / "derivative_rows.txt"
        if not bal_path.exists():
            assert row_ids_path.exists(), f"Missing {row_ids_path} needed to reconstruct metropt_clean.csv"
            m = pd.read_pickle(pkl_path)
            row_ids = np.loadtxt(row_ids_path, dtype=np.int64)
            assert len(row_ids) == 59445, f"Expected 59,445 derivative indices, got {len(row_ids)}"
            d = m[["timestamp", "status"] + METRO_COLS].iloc[row_ids].copy()
            d.to_csv(bal_path, index=False, lineterminator="\n")
            assert len(d) == 59445 and int(d["status"].sum()) == 29607, "Reconstructed BAL row/positive count mismatch"
            assert sha256_file(bal_path) == BAL_CANONICAL_LF_SHA256, f"Canonical BAL SHA-256 mismatch: {sha256_file(bal_path)}"
            print(f"Reconstructed {bal_path.name} deterministically from cached UCI pickle + derivative_rows.txt ({len(d)} rows, LF SHA-256 verified).", flush=True)
    return pkl_path


def prepare_hydraulic() -> Path:
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    hyd_zip = CACHE_DIR / "hyd.zip"
    if not hyd_zip.exists() or sha256_file(hyd_zip) != HYD_SHA256:
        print("Downloading UCI Hydraulic Systems archive (447)...", flush=True)
        download_file(
            "https://archive.ics.uci.edu/static/public/447/condition+monitoring+of+hydraulic+systems.zip",
            hyd_zip,
            expected_sha256=HYD_SHA256,
        )
    got = sha256_file(hyd_zip)
    assert got == HYD_SHA256, f"Hydraulic ZIP SHA-256 mismatch: {got}"

    with zipfile.ZipFile(hyd_zip) as zf:
        profile = np.loadtxt(zf.open("profile.txt"), dtype=int)
        assert profile.shape == (2205, 5), f"Unexpected profile shape: {profile.shape}"
        # profile columns: [0]=Cooler, [1]=Valve, [2]=Internal pump leakage (target), [3]=Accumulator, [4]=Stable flag (0=stable, 1=not yet stable)
        _, g144 = np.unique(profile[:, :4], axis=0, return_inverse=True)
        _, g48 = np.unique(profile[:, [0, 1, 3]], axis=0, return_inverse=True)
        assert len(np.unique(g144)) == 144, f"Expected 144 groups, got {len(np.unique(g144))}"
        assert len(np.unique(g48)) == 48, f"Expected 48 non-target groups, got {len(np.unique(g48))}"

        df = pd.DataFrame({
            "group": g144,
            "group_48": g48,
            "cooler": profile[:, 0],
            "valve": profile[:, 1],
            "pump_level": profile[:, 2],
            "accumulator": profile[:, 3],
            "stable_flag": profile[:, 4],  # 0 = stable, 1 = transition / unstable
            "leak": (profile[:, 2] > 0).astype(int),
        })
        for ch in HYD_COLS:
            with zf.open(f"{ch}.txt") as f_ch:
                arr = pd.read_csv(f_ch, sep="\t", header=None, engine="c", dtype=np.float64).to_numpy()
            exp_len = 6000 if ch.startswith(("PS", "EPS")) else (600 if ch.startswith("FS") else 60)
            assert arr.shape == (len(profile), exp_len), f"{ch}: got {arr.shape}"
            df[ch] = arr.mean(axis=1)

    assert len(df) == 2205 and int(df["leak"].sum()) == 984 and not df.isna().any().any()
    # Preserve V4 compatible rig.csv (group, leak + 14 sensors) AND extended rig_v5.csv with OS-independent LF line endings
    df[["group", "leak"] + HYD_COLS].to_csv(DATA_PROCESSED / "rig.csv", index=False, lineterminator="\n")
    df.to_csv(DATA_PROCESSED / "rig_v5.csv", index=False, lineterminator="\n")
    print(
        f"Prepared Hydraulic Rig: {len(df)} cycles, {int(df['leak'].sum())} positives, "
        f"144 joint groups, 48 non-target groups, stable={int((df['stable_flag']==0).sum())}, transition={int((df['stable_flag']==1).sum())}.",
        flush=True,
    )
    return DATA_PROCESSED / "rig_v5.csv"


def main() -> None:
    ensure_processed_base_files()
    prepare_metropt()
    prepare_hydraulic()
    print("V5 Data Preparation COMPLETE.", flush=True)


if __name__ == "__main__":
    main()
