"""
strategies/indicators.py — Technical indicators for forex trading.

All functions operate on lists of Candle objects and return lists
aligned to the input length, with None for bars before the indicator
has enough history. Pure functions, no state.
"""

from __future__ import annotations

import math
from typing import List, Optional

from data.base import Candle


def close_prices(data: List[Candle]) -> List[float]:
    return [c.close for c in data]


def EMA(data: List[Candle], period: int = 9) -> List[Optional[float]]:
    """Exponential Moving Average."""
    out: List[Optional[float]] = [None] * len(data)
    if len(data) < period:
        return out
    k = 2.0 / (period + 1)
    ema = sum(data[i].close for i in range(period)) / period
    out[period - 1] = ema
    for i in range(period, len(data)):
        ema = data[i].close * k + ema * (1 - k)
        out[i] = ema
    return out


def RSI(data: List[Candle], period: int = 14) -> List[Optional[float]]:
    """Relative Strength Index with Wilder smoothing."""
    out: List[Optional[float]] = [None] * len(data)
    if len(data) < period + 1:
        return out
    avg_gain = 0.0
    avg_loss = 0.0
    for i in range(1, period + 1):
        diff = data[i].close - data[i - 1].close
        if diff > 0:
            avg_gain += diff
        else:
            avg_loss += abs(diff)
    avg_gain /= period
    avg_loss /= period
    out[period] = 100.0 if avg_loss == 0 else 100.0 - 100.0 / (1.0 + avg_gain / avg_loss)
    for i in range(period + 1, len(data)):
        change = data[i].close - data[i - 1].close
        gain = change if change > 0 else 0.0
        loss = abs(change) if change < 0 else 0.0
        avg_gain = (avg_gain * (period - 1) + gain) / period
        avg_loss = (avg_loss * (period - 1) + loss) / period
        out[i] = 100.0 if avg_loss == 0 else 100.0 - 100.0 / (1.0 + avg_gain / avg_loss)
    return out


def MACD(data: List[Candle], fast: int = 12, slow: int = 26, sig_period: int = 9):
    """MACD indicator. Returns {macd, signal, hist} each as list[float|None]."""
    ema_fast = EMA(data, fast)
    ema_slow = EMA(data, slow)
    macd_line: List[Optional[float]] = []
    for i in range(len(data)):
        if ema_fast[i] is not None and ema_slow[i] is not None:
            macd_line.append(ema_fast[i] - ema_slow[i])  # type: ignore
        else:
            macd_line.append(None)

    # Build proxy candles for EMA on MACD line
    proxy = [Candle(timestamp=c.timestamp, open=0, high=0, low=0,
                    close=macd_line[i] if macd_line[i] is not None else 0.0)
             for i, c in enumerate(data)]

    signal_line = [None] * len(data)
    ema_sig = EMA(proxy, sig_period)
    for i in range(len(data)):
        if ema_sig[i] is not None:
            signal_line[i] = ema_sig[i]

    hist: List[Optional[float]] = []
    for i in range(len(data)):
        if macd_line[i] is not None and signal_line[i] is not None:
            hist.append(macd_line[i] - signal_line[i])
        else:
            hist.append(None)

    return {"macd": macd_line, "signal": signal_line, "hist": hist}


def BB(data: List[Candle], period: int = 20, mult: float = 2.0):
    """Bollinger Bands. Returns {upper, mid, lower, bw}."""
    n = len(data)
    upper: List[Optional[float]] = [None] * n
    mid: List[Optional[float]] = [None] * n
    lower: List[Optional[float]] = [None] * n
    bw: List[Optional[float]] = [None] * n

    for i in range(period - 1, n):
        prices = [data[j].close for j in range(i - period + 1, i + 1)]
        mean = sum(prices) / period
        variance = sum((p - mean) ** 2 for p in prices) / period
        sd = math.sqrt(variance)
        u = mean + mult * sd
        l_ = mean - mult * sd
        upper[i] = u
        mid[i] = mean
        lower[i] = l_
        bw[i] = (u - l_) / mean if mean > 0 else None

    return {"upper": upper, "mid": mid, "lower": lower, "bw": bw}


