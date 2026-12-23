# polyaudit-nex-preflight

A **100% read-only, zero-dependency** Python 3.10+ preflight CLI for Polymarket trading bots and Polygon wallets ahead of **NEX Wave 3 (December 29, 2026)** and **Protocol V2**.

- **Zero private keys / zero signing / zero write calls**
- **Zero external runtime dependencies** (Python standard library only)
- **Strict exit codes (`0/1/2/3`) + `--json`, `--compact`, `--mask`** for CI/CD and AI agents

---

## Why This Exists (December 29, 2026 — NEX Wave 3)

Polymarket's Rust NEX migration introduces two critical breaking changes in **Wave 3 (Dec 29, 2026, 15:00–16:00 UTC)** on top of Wave 1/2 & Protocol V2 updates:

1. **WS `hash` becomes `""` (`empty string`)** in `book` and `price_changes[]` messages: bots that validate or compare `msg["hash"]` will trigger continuous REST orderbook resync loops and hit Cloudflare's `1,500 req/10s` rate limit.
2. **Mandatory Max `pUSD` Approval (`2^256 - 1`)**: partial allowances on `pUSD` (`0xC011a7E12a19f7B1f670d46F03B03f3342E82DFB`) against `ExchangeV3` (`0xe3333700cA9d93003F00f0F71f8515005F6c00Aa`) fail with `insufficient allowance`.

---

## Quick Start

Run with **`uvx`** (no installation required):

```bash
uvx --from git+https://github.com/shumanskiigor59-crypto/polyaudit-nex-preflight polyaudit-nex-preflight --code ./my_bot --wallet 0xYourProxyAddress --live --mask --compact
```

> **Note on `--wallet`:** pass your **Polymarket Proxy / Gnosis Safe (`funder`) address** — the address that holds `pUSD` and sets `ExchangeV3` allowance — *not* your EOA signer address.

Or run the single file directly with **Python 3.10+**:

```bash
curl -sLO https://raw.githubusercontent.com/shumanskiigor59-crypto/polyaudit-nex-preflight/main/polyaudit_nex_preflight.py
python polyaudit_nex_preflight.py --code ./my_bot --wallet 0xYourProxyAddress --live --mask --compact
```

Or install locally in editable mode:

```bash
pip install -e .
polyaudit-nex-preflight --live --compact
```

### CLI Options

| Flag | Description |
| :--- | :--- |
| `--code <path>` | Path to bot source directory or file to scan statically |
| `--wallet <0x...>` | Polymarket Proxy / Gnosis Safe (`funder`) address to check read-only `pUSD` max approval |
| `--rpc <url>` | Custom Polygon HTTPS JSON-RPC URL (overrides built-in public RPC rotation) |
| `--live` | Run read-only live Gamma V2 & CLOB NEX API probe |
| `--compact` | Compact 1-line-per-check output |
| `--json` | Machine-readable JSON output |
| `--mask` | Mask user `0x` wallet addresses and local paths (keeps public Polymarket contract addresses readable) |
| `--version` | Show CLI version and exit |

### Example Output (`--mask --compact`)

```text
[FAIL ] wave3_ws_hash: 1 strict hash check(s) risk REST resync loops on Dec 29
[FAIL ] wave12_nex_sdk: 2 breaking NEX/SDK issue(s), 1 warning(s)
[WARN ] rtds_ws_hygiene: 1 resilience/hygiene warning(s)
[FAIL ] wave3_pusd_approval: ExchangeV3 pUSD max approval (2^256-1) missing — Wave 3 orders will fail
[PASS ] live_nex_v2_probe: Gamma V2 (positionIds/feeSchedule) & CLOB NEX endpoints healthy
Summary: FAIL (exit=2, checks=5)
```

---

## The 5 Read-Only Checks

| ID | Scope | What It Verifies |
| :--- | :--- | :--- |
| `wave3_ws_hash` | `--code` | Detects fragile `hash` checks in `book` / `price_changes` WebSocket handlers that will loop REST resyncs after Dec 29. |
| `wave3_pusd_approval` | `--wallet` | Read-only Polygon `eth_call` (`allowance(owner, spender)`) on `pUSD` for `ExchangeV3`, `CTFExchange`, and `NegRiskExchange` (`2^256 - 1`). |
| `wave12_nex_sdk` | `--code` | Catches archived `py-clob-client` / `@polymarket/clob-client` (use `py-sdk>=0.21.0`), `associate_trades`, `MINED` status, `Data API v1` (HTTP 410), `/data/orders` `asset_id` without `market` / `ccxt` (HTTP 400), trailing `/` on CLOB URLs (HTTP 404), legacy `fee_rate_bps`/`base_fee`, and `next_cursor` without `LTE=`. |
| `live_nex_v2_probe` | `--live` | Read-only GET probes for Gamma `version=v2` (`positionIds`, `feeSchedule`/`feesEnabled`), CLOB `/sampling-simplified-markets` (`next_cursor`), and `/time` vs `/time/` (404). |
| `rtds_ws_hygiene` | `--code` | Checks for RTDS/`ws-live-data` staleness watchdogs, `(trade_id, order_id)` dedup on `MATCHED` events, hardcoded 64-hex private keys, and `.env` in `.gitignore`. |

---

## Exit Codes

| Code | Status | Meaning |
| :---: | :--- | :--- |
| `0` | `PASS` | All executed checks passed cleanly. |
| `1` | `WARN` | Non-fatal warnings found; review before Dec 29. |
| `2` | `FAIL` | Critical NEX Wave 3 / Protocol V2 breakage detected. |
| `3` | `ERROR` | Invalid CLI arguments/wallet or RPC/HTTP network error. |

---

## Security & Privacy
- **100% read-only:** only HTTPS `GET` probes and read-only JSON-RPC `eth_call` (`allowance`).
- **No telemetry:** nothing is sent to third-party servers. Use `--mask` to redact `0x` addresses and local paths before sharing logs.

---

*MIT License. Built by [PolyAudit](https://polyaudit.site) — read-only Polymarket wallet auditing.*

