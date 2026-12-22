"""
storage/trade_log.py — SQLite trade log.

Logs every simulated trade: entry reason, entry/exit price, P&L, timestamp.

Also hosts the per-tick instrumentation tables:
    • ticks   — one row per cron tick (signal, score, grade, regime, full
                indicator snapshot, traded flag, veto reason, equity snapshot,
                and — instance B only — the full offline-LLM verdict record).
    • candles — OHLCV the bot already fetched this tick (upserted by
                pair+timeframe+ts, so repeated fetches never duplicate rows).
"""

from __future__ import annotations

import logging
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

from trading.models import OrderSide, Position, TradeRecord

logger = logging.getLogger(__name__)

SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS trades (
    id              TEXT PRIMARY KEY,
    symbol          TEXT NOT NULL,
    side            TEXT NOT NULL,
    entry_price     REAL NOT NULL,
    exit_price      REAL,
    volume          REAL NOT NULL,
    volume_quote    REAL NOT NULL,
    stop_loss       REAL NOT NULL,
    take_profit     REAL,
    pnl             REAL,
    pnl_pct         REAL,
    entry_reason    TEXT,
    exit_reason     TEXT,
    opened_at       TEXT NOT NULL,
    closed_at       TEXT,
    duration_seconds REAL
);

CREATE INDEX IF NOT EXISTS idx_trades_opened ON trades(opened_at);
CREATE INDEX IF NOT EXISTS idx_trades_symbol ON trades(symbol);

-- ── Per-tick instrumentation ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS ticks (
    id                INTEGER PRIMARY KEY AUTOINCREMENT,
    ts                TEXT NOT NULL,     -- ISO-8601 UTC, tick wall-clock time
    instance          TEXT,              -- project dir name (A / B discr.)
    pair              TEXT,
    timeframe         TEXT,
    bid               REAL,
    ask               REAL,
    mid               REAL,
    signal_direction  TEXT,              -- BUY / SELL / NULL (no signal)
    score             REAL,              -- confluence score
    grade             TEXT,              -- WEAK / VALID / GOOD / STRONG
    strategies        TEXT,              -- comma-joined agreeing strategies
    regime            TEXT,              -- RANGING / TRENDING / VOLATILE
    regime_confidence REAL,
    raw_signals       INTEGER,           -- raw strategy hits before filtering
    atr               REAL,
    adx               REAL,
    rsi               REAL,
    ema9              REAL,
    ema21             REAL,
    ema50             REAL,
    macd              REAL,
    macd_signal       REAL,
    macd_hist         REAL,
    bb_upper          REAL,
    bb_mid            REAL,
    bb_lower          REAL,
    stoch_k           REAL,
    stoch_d           REAL,
    traded            INTEGER NOT NULL DEFAULT 0,  -- 1 if a trade opened
    veto_reason       TEXT,              -- LLM block / risk block reason
    engine_result     TEXT,              -- engine tick summary string
    balance           REAL,              -- margin of open positions deducted
    margin_locked     REAL,              -- sum(volume_quote / leverage)
    unrealised_pnl    REAL,              -- sum over open positions at mid
    equity            REAL,              -- balance + margin_locked + unrealised
    open_positions    INTEGER,
    -- ── offline-LLM verdict (instance B only; NULL elsewhere) ──
    llm_verdict       TEXT,              -- AGREE / DISAGREE / UNCLEAR / ERROR
    llm_text          TEXT,              -- FULL model output (no truncation)
    llm_prompt        TEXT,              -- exact prompt sent to the model
    llm_model         TEXT,
    llm_temperature   REAL,
    llm_latency_s     REAL               -- wall-clock seconds around run_llm()
);

CREATE INDEX IF NOT EXISTS idx_ticks_ts ON ticks(ts);
CREATE INDEX IF NOT EXISTS idx_ticks_traded ON ticks(traded);

