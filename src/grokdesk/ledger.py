"""Local SQLite ledger: tickets, paper fills, curve snapshots and an append-only journal."""

from __future__ import annotations

import json
import re
import sqlite3
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

TICKET_RE = re.compile(r"^SOL-\d{8}-\d{3}$")

SCHEMA = """
CREATE TABLE IF NOT EXISTS tickets (
    id TEXT PRIMARY KEY,
    mint TEXT NOT NULL,
    size_lamports INTEGER NOT NULL CHECK (size_lamports > 0),
    status TEXT NOT NULL,
    verdict TEXT,
    verdict_utc TEXT,
    approved_by TEXT,
    approved_utc TEXT,
    note TEXT,
    created_utc TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS fills (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ticket_id TEXT NOT NULL REFERENCES tickets(id),
    mint TEXT NOT NULL,
    side TEXT NOT NULL CHECK (side IN ('BUY', 'SELL')),
    lamports INTEGER NOT NULL CHECK (lamports >= 0),
    tokens INTEGER NOT NULL CHECK (tokens > 0),
    reason TEXT,
    source TEXT NOT NULL DEFAULT 'paper' CHECK (source = 'paper'),
    ts_utc TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS one_buy_per_ticket ON fills(ticket_id) WHERE side = 'BUY';
CREATE TABLE IF NOT EXISTS journal (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ts_utc TEXT NOT NULL,
    actor TEXT NOT NULL,
    kind TEXT NOT NULL,
    ticket_id TEXT,
    payload TEXT NOT NULL
);
CREATE TRIGGER IF NOT EXISTS journal_no_update BEFORE UPDATE ON journal
    BEGIN SELECT RAISE(ABORT, 'journal is append-only'); END;
CREATE TRIGGER IF NOT EXISTS journal_no_delete BEFORE DELETE ON journal
    BEGIN SELECT RAISE(ABORT, 'journal is append-only'); END;
CREATE TABLE IF NOT EXISTS snapshots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    mint TEXT NOT NULL,
    ts_utc TEXT NOT NULL,
    real_sol_reserves INTEGER NOT NULL,
    virtual_sol_reserves INTEGER NOT NULL,
    virtual_token_reserves INTEGER NOT NULL,
    complete INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS state (key TEXT PRIMARY KEY, value TEXT NOT NULL);
"""


def utc_now() -> datetime:
    return datetime.now(UTC)


def iso(ts: datetime) -> str:
    return ts.astimezone(UTC).isoformat(timespec="seconds").replace("+00:00", "Z")


def parse_iso(text: str) -> datetime:
    return datetime.fromisoformat(text.replace("Z", "+00:00"))


@dataclass
class Position:
    ticket_id: str
    mint: str
    tokens: int
    cost_lamports: int
    proceeds_lamports: int
    opened_utc: str
    bought_tokens: int = 0

    @property
    def open_cost_lamports(self) -> int:
        """Entry cost of the tokens still held (pro rata after partial sells)."""
        if self.bought_tokens <= 0:
            return self.cost_lamports
        return self.cost_lamports * self.tokens // self.bought_tokens


