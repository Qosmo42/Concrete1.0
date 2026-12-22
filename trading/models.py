"""
trading/models.py — Core domain types for the paper-trading system.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timezone
from enum import Enum
from typing import Optional


class OrderSide(str, Enum):
    BUY = "BUY"
    SELL = "SELL"


class OrderStatus(str, Enum):
    PENDING = "PENDING"
    OPEN = "OPEN"
    CLOSED = "CLOSED"
    CANCELLED = "CANCELLED"


@dataclass
class Position:
    """
    An open position in the virtual portfolio.

    Each position has a mandatory stop-loss embedded at open time
    (enforced by RiskManager). ATR-based trailing stop is optional.
    """

    id: str
    side: OrderSide                     # BUY or SELL
    symbol: str
    entry_price: float                  # filled at bid or ask (spread applied)
    stop_loss: float                    # mandatory — set by RiskManager
    take_profit: Optional[float] = None
    volume: float = 0.0                 # in units of base currency
    volume_quote: float = 0.0           # in quote currency (e.g. USD)
    opened_at: datetime = field(default_factory=lambda: datetime.now(timezone.utc))
    closed_at: Optional[datetime] = None
    exit_price: Optional[float] = None
    pnl: Optional[float] = None         # realised P&L after close
    status: OrderStatus = OrderStatus.OPEN

    # ── ATR-based trailing stop ──
    entry_atr: Optional[float] = None       # ATR value at entry time
    trailing_stop: Optional[float] = None   # current active trailing stop level
    trailing_activated: bool = False        # True once price has moved enough to activate trailing
    entry_reason: str = ""                  # why the trade was opened

    def is_long(self) -> bool:
        return self.side == OrderSide.BUY

    def is_short(self) -> bool:
        return self.side == OrderSide.SELL

    def unrealised_pnl(self, current_mid: float) -> float:
        """Calculate unrealised P&L at a given mid price."""
        if self.is_long():
            return (current_mid - self.entry_price) * self.volume
        else:
            return (self.entry_price - current_mid) * self.volume

    def unrealised_pnl_pct(self, current_mid: float) -> float:
        """Unrealised P&L as a percentage of the entry value."""
        cost = self.entry_price * self.volume
        if cost == 0:
            return 0.0
        return (self.unrealised_pnl(current_mid) / cost) * 100.0


@dataclass
class TradeRecord:
    """
    A completed trade logged to the database.

    Captures the full lifecycle — entry reason, entry/exit prices,
    realised P&L, and timestamps.
    """

    id: str
    symbol: str
    side: OrderSide
    entry_price: float
    exit_price: float
    volume: float
    volume_quote: float
    stop_loss: float
    take_profit: Optional[float]
    pnl: float
    pnl_pct: float
    entry_reason: str                  # e.g. "RSI oversold + MA crossover"
    exit_reason: str                   # e.g. "take_profit" | "stop_loss" | "signal_reverse"
    opened_at: datetime
    closed_at: datetime
    duration_seconds: float = 0.0
