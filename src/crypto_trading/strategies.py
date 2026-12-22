"""Multi-factor adaptive strategies per asset class (enhanced v214 with PPO & Volume Osc)."""
import pandas as pd
import numpy as np
from typing import List, Dict, Any

def _sma(series: pd.Series, window: int) -> pd.Series:
    return series.rolling(window, min_periods=1).mean()

def _ema(series: pd.Series, span: int) -> pd.Series:
    return series.ewm(span=span, adjust=False).mean()

def _rsi(series: pd.Series, period: int = 14) -> pd.Series:
    delta = series.diff()
    gain = delta.where(delta > 0, 0).rolling(period).mean()
    loss = (-delta.where(delta < 0, 0)).rolling(period).mean()
    rs = gain / loss.replace(0, np.nan)
    return 100 - (100 / (1 + rs))

def _macd_hist(series: pd.Series, fast: int = 12, slow: int = 26, signal: int = 9) -> pd.Series:
    ema_fast = _ema(series, fast)
    ema_slow = _ema(series, slow)
    macd = ema_fast - ema_slow
    return macd - _ema(macd, signal)

def _bb_pctb(series: pd.Series, window: int = 20, num_std: float = 2.0) -> pd.Series:
    ma = _sma(series, window)
    std = series.rolling(window).std()
    upper = ma + num_std * std
    lower = ma - num_std * std
    return (series - lower) / (upper - lower).replace(0, np.nan)

def _stoch(high: pd.Series, low: pd.Series, close: pd.Series, k: int = 14, d: int = 3) -> pd.Series:
    lowest_low = low.rolling(k).min()
    highest_high = high.rolling(k).max()
    k_line = 100 * (close - lowest_low) / (highest_high - lowest_low).replace(0, np.nan)
    return k_line.rolling(d).mean()

def _atr(high: pd.Series, low: pd.Series, close: pd.Series, period: int = 14) -> pd.Series:
    tr = pd.concat([high - low, (high - close.shift()).abs(), (low - close.shift()).abs()], axis=1).max(axis=1)
    return tr.rolling(period).mean()

def _adx(high: pd.Series, low: pd.Series, close: pd.Series, period: int = 14) -> pd.Series:
    plus_dm = high.diff().where(lambda x: x > 0, 0)
    minus_dm = (-low.diff()).where(lambda x: x > 0, 0)
    tr = _atr(high, low, close, 1)
    plus_di = 100 * (_ema(plus_dm, period) / tr.replace(0, np.nan))
    minus_di = 100 * (_ema(minus_dm, period) / tr.replace(0, np.nan))
    dx = 100 * (plus_di - minus_di).abs() / (plus_di + minus_di).replace(0, np.nan)
    return _ema(dx, period)

def _trix(series: pd.Series, period: int = 15) -> pd.Series:
    ema1 = _ema(series, period)
    ema2 = _ema(ema1, period)
    ema3 = _ema(ema2, period)
    return ema3.pct_change() * 100

def _pvt(close: pd.Series, volume: pd.Series) -> pd.Series:
    return (volume * close.pct_change()).cumsum()

