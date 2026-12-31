"""Paper broker: simulated fills against the live pump.fun bonding curve.

There is no live path in this package. Fills are computed with the curve's
constant-product formula and written to the local ledger with source='paper'.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import replace
from datetime import timedelta

from grokdesk import exits, pumpfun
from grokdesk.config import Settings
from grokdesk.ledger import Ledger, Position, iso, parse_iso, utc_now
from grokdesk.pumpfun import LAMPORTS_PER_SOL, CurveState

CurveSource = Callable[[str], CurveState]
VERDICT_MAX_AGE = timedelta(minutes=15)


class Refused(RuntimeError):
    """A paper order was refused by a desk rule. The message names the rule."""


class PaperDesk:
    def __init__(self, ledger: Ledger, settings: Settings, curves: CurveSource) -> None:
        self.ledger = ledger
        self.settings = settings
        self.curves = curves
        self.start_lamports = int(settings.paper_start_sol * LAMPORTS_PER_SOL)

    # -- valuation -------------------------------------------------------
    def _value(self, pos: Position, curve: CurveState) -> int:
        live = replace(curve, complete=False)  # value a graduated coin at its final curve point
        return pumpfun.sell_quote(live, pos.tokens, self.settings.fee_bps)

    def equity(self) -> tuple[int, int, list[dict[str, object]]]:
        """Return (cash, equity, marks). Unpriceable positions are marked at zero."""
        cash = self.ledger.cash_lamports(self.start_lamports)
        marks: list[dict[str, object]] = []
        total = cash
        for pos in self.ledger.positions():
            try:
                value = self._value(pos, self.curves(pos.mint))
            except Exception as exc:  # noqa: BLE001 - fail closed on any read error
                value, note = 0, f"unpriced: {type(exc).__name__}"
            else:
                note = ""
            total += value
            marks.append(
                {
                    "ticket_id": pos.ticket_id,
                    "mint": pos.mint,
                    "tokens": pos.tokens,
                    "cost_lamports": pos.open_cost_lamports,
                    "value_lamports": value,
                    "note": note,
                }
            )
        return cash, total, marks

    # -- halts -------------------------------------------------------------
    def halt_reason(self) -> str | None:
        if self.settings.kill_file.exists():
            return "KILL SWITCH: " + self.settings.kill_file.read_text().strip()
        return self.ledger.get_state("halt")

    def update_halts(self) -> str | None:
        """Track day-open and peak equity; latch a halt when a loss limit is hit."""
        _, equity, _ = self.equity()
        day_key = "day_open:" + utc_now().strftime("%Y%m%d")
        day_open = int(self.ledger.get_state(day_key) or equity)
        self.ledger.set_state(day_key, str(day_open))
        peak = max(int(self.ledger.get_state("peak_equity") or equity), equity)
        self.ledger.set_state("peak_equity", str(peak))
        if self.ledger.get_state("halt") is None:
            reason = None
            if equity <= day_open * (1 - self.settings.daily_loss_halt_fraction):
                reason = "FLOOR HALTED - DAILY LOSS LIMIT"
            elif equity <= peak * (1 - self.settings.drawdown_halt_fraction):
                reason = "FLOOR HALTED - DRAWDOWN LIMIT"
            if reason:
                self.ledger.set_state("halt", reason)
                self.ledger.log(
                    "CHIEF", "halt", {"reason": reason, "equity": equity, "day_open": day_open, "peak": peak}
                )
        return self.halt_reason()

    # -- orders ------------------------------------------------------------
    def buy(self, ticket_id: str) -> dict[str, object]:
        t = self.ledger.ticket(ticket_id)
        if t["status"] != "APPROVED":
            raise Refused(f"ticket status is {t['status']}; a buy needs RISK clearance and human approval")
        if t["verdict"] not in ("CLEAR", "CONDITIONAL"):
            raise Refused(f"RISK verdict is {t['verdict']}")
        if utc_now() - parse_iso(t["verdict_utc"]) > VERDICT_MAX_AGE:
            raise Refused("RISK verdict is older than 15 minutes; re-run the audit")
        halt = self.update_halts()
        if halt:
            raise Refused(halt)
        if len(self.ledger.positions()) >= self.settings.max_open_positions:
            raise Refused("max open positions reached")
        day_start = iso(utc_now().replace(hour=0, minute=0, second=0, microsecond=0))
        if self.ledger.buys_since(day_start) >= self.settings.max_trades_per_day:
            raise Refused("max trades per day reached")
        cash, equity, _ = self.equity()
        size = int(t["size_lamports"])
        if size > equity * self.settings.max_trade_fraction:
            raise Refused(f"size {size} exceeds {self.settings.max_trade_fraction:.0%} of equity {equity}")
        if size > cash:
            raise Refused("not enough paper cash")
        curve = self.curves(t["mint"])
        if curve.real_sol_reserves < size * self.settings.liquidity_multiple:
            raise Refused("curve liquidity below the floor for this size")
        tokens = pumpfun.buy_quote(curve, size, self.settings.fee_bps)
        self.ledger.record_fill(ticket_id, t["mint"], "BUY", size, tokens, "entry")
        self.ledger.set_ticket(ticket_id, status="FILLED")
        self.ledger.set_state(f"curve_peak:{ticket_id}", str(curve.real_sol_reserves))
        fill = {
            "ticket_id": ticket_id,
            "side": "BUY",
            "lamports": size,
            "tokens": tokens,
            "price_sol_per_token": str(curve.spot_price_lamports / LAMPORTS_PER_SOL),
            "source": "paper",
        }
        self.ledger.log("SNIPER", "paper_fill", fill, ticket_id)
        return fill

    def sell(
        self, ticket_id: str, fraction: float = 1.0, reason: str = "manual", actor: str = "EXIT"
    ) -> dict[str, object]:
        if not 0 < fraction <= 1:
            raise Refused("fraction must be in (0, 1]")
        pos = next((p for p in self.ledger.positions() if p.ticket_id == ticket_id), None)
        if pos is None:
            raise Refused(f"no open position for {ticket_id}")
        tokens = pos.tokens if fraction == 1 else int(pos.tokens * fraction)
        if tokens <= 0:
            raise Refused("fraction too small")
        curve = replace(self.curves(pos.mint), complete=False)
        lamports = pumpfun.sell_quote(curve, tokens, self.settings.fee_bps)
        self.ledger.record_fill(ticket_id, pos.mint, "SELL", lamports, tokens, reason)
        if tokens == pos.tokens:
            self.ledger.set_ticket(ticket_id, status="CLOSED")
        fill = {
            "ticket_id": ticket_id,
            "side": "SELL",
            "lamports": lamports,
            "tokens": tokens,
            "reason": reason,
            "source": "paper",
        }
        self.ledger.log(actor, "paper_fill", fill, ticket_id)
        return fill

    def monitor(self) -> list[dict[str, object]]:
        """One pass over open positions: update marks and run exit rules (EXIT + RUG)."""
        actions: list[dict[str, object]] = []
        now = utc_now()
        for pos in self.ledger.positions():
            try:
                curve = self.curves(pos.mint)
            except Exception as exc:  # noqa: BLE001
                actions.append({"ticket_id": pos.ticket_id, "action": "BLIND", "detail": type(exc).__name__})
                continue
            value = self._value(pos, curve)
            peak_key, curve_key = f"value_peak:{pos.ticket_id}", f"curve_peak:{pos.ticket_id}"
            peak = max(int(self.ledger.get_state(peak_key) or value), value)
            curve_peak = max(int(self.ledger.get_state(curve_key) or curve.real_sol_reserves), curve.real_sol_reserves)
            self.ledger.set_state(peak_key, str(peak))
            self.ledger.set_state(curve_key, str(curve_peak))
            mark = exits.Mark(
                cost_lamports=pos.open_cost_lamports,
                value_lamports=value,
                peak_value_lamports=peak,
                held_seconds=(now - parse_iso(pos.opened_utc)).total_seconds(),
                curve_sol=curve.real_sol_reserves,
                peak_curve_sol=curve_peak,
                graduated=curve.complete,
            )
            reason = exits.exit_reason(mark, self.settings)
            if reason:
                actor = "RUG" if reason.startswith("rug") else "EXIT"
                actions.append({"action": "SELL", **self.sell(pos.ticket_id, 1.0, reason, actor)})
            else:
                actions.append(
                    {"ticket_id": pos.ticket_id, "action": "HOLD", "value_lamports": value, "peak_lamports": peak}
                )
        self.update_halts()
        return actions
