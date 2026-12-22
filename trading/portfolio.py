"""
trading/portfolio.py — Portfolio state persistence.

Saves/loads the virtual balance and open positions to a JSON file
so state survives restarts between cron ticks.
"""

from __future__ import annotations

import json
import logging
import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Optional
from uuid import uuid4

from .models import OrderSide, OrderStatus, Position

logger = logging.getLogger(__name__)

# Default state file path (relative to project root)
DEFAULT_STATE_FILE = "portfolio_state.json"


class Portfolio:
    """
    Holds the virtual account state: balance, open positions, and
    a running trade counter. Persisted to JSON between cron ticks.
    """

    def __init__(self, config: dict, state_path: Optional[str] = None):
        tc = config["trading"]
        self._config = config
        self._starting_balance = float(tc["starting_balance"])
        self._state_path = Path(state_path or DEFAULT_STATE_FILE)
        self._next_id = 1

        # Runtime state (loaded from disk or fresh)
        self.balance: float = self._starting_balance
        self.open_positions: List[Position] = []
        self.closed_positions: List[Position] = []
        self.total_trades: int = 0
        self.winning_trades: int = 0
        self.losing_trades: int = 0
        self.last_trade_direction: Optional[str] = None
        self.ticks_since_last_trade: int = 0

        # Try to load existing state
        self._load()

    # ─────────────────────────────────────────────────────
    # Position management
    # ─────────────────────────────────────────────────────

    def add_position(self, position: Position):
        """Open a new position, deduct cost from balance."""
        cost = position.volume_quote
        leverage = float(self._config.get("leverage", 30))
        margin = cost / leverage

        if margin > self.balance:
            raise ValueError(
                f"Insufficient balance: ${margin:.2f} margin required "
                f"(notional=${cost:.2f}, lev=1:{int(leverage)}), "
                f"${self.balance:.2f} available."
            )
        self.balance -= margin
        position.id = self._next_id_str()
        self.open_positions.append(position)
        self.total_trades += 1
        self.last_trade_direction = position.side.value
        self.ticks_since_last_trade = 0
        logger.info(
            "📈 %s %s @ %.5f | vol=%.4f | SL=%.5f | margin=$%.2f | bal=$%.2f",
            position.side.value,
            position.symbol,
            position.entry_price,
            position.volume,
            position.stop_loss,
            margin,
            self.balance,
        )

    def close_position(
        self,
        position: Position,
        exit_price: float,
        exit_reason: str,
    ):
        """Close a position, add P&L back to balance."""
        if position.status != OrderStatus.OPEN:
            logger.warning("Position %s already closed, skipping.", position.id)
            return

        position.exit_price = exit_price
        position.closed_at = datetime.now(timezone.utc)
        position.pnl = position.unrealised_pnl(exit_price)
        position.status = OrderStatus.CLOSED
        position.pnl = position.unrealised_pnl(exit_price)

        # Add back margin + P&L
        leverage = float(self._config.get("leverage", 30))
        margin = position.volume_quote / leverage
        self.balance += margin + position.pnl

        if position.pnl > 0:
            self.winning_trades += 1
        else:
            self.losing_trades += 1

        self.open_positions.remove(position)
        self.closed_positions.append(position)

        logger.info(
            "📉 Closed %s %s @ %.5f | P&L=$%+.2f (%+.2f%%) | bal=$%.2f | reason=%s",
            position.side.value,
            position.symbol,
            exit_price,
            position.pnl,
            position.unrealised_pnl_pct(exit_price)
            if position.entry_price > 0
            else 0.0,
            self.balance,
            exit_reason,
        )

    def tick_advance(self):
        """Call once per cron tick (price check) to update counters."""
        self.ticks_since_last_trade += 1

    # ─────────────────────────────────────────────────────
    # Query helpers
    # ─────────────────────────────────────────────────────

    def has_open_position(self) -> bool:
        return len(self.open_positions) > 0

    def get_open_position(self) -> Optional[Position]:
        """Return the first open position (since we trade 1 at a time)."""
        if self.open_positions:
            return self.open_positions[0]
        return None

    def total_equity(self) -> float:
        """Balance + unrealised P&L of all open positions (at last known price).
        Caller should pass current_mid to a separate method."""
        return self.balance

    def drawdown_pct(self) -> float:
        """Current drawdown from starting balance."""
        if self._starting_balance == 0:
            return 0.0
        return (
            (self._starting_balance - self.balance) / self._starting_balance
        ) * 100.0

    def win_rate(self) -> float:
        if self.total_trades == 0:
            return 0.0
        return (self.winning_trades / self.total_trades) * 100.0

    # ─────────────────────────────────────────────────────
    # Persistence
    # ─────────────────────────────────────────────────────

    def save(self):
        """Persist portfolio state to JSON (atomic write)."""
        data = {
            "balance": self.balance,
            "starting_balance": self._starting_balance,
            "total_trades": self.total_trades,
            "winning_trades": self.winning_trades,
            "losing_trades": self.losing_trades,
            "next_id": self._next_id,
            "last_trade_direction": self.last_trade_direction,
            "ticks_since_last_trade": self.ticks_since_last_trade,
            "open_positions": [
                {
                    "id": p.id,
                    "side": p.side.value,
                    "symbol": p.symbol,
                    "entry_price": p.entry_price,
                    "stop_loss": p.stop_loss,
                    "take_profit": p.take_profit,
                    "volume": p.volume,
                    "volume_quote": p.volume_quote,
                    "opened_at": p.opened_at.isoformat(),
                    "status": p.status.value,
                    "entry_reason": p.entry_reason,
                    "entry_atr": p.entry_atr,
                    "trailing_stop": p.trailing_stop,
                    "trailing_activated": p.trailing_activated,
                }
                for p in self.open_positions
            ],
        }
        # Atomic write: write to temp file, then rename
        tmp = self._state_path.with_suffix(".json.tmp")
        tmp.write_text(json.dumps(data, indent=2))
        tmp.rename(self._state_path)
        logger.debug("Portfolio saved to %s", self._state_path)

    def _load(self):
        """Load portfolio state from JSON (if it exists)."""
        if not self._state_path.exists():
            logger.info("No saved portfolio state found — starting fresh.")
            return

        try:
            data = json.loads(self._state_path.read_text())
            self.balance = float(data.get("balance", self._starting_balance))
            self._starting_balance = float(
                data.get("starting_balance", self._starting_balance)
            )
            self.total_trades = int(data.get("total_trades", 0))
            self.winning_trades = int(data.get("winning_trades", 0))
            self.losing_trades = int(data.get("losing_trades", 0))
            self._next_id = int(data.get("next_id", 1))
            self.last_trade_direction = data.get("last_trade_direction")
            self.ticks_since_last_trade = int(
                data.get("ticks_since_last_trade", 0)
            )

            # Reconstruct open positions
            for raw in data.get("open_positions", []):
                self.open_positions.append(
                    Position(
                        id=raw["id"],
                        side=OrderSide(raw["side"]),
                        symbol=raw["symbol"],
                        entry_price=float(raw["entry_price"]),
                        stop_loss=float(raw["stop_loss"]),
                        take_profit=(
                            float(raw["take_profit"])
                            if raw.get("take_profit")
                            else None
                        ),
                        volume=float(raw["volume"]),
                        volume_quote=float(raw["volume_quote"]),
                        opened_at=datetime.fromisoformat(raw["opened_at"]),
                        status=OrderStatus(raw.get("status", "OPEN")),
                        entry_reason=raw.get("entry_reason", ""),
                        entry_atr=(
                            float(raw["entry_atr"])
                            if raw.get("entry_atr") is not None
                            else None
                        ),
                        trailing_stop=(
                            float(raw["trailing_stop"])
                            if raw.get("trailing_stop") is not None
                            else None
                        ),
                        trailing_activated=bool(raw.get("trailing_activated", False)),
                    )
                )

            logger.info(
                "Portfolio loaded — balance=$%.2f, open=%d, total_trades=%d",
                self.balance,
                len(self.open_positions),
                self.total_trades,
            )
        except (json.JSONDecodeError, KeyError, ValueError) as exc:
            logger.warning(
                "Failed to load portfolio state (%s) — starting fresh.", exc
            )

    def _next_id_str(self) -> str:
        n = self._next_id
        self._next_id += 1
        return f"POS-{n:06d}"
