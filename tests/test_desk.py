import json
import sqlite3
from datetime import timedelta

import pytest

from grokdesk import cli, exits, pumpfun
from grokdesk.cli import App, HumanOnly, require_human
from grokdesk.config import Settings
from grokdesk.ledger import iso, utc_now
from grokdesk.paper import PaperDesk, Refused

SIZE = 19_000_000  # just under 2% of the 1 SOL paper account


def approved_ticket(desk: PaperDesk, chain, size=SIZE, verdict="CLEAR"):
    t = desk.ledger.create_ticket(chain.mint, size)
    desk.ledger.set_ticket(
        t["id"], status="APPROVED", verdict=verdict, verdict_utc=iso(utc_now()), approved_by="human:test"
    )
    return t["id"]


@pytest.fixture
def desk(ledger, settings, chain):
    return PaperDesk(ledger, settings, lambda mint: chain.curve)


def test_ticket_ids_increment(ledger, chain):
    a = ledger.create_ticket(chain.mint, SIZE)["id"]
    b = ledger.create_ticket(chain.mint, SIZE)["id"]
    assert a.endswith("-001") and b.endswith("-002")


def test_journal_is_append_only(ledger):
    ledger.log("CHIEF", "note", {"x": 1})
    with pytest.raises(sqlite3.DatabaseError):
        ledger.db.execute("DELETE FROM journal")
    with pytest.raises(sqlite3.DatabaseError):
        ledger.db.execute("UPDATE journal SET actor = 'x'")


def test_buy_requires_approval(desk, chain):
    t = desk.ledger.create_ticket(chain.mint, SIZE)["id"]
    with pytest.raises(Refused, match="human approval"):
        desk.buy(t)


def test_buy_once_then_sell(desk, chain):
    t = approved_ticket(desk, chain)
    fill = desk.buy(t)
    assert fill["tokens"] > 0 and fill["source"] == "paper"
    with pytest.raises(Refused):
        desk.buy(t)  # single-send: status is FILLED now
    with pytest.raises(sqlite3.IntegrityError):
        desk.ledger.record_fill(t, chain.mint, "BUY", 1, 1)  # and the database enforces it too
    sold = desk.sell(t)
    assert 0 < sold["lamports"] < SIZE  # fees on both sides
    assert desk.ledger.ticket(t)["status"] == "CLOSED"
    assert desk.ledger.positions() == []


def test_stale_verdict_refused(desk, chain):
    t = approved_ticket(desk, chain)
    desk.ledger.set_ticket(t, verdict_utc=iso(utc_now() - timedelta(minutes=20)))
    with pytest.raises(Refused, match="older than 15 minutes"):
        desk.buy(t)


def test_size_limit(desk, chain):
    t = approved_ticket(desk, chain, size=SIZE * 2)  # 4% of a 1 SOL account
    with pytest.raises(Refused, match="exceeds"):
        desk.buy(t)


def test_max_open_positions(desk, chain):
    for _ in range(3):
        desk.buy(approved_ticket(desk, chain))
    with pytest.raises(Refused, match="max open positions"):
        desk.buy(approved_ticket(desk, chain))


def test_kill_switch_blocks_entries_not_exits(desk, chain, settings):
    t = approved_ticket(desk, chain)
    desk.buy(t)
    settings.desk_dir.mkdir(parents=True, exist_ok=True)
    settings.kill_file.write_text("test")
    with pytest.raises(Refused, match="KILL SWITCH"):
        desk.buy(approved_ticket(desk, chain))
    assert desk.sell(t)["side"] == "SELL"


def test_daily_loss_halt_latches(desk, chain):
    desk.update_halts()  # record day-open equity
    for _ in range(3):
        desk.buy(approved_ticket(desk, chain))
    chain.set_price_factor(0.05)  # positions crash; equity drops > 5%
    assert desk.update_halts() == "FLOOR HALTED - DAILY LOSS LIMIT"
    chain.set_price_factor(20)
    assert desk.halt_reason() == "FLOOR HALTED - DAILY LOSS LIMIT"  # latched until a human clears it


def test_monitor_take_profit_and_stop_loss(desk, chain):
    t = approved_ticket(desk, chain)
    desk.buy(t)
    chain.set_price_factor(3.0)
    actions = desk.monitor()
    assert actions[0]["action"] == "SELL" and actions[0]["reason"] == "take_profit"

    t2 = approved_ticket(desk, chain)
    desk.buy(t2)
    chain.set_price_factor(0.6)
    reasons = [a.get("reason") for a in desk.monitor()]
    assert reasons[0] in ("stop_loss", "rug_alert_curve_drained")


