"""Synthetic data generator for paper-only system (enhanced v214)."""
import pandas as pd
import numpy as np

def generate_synthetic_data(n: int = 200, asset_class: str = "major") -> pd.DataFrame:
    np.random.seed(42 + hash(asset_class) % 1000)
    dates = pd.date_range("2024-01-01", periods=n, freq="h")
    vol_scale = {
        "stable": 0.001,
        "major": 0.015,
        "mid_alt": 0.025,
        "defi": 0.03,
        "high_vol": 0.045,
        "meme": 0.06,
        "perp": 0.02,
        "layer1": 0.02,
        "layer2": 0.028,
        "options_proxy": 0.035,
        "yield": 0.012,
        "small_alt": 0.04,
        "large_alt": 0.022,
        "ai": 0.032,
        "modular": 0.026,
        "rwa": 0.018,
    }.get(asset_class, 0.02)
    returns = np.random.normal(0, vol_scale, n)
    if asset_class in ("major", "layer1", "perp"):
        returns += 0.0002
    if n > 100:
        returns[100:] *= 1.25 if asset_class in ("high_vol", "meme") else 1.05
    price = 100 * np.exp(np.cumsum(returns))
    open_p = np.roll(price, 1)
    open_p[0] = price[0]
    high = np.maximum(price, open_p) * (1 + np.abs(np.random.normal(0, vol_scale * 0.4, n)))
    low = np.minimum(price, open_p) * (1 - np.abs(np.random.normal(0, vol_scale * 0.4, n)))
    base_vol = np.random.lognormal(10, 1.3 if asset_class in ("meme", "high_vol") else 1.0, n)
    spike_mask = np.random.rand(n) < 0.08
    volume = base_vol * (1 + spike_mask * np.random.uniform(2, 8, n))
    df = pd.DataFrame({
        "timestamp": dates,
        "open": open_p,
        "high": high,
        "low": low,
        "close": price,
        "volume": volume
    })
    if asset_class == "perp":
        funding = np.random.normal(0, 0.0005, n).cumsum() * 0.1
        df["funding_proxy"] = funding
    return df
