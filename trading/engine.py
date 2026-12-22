"""
trading/engine.py — The paper-trading engine.

Responsibilities:
    • Apply realistic bid/ask spread when opening/closing positions
    • Fill orders at the correct side of the spread
    • ATR-based stop-loss and take-profit (SL=1.5×ATR, TP=2.2×ATR / 2.8×ATR confirmed)
    • Trailing stop (activates after 1.5×ATR profit, trails at 1.0×ATR)
    • Dynamic position sizing (scales with volatility)
    • Delegate hard risk checks to RiskManager before opening
    • Delegate logging to TradeLogger after opening/closing
"""

from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import List, Optional

from risk.risk_manager import RiskManager, RiskReport
from .models import OrderSide, OrderStatus, Position, TradeRecord
from .portfolio import Portfolio

logger = logging.getLogger(__name__)

# ── ATR-based defaults (from Apex) ────────────────────────────
DEFAULT_SL_ATR_MULT = 1.5
DEFAULT_TP_ATR_MULT_NORMAL = 2.2
DEFAULT_TP_ATR_MULT_CONFIRMED = 2.8
DEFAULT_TRAIL_ACTIVATE_MULT = 1.5
DEFAULT_TRAIL_DIST_MULT = 1.0
DEFAULT_BASE_RISK_PCT = 1.5


