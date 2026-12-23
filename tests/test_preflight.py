from __future__ import annotations

import json
import sys
from pathlib import Path
from unittest.mock import patch

REPO_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO_ROOT))

import polyaudit_nex_preflight as cli  # noqa: E402

TEST_WALLET = "0x1111222233334444555566667777888899990000"


def _make_clean_bot(root: Path) -> None:
    (root / ".gitignore").write_text(".env\n", encoding="utf-8")
    (root / ".env").write_text("API_SECRET=dummy\n", encoding="utf-8")
    (root / "pyproject.toml").write_text('dependencies = ["py-sdk>=0.21.0"]\n', encoding="utf-8")
    (root / "bot.py").write_text(
        """
import asyncio
WS_URL = "wss://ws-subscriptions-clob.polymarket.com/ws/market"
GAMMA = "https://gamma-api.polymarket.com/markets?version=v2&active=true"
def handle_book(msg):
    bids = msg.get("bids", [])
    return len(bids)
def handle_fill(ev):
    if ev.get("status") == "CONFIRMED":
        key = (ev["trade_id"], ev["order_id"])
        return key
async def loop(ws):
    await asyncio.wait_for(ws.recv(), timeout=20)
def fetch_all(cursor):
    while cursor != "LTE=":
        break
""",
        encoding="utf-8",
    )


def _make_broken_bot(root: Path) -> None:
    (root / ".env").write_text("KEY=1\n", encoding="utf-8")
    (root / "requirements.txt").write_text("py-clob-client==0.18.0\n", encoding="utf-8")
    (root / "bot.py").write_text(
        """
from py_clob_client.client import ClobClient
WS_URL = "wss://ws-live-data.polymarket.com"
URL_BAD = "https://clob.polymarket.com/orders/"
DATA_V1 = "https://data-api.polymarket.com/v1/trades"
ORDERS = "https://clob.polymarket.com/data/orders?asset_id=123"
def on_book(msg):
    if msg["hash"] != local_hash:
        resync_rest()
def on_fill(ev):
    if ev.get("status") == "MINED":
        return ev.get("associate_trades")
    fee = ev.get("fee_rate_bps", 0)
    return ev.get("tx_hash"), fee
""",
        encoding="utf-8",
    )


def test_loc_under_600_and_no_secrets_or_personal_addresses() -> None:
    cli_lines = (REPO_ROOT / "polyaudit_nex_preflight.py").read_text(encoding="utf-8").splitlines()
    assert len(cli_lines) < 600, f"Expected <600 LOC, got {len(cli_lines)}"

    allowed_addrs = {cli.PUSD_ADDR.lower(), *(a.lower() for a in cli.SPENDERS.values())}
    for rel in ("polyaudit_nex_preflight.py", "pyproject.toml", "SKILL.md", "README.md", "LICENSE"):
        txt = (REPO_ROOT / rel).read_text(encoding="utf-8")
        assert not cli.RE_PRIVKEY.findall(txt), f"Private key literal in {rel}"
        found_addrs = {a.lower() for a in cli.RE_ADDR.findall(txt)}
        unexpected = found_addrs - allowed_addrs
        assert not unexpected, f"Unexpected 0x address in {rel}: {unexpected}"


def test_clean_and_broken_code_scans(tmp_path: Path) -> None:
    clean_dir = tmp_path / "clean_bot"
    clean_dir.mkdir()
    _make_clean_bot(clean_dir)
    res_ok, code_ok = cli.run_preflight(code_path=clean_dir)
    assert code_ok == 0
    assert all(r.status == "PASS" for r in res_ok)

    broken_dir = tmp_path / "broken_bot"
    broken_dir.mkdir()
    _make_broken_bot(broken_dir)
    res_bad, code_bad = cli.run_preflight(code_path=broken_dir)
    assert code_bad == 2
    by_id = {r.id: r for r in res_bad}
    assert by_id["wave3_ws_hash"].status == "FAIL"
    assert by_id["wave12_nex_sdk"].status == "FAIL"
    assert by_id["rtds_ws_hygiene"].status == "FAIL"

    # Safe .get("hash") read near orderbook should WARN, not FAIL
    warn_dir = tmp_path / "warn_bot"
    warn_dir.mkdir()
    _make_clean_bot(warn_dir)
    (warn_dir / "book_reader.py").write_text(
        'def parse_book(msg):\n    h = msg.get("hash") or ""\n    return h\n',
        encoding="utf-8",
    )
    res_warn, code_warn = cli.run_preflight(code_path=warn_dir)
    by_id_w = {r.id: r for r in res_warn}
    assert by_id_w["wave3_ws_hash"].status == "WARN"
    assert code_warn == 1


