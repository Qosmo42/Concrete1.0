"""
data/base.py — Abstract price provider interface.

Every data source (Twelve Data, Alpha Vantage, etc.) implements
this contract so the rest of the system is data-source-agnostic.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass
from datetime import datetime
from typing import List, Optional


@dataclass
class Candle:
    """A single OHLCV candle."""
    timestamp: datetime
    open: float
    high: float
    low: float
    close: float
    volume: Optional[float] = None


@dataclass
class Quote:
    """A real-time bid/ask quote."""
    symbol: str
    bid: float
    ask: float
    mid: float
    timestamp: datetime


class PriceProvider(ABC):
    """Contract every data provider must implement."""

    @abstractmethod
    def get_quote(self, symbol: str) -> Quote:
        """Fetch real-time bid/ask/mid for a symbol."""
        ...

    @abstractmethod
    def get_candles(
        self,
        symbol: str,
        interval: str = "1min",
        outputsize: int = 50,
    ) -> List[Candle]:
        """Fetch recent OHLCV candles for indicator calculation."""
        ...

    @abstractmethod
    def get_close_prices(
        self,
        symbol: str,
        interval: str = "1min",
        outputsize: int = 50,
    ) -> List[float]:
        """Convenience: return just the close prices (for indicators)."""
        ...