class PaperEngine:
    """
    Executes paper trades against live price data.

    Spread model:
        BUY  → entry at ASK,  exit at BID
        SELL → entry at BID, exit at ASK

    Exit priority: trailing_stop > stop_loss > take_profit > timeout
    """

    def __init__(
        self,
        config: dict,
        portfolio: Portfolio,
        risk_manager: RiskManager,
        trade_logger=None,
    ):
        tc = config["trading"]
        self._spread_pips = float(tc["spread_pips"])
        self._pip_value = 10 ** (-int(tc.get("pip_decimal_places", 4)))
        self._half_spread = (self._spread_pips * self._pip_value) / 2.0

        self._config = config
        self._portfolio = portfolio
        self._risk = risk_manager
        self._logger = trade_logger

    # ─────────────────────────────────────────────────────
    # Main tick — called on every cron run
    # ─────────────────────────────────────────────────────

    def tick(
        self,
        mid_price: float,
        candles: List = None,
        signal_direction: Optional[str] = None,
        signal_reason: str = "",
        regime_info: str = "",
        atr_value: Optional[float] = None,
        confirmed: bool = False,
        confluence_score: float = 0.0,
    ) -> str:
        """
        Run one tick of the paper engine.

        1. Check open position (trailing stop / stop-loss / take-profit)
        2. If no position and signal exists, validate with RiskManager
        3. Open position with ATR-based SL/TP and trailing stop
        4. Close accordingly
        """
        self._portfolio.tick_advance()
        summary_parts = []

        # ── Step 1: Check open position ──
        open_pos = self._portfolio.get_open_position()
        if open_pos is not None:
            exit_info = self._check_position_exit(open_pos, mid_price, atr_value)
            if exit_info is not None:
                exit_price, exit_reason = exit_info
                self._close_and_log(open_pos, exit_price, exit_reason)
                summary_parts.append(
                    f"Closed {open_pos.side.value} @ {exit_price:.5f} ({exit_reason})"
                )
                open_pos = None

        # ── Step 2: Open new position? ──
        if open_pos is None and signal_direction is not None:
            report = self._risk.can_open_position(
                balance=self._portfolio.balance,
                signal_direction=signal_direction,
                entry_price=mid_price,
                open_positions=self._portfolio.open_positions,
                last_trade_direction=self._portfolio.last_trade_direction,
                ticks_since_last_trade=self._portfolio.ticks_since_last_trade,
            )

            if report.allowed:
                position = self._fill_position_atr(
                    side=OrderSide(signal_direction),
                    mid_price=mid_price,
                    atr_value=atr_value,
                    confirmed=confirmed,
                    confluence_score=confluence_score,
                    entry_reason=signal_reason,
                )
                self._portfolio.add_position(position)
                self._log_trade_open(position, signal_reason)

                tp_str = f"TP={position.take_profit:.5f}" if position.take_profit else "TP=none"
                summary_parts.append(
                    f"Opened {signal_direction} @ {position.entry_price:.5f} "
                    f"| SL={position.stop_loss:.5f} {tp_str}"
                )
            else:
                summary_parts.append(f"Risk blocked: {report.reason}")

        # ── Step 3: Persist state ──
        self._portfolio.save()

        if not summary_parts:
            summary_parts.append("No action")

        return " | ".join(summary_parts)

    # ─────────────────────────────────────────────────────
    # Spread-aware price helpers
    # ─────────────────────────────────────────────────────

    def _apply_entry_spread(self, mid: float, direction: str) -> float:
        if direction.upper() == "BUY":
            return mid + self._half_spread
        return mid - self._half_spread

    def _apply_exit_spread(self, mid: float, direction: str) -> float:
        if direction.upper() == "BUY":
            return mid - self._half_spread
        return mid + self._half_spread

    # ─────────────────────────────────────────────────────
    # ATR-based position sizing
    # ─────────────────────────────────────────────────────

    def _dynamic_risk_pct(self, atr_value: float, baseline_atr: float) -> float:
        """Scale risk up/down based on volatility (from Apex)."""
        if not atr_value or not baseline_atr or baseline_atr == 0:
            return DEFAULT_BASE_RISK_PCT
        ratio = atr_value / baseline_atr
        if ratio < 0.70:
            return min(DEFAULT_BASE_RISK_PCT * 1.30, 3.0)
        if ratio < 0.85:
            return DEFAULT_BASE_RISK_PCT * 1.10
        if ratio < 1.15:
            return DEFAULT_BASE_RISK_PCT
        if ratio < 1.40:
            return DEFAULT_BASE_RISK_PCT * 0.80
        return max(DEFAULT_BASE_RISK_PCT * 0.60, 0.30)

    def _fill_position_atr(
        self,
        side: OrderSide,
        mid_price: float,
        atr_value: Optional[float],
        confirmed: bool = False,
        confluence_score: float = 0.0,
        entry_reason: str = "",
    ) -> Position:
        """
        Create a Position with ATR-based SL, TP, and trailing stop.
        Falls back to pip-based SL if ATR is unavailable.
        """
        entry_price = self._apply_entry_spread(mid_price, side.value)

        # ── ATR-based SL and TP ──
        if atr_value and atr_value > 0:
            sl_dist = atr_value * DEFAULT_SL_ATR_MULT

            # Enforce minimum stop distance from risk config
            mandatory_sl_pips = float(
                self._config.get("risk_management", {}).get("mandatory_sl_pips", 15)
            )
            min_sl_dist = mandatory_sl_pips * self._pip_value
            if sl_dist < min_sl_dist:
                sl_dist = min_sl_dist
            tp_mult = DEFAULT_TP_ATR_MULT_CONFIRMED if confirmed else DEFAULT_TP_ATR_MULT_NORMAL
            tp_dist = atr_value * tp_mult

            if side == OrderSide.BUY:
                stop_loss = entry_price - sl_dist
                take_profit = entry_price + tp_dist
            else:
                stop_loss = entry_price + sl_dist
                take_profit = entry_price - tp_dist

            # Dynamic position sizing based on ATR ratio
            baseline_atr = self._get_baseline_atr(atr_value)
            risk_pct = self._dynamic_risk_pct(atr_value, baseline_atr)
            risk_amount = self._portfolio.balance * (risk_pct / 100.0)

            if sl_dist > 0:
                volume = risk_amount / sl_dist
            else:
                volume = 0.0

            volume_quote = volume * entry_price

            # Initialise trailing stop at hard SL level
            trailing_stop = stop_loss

        else:
            # Fallback to pip-based (compat mode)
            sl_dist_pips = 15 * self._pip_value
            if side == OrderSide.BUY:
                stop_loss = entry_price - sl_dist_pips
                take_profit = None
            else:
                stop_loss = entry_price + sl_dist_pips
                take_profit = None

            # Use config position size
            from copy import copy
            size_pct = float(self._config["trading"].get("position_size_pct", 2.0))
            volume_quote = self._portfolio.balance * (size_pct / 100.0)
            volume = volume_quote / entry_price if entry_price > 0 else 0.0
            trailing_stop = None

        return Position(
            id="",
            side=side,
            symbol=self._config["trading"]["symbol"],
            entry_price=entry_price,
            stop_loss=stop_loss,
            take_profit=take_profit,
            volume=volume,
            volume_quote=volume_quote,
            entry_atr=atr_value,
            trailing_stop=trailing_stop,
            entry_reason=entry_reason,
        )

    def _get_baseline_atr(self, current_atr: float) -> float:
        """Simple baseline: if current ATR is available, use it as reference."""
        # In a real implementation this would track rolling 50-bar average
        return current_atr

    # ─────────────────────────────────────────────────────
    # Position exit checks (with trailing stop)
    # ─────────────────────────────────────────────────────

    def _check_position_exit(
        self,
        position: Position,
        current_mid: float,
        atr_value: Optional[float],
    ) -> Optional[tuple[float, str]]:
        """
        Check if an open position should be closed.

        Priority: trailing_stop > stop_loss > take_profit.
        Also updates trailing stop when profit exceeds threshold.
        """
        if position.is_long():
            return self._check_long_exit(position, current_mid, atr_value)
        else:
            return self._check_short_exit(position, current_mid, atr_value)

    def _check_long_exit(
        self,
        pos: Position,
        price: float,
        atr_value: Optional[float],
    ) -> Optional[tuple[float, str]]:
        # ── Update trailing stop ──
        if atr_value and atr_value > 0 and pos.trailing_stop is not None:
            unrealised = price - pos.entry_price
            activate_threshold = atr_value * DEFAULT_TRAIL_ACTIVATE_MULT

            if not pos.trailing_activated and unrealised > activate_threshold:
                pos.trailing_activated = True
                trail_dist = atr_value * DEFAULT_TRAIL_DIST_MULT
                new_trail = price - trail_dist
                if new_trail > pos.trailing_stop:
                    pos.trailing_stop = new_trail
            elif pos.trailing_activated:
                trail_dist = atr_value * DEFAULT_TRAIL_DIST_MULT
                new_trail = price - trail_dist
                if new_trail > pos.trailing_stop:
                    pos.trailing_stop = new_trail

        # ── Exit checks (in priority order) ──
        # Trailing stop (most active)
        if pos.trailing_activated and pos.trailing_stop is not None:
            if price <= pos.trailing_stop:
                return (self._apply_exit_spread(pos.trailing_stop, "SELL"), "Trail")

        # Hard stop-loss
        if price <= pos.stop_loss:
            return (self._apply_exit_spread(pos.stop_loss, "SELL"), "stop_loss")

        # Take-profit
        if pos.take_profit is not None and price >= pos.take_profit:
            return (self._apply_exit_spread(pos.take_profit, "SELL"), "take_profit")

        return None

    def _check_short_exit(
        self,
        pos: Position,
        price: float,
        atr_value: Optional[float],
    ) -> Optional[tuple[float, str]]:
        # ── Update trailing stop ──
        if atr_value and atr_value > 0 and pos.trailing_stop is not None:
            unrealised = pos.entry_price - price
            activate_threshold = atr_value * DEFAULT_TRAIL_ACTIVATE_MULT

            if not pos.trailing_activated and unrealised > activate_threshold:
                pos.trailing_activated = True
                trail_dist = atr_value * DEFAULT_TRAIL_DIST_MULT
                new_trail = price + trail_dist
                if new_trail < pos.trailing_stop:
                    pos.trailing_stop = new_trail
            elif pos.trailing_activated:
                trail_dist = atr_value * DEFAULT_TRAIL_DIST_MULT
                new_trail = price + trail_dist
                if new_trail < pos.trailing_stop:
                    pos.trailing_stop = new_trail

        # Exit checks
        if pos.trailing_activated and pos.trailing_stop is not None:
            if price >= pos.trailing_stop:
                return (self._apply_exit_spread(pos.trailing_stop, "BUY"), "Trail")

        if price >= pos.stop_loss:
            return (self._apply_exit_spread(pos.stop_loss, "BUY"), "stop_loss")

        if pos.take_profit is not None and price <= pos.take_profit:
            return (self._apply_exit_spread(pos.take_profit, "BUY"), "take_profit")

        return None

    # ─────────────────────────────────────────────────────
    # Close and log
    # ─────────────────────────────────────────────────────

    def _close_and_log(self, position: Position, exit_price: float, exit_reason: str):
        self._portfolio.close_position(position, exit_price, exit_reason)
        self._risk.record_closed_trade_pnl(
            position.pnl or 0.0,
            self._portfolio.balance - (position.pnl or 0.0),
        )
        self._log_trade_close(position, exit_reason)

    def _log_trade_open(self, position: Position, reason: str):
        if self._logger:
            self._logger.log_open(position, reason)
        else:
            logger.info(
                "OPEN %s %s | entry=%.5f | vol=%.4f | SL=%.5f | TP=%s | trail=%s | reason=%s",
                position.side.value, position.symbol,
                position.entry_price, position.volume,
                position.stop_loss,
                f"{position.take_profit:.5f}" if position.take_profit else "none",
                "active" if position.trailing_activated else "ready",
                reason,
            )

    def _log_trade_close(self, position: Position, reason: str):
        if self._logger and position.pnl is not None:
            self._logger.log_close(position, reason)
        else:
            logger.info(
                "CLOSE %s %s | entry=%.5f exit=%.5f | P&L=$%+.2f | reason=%s",
                position.side.value, position.symbol,
                position.entry_price, position.exit_price,
                position.pnl or 0.0, reason,
            )