class Ledger:
    def __init__(self, path: Path) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        self.path = path
        self.db = sqlite3.connect(path, isolation_level=None)
        self.db.row_factory = sqlite3.Row
        self.db.execute("PRAGMA foreign_keys = ON")
        self.db.executescript(SCHEMA)

    # -- state ---------------------------------------------------------
    def get_state(self, key: str, default: str | None = None) -> str | None:
        row = self.db.execute("SELECT value FROM state WHERE key = ?", (key,)).fetchone()
        return row["value"] if row else default

    def set_state(self, key: str, value: str) -> None:
        self.db.execute(
            "INSERT INTO state(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            (key, value),
        )

    def delete_state(self, key: str) -> None:
        self.db.execute("DELETE FROM state WHERE key = ?", (key,))

    # -- journal -------------------------------------------------------
    def log(self, actor: str, kind: str, payload: dict[str, Any], ticket_id: str | None = None) -> None:
        self.db.execute(
            "INSERT INTO journal(ts_utc, actor, kind, ticket_id, payload) VALUES (?, ?, ?, ?, ?)",
            (iso(utc_now()), actor, kind, ticket_id, json.dumps(payload, sort_keys=True, default=str)),
        )

    def journal(self, limit: int = 50, ticket_id: str | None = None) -> list[dict[str, Any]]:
        if ticket_id:
            rows = self.db.execute(
                "SELECT * FROM journal WHERE ticket_id = ? ORDER BY id DESC LIMIT ?", (ticket_id, limit)
            )
        else:
            rows = self.db.execute("SELECT * FROM journal ORDER BY id DESC LIMIT ?", (limit,))
        return [{**dict(r), "payload": json.loads(r["payload"])} for r in rows]

    # -- tickets -------------------------------------------------------
    def next_ticket_id(self, now: datetime | None = None) -> str:
        day = (now or utc_now()).strftime("%Y%m%d")
        row = self.db.execute(
            "SELECT id FROM tickets WHERE id LIKE ? ORDER BY id DESC LIMIT 1", (f"SOL-{day}-%",)
        ).fetchone()
        seq = int(row["id"][-3:]) + 1 if row else 1
        if seq > 999:
            raise RuntimeError("ticket sequence exhausted for today")
        return f"SOL-{day}-{seq:03d}"

    def create_ticket(self, mint: str, size_lamports: int, note: str = "", actor: str = "CHIEF") -> dict[str, Any]:
        ticket_id = self.next_ticket_id()
        self.db.execute(
            "INSERT INTO tickets(id, mint, size_lamports, status, note, created_utc) VALUES (?, ?, ?, 'OPEN', ?, ?)",
            (ticket_id, mint, size_lamports, note, iso(utc_now())),
        )
        self.log(actor, "ticket_created", {"mint": mint, "size_lamports": size_lamports, "note": note}, ticket_id)
        return self.ticket(ticket_id)

    def ticket(self, ticket_id: str) -> dict[str, Any]:
        if not TICKET_RE.match(ticket_id):
            raise ValueError(f"bad ticket id {ticket_id!r}; expected SOL-YYYYMMDD-NNN")
        row = self.db.execute("SELECT * FROM tickets WHERE id = ?", (ticket_id,)).fetchone()
        if row is None:
            raise KeyError(f"no ticket {ticket_id}")
        return dict(row)

    def tickets(self, status: str | None = None) -> list[dict[str, Any]]:
        if status:
            rows = self.db.execute("SELECT * FROM tickets WHERE status = ? ORDER BY id", (status,))
        else:
            rows = self.db.execute("SELECT * FROM tickets ORDER BY id")
        return [dict(r) for r in rows]

    def set_ticket(self, ticket_id: str, **fields: Any) -> None:
        allowed = {"status", "verdict", "verdict_utc", "approved_by", "approved_utc"}
        if not fields or set(fields) - allowed:
            raise ValueError(f"cannot update fields {sorted(set(fields) - allowed)}")
        sets = ", ".join(f"{k} = ?" for k in fields)
        self.db.execute(f"UPDATE tickets SET {sets} WHERE id = ?", (*fields.values(), ticket_id))  # noqa: S608

    # -- fills and positions --------------------------------------------
    def record_fill(self, ticket_id: str, mint: str, side: str, lamports: int, tokens: int, reason: str = "") -> None:
        self.db.execute(
            "INSERT INTO fills(ticket_id, mint, side, lamports, tokens, reason, ts_utc) VALUES (?, ?, ?, ?, ?, ?, ?)",
            (ticket_id, mint, side, lamports, tokens, reason, iso(utc_now())),
        )

    def fills(self, since: str | None = None) -> list[dict[str, Any]]:
        if since:
            rows = self.db.execute("SELECT * FROM fills WHERE ts_utc >= ? ORDER BY id", (since,))
        else:
            rows = self.db.execute("SELECT * FROM fills ORDER BY id")
        return [dict(r) for r in rows]

    def positions(self, include_closed: bool = False) -> list[Position]:
        rows = self.db.execute(
            """
            SELECT ticket_id, mint,
                   SUM(CASE side WHEN 'BUY' THEN tokens ELSE -tokens END) AS tokens,
                   SUM(CASE side WHEN 'BUY' THEN lamports ELSE 0 END) AS cost,
                   SUM(CASE side WHEN 'SELL' THEN lamports ELSE 0 END) AS proceeds,
                   SUM(CASE side WHEN 'BUY' THEN tokens ELSE 0 END) AS bought,
                   MIN(ts_utc) AS opened
            FROM fills GROUP BY ticket_id, mint ORDER BY MIN(id)
            """
        )
        out = [
            Position(r["ticket_id"], r["mint"], r["tokens"], r["cost"], r["proceeds"], r["opened"], r["bought"])
            for r in rows
        ]
        return out if include_closed else [p for p in out if p.tokens > 0]

    def cash_lamports(self, start_lamports: int) -> int:
        row = self.db.execute(
            "SELECT COALESCE(SUM(CASE side WHEN 'SELL' THEN lamports ELSE -lamports END), 0) AS net FROM fills"
        ).fetchone()
        return start_lamports + int(row["net"])

    def buys_since(self, since: str) -> int:
        row = self.db.execute("SELECT COUNT(*) AS n FROM fills WHERE side = 'BUY' AND ts_utc >= ?", (since,)).fetchone()
        return int(row["n"])

    # -- snapshots -------------------------------------------------------
    def snapshot(self, mint: str, real_sol: int, virtual_sol: int, virtual_token: int, complete: bool) -> None:
        self.db.execute(
            "INSERT INTO snapshots(mint, ts_utc, real_sol_reserves, virtual_sol_reserves,"
            " virtual_token_reserves, complete) VALUES (?, ?, ?, ?, ?, ?)",
            (mint, iso(utc_now()), real_sol, virtual_sol, virtual_token, int(complete)),
        )

    def snapshots(self, mint: str, since: str) -> list[dict[str, Any]]:
        rows = self.db.execute("SELECT * FROM snapshots WHERE mint = ? AND ts_utc >= ? ORDER BY ts_utc", (mint, since))
        return [dict(r) for r in rows]

    def close(self) -> None:
        self.db.close()