CREATE TABLE IF NOT EXISTS candles (
    pair      TEXT NOT NULL,
    timeframe TEXT NOT NULL,
    ts        TEXT NOT NULL,
    open      REAL,
    high      REAL,
    low       REAL,
    close     REAL,
    volume    REAL,
    PRIMARY KEY (pair, timeframe, ts)
);
"""

# Canonical column order for the ticks table. log_tick() fills a dict against
# this list so callers can pass only the fields they have (missing -> NULL).
TICK_COLUMNS = [
    "ts", "instance", "pair", "timeframe",
    "bid", "ask", "mid",
    "signal_direction", "score", "grade", "strategies",
    "regime", "regime_confidence", "raw_signals",
    "atr", "adx", "rsi", "ema9", "ema21", "ema50",
    "macd", "macd_signal", "macd_hist",
    "bb_upper", "bb_mid", "bb_lower", "stoch_k", "stoch_d",
    "traded", "veto_reason", "engine_result",
    "balance", "margin_locked", "unrealised_pnl", "equity", "open_positions",
    "llm_verdict", "llm_text", "llm_prompt",
    "llm_model", "llm_temperature", "llm_latency_s",
]


class TradeLogger:
    """Logs simulated trades to a SQLite database."""

    def __init__(self, db_path: str = "trades.db"):
        self._db_path = Path(db_path)
        self._conn: Optional[sqlite3.Connection] = None
        self._ensure_db()

    def _ensure_db(self):
        """Open (or create) the database and ensure the schema exists."""
        if self._conn is None:
            self._conn = sqlite3.connect(str(self._db_path))
            self._conn.execute("PRAGMA journal_mode=WAL")
            self._conn.executescript(SCHEMA_SQL)
            logger.info("Trade log opened: %s", self._db_path)

    def log_open(self, position: Position, reason: str):
        """Insert a trade row at open time (exit fields remain NULL)."""
        self._ensure_db()
        now = datetime.now(timezone.utc).isoformat()
        self._conn.execute(
            """
            INSERT INTO trades
                (id, symbol, side, entry_price, volume, volume_quote,
                 stop_loss, take_profit, entry_reason, opened_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                position.id,
                position.symbol,
                position.side.value,
                position.entry_price,
                position.volume,
                position.volume_quote,
                position.stop_loss,
                position.take_profit,
                reason,
                now,
            ),
        )
        self._conn.commit()

    def log_close(self, position: Position, reason: str):
        """Update the trade row at close time with exit price, P&L, duration."""
        self._ensure_db()
        now = datetime.now(timezone.utc)
        opened = position.opened_at
        duration = (now - opened).total_seconds() if opened else 0.0

        self._conn.execute(
            """
            UPDATE trades SET
                exit_price = ?,
                pnl = ?,
                pnl_pct = ?,
                exit_reason = ?,
                closed_at = ?,
                duration_seconds = ?
            WHERE id = ?
            """,
            (
                position.exit_price,
                position.pnl,
                (
                    (position.pnl / (position.entry_price * position.volume))
                    * 100.0
                    if position.entry_price > 0 and position.volume > 0
                    else 0.0
                ),
                reason,
                now.isoformat(),
                duration,
                position.id,
            ),
        )
        self._conn.commit()

    # ─────────────────────────────────────────────────────
    # Per-tick instrumentation
    # ─────────────────────────────────────────────────────

    def log_tick(self, tick: dict) -> int:
        """Insert one row into `ticks`. Missing keys are stored as NULL.

        Returns the new row id.
        """
        self._ensure_db()
        placeholders = ", ".join("?" for _ in TICK_COLUMNS)
        cursor = self._conn.execute(
            f"INSERT INTO ticks ({', '.join(TICK_COLUMNS)}) "
            f"VALUES ({placeholders})",
            [tick.get(col) for col in TICK_COLUMNS],
        )
        self._conn.commit()
        return int(cursor.lastrowid)

    def log_candles(self, pair: str, timeframe: str, candles) -> int:
        """Upsert the candles fetched this tick (no extra API calls).

        Keyed on (pair, timeframe, ts) so re-fetching the same window every
        tick never produces duplicate rows.
        """
        self._ensure_db()
        if not candles:
            return 0
        rows = [
            (
                pair,
                timeframe,
                c.timestamp.isoformat(),
                c.open,
                c.high,
                c.low,
                c.close,
                c.volume,
            )
            for c in candles
        ]
        self._conn.executemany(
            """
            INSERT OR REPLACE INTO candles
                (pair, timeframe, ts, open, high, low, close, volume)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            rows,
        )
        self._conn.commit()
        return len(rows)

    def recent_trades(self, limit: int = 20) -> list[TradeRecord]:
        """Return the most recent N completed trades."""
        self._ensure_db()
        cursor = self._conn.execute(
            """
            SELECT * FROM trades
            WHERE exit_price IS NOT NULL
            ORDER BY closed_at DESC
            LIMIT ?
            """,
            (limit,),
        )
        rows = cursor.fetchall()
        columns = [desc[0] for desc in cursor.description]
        results = []
        for row in rows:
            data = dict(zip(columns, row))
            results.append(
                TradeRecord(
                    id=data["id"],
                    symbol=data["symbol"],
                    side=OrderSide(data["side"]),
                    entry_price=data["entry_price"],
                    exit_price=data["exit_price"],
                    volume=data["volume"],
                    volume_quote=data["volume_quote"],
                    stop_loss=data["stop_loss"],
                    take_profit=data.get("take_profit"),
                    pnl=data["pnl"] or 0.0,
                    pnl_pct=data["pnl_pct"] or 0.0,
                    entry_reason=data.get("entry_reason", ""),
                    exit_reason=data.get("exit_reason", ""),
                    opened_at=datetime.fromisoformat(data["opened_at"]),
                    closed_at=(
                        datetime.fromisoformat(data["closed_at"])
                        if data.get("closed_at")
                        else datetime.now(timezone.utc)
                    ),
                    duration_seconds=data.get("duration_seconds", 0.0),
                )
            )
        return results

    def summary(self) -> dict:
        """Return aggregated trade stats."""
        self._ensure_db()
        cursor = self._conn.execute(
            """
            SELECT
                COUNT(*) AS total_trades,
                COALESCE(SUM(CASE WHEN pnl > 0 THEN 1 ELSE 0 END), 0) AS winners,
                COALESCE(SUM(CASE WHEN pnl < 0 THEN 1 ELSE 0 END), 0) AS losers,
                COALESCE(SUM(pnl), 0.0) AS total_pnl,
                COALESCE(AVG(pnl), 0.0) AS avg_pnl,
                COALESCE(MAX(pnl), 0.0) AS best_trade,
                COALESCE(MIN(pnl), 0.0) AS worst_trade
            FROM trades
            WHERE exit_price IS NOT NULL
            """,
        )
        row = cursor.fetchone()
        columns = [desc[0] for desc in cursor.description]
        return dict(zip(columns, row)) if row else {}

    def close(self):
        if self._conn:
            self._conn.close()
            self._conn = None
