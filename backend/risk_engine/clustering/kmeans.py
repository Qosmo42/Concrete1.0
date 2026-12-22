"""Yearly K-means clustering (original configuration: sklearn KMeans, k=4, random_state=42, n_init=10)."""
from __future__ import annotations

from dataclasses import dataclass, field

import pandas as pd
from sklearn.cluster import KMeans

from .. import config
from . import features as ft


@dataclass
class WindowResult:
    name: str            # original window name, e.g. "2024"
    start: str           # inclusive
    end: str             # inclusive
    data_first: str      # first price date actually present
    data_last: str
    features: pd.DataFrame   # one row per stock, original units + "Cluster" (1..k, original label)
    centroids_scaled: pd.DataFrame
    partial: bool = False    # NEW: data ends before the window end (year to date)
    excluded: dict[str, str] = field(default_factory=dict)  # NEW: ticker -> reason, removed before clustering


def cluster_window(panel: pd.DataFrame, window: dict, k: int = config.K) -> WindowResult:
    prices = ft.window_prices(panel, window["start"], window["end"])
    feats = ft.window_features(prices)
    scaled = ft.minmax_1_10(feats)
    km = KMeans(n_clusters=k, random_state=config.KMEANS_RANDOM_STATE, n_init=config.KMEANS_N_INIT)
    labels = km.fit_predict(scaled)
    out = feats.copy()
    out["Cluster"] = labels + 1
    cents = pd.DataFrame(km.cluster_centers_, columns=scaled.columns, index=range(1, k + 1))
    return WindowResult(window["name"], window["start"], window["end"],
                        prices.index[0].strftime("%Y-%m-%d"), prices.index[-1].strftime("%Y-%m-%d"), out, cents,
                        partial=bool(window.get("partial", False)))


def cluster_stats(result: WindowResult) -> pd.DataFrame:
    """Per-cluster mean/min/max of each feature and member count (original ``create_report``)."""
    f = result.features
    agg = f.groupby("Cluster")[ft.FEATURES].agg(["mean", "min", "max"])
    agg.columns = [f"{a}|{b}" for a, b in agg.columns]
    agg["Stock_Count"] = f.groupby("Cluster").size()
    return agg
