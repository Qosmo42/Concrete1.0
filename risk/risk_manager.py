"""
risk_manager.py — Enforces hard-coded risk limits between strategy and engine.

Every trade signal passes through this module before the paper engine
executes it. No signal is trusted — the risk manager validates against:

    • Max % of balance per trade
    • Mandatory stop-loss on every position
    • Max daily loss (halts new trades if breached)
    • Max concurrent open positions
    • Cooldown between trades in same direction
"""

from __future__ import annotations

import logging
from dataclasses import dataclass, field
from datetime import date, datetime
from typing import Optional

logger = logging.getLogger(__name__)


# ─────────────────────────────────────────────────────────
# Domain types
# ─────────────────────────────────────────────────────────

@dataclass
class RiskReport:
    """Returned by ``RiskManager.can_open_position()``."""

    allowed: bool
    reason: str = ""
    suggested_sl_price: float = 0.0
    suggested_position_size_units: float = 0.0
    suggested_position_size_quote: float = 0.0


@dataclass
class DailyLossState:
    """Tracked in-memory during a single trading session."""

    date: date
    starting_balance: float
    current_balance: float = 0.0
    realised_pnl_today: float = 0.0
    running_drawdown_pct: float = 0.0
    halted: bool = False


# ─────────────────────────────────────────────────────────
# Risk Manager
# ─────────────────────────────────────────────────────────

