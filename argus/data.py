"""Build the training dataset by replaying the simulated world through the feature engine.

    python -m argus.data --days 75 --warmup 10
"""
from __future__ import annotations

import argparse
import time
from pathlib import Path

import pandas as pd

from .features import CATEGORICAL, FEATURES, FeatureEngine
from .simulator import DAY, SimConfig, World

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
RAW_COLS = ["txn_id", "ts", "customer_id", "channel", "amount", "category", "merchant_id", "payee_id",
            "device_id", "ip_country", "is_fraud", "fraud_type", "label_delay_hours"]


def to_frame(rows: list[dict]) -> pd.DataFrame:
    df = pd.DataFrame(rows)
    for col, cats in CATEGORICAL.items():
        if col in df:
            df[col] = pd.Categorical(df[col], categories=cats)
    return df


def build(days: int = 75, warmup: int = 10, seed: int = 7, n_customers: int = 6000) -> pd.DataFrame:
    world = World(SimConfig(seed=seed, n_customers=n_customers))
    fe = FeatureEngine()
    rows, t0 = [], time.time()
    for i, txn in enumerate(world.stream(0.0, days * DAY)):
        feats = fe.process(txn)
        if txn["ts"] >= warmup * DAY:          # drop cold-start days: histories are still empty
            feats.update({k: txn[k] for k in RAW_COLS})
            rows.append(feats)
        if i and i % 200_000 == 0:
            print(f"  {i:,} txns replayed ({time.time() - t0:.0f}s)")
    df = to_frame(rows)
    df["day"] = (df["ts"] // DAY).astype(int)
    return df[FEATURES + [c for c in RAW_COLS if c not in FEATURES] + ["day"]]


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--days", type=int, default=75)
    ap.add_argument("--warmup", type=int, default=10)
    ap.add_argument("--customers", type=int, default=6000)
    ap.add_argument("--seed", type=int, default=7)
    a = ap.parse_args()
    DATA.mkdir(exist_ok=True)
    df = build(a.days, a.warmup, a.seed, a.customers)
    out = DATA / "transactions.parquet"
    df.to_parquet(out, index=False)
    print(f"saved {len(df):,} rows -> {out}")
    print(f"fraud rate {df.is_fraud.mean():.3%}")
    print(df.groupby("fraud_type", dropna=True).size())