def _stc(close: pd.Series, cycle: int = 10, fast: int = 23, slow: int = 50) -> pd.Series:
    # Schaff Trend Cycle proxy
    macd = _ema(close, fast) - _ema(close, slow)
    stoch_macd = 100 * (macd - macd.rolling(cycle).min()) / (macd.rolling(cycle).max() - macd.rolling(cycle).min()).replace(0, np.nan)
    return _ema(_ema(stoch_macd, cycle // 2), cycle // 2)

def _kvo(high: pd.Series, low: pd.Series, close: pd.Series, volume: pd.Series, fast: int = 34, slow: int = 55) -> pd.Series:
    # Klinger Volume Oscillator proxy
    dm = high - low
    trend = np.where(close > close.shift(1), 1, -1)
    cm = pd.Series(trend * dm, index=close.index).cumsum()
    vf = volume * (2 * (cm / dm.replace(0, np.nan) - 1)) * trend
    return _ema(vf, fast) - _ema(vf, slow)

def _ppo(close: pd.Series, fast: int = 12, slow: int = 26) -> pd.Series:
    """Percentage Price Oscillator proxy."""
    ema_fast = _ema(close, fast)
    ema_slow = _ema(close, slow)
    return 100 * (ema_fast - ema_slow) / ema_slow.replace(0, np.nan)

def _volume_osc(volume: pd.Series, fast: int = 5, slow: int = 10) -> pd.Series:
    """Volume Oscillator proxy."""
    fast_ma = _sma(volume, fast)
    slow_ma = _sma(volume, slow)
    return 100 * (fast_ma - slow_ma) / slow_ma.replace(0, np.nan)

def generate_signals(df: pd.DataFrame, asset_class: str = "major") -> List[Dict[str, Any]]:
    if len(df) < 50:
        return []
    close = df["close"]
    high = df["high"]
    low = df["low"]
    volume = df["volume"]

    # Core indicators
    rsi = _rsi(close)
    macd_h = _macd_hist(close)
    bb_pct = _bb_pctb(close)
    stoch = _stoch(high, low, close)
    atr = _atr(high, low, close)
    adx = _adx(high, low, close)
    trix = _trix(close)
    pvt = _pvt(close, volume)
    stc = _stc(close)
    kvo = _kvo(high, low, close, volume)
    ppo = _ppo(close)
    vol_osc = _volume_osc(volume)

    # Multi-horizon
    horizons = [5, 10, 20, 50, 100, 200]
    trend_scores = []
    for h in horizons:
        sma = _sma(close, h)
        ema = _ema(close, h)
        trend_scores.append((close.iloc[-1] > sma.iloc[-1]) + (close.iloc[-1] > ema.iloc[-1]))
    multi_horizon = np.mean(trend_scores) / 2.0

    # Regime
    vol = close.pct_change().std() * np.sqrt(24)
    regime = "trending" if adx.iloc[-1] > 25 else "high_vol" if vol > 0.04 else "ranging"

    # Asset class weights (simplified adaptive)
    base_weights = {
        "trend": 0.25, "momentum": 0.2, "volume": 0.15, "mean_rev": 0.15, "vol": 0.1, "new": 0.15
    }
    if asset_class in ("major", "perp", "layer1", "layer2"):
        base_weights["trend"] += 0.1
        base_weights["new"] += 0.05
    elif asset_class in ("high_vol", "meme", "ai"):
        base_weights["momentum"] += 0.1
        base_weights["volume"] += 0.05
    elif asset_class == "stable":
        base_weights["mean_rev"] += 0.15

    # Composite score
    score = 0.0
    score += base_weights["trend"] * (multi_horizon * 2 - 1)
    score += base_weights["momentum"] * ((rsi.iloc[-1] - 50) / 50)
    score += base_weights["volume"] * np.tanh(kvo.iloc[-1] / (volume.mean() + 1e-8) + vol_osc.iloc[-1] / 50)
    score += base_weights["mean_rev"] * (0.5 - bb_pct.iloc[-1])
    score += base_weights["vol"] * (-atr.iloc[-1] / close.iloc[-1] * 10)
    score += base_weights["new"] * (np.tanh(stc.iloc[-1] / 50) + np.tanh(trix.iloc[-1] * 10) + np.tanh(pvt.iloc[-1] / 1e6) + np.tanh(ppo.iloc[-1] / 2)) / 4

    score = np.tanh(score)

    # Anomaly dampening
    if abs(stc.iloc[-1]) > 80 or abs(kvo.iloc[-1]) > volume.std() * 3 or abs(ppo.iloc[-1]) > 5 or abs(vol_osc.iloc[-1]) > 50:
        score *= 0.7

    signal = "hold"
    if score > 0.25:
        signal = "buy"
    elif score < -0.25:
        signal = "sell"

    return [{
        "timestamp": df["timestamp"].iloc[-1].isoformat() if "timestamp" in df.columns else "",
        "asset_class": asset_class,
        "signal": signal,
        "score": float(score),
        "regime": regime,
        "rsi": float(rsi.iloc[-1]),
        "stc": float(stc.iloc[-1]),
        "kvo": float(kvo.iloc[-1]),
        "ppo": float(ppo.iloc[-1]),
        "vol_osc": float(vol_osc.iloc[-1]),
        "version": "214-enhanced"
    }]
