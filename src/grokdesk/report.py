"""JOURNAL: daily report built only from ledger rows."""

from __future__ import annotations

from datetime import datetime
from typing import Any

from grokdesk.ledger import iso, utc_now
from grokdesk.paper import PaperDesk
from grokdesk.pumpfun import LAMPORTS_PER_SOL


def sol(lamports: int) -> float:
    return round(lamports / LAMPORTS_PER_SOL, 6)


def daily(desk: PaperDesk, day: datetime | None = None) -> dict[str, Any]:
    day = (day or utc_now()).replace(hour=0, minute=0, second=0, microsecond=0)
    since = iso(day)
    fills = desk.ledger.fills(since)
    closed_today = {f["ticket_id"] for f in fills if f["side"] == "SELL"}
    results = []
    for pos in desk.ledger.positions(include_closed=True):
        if pos.ticket_id in closed_today and pos.tokens == 0:
            pnl = pos.proceeds_lamports - pos.cost_lamports
            results.append(
                {
                    "ticket_id": pos.ticket_id,
                    "mint": pos.mint,
                    "pnl_sol": sol(pnl),
                    "return_pct": round(pnl / pos.cost_lamports * 100, 2) if pos.cost_lamports else None,
                }
            )
    wins = sum(1 for r in results if r["pnl_sol"] > 0)
    cash, equity, marks = desk.equity()
    return {
        "report": "daily",
        "window_utc": [since, iso(utc_now())],
        "source": "paper",
        "buys": sum(1 for f in fills if f["side"] == "BUY"),
        "sells": sum(1 for f in fills if f["side"] == "SELL"),
        "closed_trades": results,
        "realized_pnl_sol": sol(sum(int(r["pnl_sol"] * LAMPORTS_PER_SOL) for r in results)),
        "win_rate": round(wins / len(results), 3) if results else None,
        "cash_sol": sol(cash),
        "equity_sol": sol(equity),
        "start_equity_sol": sol(desk.start_lamports),
        "open_positions": marks,
        "halt": desk.halt_reason(),
        "note": "Paper results on simulated fills. Past results say nothing about future returns.",
    }
