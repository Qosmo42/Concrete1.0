"""
data/twelvedata.py — Twelve Data API wrapper.

Free tier: 800 calls/day, 8 calls/minute.
Endpoints used:
    • Real-time price:   GET /price
    • Time series:       GET /time_series
"""

from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

import requests

from .base import Candle, PriceProvider, Quote

logger = logging.getLogger(__name__)

BASE_URL = "https://api.twelvedata.com"


class TwelveDataProvider(PriceProvider):
    """Pulls real-time forex data from Twelve Data."""

    def __init__(self, api_key: str, base_url: str = BASE_URL):
        self._api_key = api_key
        self._base_url = base_url.rstrip("/")
        self._session = requests.Session()
        self._session.params = {"apikey": api_key}  # type: ignore[assignment]

    # ─────────────────────────────────────────────────────
    # Public API
    # ─────────────────────────────────────────────────────

    def get_quote(self, symbol: str) -> Quote:
        """Fetch real-time bid/ask/mid for a forex pair.

        Twelve Data's /price endpoint returns the latest mid price.
        We estimate bid/ask using a configurable spread (handled in the engine).
        """
        url = f"{self._base_url}/price"
        resp = self._session.get(url, params={"symbol": symbol, "dp": 6})
        resp.raise_for_status()
        data: Dict[str, Any] = resp.json()

        if "status" in data and data["status"] == "error":
            raise RuntimeError(
                f"Twelve Data /price error: {data.get('message', 'unknown')}"
            )

        mid = float(data.get("price", 0))
        if mid == 0:
            raise RuntimeError(f"Empty /price response for {symbol}: {data}")

        return Quote(
            symbol=symbol,
            bid=mid,        # engine will apply spread
            ask=mid,        # engine will apply spread
            mid=mid,
            timestamp=datetime.now(timezone.utc),
        )

    def get_candles(
        self,
        symbol: str,
        interval: str = "1min",
        outputsize: int = 50,
    ) -> List[Candle]:
        """Fetch recent OHLCV candles from the time_series endpoint.

        Args:
            symbol:     e.g. "EUR/USD"
            interval:   "1min", "5min", "15min", "30min", "1h"
            outputsize: number of candles to return (max 5000)

        Returns:
            List[Candle] ordered oldest → newest.
        """
        url = f"{self._base_url}/time_series"
        resp = self._session.get(
            url,
            params={
                "symbol": symbol,
                "interval": interval,
                "outputsize": outputsize,
                "dp": 6,
                "order": "ASC",
            },
        )
        resp.raise_for_status()
        data: Dict[str, Any] = resp.json()

        if "status" in data and data["status"] == "error":
            raise RuntimeError(
                f"Twelve Data /time_series error: {data.get('message', 'unknown')}"
            )

        values = data.get("values", [])
        if not values:
            raise RuntimeError(f"Empty /time_series response for {symbol}: {data}")

        candles: List[Candle] = []
        for raw in values:
            try:
                ts = datetime.fromisoformat(raw["datetime"])
                # Twelve Data returns naive datetime; assume UTC
                if ts.tzinfo is None:
                    ts = ts.replace(tzinfo=timezone.utc)
                candles.append(
                    Candle(
                        timestamp=ts,
                        open=float(raw["open"]),
                        high=float(raw["high"]),
                        low=float(raw["low"]),
                        close=float(raw["close"]),
                        volume=float(raw.get("volume", 0)),
                    )
                )
            except (KeyError, ValueError) as exc:
                logger.warning("Skipping malformed candle: %s — %s", raw, exc)

        return candles

    def get_close_prices(
        self,
        symbol: str,
        interval: str = "1min",
        outputsize: int = 50,
    ) -> List[float]:
        """Convenience: return just the close prices (for indicators)."""
        candles = self.get_candles(symbol, interval, outputsize)
        return [c.close for c in candles]

    # ─────────────────────────────────────────────────────
    # Cleanup
    # ─────────────────────────────────────────────────────

    def close(self):
        self._session.close()
