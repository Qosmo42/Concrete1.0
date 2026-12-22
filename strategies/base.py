"""
strategies/base.py — Abstract strategy interface.

Every strategy receives a list of close prices and returns a Signal.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import List, Optional


@dataclass
class Signal:
    """
    Trading signal produced by a strategy.

    Attributes:
        direction:  "BUY", "SELL", or None (HOLD)
        reason:     Human-readable explanation (for trade log)
        confidence: Optional 0.0–1.0 confidence score
    """
    direction: Optional[str]  # "BUY" | "SELL" | None
    reason: str = ""
    confidence: float = 0.0


class Strategy(ABC):
    """Contract every strategy must implement."""

    @abstractmethod
    def evaluate(self, close_prices: List[float]) -> Signal:
        """
        Evaluate the strategy against recent price data.

        Args:
            close_prices: list of close prices, oldest → newest.
                         The last element is the most recent price.

        Returns:
            A Signal object.
        """
        ...

    @abstractmethod
    def name(self) -> str:
        """Human-readable strategy name (for logging)."""
        ...
