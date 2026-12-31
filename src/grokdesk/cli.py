"""`grokdesk` command line. Every command prints JSON on stdout.

Exit codes: 0 ok, 1 error, 2 refused by a desk rule, 3 human-only command
run without an interactive terminal.
"""

from __future__ import annotations

import argparse
import json
import sys
from collections.abc import Callable, Sequence
from typing import Any

from grokdesk import __version__, momentum, pumpfun, report, safety, scout
from grokdesk.config import Settings
from grokdesk.ledger import Ledger, iso, utc_now
from grokdesk.paper import PaperDesk, Refused
from grokdesk.pumpfun import LAMPORTS_PER_SOL
from grokdesk.rpc import ReadOnlyRpc, RpcError


class HumanOnly(PermissionError):
    pass


def out(data: Any) -> None:
    print(json.dumps(data, indent=2, default=str))


def to_lamports(size_sol: float) -> int:
    lamports = round(size_sol * LAMPORTS_PER_SOL)
    if lamports <= 0:
        raise ValueError("size must be positive")
    return lamports


def require_human(
    phrase: str, input_fn: Callable[[str], str] = input, isatty: Callable[[], bool] = sys.stdin.isatty
) -> None:
    """Human-only actions need an interactive terminal and a typed phrase. Agents never type it."""
    if not isatty():
        raise HumanOnly("this command is human-only and needs an interactive terminal")
    typed = input_fn(f'Type "{phrase}" to confirm: ').strip()
    if typed != phrase:
        raise HumanOnly("confirmation phrase did not match; nothing changed")


