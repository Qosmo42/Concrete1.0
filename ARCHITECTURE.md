# Architecture

Grok Trading Desk has two layers: **prompts** (agents, skills, rule) that tell Grok Bots what to do,
and a **CLI** (`grokdesk`) that does the parts that must be exact and enforceable.

```
 Grok Bots (agents/*.md + skills/)            human (terminal)
        │  run commands, read JSON                 │ approve / clear halt / unkill
        ▼                                          ▼
 ┌──────────────────────── grokdesk CLI (cli.py) ─────────────────────────┐
 │ scout.py     momentum.py   safety.py      paper.py ── exits.py          │
 │ (new coins)  (score)       (RISK audit)   (paper broker, halts)         │
 │        └────────── pumpfun.py (curve PDA, decode, math) ──────┘         │
 │                       rpc.py (read-only allowlist)    ledger.py (SQLite)│
 └──────────────────────────────┬───────────────────────────┬──────────────┘
                                ▼                           ▼
                Solana RPC (reads) + PumpPortal feed    var/ledger.sqlite, var/KILL
```

## Modules

| Module | Responsibility |
|--------|----------------|
| `config.py` | `Settings` dataclass, `GROKDESK_*` env binding, validation with hard caps |
| `rpc.py` | JSON-RPC over HTTPS; refuses any method outside `READ_METHODS`; redacts URLs in errors |
| `pumpfun.py` | Curve PDA, account decoding, buy/sell quotes, graduation progress, pump.fun links |
| `safety.py` | Seven checks -> PASS/WARN/FAIL/BLIND -> CLEAR/CONDITIONAL/KILL |
| `ledger.py` | Tickets, fills, snapshots, state, append-only journal |
| `paper.py` | Paper buys and sells, equity marks, daily-loss and drawdown halts, monitor loop |
| `exits.py` | Pure exit-rule function |
| `momentum.py` | Momentum score from curve snapshots |
| `scout.py` | PumpPortal new-token stream, metadata sanitising |
| `report.py` | Daily report from ledger rows |
| `cli.py` | Commands, JSON output, exit codes, human-only gate |

## Where each rule is enforced

| Rule | Prompt | Code |
|------|--------|------|
| No keys / no sends | constitution 1 | no signer exists; `rpc.py` allowlist |
| Paper only | constitution 2 | `fills.source CHECK (source = 'paper')` |
| Graduated coins out of scope | constitution 3 | `curve_state` FAIL; quotes raise on complete curves |
| RISK KILL final | constitution 4 | `KILLED` tickets cannot be re-audited or approved |
| Human approval | constitution 5 | TTY + exact mint/size + typed phrase |
| One buy per ticket | constitution 6 | status check + unique index |
| Loss halts | constitution 7 | `PaperDesk.update_halts` latches in `state` |
| Fresh evidence | constitution 8 | verdicts expire after 15 minutes |
| Untrusted metadata | constitution 9 | `scout.sanitize` + labelled fields |
| BLIND means stop | constitution 10 | BLIND check -> KILL verdict |

## Data

All state lives in `GROKDESK_DESK_DIR` (default `var/`, git-ignored):

- `ledger.sqlite` — `tickets`, `fills`, `snapshots`, `state`, `journal`
- `KILL` — present while the kill switch is on

Amounts are integers: lamports for SOL, raw units for tokens (6 decimals). Prices are `Decimal`.
Times are UTC ISO-8601 with a `Z` suffix.