def test_wallet_approval_mocked() -> None:
    max_hex = hex(cli.MAX_UINT256)
    zero_hex = "0x0"

    def fake_ok(url: str, data: bytes | None = None, headers: dict | None = None, timeout: float = 10.0):
        return 200, json.dumps({"jsonrpc": "2.0", "id": 1, "result": max_hex})

    with patch.object(cli, "_http_request", side_effect=fake_ok):
        res, code = cli.run_preflight(wallet=TEST_WALLET)
        assert code == 0
        assert res[0].status == "PASS"

    def fake_zero(url: str, data: bytes | None = None, headers: dict | None = None, timeout: float = 10.0):
        return 200, json.dumps({"jsonrpc": "2.0", "id": 1, "result": zero_hex})

    with patch.object(cli, "_http_request", side_effect=fake_zero):
        res, code = cli.run_preflight(wallet=TEST_WALLET)
        assert code == 2
        assert res[0].status == "FAIL"

    res_bad, code_bad = cli.run_preflight(wallet="not_an_address")
    assert code_bad == 3
    assert res_bad[0].status == "ERROR"


def test_live_probe_mocked_and_error() -> None:
    def fake_live(url: str, data: bytes | None = None, headers: dict | None = None, timeout: float = 10.0):
        if "gamma-api" in url:
            return 200, json.dumps([{"positionIds": ["1", "2"], "feeSchedule": {"rate": 0.02}, "feesEnabled": True}])
        if "sampling-simplified-markets" in url:
            return 200, json.dumps({"data": [], "next_cursor": "LTE="})
        if url.endswith("/time/"):
            return 404, ""
        return 200, "1797780000"

    with patch.object(cli, "_http_request", side_effect=fake_live):
        res, code = cli.run_preflight(live=True)
        assert code == 0
        assert res[0].status == "PASS"

    with patch.object(cli, "_http_request", side_effect=OSError("network down")):
        res_err, code_err = cli.run_preflight(live=True)
        assert code_err == 3
        assert res_err[0].status == "ERROR"


def test_cli_flags_mask_json_compact_and_no_args(tmp_path: Path, capsys) -> None:
    assert cli.main([]) == 3

    clean_dir = tmp_path / "my_secret_bot_folder"
    clean_dir.mkdir()
    _make_clean_bot(clean_dir)
    with patch.object(cli, "_http_request", return_value=(200, json.dumps({"jsonrpc": "2.0", "id": 1, "result": hex(cli.MAX_UINT256)}))):
        rc = cli.main(["--code", str(clean_dir), "--wallet", TEST_WALLET, "--mask", "--json"])
    assert rc == 0
    out = capsys.readouterr().out
    assert TEST_WALLET not in out
    assert "0x1111...0000" in out
    assert cli.SPENDERS["ExchangeV3"] in out
    assert "my_secret_bot_folder" not in out
    parsed = json.loads(out)
    assert parsed["exit_code"] == 0
    assert len(parsed["checks"]) == 4

    rc2 = cli.main(["--code", str(clean_dir), "--compact", "--mask"])
    assert rc2 == 0
    out2 = capsys.readouterr().out
    assert "[PASS ]" in out2
    assert "Summary: PASS (exit=0, checks=3)" in out2