def test_exit_rules_order():
    s = Settings()
    base = dict(
        cost_lamports=100,
        value_lamports=100,
        peak_value_lamports=100,
        held_seconds=0,
        curve_sol=10,
        peak_curve_sol=10,
        graduated=False,
    )
    assert exits.exit_reason(exits.Mark(**base), s) is None
    assert exits.exit_reason(exits.Mark(**{**base, "graduated": True}), s) == "graduated"
    assert exits.exit_reason(exits.Mark(**{**base, "curve_sol": 4}), s) == "rug_alert_curve_drained"
    assert exits.exit_reason(exits.Mark(**{**base, "value_lamports": 69}), s) == "stop_loss"
    assert exits.exit_reason(exits.Mark(**{**base, "value_lamports": 221}), s) == "take_profit"
    assert (
        exits.exit_reason(exits.Mark(**{**base, "value_lamports": 120, "peak_value_lamports": 200}), s)
        == "trailing_stop"
    )
    assert exits.exit_reason(exits.Mark(**{**base, "held_seconds": 3600}), s) == "max_hold"


def test_require_human_rejects_agents():
    with pytest.raises(HumanOnly, match="interactive terminal"):
        require_human("approve X", input_fn=lambda _: "approve X", isatty=lambda: False)
    with pytest.raises(HumanOnly, match="did not match"):
        require_human("approve X", input_fn=lambda _: "yes", isatty=lambda: True)
    require_human("approve X", input_fn=lambda _: "approve X", isatty=lambda: True)


def run(app, capsys, *argv):
    code = cli.main(list(argv), app=app)
    return code, json.loads(capsys.readouterr().out)


def test_cli_full_lifecycle(chain, settings, capsys, monkeypatch):
    app = App(settings, rpc=chain)
    code, data = run(app, capsys, "doctor")
    assert code == 0 and data["ok"]

    code, t = run(app, capsys, "ticket", "new", chain.mint, "--size-sol", "0.02", "--note", "lead from SCOUT")
    tid = t["id"]
    code, data = run(app, capsys, "audit", chain.mint, "--ticket", tid)
    assert data["verdict"] == "CLEAR" and data["ticket_status"] == "CLEARED"

    code, data = run(app, capsys, "paper", "buy", tid)
    assert code == 2  # not approved yet

    code, data = run(app, capsys, "ticket", "approve", tid, "--mint", chain.mint, "--size-sol", "0.02", "--by", "corki")
    assert code == 3 and data["human_only"]  # pytest has no TTY: agents are refused the same way

    monkeypatch.setattr(cli.sys.stdin, "isatty", lambda: True, raising=False)
    monkeypatch.setattr("builtins.input", lambda _: f"approve {tid}")
    monkeypatch.setattr(cli, "require_human", lambda phrase: None)
    code, data = run(app, capsys, "ticket", "approve", tid, "--mint", chain.mint, "--size-sol", "0.03", "--by", "corki")
    assert code == 2 and "match" in data["refused"]
    code, data = run(app, capsys, "ticket", "approve", tid, "--mint", chain.mint, "--size-sol", "0.02", "--by", "corki")
    assert code == 0 and data["status"] == "APPROVED"

    code, data = run(app, capsys, "paper", "buy", tid)
    assert code == 0 and data["side"] == "BUY"
    code, data = run(app, capsys, "portfolio")
    assert len(data["positions"]) == 1
    code, data = run(app, capsys, "paper", "sell", tid, "--reason", "test")
    assert code == 0
    code, data = run(app, capsys, "report", "daily")
    assert data["buys"] == 1 and data["sells"] == 1 and len(data["closed_trades"]) == 1


def test_cli_kill_verdict_is_final(chain, settings, capsys):
    app = App(settings, rpc=chain)
    _, t = run(app, capsys, "ticket", "new", chain.mint, "--size-sol", "0.02")
    chain.mint_authority = chain.creator
    _, data = run(app, capsys, "audit", chain.mint, "--ticket", t["id"])
    assert data["verdict"] == "KILL"
    chain.mint_authority = None
    code, data = run(app, capsys, "audit", chain.mint, "--ticket", t["id"])
    assert code == 2 and "KILLED" in data["refused"]


def test_cli_kill_switch_and_unkill_is_human_only(chain, settings, capsys):
    app = App(settings, rpc=chain)
    code, data = run(app, capsys, "kill", "RUG spotted")
    assert data["kill_switch"] is True
    code, data = run(app, capsys, "ticket", "new", chain.mint, "--size-sol", "0.02")
    assert code == 2
    code, data = run(app, capsys, "unkill")
    assert code == 3


def test_cli_curve_and_signal(chain, settings, capsys):
    app = App(settings, rpc=chain)
    code, data = run(app, capsys, "curve", chain.mint)
    assert code == 0 and data["pump_fun"] == pumpfun.coin_url(chain.mint)
    code, data = run(app, capsys, "signal", chain.mint)
    assert data["status"] == "INSUFFICIENT_DATA"
    code, data = run(app, capsys, "signal", chain.mint)
    assert data["status"] == "OK" and 0 <= data["score"] <= 100


def test_settings_from_env(tmp_path):
    s = Settings.from_env({"GROKDESK_DESK_DIR": str(tmp_path), "GROKDESK_MAX_OPEN_POSITIONS": "2"})
    assert s.max_open_positions == 2 and s.desk_dir == tmp_path
    with pytest.raises(ValueError):
        Settings.from_env({"GROKDESK_MAX_TRADE_FRACTION": "0.5"})
