---
name: polyaudit-nex-preflight
description: 100% read-only Polymarket NEX Wave 3 (Dec 29, 2026) & Protocol V2 preflight checker for bots and Polygon wallets.
---

# polyaudit-nex-preflight Skill

Run a zero-dependency, 100% read-only preflight check before Polymarket **Wave 3 NEX (Dec 29, 2026)** and **Protocol V2**. Never asks for private keys, API secrets, or write permissions.

## Commands

```bash
# Run via uvx (zero install)
uvx --from git+https://github.com/shumanskiigor59-crypto/polyaudit-nex-preflight polyaudit-nex-preflight --code ./bot --wallet 0xYourAddress --live --json --mask

# Or directly with Python 3.10+
python polyaudit_nex_preflight.py --code ./bot --wallet 0xYourAddress --live --json --mask
```

### Flags
- `--code <path>`: Static scan for Wave 3 WS `hash: ""` loops, Wave 1/2 NEX & SDK deprecations, RTDS watchdog, `(trade_id, order_id)` dedup, and `.env`/key hygiene.
- `--wallet <0x...>`: Read-only Polygon `eth_call` checking `pUSD` (`0xC011a7E12a19f7B1f670d46F03B03f3342E82DFB`) `max_uint256` (`2^256 - 1`) allowance on `ExchangeV3` (`0xe3333700cA9d93003F00f0F71f8515005F6c00Aa`), `CTFExchange`, and `NegRiskExchange`. Pass the Polymarket Proxy / Gnosis Safe (`funder`) address, not the EOA signer.
- `--rpc <url>`: Optional custom Polygon HTTPS JSON-RPC URL.
- `--live`: Read-only GET probe against Gamma `version=v2` (`positionIds`, `feeSchedule`) and CLOB NEX endpoints (`/sampling-simplified-markets`, `/time`, `/time/`).
- `--compact`: 1 line per check.
- `--json`: Machine-readable JSON output.
- `--mask`: Masks user `0x` wallet addresses (`0x1234...abcd`) and local `--code` paths while preserving public Polymarket contract addresses.
- `--version`: Show CLI version and exit.

## JSON Output Shape

```json
{
  "version": "0.1.0",
  "exit_code": 2,
  "checks": [
    {
      "id": "wave3_ws_hash",
      "name": "Wave 3 WS Hash Guard (Dec 29)",
      "status": "FAIL",
      "summary": "1 strict hash check(s) risk REST resync loops on Dec 29",
      "findings": ["bot.py:42: strict WS hash check (fails Dec 29 when hash becomes '')"]
    }
  ]
}
```

## Exit Codes & Agent Actions

| Exit Code | Meaning | Agent Action |
| :---: | :--- | :--- |
| `0` | `PASS` | Safe to proceed with Dec 29 / Protocol V2 deployment. |
| `1` | `WARN` | Review warnings (RTDS watchdog, `feeSchedule`, `next_cursor == 'LTE='`, `(trade_id, order_id)` dedup). |
| `2` | `FAIL` | **Block deploy.** Fix critical Wave 3 / NEX issues (`hash: ""` guard, `pUSD` max approval, `py-sdk>=0.21.0`, `CONFIRMED`, `asset_id`+`market`, `.env` isolation). |
| `3` | `ERROR` | Invalid arguments/wallet or RPC/HTTP connectivity failure. |