class App:
    def __init__(self, settings: Settings, rpc: Any | None = None) -> None:
        self.settings = settings
        self._rpc = rpc
        self._ledger: Ledger | None = None

    @property
    def rpc(self) -> Any:
        if self._rpc is None:
            self._rpc = ReadOnlyRpc(self.settings.rpc_url)
        return self._rpc

    @property
    def ledger(self) -> Ledger:
        if self._ledger is None:
            self._ledger = Ledger(self.settings.ledger_path)
        return self._ledger

    @property
    def desk(self) -> PaperDesk:
        return PaperDesk(self.ledger, self.settings, lambda mint: pumpfun.fetch_curve(self.rpc, mint))

    def default_size(self) -> int:
        return int(self.settings.paper_start_sol * self.settings.max_trade_fraction * LAMPORTS_PER_SOL)

    # -- commands ------------------------------------------------------------
    def doctor(self, a: argparse.Namespace) -> dict[str, Any]:
        checks: dict[str, Any] = {"version": __version__, "python": sys.version.split()[0]}
        ok = True
        try:
            self.settings.validate()
            checks["settings"] = "ok"
        except ValueError as exc:
            checks["settings"], ok = f"invalid: {exc}", False
        try:
            self.ledger.get_state("probe")
            checks["ledger"] = str(self.settings.ledger_path)
        except Exception as exc:  # noqa: BLE001
            checks["ledger"], ok = f"unavailable: {type(exc).__name__}", False
        try:
            checks["rpc_slot"] = self.rpc.call("getSlot", [])
            checks["rpc"] = getattr(self.rpc, "display_url", "custom")
        except RpcError as exc:
            checks["rpc"], ok = f"unreachable: {exc}", False
        checks["kill_switch"] = self.settings.kill_file.exists()
        checks["halt"] = self.ledger.get_state("halt")
        checks["mode"] = "paper (no live path exists)"
        checks["venue"] = pumpfun.PUMP_FUN_URL
        checks["ok"] = ok
        return checks

    def curve(self, a: argparse.Namespace) -> dict[str, Any]:
        state = pumpfun.fetch_curve(self.rpc, a.mint)
        return {
            "mint": a.mint,
            "pump_fun": pumpfun.coin_url(a.mint),
            "bonding_curve": pumpfun.bonding_curve_address(a.mint),
            "ts_utc": iso(utc_now()),
            **state.to_json(),
        }

    def audit(self, a: argparse.Namespace) -> dict[str, Any]:
        size = self.default_size()
        if a.ticket:
            t = self.ledger.ticket(a.ticket)
            if t["mint"] != a.mint:
                raise ValueError("mint does not match the ticket")
            if t["status"] in ("KILLED", "FILLED", "CLOSED"):
                raise Refused(f"ticket is {t['status']}; it cannot be re-audited")
            size = int(t["size_lamports"])
        elif a.size_sol:
            size = to_lamports(a.size_sol)
        result = safety.audit(self.rpc, a.mint, size, self.settings)
        data = result.to_json()
        if a.ticket:
            status = {"CLEAR": "CLEARED", "CONDITIONAL": "CONDITIONAL", "KILL": "KILLED"}[result.verdict]
            self.ledger.set_ticket(a.ticket, status=status, verdict=result.verdict, verdict_utc=result.ts_utc)
            self.ledger.log("RISK", "verdict", data, a.ticket)
            data["ticket_status"] = status
        return data

    def signal(self, a: argparse.Namespace) -> dict[str, Any]:
        return momentum.momentum(self.ledger, a.mint, pumpfun.fetch_curve(self.rpc, a.mint))

    def ticket(self, a: argparse.Namespace) -> Any:
        if a.ticket_cmd == "new":
            pumpfun.validate_mint(a.mint)
            if self.desk.halt_reason():
                raise Refused(f"desk halted: {self.desk.halt_reason()}")
            return self.ledger.create_ticket(a.mint, to_lamports(a.size_sol), a.note or "", a.actor)
        if a.ticket_cmd == "list":
            return self.ledger.tickets(a.status)
        if a.ticket_cmd == "show":
            return {**self.ledger.ticket(a.id), "journal": self.ledger.journal(100, a.id)}
        if a.ticket_cmd == "approve":
            t = self.ledger.ticket(a.id)
            if t["status"] not in ("CLEARED", "CONDITIONAL"):
                raise Refused(f"ticket is {t['status']}; only a RISK-cleared ticket can be approved")
            if a.mint != t["mint"] or to_lamports(a.size_sol) != t["size_lamports"]:
                raise Refused("mint or size does not match the ticket exactly")
            require_human(f"approve {a.id}")
            self.ledger.set_ticket(a.id, status="APPROVED", approved_by=f"human:{a.by}", approved_utc=iso(utc_now()))
            self.ledger.log(f"human:{a.by}", "approved", {"mint": a.mint, "size_sol": a.size_sol}, a.id)
            return self.ledger.ticket(a.id)
        raise ValueError("unknown ticket command")

    def paper(self, a: argparse.Namespace) -> dict[str, Any]:
        if a.paper_cmd == "buy":
            return self.desk.buy(a.id)
        return self.desk.sell(a.id, a.fraction, a.reason)

    def monitor(self, a: argparse.Namespace) -> Any:
        return {"ts_utc": iso(utc_now()), "actions": self.desk.monitor(), "halt": self.desk.halt_reason()}

    def portfolio(self, a: argparse.Namespace) -> dict[str, Any]:
        cash, equity, marks = self.desk.equity()
        return {
            "source": "paper",
            "cash_sol": report.sol(cash),
            "equity_sol": report.sol(equity),
            "positions": marks,
            "halt": self.desk.halt_reason(),
            "ts_utc": iso(utc_now()),
        }

    def halt(self, a: argparse.Namespace) -> dict[str, Any]:
        if a.halt_cmd == "clear":
            reason = self.ledger.get_state("halt")
            if reason is None:
                return {"halt": None}
            require_human("clear halt")
            self.ledger.delete_state("halt")
            self.ledger.delete_state("day_open:" + utc_now().strftime("%Y%m%d"))
            self.ledger.log("human", "halt_cleared", {"was": reason})
        return {"halt": self.desk.halt_reason()}

    def kill(self, a: argparse.Namespace) -> dict[str, Any]:
        self.settings.desk_dir.mkdir(parents=True, exist_ok=True)
        self.settings.kill_file.write_text(f"{a.reason} ({iso(utc_now())})\n")
        self.ledger.log(a.actor, "kill_switch_on", {"reason": a.reason})
        return {"kill_switch": True, "reason": a.reason}

    def unkill(self, a: argparse.Namespace) -> dict[str, Any]:
        if not self.settings.kill_file.exists():
            return {"kill_switch": False}
        require_human("unkill")
        self.settings.kill_file.unlink()
        self.ledger.log("human", "kill_switch_off", {})
        return {"kill_switch": False}

    def journal(self, a: argparse.Namespace) -> Any:
        if a.journal_cmd == "add":
            self.ledger.log(a.actor, a.kind, {"text": a.text}, a.ticket)
            return {"logged": True}
        return self.ledger.journal(a.limit, a.ticket)

    def report(self, a: argparse.Namespace) -> dict[str, Any]:
        return report.daily(self.desk)

    def scout(self, a: argparse.Namespace) -> dict[str, Any]:
        n = scout.watch(a.limit, a.seconds, lambda lead: print(json.dumps(lead), flush=True))
        return {"leads": n}


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(prog="grokdesk", description="Paper-only pump.fun desk tools. JSON output.")
    p.add_argument("--version", action="version", version=__version__)
    sub = p.add_subparsers(dest="cmd", required=True)

    sub.add_parser("doctor", help="check settings, ledger and RPC")
    s = sub.add_parser("curve", help="read a pump.fun bonding curve")
    s.add_argument("mint")
    s = sub.add_parser("audit", help="RISK audit of a mint")
    s.add_argument("mint")
    s.add_argument("--size-sol", type=float)
    s.add_argument("--ticket")
    s = sub.add_parser("signal", help="momentum score from curve snapshots")
    s.add_argument("mint")

    t = sub.add_parser("ticket", help="ticket lifecycle")
    ts = t.add_subparsers(dest="ticket_cmd", required=True)
    s = ts.add_parser("new")
    s.add_argument("mint")
    s.add_argument("--size-sol", type=float, required=True)
    s.add_argument("--note")
    s.add_argument("--actor", default="CHIEF")
    s = ts.add_parser("list")
    s.add_argument("--status")
    s = ts.add_parser("show")
    s.add_argument("id")
    s = ts.add_parser("approve", help="human-only")
    s.add_argument("id")
    s.add_argument("--mint", required=True)
    s.add_argument("--size-sol", type=float, required=True)
    s.add_argument("--by", required=True)

    pp = sub.add_parser("paper", help="simulated orders")
    ps = pp.add_subparsers(dest="paper_cmd", required=True)
    s = ps.add_parser("buy")
    s.add_argument("id")
    s = ps.add_parser("sell")
    s.add_argument("id")
    s.add_argument("--fraction", type=float, default=1.0)
    s.add_argument("--reason", default="manual")

    sub.add_parser("monitor", help="one pass of exit and rug rules")
    sub.add_parser("portfolio", help="paper cash, equity and positions")
    h = sub.add_parser("halt", help="loss-limit halt")
    h.add_argument("halt_cmd", choices=["status", "clear"])
    s = sub.add_parser("kill", help="kill switch: stop new entries")
    s.add_argument("reason")
    s.add_argument("--actor", default="CHIEF")
    sub.add_parser("unkill", help="human-only: clear the kill switch")

    j = sub.add_parser("journal", help="append-only journal")
    js = j.add_subparsers(dest="journal_cmd", required=True)
    s = js.add_parser("add")
    s.add_argument("--actor", required=True)
    s.add_argument("--kind", default="note")
    s.add_argument("--text", required=True)
    s.add_argument("--ticket")
    s = js.add_parser("show")
    s.add_argument("--ticket")
    s.add_argument("--limit", type=int, default=50)

    r = sub.add_parser("report", help="daily report")
    r.add_argument("period", choices=["daily"])
    s = sub.add_parser("scout", help="watch new pump.fun launches")
    s.add_argument("action", choices=["watch"])
    s.add_argument("--limit", type=int, default=10)
    s.add_argument("--seconds", type=float, default=60)
    return p


def main(argv: Sequence[str] | None = None, app: App | None = None) -> int:
    args = build_parser().parse_args(argv)
    try:
        app = app or App(Settings.from_env())
        result = getattr(app, args.cmd)(args)
    except Refused as exc:
        out({"refused": str(exc)})
        return 2
    except HumanOnly as exc:
        out({"refused": str(exc), "human_only": True})
        return 3
    except (ValueError, KeyError, RpcError, pumpfun.CurveError, OSError) as exc:
        out({"error": str(exc).strip("'\""), "type": type(exc).__name__})
        return 1
    out(result)
    if args.cmd == "doctor" and not result.get("ok"):
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
