"""
strategies/confluence.py — Multi-strategy confluence engine.

Combines 5 independent strategies, scores them by confluence,
and filters by market regime. Ported from Apex Forex Bot.

Flow:
  1. Compute all indicators once
  2. Run all 5 strategies, collect raw signals
  3. Group signals by direction and time proximity
  4. Sum confidence scores per group — only ≥ min_confluence pass
  5. Filter signals by current market regime
  6. Return confirmed signals
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Dict, List, Optional, Tuple

from data.base import Candle
from .indicators import EMA, RSI, MACD, BB, ATR, STOCH, ADX

# ── Defaults ───────────────────────────────────────────────────
DEFAULT_MIN_CONFLUENCE = 1.4
DEFAULT_BASE_RISK = 1.5
SL_ATR_MULT = 1.5
TP_ATR_MULT_NORMAL = 2.2
TP_ATR_MULT_CONFIRMED = 2.8
TRAIL_ACTIVATE_MULT = 1.5
TRAIL_DIST_MULT = 1.0
MAX_BARS_IN_TRADE = 80


# ── Signal types ───────────────────────────────────────────────

@dataclass
class RawSignal:
    """Signal from a single strategy."""
    bar: int
    direction: int          # 1 = BUY, -1 = SELL
    source: str             # strategy name
    confidence: float       # 0.0–1.0


@dataclass
class ConfluenceSignal:
    """Confirmed signal after confluence scoring."""
    bar: int
    direction: int
    signal_type: str        # "BUY" | "SELL"
    strategies: List[str]
    confluence: float
    confirmed: bool         # True if 2+ strategies agree

    def type(self) -> str:
        return "BUY" if self.direction == 1 else "SELL"


# ── Regime Types ───────────────────────────────────────────────

RANGING = "RANGING"
TRENDING = "TRENDING"
VOLATILE = "VOLATILE"

REGIME_STRATEGIES = {
    RANGING:  ["BB Bounce", "RSI Reversal", "Stochastic", "EMA Cross", "MACD"],
    TRENDING: ["EMA Cross", "MACD", "BB Bounce", "RSI Reversal", "Stochastic"],
    VOLATILE: [],
}


# ═══════════════════════════════════════════════════════════════
# 5 Strategies
# ═══════════════════════════════════════════════════════════════

def strat_ema_cross(
    data: List[Candle], ema9: List, ema21: List, rsi: List, adx: List
) -> List[RawSignal]:
    """EMA9/21 crossover with ADX trend gate and RSI filter."""
    signals = []
    for i in range(22, len(data)):
        if ema9[i] is None or ema21[i] is None or rsi[i] is None:
            continue
        cross_up = ema9[i] > ema21[i] and ema9[i - 1] <= ema21[i - 1]
        cross_down = ema9[i] < ema21[i] and ema9[i - 1] >= ema21[i - 1]

        trend_ok = True
        if adx[i] is not None and adx[i] < 20:
            trend_ok = False

        if cross_up and trend_ok and rsi[i] < 72:
            conf = 0.65 if rsi[i] < 55 else 0.85
            signals.append(RawSignal(i, 1, "EMA Cross", conf))
        if cross_down and trend_ok and rsi[i] > 28:
            conf = 0.65 if rsi[i] > 45 else 0.85
            signals.append(RawSignal(i, -1, "EMA Cross", conf))
    return signals


def strat_macd(
    data: List[Candle], macd_obj: dict, rsi: List
) -> List[RawSignal]:
    """MACD crossover with momentum filter."""
    macd_line = macd_obj["macd"]
    signal_line = macd_obj["signal"]
    hist = macd_obj["hist"]
    signals = []
    for i in range(30, len(data)):
        if hist[i] is None or hist[i - 1] is None or rsi[i] is None:
            continue
        bull = macd_line[i] > signal_line[i] and macd_line[i - 1] <= signal_line[i - 1]
        bear = macd_line[i] < signal_line[i] and macd_line[i - 1] >= signal_line[i - 1]
        momentum = abs(hist[i]) > abs(hist[i - 1])

        if bull and momentum:
            conf = 0.90 if macd_line[i] < 0 else 0.70
            signals.append(RawSignal(i, 1, "MACD", conf))
        if bear and momentum:
            conf = 0.90 if macd_line[i] > 0 else 0.70
            signals.append(RawSignal(i, -1, "MACD", conf))
    return signals


def strat_bb_bounce(
    data: List[Candle], bb: dict, rsi: List
) -> List[RawSignal]:
    """Bollinger Band bounce with squeeze filter."""
    signals = []
    for i in range(25, len(data)):
        if bb["upper"][i] is None or bb["lower"][i] is None or rsi[i] is None:
            continue
        touch_low = data[i].low <= bb["lower"][i] and data[i].close > bb["lower"][i]
        touch_high = data[i].high >= bb["upper"][i] and data[i].close < bb["upper"][i]
        squeeze = bb["bw"][i] is not None and bb["bw"][i] < 0.01

        if touch_low and rsi[i] < 38 and not squeeze:
            signals.append(RawSignal(i, 1, "BB Bounce", 0.80))
        if touch_high and rsi[i] > 62 and not squeeze:
            signals.append(RawSignal(i, -1, "BB Bounce", 0.80))
    return signals


def strat_rsi_reversal(
    data: List[Candle], rsi: List, ema21: List
) -> List[RawSignal]:
    """RSI exits oversold/overbought with EMA trend bias."""
    signals = []
    for i in range(20, len(data)):
        if rsi[i] is None or ema21[i] is None:
            continue
        exit_os = rsi[i] > 32 and rsi[i - 1] <= 32
        exit_ob = rsi[i] < 68 and rsi[i - 1] >= 68
        above_ma = data[i].close > ema21[i]
        below_ma = data[i].close < ema21[i]

        if exit_os and above_ma:
            signals.append(RawSignal(i, 1, "RSI Reversal", 0.78))
        if exit_ob and below_ma:
            signals.append(RawSignal(i, -1, "RSI Reversal", 0.78))
    return signals


def strat_stochastic(
    data: List[Candle], stoch: dict, bb: dict
) -> List[RawSignal]:
    """Stochastic crossover with Bollinger midline bias."""
    k, d = stoch["k"], stoch["d"]
    signals = []
    for i in range(20, len(data)):
        if k[i] is None or d[i] is None or bb["mid"][i] is None:
            continue
        bull = k[i] > d[i] and k[i - 1] <= d[i - 1] and k[i] < 30
        bear = k[i] < d[i] and k[i - 1] >= d[i - 1] and k[i] > 70
        above_mid = data[i].close > bb["mid"][i]
        below_mid = data[i].close < bb["mid"][i]

        if bull:
            conf = 0.82 if above_mid else 0.68
            signals.append(RawSignal(i, 1, "Stochastic", conf))
        if bear:
            conf = 0.82 if below_mid else 0.68
            signals.append(RawSignal(i, -1, "Stochastic", conf))
    return signals


# ═══════════════════════════════════════════════════════════════
# Regime Classifier
# ═══════════════════════════════════════════════════════════════

@dataclass
class RegimeResult:
    regime: str
    confidence: float
    indicators: dict


def detect_regime(data: List[Candle]) -> RegimeResult:
    """Classify market as RANGING, TRENDING, or VOLATILE."""
    if len(data) < 50:
        return RegimeResult(RANGING, 0.0, {})

    atr_arr = ATR(data)
    bb = BB(data)
    adx_arr = ADX(data)
    rsi_arr = RSI(data)

    last = len(data) - 1
    atr_v = atr_arr[last] or 0.0001
    adx_v = adx_arr[last] or 20.0
    bb_bw = bb["bw"][last] or 0.01
    rsi_v = rsi_arr[last] or 50.0

    valid_atr = [v for v in atr_arr if v is not None]
    base_atr = sum(valid_atr[:50]) / min(50, len(valid_atr) or 1) if valid_atr else atr_v
    atr_ratio = atr_v / (base_atr or atr_v)

    # EMA slope
    ema9 = EMA(data, 9)
    ema_slope = (abs(ema9[last] - ema9[last - 3]) / atr_v) if ema9[last] and ema9[last - 3] else 0.0

    # Volatile check
    if atr_ratio > 2.0:
        return RegimeResult(VOLATILE, min(1.0, (atr_ratio - 2.0) / 1.0),
                            {"atr_ratio": atr_ratio, "adx": adx_v, "bb_bw": bb_bw, "rsi": rsi_v})

    # Trending check
    trend_score = (
        (1.0 if adx_v > 25 else 0.5 if adx_v > 20 else 0.0) * 0.40 +
        (1.0 if ema_slope > 0.3 else 0.5 if ema_slope > 0.15 else 0.0) * 0.35 +
        (1.0 if ema9[last] and ema9[last - 3] and abs(ema9[last] - (ema9[last - 3] or ema9[last])) / atr_v > 0.5 else 0.0) * 0.25
    )
    if trend_score > 0.5:
        return RegimeResult(TRENDING, min(1.0, trend_score),
                            {"atr_ratio": atr_ratio, "adx": adx_v, "bb_bw": bb_bw, "rsi": rsi_v, "trend_score": trend_score})

    # Ranging (default)
    ranging_score = (
        (1.0 if adx_v < 20 else 0.5 if adx_v < 25 else 0.0) * 0.35 +
        (1.0 if bb_bw < 0.008 else 0.5 if bb_bw < 0.015 else 0.0) * 0.35 +
        (1.0 if 40 < rsi_v < 60 else 0.0) * 0.30
    )
    return RegimeResult(RANGING, min(1.0, ranging_score),
                        {"atr_ratio": atr_ratio, "adx": adx_v, "bb_bw": bb_bw, "rsi": rsi_v, "ranging_score": ranging_score})


def filter_by_regime(signals: List[ConfluenceSignal], regime: str) -> List[ConfluenceSignal]:
    """Only keep signals whose source strategies match the current regime."""
    allowed = REGIME_STRATEGIES.get(regime, [])
    if not allowed:
        return []
    return [s for s in signals if any(st in allowed for st in s.strategies)]


# ═══════════════════════════════════════════════════════════════
# Confluence Engine
# ═══════════════════════════════════════════════════════════════

@dataclass
class ConfluenceResult:
    """Full output from compute_confluence()."""
    signals: List[ConfluenceSignal]
    regime: RegimeResult
    raw_signals: int   # total raw signals before filtering
    indicators: dict   # all indicator arrays (for debugging/UI)


def compute_confluence(
    data: List[Candle],
    min_confluence: float = DEFAULT_MIN_CONFLUENCE,
) -> ConfluenceResult:
    """Run all 5 strategies, group by direction/time, score, and filter.

    Args:
        data: OHLCV candle array.
        min_confluence: minimum confluence score for a signal to pass.

    Returns:
        ConfluenceResult with confirmed signals + regime + indicators.
    """
    if not data or len(data) < 60:
        return ConfluenceResult([], detect_regime(data), 0, {})

    # 1. Compute all indicators
    ema9 = EMA(data, 9)
    ema21 = EMA(data, 21)
    ema50 = EMA(data, 50)
    rsi = RSI(data, 14)
    macd_obj = MACD(data, 12, 26, 9)
    bb = BB(data, 20, 2.0)
    atr_arr = ATR(data, 14)
    stoch = STOCH(data, 14, 3)
    adx_arr = ADX(data, 14)

    indicators = {
        "ema9": ema9, "ema21": ema21, "ema50": ema50,
        "rsi": rsi, "macd": macd_obj, "bb": bb,
        "atr": atr_arr, "stoch": stoch, "adx": adx_arr,
    }

    # 2. Run all strategies
    raw: List[RawSignal] = []
    raw.extend(strat_ema_cross(data, ema9, ema21, rsi, adx_arr))
    raw.extend(strat_macd(data, macd_obj, rsi))
    raw.extend(strat_bb_bounce(data, bb, rsi))
    raw.extend(strat_rsi_reversal(data, rsi, ema21))
    raw.extend(strat_stochastic(data, stoch, bb))

    # 3. Group by direction and 2-bar time buckets
    grouped: Dict[str, List[RawSignal]] = {}
    for sig in raw:
        bucket = round(sig.bar / 2) * 2
        key = f"{bucket}_{sig.direction}"
        if key not in grouped:
            grouped[key] = []
        grouped[key].append(sig)

    # 4. Score and filter
    signals: List[ConfluenceSignal] = []
    for key, group in grouped.items():
        strat_names = list(dict.fromkeys(s.source for s in group))  # unique, ordered

        # Require at least 2 DISTINCT strategies to agree before a signal is
        # emitted. Fix: previously a single strategy firing on consecutive bars
        # within the window summed to a high score and was treated as
        # "confirmed" — but that's ONE strategy, not true confluence. Those
        # single-strategy trades were the bleeders (e.g. Stochastic=1.36,
        # MACD=0.90). Blocking them keeps only genuine multi-strategy setups.
        if len(strat_names) < 2:
            continue

        total_conf = sum(s.confidence for s in group)
        if total_conf < min_confluence:
            continue

        bar = min(s.bar for s in group)

        signals.append(ConfluenceSignal(
            bar=bar,
            direction=group[0].direction,
            signal_type="BUY" if group[0].direction == 1 else "SELL",
            strategies=strat_names,
            confluence=total_conf,
            confirmed=True,  # always true: 2+ distinct strategies required
        ))

    # Sort chronologically
    signals.sort(key=lambda s: s.bar)

    # 5. Detect regime and filter
    regime = detect_regime(data)
    filtered = filter_by_regime(signals, regime.regime)

    return ConfluenceResult(
        signals=filtered,
        regime=regime,
        raw_signals=len(raw),
        indicators=indicators,
    )


def get_latest_signal(
    data: List[Candle],
    min_confluence: float = DEFAULT_MIN_CONFLUENCE,
    lookback: int = 5,
) -> Optional[ConfluenceSignal]:
    """Return the most recent signal within the last N bars."""
    result = compute_confluence(data, min_confluence)
    if not result.signals:
        return None
    last_bar = len(data) - 1
    recent = [s for s in result.signals if s.bar >= last_bar - lookback]
    return recent[-1] if recent else None


def signal_grade(confluence: float) -> str:
    if confluence >= 2.5:
        return "STRONG"
    elif confluence >= 1.8:
        return "GOOD"
    elif confluence >= 1.4:
        return "VALID"
    return "WEAK"