def ATR(data: List[Candle], period: int = 14) -> List[Optional[float]]:
    """Average True Range with Wilder smoothing."""
    out: List[Optional[float]] = [None] * len(data)
    if len(data) < period + 1:
        return out

    tr: List[float] = []
    for i in range(len(data)):
        if i == 0:
            tr.append(data[i].high - data[i].low)
        else:
            hl = data[i].high - data[i].low
            hpc = abs(data[i].high - data[i - 1].close)
            lpc = abs(data[i].low - data[i - 1].close)
            tr.append(max(hl, hpc, lpc))

    atr_val = sum(tr[1:period + 1]) / period
    out[period] = atr_val
    for i in range(period + 1, len(data)):
        atr_val = (atr_val * (period - 1) + tr[i]) / period
        out[i] = atr_val
    return out


def STOCH(data: List[Candle], k_period: int = 14, d_period: int = 3):
    """Stochastic Oscillator. Returns {k, d}."""
    n = len(data)
    k: List[Optional[float]] = [None] * n
    d: List[Optional[float]] = [None] * n

    for i in range(k_period - 1, n):
        hi = max(data[j].high for j in range(i - k_period + 1, i + 1))
        lo = min(data[j].low for j in range(i - k_period + 1, i + 1))
        k_val = 50.0 if hi == lo else ((data[i].close - lo) / (hi - lo)) * 100.0
        k[i] = k_val

        if i >= k_period + d_period - 2:
            k_slice = [k[j] for j in range(i - d_period + 1, i + 1) if k[j] is not None]
            d[i] = sum(k_slice) / len(k_slice) if k_slice else None

    return {"k": k, "d": d}


def ADX(data: List[Candle], period: int = 14) -> List[Optional[float]]:
    """Average Directional Index."""
    out: List[Optional[float]] = [None] * len(data)
    if len(data) < period * 2 + 5:
        return out

    tr: List[float] = []
    pdm: List[float] = []
    ndm: List[float] = []
    for i in range(len(data)):
        if i == 0:
            tr.append(data[i].high - data[i].low)
            pdm.append(0.0)
            ndm.append(0.0)
        else:
            hl = data[i].high - data[i].low
            hpc = abs(data[i].high - data[i - 1].close)
            lpc = abs(data[i].low - data[i - 1].close)
            tr.append(max(hl, hpc, lpc))
            up = data[i].high - data[i - 1].high
            down = data[i - 1].low - data[i].low
            pdm.append(up if up > down and up > 0 else 0.0)
            ndm.append(down if down > up and down > 0 else 0.0)

    atr_w = sum(tr[1:period + 1]) / period
    apd_w = sum(pdm[1:period + 1]) / period
    and_w = sum(ndm[1:period + 1]) / period

    dx: List[float] = []
    for i in range(period, len(data)):
        atr_w = (atr_w * (period - 1) + tr[i]) / period
        apd_w = (apd_w * (period - 1) + pdm[i]) / period
        and_w = (and_w * (period - 1) + ndm[i]) / period
        pdi = (apd_w / atr_w) * 100 if atr_w > 0 else 0.0
        ndi = (and_w / atr_w) * 100 if atr_w > 0 else 0.0
        denom = pdi + ndi
        dx_val = (abs(pdi - ndi) / denom) * 100 if denom > 0 else 0.0
        dx.append(dx_val)

    adx_val = sum(dx[:period]) / period
    start = len(dx) - 1
    for i in range(period * 2 - 1, len(data)):
        idx = i - period if i >= period * 2 else period * 2 - 1
        if idx < len(out):
            out[idx] = adx_val
        if i - period + 1 < len(dx):
            adx_val = (adx_val * (period - 1) + dx[i - period + 1]) / period

    return out