class RiskManager:
    """
    Gatekeeper between Strategy → Engine.

    Typical usage (one tick)::

        report = rm.can_open_position(portfolio, signal, open_positions)
        if report.allowed:
            engine.open_trade(..., sl=report.suggested_sl_price)
        else:
            logger.warning("Trade blocked: %s", report.reason)
    """

    def __init__(self, config: dict):
        rc = config["risk_management"]
        tc = config["trading"]

        # ── Per-trade limits ──
        self.max_position_pct = float(rc["max_position_pct"])
        self.mandatory_sl_pct = float(rc["mandatory_sl_pct"])
        self.mandatory_sl_pips = float(rc["mandatory_sl_pips"])
        self._sl_mode = "pips" if rc.get("use_pips_for_sl", False) else "pct"

        # ── Daily loss limit ──
        self.max_daily_loss_pct = float(rc["max_daily_loss_pct"])
        self.max_daily_loss_currency = float(rc["max_daily_loss_in_currency"])

        # ── Max positions & cooldown ──
        self.max_open_positions = int(rc["max_open_positions"])
        self.min_ticks_between = int(rc["min_ticks_between_trades"])

        # ── Market / pair metadata ──
        self.pip_decimal = int(tc.get("pip_decimal_places", 4))
        self.pip_value = 10 ** (-self.pip_decimal)  # e.g. 0.0001 for EUR/USD

        # ── Session state ──
        self._daily: Optional[DailyLossState] = None

    # ─────────────────────────────────────────────────────
    # Public check — the main gate
    # ─────────────────────────────────────────────────────

    def can_open_position(
        self,
        balance: float,
        signal_direction: str,          # "BUY" | "SELL"
        entry_price: float,             # raw mid price
        open_positions: list,           # list of open Position objects
        last_trade_direction: Optional[str] = None,
        ticks_since_last_trade: Optional[int] = None,
    ) -> RiskReport:
        """
        Evaluate every risk rule. Returns a ``RiskReport``.

        Call this BEFORE the engine executes any trade.
        """
        # ── 1. Daily loss halt ──
        if self._check_daily_loss_halted():
            return RiskReport(
                allowed=False,
                reason=(
                    f"Daily loss limit breached "
                    f"({self._daily.running_drawdown_pct:.1f}% > "
                    f"{self.max_daily_loss_pct}%). No new trades today."
                ),
            )

        # ── 2. Max open positions ──
        if len(open_positions) >= self.max_open_positions:
            return RiskReport(
                allowed=False,
                reason=(
                    f"Max open positions reached "
                    f"({len(open_positions)}/{self.max_open_positions})."
                ),
            )

        # ── 3. Cooldown (same direction) ──
        if (
            ticks_since_last_trade is not None
            and last_trade_direction == signal_direction
            and ticks_since_last_trade < self.min_ticks_between
        ):
            return RiskReport(
                allowed=False,
                reason=(
                    f"Cooldown active: {ticks_since_last_trade}/"
                    f"{self.min_ticks_between} ticks since "
                    f"last {signal_direction} trade."
                ),
            )

        # ── 4. Position-size against balance ──
        max_position_quote = balance * (self.max_position_pct / 100.0)
        suggested_size = self._suggest_position_size(balance, entry_price)

        if suggested_size > max_position_quote:
            suggested_size = max_position_quote

        if suggested_size <= 0:
            return RiskReport(
                allowed=False,
                reason=(
                    f"Calculated position size is zero or negative "
                    f"(balance={balance:.2f}, price={entry_price})."
                ),
            )

        # ── 5. Mandatory stop-loss ──
        sl_price = self._calc_stop_loss_price(entry_price, signal_direction)
        sl_distance = abs(entry_price - sl_price)

        if sl_distance < self.pip_value * 0.5:
            logger.warning(
                "SL distance %.6f is tighter than 0.5 pip — clamping to 1 pip.",
                sl_distance,
            )
            sl_price = self._clamp_sl(entry_price, signal_direction, 1)

        # ── All checks passed ──
        return RiskReport(
            allowed=True,
            reason="All risk checks passed.",
            suggested_sl_price=sl_price,
            suggested_position_size_units=0.0,  # engine computes lot size
            suggested_position_size_quote=suggested_size,
        )

    # ─────────────────────────────────────────────────────
    # Daily-loss tracking
    # ─────────────────────────────────────────────────────

    def record_closed_trade_pnl(self, pnl: float, balance_before: float):
        """
        Call after the engine closes a trade so the daily-loss
        counter stays accurate.
        """
        today = date.today()
        if self._daily is None or self._daily.date != today:
            self._reset_daily(today, balance_before)

        self._daily.realised_pnl_today += pnl
        self._daily.current_balance = balance_before + pnl
        self._daily.running_drawdown_pct = (
            (self._daily.starting_balance - self._daily.current_balance)
            / self._daily.starting_balance
        ) * 100.0

        # Check % limit
        if self._daily.running_drawdown_pct >= self.max_daily_loss_pct:
            self._daily.halted = True
            logger.warning(
                "🚨 Daily loss limit (%%): %.1f%% drawdown > %.1f%%. Halted.",
                self._daily.running_drawdown_pct,
                self.max_daily_loss_pct,
            )

        # Check absolute currency limit (if loss exceeds it)
        if abs(self._daily.realised_pnl_today) >= self.max_daily_loss_currency:
            self._daily.halted = True
            logger.warning(
                "🚨 Daily loss limit ($): $%.2f > $%.2f. Halted.",
                abs(self._daily.realised_pnl_today),
                self.max_daily_loss_currency,
            )

    def reset_daily_state(self, balance: float):
        """Call at start of each new trading day or session."""
        self._reset_daily(date.today(), balance)

    # ─────────────────────────────────────────────────────
    # Internal helpers
    # ─────────────────────────────────────────────────────

    def _check_daily_loss_halted(self) -> bool:
        if self._daily is None:
            return False
        return self._daily.halted

    def _reset_daily(self, day: date, balance: float):
        self._daily = DailyLossState(
            date=day,
            starting_balance=balance,
            current_balance=balance,
        )
        logger.info("🔄 Daily loss state reset. Balance: $%.2f", balance)

    def _suggest_position_size(self, balance: float, entry_price: float) -> float:
        pct = self.max_position_pct
        return balance * (pct / 100.0)

    def _calc_stop_loss_price(self, entry_price: float, direction: str) -> float:
        if self._sl_mode == "pips":
            distance = self.mandatory_sl_pips * self.pip_value
        else:
            distance = entry_price * (self.mandatory_sl_pct / 100.0)

        if direction.upper() == "BUY":
            return entry_price - distance
        return entry_price + distance  # SELL

    def _clamp_sl(self, entry: float, direction: str, min_pips: int) -> float:
        min_dist = min_pips * self.pip_value
        if direction.upper() == "BUY":
            return entry - min_dist
        return entry + min_dist
