"""
strategies/rsi_ma_crossover.py — RSI + Moving Average Crossover strategy.

Reuses the pattern from Mickey's BTC-USD bot.

Logic:
    1. Calculate RSI over the look-back period.
    2. Calculate fast & slow SMAs.
    3. Generate signals:

       BUY signal  when:
           - RSI < oversold threshold (30)  AND
           - fast MA just crossed ABOVE slow MA  (golden cross-like)

       SELL signal when:
           - RSI > overbought threshold (70)  AND
           - fast MA just crossed BELOW slow MA  (death cross-like)

       Otherwise: HOLD.

    This avoids whipsaw by requiring BOTH an RSI extreme AND a
    moving-average crossover in the same direction.
"""

from __future__ import annotations

import logging
from typing import List, Optional

from .base import Signal, Strategy

logger = logging.getLogger(__name__)


class RsiMaCrossover(Strategy):
    """
    RSI + MA crossover strategy.

    Config keys (read from config["strategy"]):
        rsi_period          default: 14
        rsi_overbought      default: 70
        rsi_oversold        default: 30
        fast_ma_period      default: 9
        slow_ma_period      default: 21
    """

    def __init__(self, config: dict):
        sc = config.get("strategy", {})
        self._rsi_period = int(sc.get("rsi_period", 14))
        self._rsi_ob = float(sc.get("rsi_overbought", 70))
        self._rsi_os = float(sc.get("rsi_oversold", 30))
        self._fast_period = int(sc.get("fast_ma_period", 9))
        self._slow_period = int(sc.get("slow_ma_period", 21))

        # Track previous fast/slow MA for crossover detection
        self._prev_fast_ma: Optional[float] = None
        self._prev_slow_ma: Optional[float] = None

    def name(self) -> str:
        return f"RSI({self._rsi_period})+MA({self._fast_period}/{self._slow_period})"

    def evaluate(self, close_prices: List[float]) -> Signal:
        if len(close_prices) < self._slow_period + self._rsi_period:
            return Signal(
                direction=None,
                reason=f"Not enough data: {len(close_prices)} bars "
                       f"(need {self._slow_period + self._rsi_period})",
            )

        # ── Calculate RSI ──
        rsi = self._calc_rsi(close_prices, self._rsi_period)

        # ── Calculate SMAs ──
        fast_ma = self._calc_sma(close_prices, self._fast_period)
        slow_ma = self._calc_sma(close_prices, self._slow_period)

        # ── Detect crossover ──
        fast_above_slow = fast_ma > slow_ma
        crossover_up = False
        crossover_down = False

        if self._prev_fast_ma is not None and self._prev_slow_ma is not None:
            was_fast_above = self._prev_fast_ma > self._prev_slow_ma
            crossover_up = (not was_fast_above) and fast_above_slow
            crossover_down = was_fast_above and (not fast_above_slow)

        self._prev_fast_ma = fast_ma
        self._prev_slow_ma = slow_ma

        # ── Generate signal ──
        latest_rsi = rsi[-1] if rsi else 50.0

        # BUY: oversold RSI + golden cross
        if latest_rsi < self._rsi_os and crossover_up:
            return Signal(
                direction="BUY",
                reason=(
                    f"RSI={latest_rsi:.1f} (oversold <{self._rsi_os}) + "
                    f"golden cross (MA{self._fast_period}={fast_ma:.5f} > "
                    f"MA{self._slow_period}={slow_ma:.5f})"
                ),
                confidence=min(1.0, (self._rsi_os - latest_rsi) / self._rsi_os),
            )

        # SELL: overbought RSI + death cross
        if latest_rsi > self._rsi_ob and crossover_down:
            return Signal(
                direction="SELL",
                reason=(
                    f"RSI={latest_rsi:.1f} (overbought >{self._rsi_ob}) + "
                    f"death cross (MA{self._fast_period}={fast_ma:.5f} < "
                    f"MA{self._slow_period}={slow_ma:.5f})"
                ),
                confidence=min(
                    1.0, (latest_rsi - self._rsi_ob) / (100 - self._rsi_ob)
                ),
            )

        # HOLD
        return Signal(
            direction=None,
            reason=(
                f"RSI={latest_rsi:.1f} | "
                f"MA{self._fast_period}={fast_ma:.5f} / "
                f"MA{self._slow_period}={slow_ma:.5f} | "
                f"{'fast above slow' if fast_above_slow else 'fast below slow'}"
            ),
        )

    # ─────────────────────────────────────────────────────
    # Technical indicators (pure functions)
    # ─────────────────────────────────────────────────────

    @staticmethod
    def _calc_sma(prices: List[float], period: int) -> float:
        """Simple moving average of the last `period` closes."""
        if len(prices) < period:
            return prices[-1] if prices else 0.0
        return sum(prices[-period:]) / period

    @staticmethod
    def _calc_rsi(prices: List[float], period: int = 14) -> List[float]:
        """
        Relative Strength Index (RSI).

        Returns a list of RSI values, one per available period window.
        The last element is the most recent RSI value.
        Uses Wilder's smoothing (exponential MA of gains/losses).
        """
        if len(prices) < period + 1:
            return [50.0]  # neutral default

        deltas = [prices[i] - prices[i - 1] for i in range(1, len(prices))]

        # First average gain/loss (simple mean)
        gains = [max(d, 0) for d in deltas[:period]]
        losses = [max(-d, 0) for d in deltas[:period]]
        avg_gain = sum(gains) / period
        avg_loss = sum(losses) / period

        rsi_values = []
        if avg_loss == 0:
            rsi_values.append(100.0)
        else:
            rs = avg_gain / avg_loss
            rsi_values.append(100.0 - (100.0 / (1.0 + rs)))

        # Wilder's smoothing for the remaining values
        for i in range(period, len(deltas)):
            delta = deltas[i]
            gain = max(delta, 0)
            loss = max(-delta, 0)
            avg_gain = ((avg_gain * (period - 1)) + gain) / period
            avg_loss = ((avg_loss * (period - 1)) + loss) / period

            if avg_loss == 0:
                rsi_values.append(100.0)
            else:
                rs = avg_gain / avg_loss
                rsi_values.append(100.0 - (100.0 / (1.0 + rs)))

        return rsi_values
